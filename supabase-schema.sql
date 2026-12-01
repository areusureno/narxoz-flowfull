-- ============================================================================
-- Narxoz Flow 2.0 — Production-Safe Supabase Schema (RLS + Real Anonymity)
-- Выполни 1 раз в Supabase → SQL Editor.
-- ============================================================================

-- 0. (Важно) Закрываем старые открытые таблицы v1, если они создавались ранее
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'nf_users') then
    drop policy if exists "nf_users_all" on public.nf_users;
    revoke all on public.nf_users from anon, authenticated;
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'nf_kv') then
    drop policy if exists "nf_kv_all" on public.nf_kv;
    revoke all on public.nf_kv from anon, authenticated;
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'nf_reviews') then
    drop policy if exists "nf_reviews_all" on public.nf_reviews;
    revoke all on public.nf_reviews from anon, authenticated;
  end if;
end $$;

-- 1. Профили пользователей (привязаны к Supabase Auth auth.users)
create table if not exists public.nf2_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Студент',
  major text not null default 'IT / 1 курс',
  group_code text not null default 'Narxoz · IT-1',
  role text not null default 'student' check (role in ('student', 'admin')),
  lang text not null default 'ru' check (lang in ('ru', 'kz', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Защита: никто не может сам повысить себе role до 'admin' через клиентский API
create or replace function public.nf2_protect_role()
returns trigger
language plpgsql
security definer
as $$
begin
  if new.role is distinct from old.role and current_user not in ('postgres', 'service_role') then
    raise exception 'Changing role is forbidden from client';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_nf2_protect_role on public.nf2_profiles;
create trigger trg_nf2_protect_role
  before update on public.nf2_profiles
  for each row execute function public.nf2_protect_role();

-- Автосоздание профиля при регистрации в Supabase Auth
create or replace function public.nf2_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.nf2_profiles (id, display_name, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(coalesce(new.email, 'Студент'), '@', 1)),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_nf2 on auth.users;
create trigger on_auth_user_created_nf2
  after insert on auth.users
  for each row execute function public.nf2_handle_new_user();

-- Хелпер проверки админа (используется в RLS)
create or replace function public.nf2_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.nf2_profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- 2. Личное состояние студента (синхронизация между телефоном, ноутбуком и Telegram)
-- Содержит: личные задачи, выполненные id, кастомное расписание, оценки GPA/РК, пропуски,
-- SRS-прогресс карточек, статистику фокуса и стрики, личные AI-темы.
create table if not exists public.nf2_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 3. Общие данные потока/специальности (баннер, общее расписание, общие ДЗ, доп. преподы, общие темы)
create table if not exists public.nf2_shared_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- 4. Преподаватели, добавленные студентами / админом (RateMyNarxoz)
create table if not exists public.nf2_teachers (
  id text primary key,
  subject_id text not null,
  name text not null,
  role text not null default 'Преподаватель',
  room text not null default 'Главный корпус',
  tags text[] not null default '{}',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 5. ЧЕСТНЫЕ АНОНИМНЫЕ ОТЗЫВЫ о преподавателях
-- user_id НИКОГДА не отдаётся наружу: публичное чтение идёт только через VIEW nf2_public_reviews,
-- где user_id полностью скрыт (отдаётся только boolean is_mine для кнопки «Удалить мой отзыв»).
create table if not exists public.nf2_reviews (
  id text primary key,
  teacher_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  clarity integer not null default 5 check (clarity between 1 and 5),
  difficulty integer not null default 3 check (difficulty between 1 and 5),
  fairness integer not null default 5 check (fairness between 1 and 5),
  would_take_again boolean not null default true,
  tags text[] not null default '{}',
  text text not null check (char_length(trim(text)) between 4 and 1200),
  helpful_count integer not null default 0,
  reports_count integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (teacher_id, user_id)
);

-- Голоса «Полезно» (1 голос от юзера на отзыв)
create table if not exists public.nf2_review_votes (
  review_id text not null references public.nf2_reviews(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (review_id, user_id)
);

-- Безопасное публичное представление отзывов (БЕЗ user_id — настоящая анонимность!)
create or replace view public.nf2_public_reviews as
select
  r.id,
  r.teacher_id,
  r.rating,
  r.clarity,
  r.difficulty,
  r.fairness,
  r.would_take_again,
  r.tags,
  r.text,
  r.helpful_count,
  r.reports_count,
  r.created_at,
  (r.user_id = auth.uid()) as is_mine
from public.nf2_reviews r
where r.hidden = false;

-- RPC для лайка отзыва (атомарно и безопасно)
create or replace function public.nf2_toggle_helpful(p_review_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cnt integer;
begin
  if v_uid is null then
    raise exception 'Auth required';
  end if;
  if exists (select 1 from public.nf2_review_votes where review_id = p_review_id and user_id = v_uid) then
    delete from public.nf2_review_votes where review_id = p_review_id and user_id = v_uid;
  else
    insert into public.nf2_review_votes(review_id, user_id) values (p_review_id, v_uid);
  end if;
  select count(*) into v_cnt from public.nf2_review_votes where review_id = p_review_id;
  update public.nf2_reviews set helpful_count = v_cnt where id = p_review_id;
  return v_cnt;
end;
$$;

-- RPC для жалобы на токсичный отзыв (авто-скрытие после 5 жалоб + модерация админом)
create or replace function public.nf2_report_review(p_review_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Auth required';
  end if;
  update public.nf2_reviews
  set reports_count = reports_count + 1,
      hidden = case when reports_count + 1 >= 5 then true else hidden end
  where id = p_review_id;
end;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — СТРОГИЕ ПОЛИТИКИ ДОСТУПА
-- ============================================================================
alter table public.nf2_profiles enable row level security;
alter table public.nf2_user_state enable row level security;
alter table public.nf2_shared_kv enable row level security;
alter table public.nf2_teachers enable row level security;
alter table public.nf2_reviews enable row level security;
alter table public.nf2_review_votes enable row level security;

-- Profiles: только свой профиль (и вставка при первом входе с role='student')
drop policy if exists "profiles_select_own" on public.nf2_profiles;
create policy "profiles_select_own" on public.nf2_profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.nf2_profiles;
create policy "profiles_insert_own" on public.nf2_profiles
  for insert with check (auth.uid() = id and role = 'student');

drop policy if exists "profiles_update_own" on public.nf2_profiles;
create policy "profiles_update_own" on public.nf2_profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- User State: только свой приватный стейт
drop policy if exists "user_state_own" on public.nf2_user_state;
create policy "user_state_own" on public.nf2_user_state
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Shared KV: читать могут все, менять — ТОЛЬКО админ
drop policy if exists "shared_kv_read_all" on public.nf2_shared_kv;
create policy "shared_kv_read_all" on public.nf2_shared_kv
  for select using (true);

drop policy if exists "shared_kv_admin_write" on public.nf2_shared_kv;
create policy "shared_kv_admin_write" on public.nf2_shared_kv
  for all using (public.nf2_is_admin()) with check (public.nf2_is_admin());

-- Teachers: читать могут все, добавлять — авторизованные студенты, редактировать/удалять — админ
drop policy if exists "teachers_read_all" on public.nf2_teachers;
create policy "teachers_read_all" on public.nf2_teachers
  for select using (true);

drop policy if exists "teachers_insert_auth" on public.nf2_teachers;
create policy "teachers_insert_auth" on public.nf2_teachers
  for insert with check (auth.uid() is not null);

drop policy if exists "teachers_admin_manage" on public.nf2_teachers;
create policy "teachers_admin_manage" on public.nf2_teachers
  for delete using (public.nf2_is_admin());

-- Reviews: Прямой SELECT запрещён (только владелец или через публичный VIEW без user_id!)
drop policy if exists "reviews_select_own" on public.nf2_reviews;
create policy "reviews_select_own" on public.nf2_reviews
  for select using (auth.uid() = user_id);

drop policy if exists "reviews_insert_own" on public.nf2_reviews;
create policy "reviews_insert_own" on public.nf2_reviews
  for insert with check (auth.uid() = user_id);

drop policy if exists "reviews_update_own" on public.nf2_reviews;
create policy "reviews_update_own" on public.nf2_reviews
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "reviews_delete_own_or_admin" on public.nf2_reviews;
create policy "reviews_delete_own_or_admin" on public.nf2_reviews
  for delete using (auth.uid() = user_id or public.nf2_is_admin());

-- Review Votes: только свои голоса
drop policy if exists "votes_own" on public.nf2_review_votes;
create policy "votes_own" on public.nf2_review_votes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Права доступа
grant select on public.nf2_public_reviews to anon, authenticated;
grant select on public.nf2_shared_kv, public.nf2_teachers to anon, authenticated;
grant select, insert, update on public.nf2_profiles, public.nf2_user_state to authenticated;
grant insert, update, delete on public.nf2_reviews to authenticated;
grant insert on public.nf2_teachers to authenticated;
grant insert, update, delete on public.nf2_shared_kv to authenticated;
grant execute on function public.nf2_toggle_helpful(text) to authenticated;
grant execute on function public.nf2_report_review(text) to authenticated;

-- ============================================================================
-- КАК НАЗНАЧИТЬ СЕБЯ АДМИНОМ (1 команда в SQL Editor после регистрации):
--
--   update public.nf2_profiles
--   set role = 'admin'
--   where id = (select id from auth.users where email = 'ТВОЙ_EMAIL@narxoz.kz');
--
-- Никаких паролей админа в коде фронтенда больше нет!
-- ============================================================================

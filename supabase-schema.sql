-- Выполни этот скрипт 1 раз в Supabase → SQL Editor,
-- затем вставь SUPABASE_URL и SUPABASE_ANON_KEY в js/config.js.
-- После этого логины, админка, расписание, общие ДЗ, темы и отзывы
-- станут общими для всей группы в реальном времени!

create table if not exists nf_users (
  login text primary key,
  display_name text not null,
  pass_hash text not null,
  role text not null default 'student',
  login_count integer not null default 1,
  last_login_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists nf_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists nf_reviews (
  id text primary key,
  teacher_id text not null,
  rating integer not null check (rating between 1 and 5),
  text text not null,
  author_login text not null,
  created_at timestamptz not null default now()
);

-- Для учебного мини-приложения одной группы включаем простой доступ по anon key
alter table nf_users enable row level security;
alter table nf_kv enable row level security;
alter table nf_reviews enable row level security;

create policy "nf_users_all" on nf_users for all using (true) with check (true);
create policy "nf_kv_all" on nf_kv for all using (true) with check (true);
create policy "nf_reviews_all" on nf_reviews for all using (true) with check (true);

grant select, insert, update, delete on public.nf_users to anon, authenticated;
grant select, insert, update, delete on public.nf_kv to anon, authenticated;
grant select, insert, update, delete on public.nf_reviews to anon, authenticated;

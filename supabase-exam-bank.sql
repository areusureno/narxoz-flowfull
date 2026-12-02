-- ============================================================================
-- Narxoz Flow 2.1 — Миграция: Банк «Что спрашивали» (РК1 / РК2 / Final / Квизы)
-- Выполни 1 раз в Supabase → SQL Editor (не трогает существующие таблицы!).
-- ============================================================================

create table if not exists public.nf2_exam_reports (
  id text primary key,
  subject_id text not null,
  teacher_id text not null default '',
  teacher_name text not null default '',
  user_id uuid references auth.users(id) on delete set null,
  exam_type text not null default 'rk1' check (exam_type in ('rk1', 'rk2', 'final', 'quiz', 'lab')),
  format text not null default 'mixed' check (format in ('test', 'written', 'oral', 'code', 'mixed')),
  semester text not null default 'Осень 2026',
  strictness text not null default 'normal' check (strictness in ('loyal', 'normal', 'strict')),
  difficulty integer not null default 3 check (difficulty between 1 and 5),
  questions text[] not null check (coalesce(array_length(questions, 1), 0) between 1 and 20),
  advice text not null default '' check (char_length(advice) <= 1200),
  author_tag text not null default '' check (char_length(author_tag) <= 60),
  helpful_count integer not null default 0,
  reports_count integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_nf2_exam_reports_subject on public.nf2_exam_reports(subject_id, created_at desc);
create index if not exists idx_nf2_exam_reports_teacher on public.nf2_exam_reports(teacher_id, created_at desc);

-- Безопасный анонимный VIEW (user_id НИКОГДА не отдаётся наружу!)
create or replace view public.nf2_public_exam_reports as
select
  r.id,
  r.subject_id,
  r.teacher_id,
  r.teacher_name,
  r.exam_type,
  r.format,
  r.semester,
  r.strictness,
  r.difficulty,
  r.questions,
  r.advice,
  r.author_tag,
  r.helpful_count,
  r.reports_count,
  r.created_at,
  (auth.uid() is not null and r.user_id = auth.uid()) as is_mine
from public.nf2_exam_reports r
where r.hidden = false;

-- RPC: +1 / -1 «Помогло» (работает и для гостей из Telegram, и для вошедших)
create or replace function public.nf2_vote_exam_report(p_report_id text, p_delta integer default 1)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_step integer := case when p_delta >= 0 then 1 else -1 end;
  v_cnt integer;
begin
  update public.nf2_exam_reports
  set helpful_count = greatest(0, helpful_count + v_step)
  where id = p_report_id and hidden = false
  returning helpful_count into v_cnt;
  return coalesce(v_cnt, 0);
end;
$$;

-- RPC: жалоба на спам / оскорбление (авто-скрытие после 4 жалоб)
create or replace function public.nf2_flag_exam_report(p_report_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.nf2_exam_reports
  set reports_count = reports_count + 1,
      hidden = case when reports_count + 1 >= 4 then true else hidden end
  where id = p_report_id;
end;
$$;

-- RLS политики:
-- Читать напрямую таблицу запрещено (только публичный VIEW без user_id).
-- Писать отчёты могут и гости Telegram, и авторизованные (без возможности подделать чужой user_id).
-- Удалять может только автор или админ.
alter table public.nf2_exam_reports enable row level security;

drop policy if exists "exam_reports_select_own" on public.nf2_exam_reports;
create policy "exam_reports_select_own" on public.nf2_exam_reports
  for select using (auth.uid() is not null and auth.uid() = user_id);

drop policy if exists "exam_reports_insert_any" on public.nf2_exam_reports;
create policy "exam_reports_insert_any" on public.nf2_exam_reports
  for insert with check (
    (auth.uid() is null and user_id is null)
    or (auth.uid() is not null and (user_id is null or user_id = auth.uid()))
  );

drop policy if exists "exam_reports_delete_own_or_admin" on public.nf2_exam_reports;
create policy "exam_reports_delete_own_or_admin" on public.nf2_exam_reports
  for delete using (
    (auth.uid() is not null and auth.uid() = user_id)
    or public.nf2_is_admin()
  );

grant select on public.nf2_public_exam_reports to anon, authenticated;
grant insert on public.nf2_exam_reports to anon, authenticated;
grant delete on public.nf2_exam_reports to authenticated;
grant execute on function public.nf2_vote_exam_report(text, integer) to anon, authenticated;
grant execute on function public.nf2_flag_exam_report(text) to anon, authenticated;

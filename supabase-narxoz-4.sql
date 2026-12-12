-- Narxoz Flow 4.0: Регистрация (потоки DU), Swap Board, Чаты потоков
create table if not exists public.nf4_reg_sections (
  code text primary key,
  course_code text not null,
  name text not null,
  hours integer not null default 45,
  teacher text not null default '',
  lang text not null default 'Казахский',
  level text not null default '',
  slots jsonb not null default '[]'::jsonb,
  seats text not null default '',
  status text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.nf4_reg_sections enable row level security;

create policy "reg_sections_read_all" on public.nf4_reg_sections
  for select to anon, authenticated using (true);

create policy "reg_sections_write_auth" on public.nf4_reg_sections
  for all to authenticated using (true) with check (true);

create table if not exists public.nf4_swap_posts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default 'Студент N.',
  have_code text not null,
  want_code text not null,
  tag text not null default 'Обмен',
  contact text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.nf4_swap_posts enable row level security;

create policy "swap_read_all" on public.nf4_swap_posts
  for select to anon, authenticated using (true);

create policy "swap_insert_own" on public.nf4_swap_posts
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "swap_delete_own" on public.nf4_swap_posts
  for delete to authenticated using ((select auth.uid()) = user_id);

create table if not exists public.nf4_stream_messages (
  id text primary key,
  room_code text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default 'Студент N.',
  text text not null check (char_length(trim(text)) >= 1 and char_length(text) <= 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_nf4_stream_msgs_room on public.nf4_stream_messages (room_code, created_at desc);

alter table public.nf4_stream_messages enable row level security;

create policy "stream_msgs_read_all" on public.nf4_stream_messages
  for select to anon, authenticated using (true);

create policy "stream_msgs_insert_own" on public.nf4_stream_messages
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "stream_msgs_delete_own" on public.nf4_stream_messages
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select on public.nf4_reg_sections, public.nf4_swap_posts, public.nf4_stream_messages to anon, authenticated;
grant insert, update, delete on public.nf4_reg_sections, public.nf4_swap_posts, public.nf4_stream_messages to authenticated;

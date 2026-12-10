-- ============================================================================
-- Narxoz Flow 3.0 (Эпизод 2) — Миграция: Хранилище интеграций Canvas & DU
-- Выполни 1 раз в Supabase → SQL Editor (не трогает существующие таблицы!).
-- ============================================================================

create table if not exists public.nf2_integrations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  canvas_base_url text not null default 'https://canvas.narxoz.kz',
  canvas_token text not null default '',
  canvas_ics_url text not null default '',
  canvas_user_name text not null default '',
  canvas_last_sync timestamptz,
  canvas_last_error text not null default '',
  canvas_summary jsonb not null default '{}'::jsonb,
  du_last_sync timestamptz,
  du_summary jsonb not null default '{}'::jsonb,
  telegram_chat_id text not null default '',
  updated_at timestamptz not null default now()
);

-- Строгий RLS: доступ к своим токенам и метаданным имеет ТОЛЬКО сам владелец (auth.uid())
-- или серверный service_role внутри Edge Functions. Публичного доступа нет.
alter table public.nf2_integrations enable row level security;

drop policy if exists "integrations_own_all" on public.nf2_integrations;
create policy "integrations_own_all" on public.nf2_integrations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Безопасный статус-вью БЕЗ выдачи сырого canvas_token на клиент (если понадобится читать напрямую)
create or replace view public.nf2_my_integration_status as
select
  i.user_id,
  i.canvas_base_url,
  (char_length(trim(i.canvas_token)) > 10) as has_canvas_token,
  (char_length(trim(i.canvas_ics_url)) > 10) as has_canvas_ics,
  i.canvas_user_name,
  i.canvas_last_sync,
  i.canvas_last_error,
  i.canvas_summary,
  i.du_last_sync,
  i.du_summary,
  (char_length(trim(i.telegram_chat_id)) > 0) as has_telegram,
  i.updated_at
from public.nf2_integrations i
where i.user_id = auth.uid();

revoke all on public.nf2_integrations from anon;
grant select, insert, update, delete on public.nf2_integrations to authenticated;
grant select on public.nf2_my_integration_status to authenticated;

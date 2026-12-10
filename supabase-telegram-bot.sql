-- ============================================================================
-- Narxoz Flow 3.0 (Эпизод 6) — Миграция: Привязка Telegram-бота
-- Выполни 1 раз в Supabase → SQL Editor после supabase-canvas-sync.sql.
-- ============================================================================

alter table public.nf2_integrations
  add column if not exists telegram_link_code text not null default '',
  add column if not exists telegram_link_expires timestamptz;

create index if not exists idx_nf2_integrations_tg_chat
  on public.nf2_integrations (telegram_chat_id)
  where telegram_chat_id <> '';

create index if not exists idx_nf2_integrations_tg_code
  on public.nf2_integrations (telegram_link_code)
  where telegram_link_code <> '';

-- Безопасный RPC для генерации одноразового 6-значного кода привязки (на 10 минут)
create or replace function public.nf2_create_tg_link_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_uid is null then
    raise exception 'Auth required';
  end if;
  v_code := 'NF-' || upper(substr(md5(v_uid::text || clock_timestamp()::text || random()::text), 1, 6));
  insert into public.nf2_integrations (user_id, telegram_link_code, telegram_link_expires, updated_at)
  values (v_uid, v_code, now() + interval '10 minutes', now())
  on conflict (user_id) do update
    set telegram_link_code = excluded.telegram_link_code,
        telegram_link_expires = excluded.telegram_link_expires,
        updated_at = now();
  return v_code;
end;
$$;

grant execute on function public.nf2_create_tg_link_code() to authenticated;

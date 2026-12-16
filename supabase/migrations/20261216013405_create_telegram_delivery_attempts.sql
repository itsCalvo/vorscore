create table if not exists public.telegram_delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  publisher text not null,
  slot text not null,
  destination_chat_id text not null,
  destination_label text not null,
  status text not null check (status in ('sent','failed','skipped')),
  message_id bigint,
  error_code integer,
  error_description text,
  response_summary jsonb not null default '{}'::jsonb,
  message_preview text,
  correlation_key text,
  attempt_number integer not null default 1 check (attempt_number > 0),
  duration_ms integer
);

create index if not exists telegram_delivery_attempts_created_idx
  on public.telegram_delivery_attempts (created_at desc);
create index if not exists telegram_delivery_attempts_status_created_idx
  on public.telegram_delivery_attempts (status, created_at desc);
create index if not exists telegram_delivery_attempts_slot_created_idx
  on public.telegram_delivery_attempts (publisher, slot, created_at desc);

alter table public.telegram_delivery_attempts enable row level security;
revoke all on public.telegram_delivery_attempts from anon, authenticated;
grant select on public.telegram_delivery_attempts to authenticated;

drop policy if exists "Vorscore admin can read Telegram delivery attempts" on public.telegram_delivery_attempts;
create policy "Vorscore admin can read Telegram delivery attempts"
  on public.telegram_delivery_attempts
  for select
  to authenticated
  using ((select auth.uid()) = '0b3f0f59-4dea-42f0-bb64-13cab128f52d'::uuid);

comment on table public.telegram_delivery_attempts is
  'Per-message Telegram send attempts for public and VIP publishers; service-role writes only, admin read-only.';

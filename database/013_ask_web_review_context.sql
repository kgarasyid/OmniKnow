-- Private reporting context for the authenticated ASK dashboard.
-- Source rows are imported from reviewed local SIAD snapshots and confirmation history.
create table if not exists public.ask_siad_status_snapshots (
  snapshot_month text primary key check (snapshot_month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  snapshot_date date not null,
  source_file text not null,
  statuses jsonb not null check (jsonb_typeof(statuses) = 'object'),
  synced_at timestamptz not null default now()
);
alter table public.ask_siad_status_snapshots enable row level security;
revoke all on public.ask_siad_status_snapshots from public, anon, authenticated;
grant select, insert, update on public.ask_siad_status_snapshots to service_role;

create table if not exists public.ask_audit_confirmation_history (
  id text primary key,
  event_type text not null check (event_type in ('job','location','mapping')),
  nik text not null,
  case_month text not null check (case_month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  confirmed_at timestamptz not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  synced_at timestamptz not null default now()
);
create index if not exists ask_audit_confirmation_history_month_idx
  on public.ask_audit_confirmation_history (case_month, event_type);
alter table public.ask_audit_confirmation_history enable row level security;
revoke all on public.ask_audit_confirmation_history from public, anon, authenticated;
grant select, insert, update on public.ask_audit_confirmation_history to service_role;

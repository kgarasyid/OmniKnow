-- Add status_pengulangan to existing bad_tickets tables and create bad_tickets_mobile
begin;

alter table if exists public.bad_tickets_grapari
  add column if not exists "status_pengulangan" text;

alter table if exists public.bad_tickets_non_grapari
  add column if not exists "status_pengulangan" text;

create table if not exists public.bad_tickets_mobile (
    id text not null default gen_random_uuid()::text primary key,
    "case_id" text,
    "case_type_3" text,
    "status" text,
    "tgl_tiket" text,
    "created_date" text,
    "tgl_dispatch" text,
    "due_date" text,
    "bad_ticket" text,
    "creator" text,
    "unit_name" text,
    "unit_type" text,
    "regional" text,
    "ctp" text,
    "bulan" text,
    "site" text,
    "area" text,
    "status_pengulangan" text
);

create index if not exists "bad_tickets_mobile_case_id_idx" on public.bad_tickets_mobile ("case_id");
create index if not exists "bad_tickets_mobile_creator_idx" on public.bad_tickets_mobile ("creator");
create index if not exists "bad_tickets_mobile_area_idx" on public.bad_tickets_mobile ("area");
create index if not exists "bad_tickets_mobile_ctp_idx" on public.bad_tickets_mobile ("ctp");

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
end $$;

alter table public.bad_tickets_mobile enable row level security;
grant select on public.bad_tickets_mobile to anon, authenticated;
grant all privileges on table public.bad_tickets_mobile to service_role;

create or replace function public.cms_uploaded_months(p_table text)
returns table(bulan text, jumlah bigint)
language plpgsql
security definer
as $$
begin
  if p_table = 'ask_employees' then
    return query select to_char(periode_date, 'YYYY-MM'), count(*)::bigint from public.ask_employees group by 1 order by 1 desc;
  elsif p_table = 'training_online' then
    return query select to_char(tanggal, 'YYYY-MM'), count(*)::bigint from public.training_online group by 1 order by 1 desc;
  elsif p_table = 'training_offline' then
    return query select to_char(tanggal, 'YYYY-MM'), count(*)::bigint from public.training_offline group by 1 order by 1 desc;
  elsif p_table = 'bad_tickets_grapari' then
    return query select coalesce(periode_input, '(kosong)'), count(*)::bigint from public.bad_tickets_grapari group by 1 order by 1;
  elsif p_table = 'bad_tickets_non_grapari' then
    return query select coalesce(periode_input, '(kosong)'), count(*)::bigint from public.bad_tickets_non_grapari group by 1 order by 1;
  elsif p_table = 'bad_tickets_mobile' then
    return query select coalesce(left(bulan, 7), '(kosong)'), count(*)::bigint from public.bad_tickets_mobile group by 1 order by 1 desc;
  end if;
end;
$$;
grant execute on function public.cms_uploaded_months(text) to service_role;

commit;

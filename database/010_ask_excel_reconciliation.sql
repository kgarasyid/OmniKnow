-- Reconcile confirmed local ASK columns by stable database row ID.
-- Each call backs up the old row and applies its patch in one transaction.
create schema if not exists omniknow_private;
revoke all on schema omniknow_private from public, anon, authenticated;

create table if not exists omniknow_private.ask_employee_reconciliation_backup (
  batch_id text not null,
  id text not null,
  saved_at timestamptz not null default now(),
  old_row jsonb not null,
  primary key (batch_id, id)
);
revoke all on omniknow_private.ask_employee_reconciliation_backup from public, anon, authenticated;

create or replace function omniknow_private.apply_ask_excel_reconciliation(
  p_batch_id text, p_updates jsonb
) returns integer
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  item jsonb;
  old_row public.ask_employees%rowtype;
  field_name text;
  old_value jsonb;
  applied integer := 0;
begin
  if length(trim(coalesce(p_batch_id, ''))) < 8 or jsonb_typeof(p_updates) <> 'array'
    or jsonb_array_length(p_updates) = 0 then
    raise exception 'Invalid reconciliation batch';
  end if;
  for item in select value from jsonb_array_elements(p_updates) loop
    if jsonb_typeof(item->'old') <> 'object' or jsonb_typeof(item->'new') <> 'object'
      or item->'old' = '{}'::jsonb or item->'new' = '{}'::jsonb then
      raise exception 'Missing before/after values';
    end if;
    if exists (
      select 1 from jsonb_object_keys(item->'new') as key(name)
      where name not in ('kpi_included', 'job', 'ctp', 'unit_id', 'unit_name',
                         'business_model', 'area', 'regional', 'mitra_pengelola',
                         'kuadran_ask', 'validasi_kpi', 'catatan_validasi')
    ) then
      raise exception 'Unsupported ASK field';
    end if;
    select * into old_row from public.ask_employees
      where id = item->>'id' for update;
    if not found or old_row.nik_siad is distinct from item->>'nik'
      or to_char(old_row.periode_date, 'YYYY-MM') is distinct from item->>'month' then
      raise exception 'ASK row identity changed';
    end if;
    for field_name, old_value in select key, value from jsonb_each(item->'old') loop
      if (to_jsonb(old_row)->field_name) is distinct from old_value then
        raise exception 'ASK row changed since audit';
      end if;
    end loop;
    insert into omniknow_private.ask_employee_reconciliation_backup(batch_id, id, old_row)
      values (p_batch_id, old_row.id, to_jsonb(old_row));
    update public.ask_employees set
      kpi_included = case when (item->'new') ? 'kpi_included'
        then (item->'new'->>'kpi_included')::boolean else old_row.kpi_included end,
      job = case when (item->'new') ? 'job' then nullif(item->'new'->>'job','') else old_row.job end,
      ctp = case when (item->'new') ? 'ctp' then nullif(item->'new'->>'ctp','') else old_row.ctp end,
      unit_id = case when (item->'new') ? 'unit_id' then nullif(item->'new'->>'unit_id','')::bigint else old_row.unit_id end,
      unit_name = case when (item->'new') ? 'unit_name' then nullif(item->'new'->>'unit_name','') else old_row.unit_name end,
      business_model = case when (item->'new') ? 'business_model' then nullif(item->'new'->>'business_model','') else old_row.business_model end,
      area = case when (item->'new') ? 'area' then nullif(item->'new'->>'area','') else old_row.area end,
      regional = case when (item->'new') ? 'regional' then nullif(item->'new'->>'regional','') else old_row.regional end,
      mitra_pengelola = case when (item->'new') ? 'mitra_pengelola' then nullif(item->'new'->>'mitra_pengelola','') else old_row.mitra_pengelola end,
      kuadran_ask = case when (item->'new') ? 'kuadran_ask' then nullif(item->'new'->>'kuadran_ask','') else old_row.kuadran_ask end,
      validasi_kpi = case when (item->'new') ? 'validasi_kpi' then nullif(item->'new'->>'validasi_kpi','') else old_row.validasi_kpi end,
      catatan_validasi = case when (item->'new') ? 'catatan_validasi' then nullif(item->'new'->>'catatan_validasi','') else old_row.catatan_validasi end
    where id = old_row.id;
    applied := applied + 1;
  end loop;
  return applied;
end $$;
revoke all on function omniknow_private.apply_ask_excel_reconciliation(text, jsonb)
  from public, anon, authenticated;

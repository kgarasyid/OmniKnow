"""Print the atomic SQL that replaces Jan-Nov ASK rows from the private stage."""

from pathlib import Path
import runpy
import sys


sys.path.insert(0, str(Path(__file__).resolve().parent))
source = runpy.run_path(str(Path(__file__).with_name("prepare-ask-final-supabase.py")))
fields = list(source["HEADERS"].values())
numeric = source["NUMERIC"]


def expression(field):
    value = f"s.payload->>'{field}'"
    if field == "periode_date":
        return f"({value})::date"
    if field == "unit_id":
        return f"({value})::bigint"
    if field in numeric:
        return f"({value})::numeric"
    if field == "kpi_included":
        return f"({value})::boolean"
    return value


columns = ", ".join(["id", *fields])
values = ",\n    ".join([
    "case when s.key_count = 1 then coalesce(o.id, gen_random_uuid()::text) "
    "else gen_random_uuid()::text end",
    *(expression(field) for field in fields),
])
sql = f"""
do $ask_final_replace$
declare
  actual_rows bigint;
  actual_kpi bigint;
begin
  if (select count(*) from ask_final_sync_20261218.stage) <> 58166 then
    raise exception 'Stage row count changed';
  end if;
  if (select count(*) filter (where (payload->>'kpi_included')::boolean)
      from ask_final_sync_20261218.stage) <> 53258 then
    raise exception 'Stage KPI count changed';
  end if;
  if exists (select 1 from public.ask_employees
             where periode_date < date '2026-01-01'
                or periode_date >= date '2026-12-01'
                or periode_date is null) then
    raise exception 'Unexpected ASK period outside Jan-Nov';
  end if;

  delete from public.ask_employees;

  with staged as (
    select payload,
      count(*) over (partition by payload->>'periode_date', payload->>'nik_siad') as key_count
    from ask_final_sync_20261218.stage
  ), old_unique as (
    select periode_date, nik_siad, min(id) as id
    from ask_final_sync_20261218.backup_ask
    group by periode_date, nik_siad
    having count(*) = 1
  )
  insert into public.ask_employees ({columns})
  select
    {values}
  from staged s
  left join old_unique o
    on o.periode_date = (s.payload->>'periode_date')::date
   and o.nik_siad = s.payload->>'nik_siad';

  select count(*), count(*) filter (where kpi_included)
    into actual_rows, actual_kpi from public.ask_employees;
  if actual_rows <> 58166 or actual_kpi <> 53258 then
    raise exception 'Final count mismatch: rows %, KPI %', actual_rows, actual_kpi;
  end if;
end
$ask_final_replace$;
"""

if __name__ == "__main__":
    print(sql)

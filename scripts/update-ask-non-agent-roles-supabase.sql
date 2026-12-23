-- Run only against the verified ASK Supabase project. This transaction aborts if
-- the live role counts do not match the reviewed January-November source.
begin;

create table if not exists ask_final_sync_20261218.ask_non_agent_roles_backup_20261222 as
select id, periode_date, job_name, job, kpi_included, validasi_kpi, catatan_validasi
from public.ask_employees where false;

do $role_cleaning$
declare
  matched_count integer;
  included_count integer;
  backup_count integer;
begin
  select count(*), count(*) filter (where kpi_included)
    into matched_count, included_count
  from public.ask_employees
  where periode_date >= date '2026-01-01' and periode_date < date '2026-12-01'
    and ((job_name in ('SPV_CHO', 'SPV_QA') and job = 'SPV')
      or (job_name in ('TL_CHO', 'TL_QA', 'TL_DESK') and job = 'TL'));
  if matched_count <> 394 or included_count <> 382 then
    raise exception 'ASK role source mismatch: rows %, included %', matched_count, included_count;
  end if;
  select count(*) into backup_count from ask_final_sync_20261218.ask_non_agent_roles_backup_20261222;
  if backup_count <> 0 then
    raise exception 'ASK role backup table already contains rows';
  end if;

  insert into ask_final_sync_20261218.ask_non_agent_roles_backup_20261222
    (id, periode_date, job_name, job, kpi_included, validasi_kpi, catatan_validasi)
  select id, periode_date, job_name, job, kpi_included, validasi_kpi, catatan_validasi
  from public.ask_employees
  where periode_date >= date '2026-01-01' and periode_date < date '2026-12-01'
    and ((job_name in ('SPV_CHO', 'SPV_QA') and job = 'SPV')
      or (job_name in ('TL_CHO', 'TL_QA', 'TL_DESK') and job = 'TL'));

  update public.ask_employees
  set job = case when job_name in ('SPV_CHO', 'SPV_QA') then 'SPV Non Agent'
                 when job_name in ('TL_CHO', 'TL_QA') then 'TL Non Agent'
                 else 'Non Agent' end,
      kpi_included = false,
      validasi_kpi = 'Tidak Masuk KPI',
      catatan_validasi = concat_ws(' | ', nullif(catatan_validasi, ''),
        'Klasifikasi JOB ' || job_name || ' menjadi Non Agent; tidak masuk KPI')
  where id in (select id from ask_final_sync_20261218.ask_non_agent_roles_backup_20261222);

  if (select count(*) from public.ask_employees a
      join ask_final_sync_20261218.ask_non_agent_roles_backup_20261222 b using (id)
      where a.kpi_included = false
        and a.job = case when b.job_name in ('SPV_CHO', 'SPV_QA') then 'SPV Non Agent'
                         when b.job_name in ('TL_CHO', 'TL_QA') then 'TL Non Agent'
                         else 'Non Agent' end) <> 394 then
    raise exception 'ASK role update verification failed';
  end if;
end
$role_cleaning$;

commit;

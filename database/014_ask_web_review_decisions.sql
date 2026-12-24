-- Server-only review cases and atomic JOB/unit confirmations for authenticated web users.
create table if not exists public.ask_review_cases (
  id text primary key,
  event_type text not null check (event_type in ('job','location')),
  nik text not null,
  case_month text not null check (case_month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  next_month text not null check (next_month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  status text not null default 'pending' check (status in ('pending','review','confirmed')),
  target jsonb,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  confirmed_at timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists ask_review_cases_status_idx on public.ask_review_cases (status,case_month,event_type);
alter table public.ask_review_cases enable row level security;
revoke all on public.ask_review_cases from public, anon, authenticated;
grant select, insert, update on public.ask_review_cases to service_role;

create table if not exists public.ask_review_decision_changes (
  history_id text not null,
  nik text not null,
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  before_fields jsonb not null,
  after_fields jsonb not null,
  changed_at timestamptz not null default now(),
  primary key (history_id,nik,month)
);
alter table public.ask_review_decision_changes enable row level security;
revoke all on public.ask_review_decision_changes from public, anon, authenticated;
grant select, insert on public.ask_review_decision_changes to service_role;

create or replace function public.confirm_ask_review_case(
  p_id text, p_decision text, p_month text, p_reason text, p_confirmed_by text, p_actor_user_id text
) returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  case_row public.ask_review_cases%rowtype;
  item public.ask_employees%rowtype;
  month text;
  history_id text := 'web-' || gen_random_uuid()::text;
  v_confirmed_at timestamptz := now();
  included boolean;
  quadrant text;
  job_target text;
  note text;
  before_fields jsonb;
  after_fields jsonb;
  scores jsonb;
  history_payload jsonb;
  affected integer := 0;
begin
  if p_id is null or length(p_id) > 250 or p_decision is null
    or length(trim(coalesce(p_reason,''))) not between 3 and 500
    or length(trim(coalesce(p_confirmed_by,''))) not between 2 and 100
    or p_actor_user_id is null or length(p_actor_user_id) > 80 then
    raise exception 'Invalid ASK review decision';
  end if;
  select * into case_row from public.ask_review_cases where id=p_id for update;
  if not found or case_row.status <> 'pending' then
    raise exception 'ASK review case changed; reload the dashboard';
  end if;
  if (case_row.event_type='job' and p_decision not in ('include','exclude','keep'))
    or (case_row.event_type='location' and p_decision not in ('move','no_move')) then
    raise exception 'Decision is not valid for this ASK case';
  end if;
  month := case when p_decision in ('keep','no_move') then case_row.case_month else p_month end;
  if month !~ '^2026-(0[1-9]|1[0-2])$' or month > '2026-11' or month >= case_row.next_month then
    raise exception 'Choose an ASK month before the next SIAD transition';
  end if;
  if p_decision='keep' and month<>case_row.case_month then raise exception 'Keep decision must use the case month'; end if;
  if p_decision in ('include','exclude','move') then
    select count(*) into affected from public.ask_employees
      where nik_siad=case_row.nik and to_char(periode_date,'YYYY-MM')>=month
        and to_char(periode_date,'YYYY-MM')<case_row.next_month;
    if affected=0 then raise exception 'No ASK rows are affected by this month'; end if;
    affected := 0;
  end if;
  if case_row.event_type='job' and p_decision in ('include','exclude') then
    job_target := nullif(case_row.payload->>'currentJob','');
    if job_target is null or job_target='Belum terpetakan' then raise exception 'SIAD JOB target is unavailable'; end if;
  end if;
  if p_decision='move' and (case_row.target is null or nullif(case_row.target->>'ctp','') is null
    or nullif(case_row.target->>'unit_name','') is null or nullif(case_row.target->>'unit_id','') is null) then
    raise exception 'SIAD unit target is incomplete';
  end if;

  if p_decision in ('include','exclude','move') then
    for item in select * from public.ask_employees
      where nik_siad=case_row.nik and to_char(periode_date,'YYYY-MM')>=month
        and to_char(periode_date,'YYYY-MM')<case_row.next_month
      order by periode_date for update loop
      if (select count(*) from public.ask_employees where nik_siad=case_row.nik and periode_date=item.periode_date)<>1 then
        raise exception 'ASK NIK is not unique for %',item.periode_date;
      end if;
      if case_row.event_type='job' then
        if exists (select 1 from public.ask_monthly_confirmations d
          where d.nik=case_row.nik and d.month=to_char(item.periode_date,'YYYY-MM')) then
          raise exception 'Monthly KPI decision exists for %; review that decision first',item.periode_date;
        end if;
        included := p_decision='include' and not (coalesce(item.employee_status_siad,'')='0' and item.skor_akhir=0)
          and item.attitude between 0 and 100 and item.skill between 0 and 100
          and item.knowledge between 0 and 100 and item.skor_akhir between 0 and 100;
        quadrant := case
          when not included or lower(job_target) in ('non agent','spv non agent','tl non agent','cs sar') then 'Non Kuadran'
          when item.attitude>=80 and item.skill>=80 and item.knowledge>=80 then 'HAHAKO (HA)'
          when item.attitude>=80 and item.skill>=80 then 'HALOKO (HA)'
          when item.attitude>=80 and item.knowledge>=80 then 'LOHAKO (HA)'
          when item.attitude>=80 then 'LOLOKO (HA)'
          when item.skill>=80 and item.knowledge>=80 then 'HAHAKO (LA)'
          when item.skill>=80 then 'HALOKO (LA)'
          when item.knowledge>=80 then 'LOHAKO (LA)'
          else 'LOLOKO (LA)' end;
        note := 'Konfirmasi perpindahan: ' || job_target || ' mulai ASK ' || month || '; '
          || case when included then 'Masuk KPI'
               when p_decision='exclude' then 'Tidak masuk KPI'
               when coalesce(item.employee_status_siad,'')='0' and item.skor_akhir=0
                 then 'Tidak masuk KPI karena status employee 0 dan skor akhir 0'
               else 'Tidak masuk KPI karena skor ASK belum lengkap' end || '; '
          || trim(p_confirmed_by) || '; ' || trim(p_reason);
        before_fields := jsonb_build_object('job',item.job,'kpi_included',item.kpi_included,
          'kuadran_ask',item.kuadran_ask,'validasi_kpi',item.validasi_kpi,
          'catatan_validasi',item.catatan_validasi,'cek_job',item.cek_job);
        update public.ask_employees as a set job=job_target,kpi_included=included,kuadran_ask=quadrant,
          validasi_kpi=case when included then 'Masuk KPI' else 'Tidak Masuk KPI' end,
          catatan_validasi=concat_ws(' | ',nullif(case
            when item.catatan_validasi like 'Konfirmasi perpindahan:%' then ''
            else split_part(coalesce(item.catatan_validasi,''),' | Konfirmasi perpindahan:',1)
            end,''),note),
          cek_job=case
            when upper(coalesce(item.job_siad,'')) in ('TIDAK TERPETAKAN','TIDAK DITEMUKAN') then 'Perlu review'
            when lower(trim(coalesce(item.job_siad,'')))=lower(trim(job_target))
              or (job_target='TL Non Agent' and item.job_siad='TL')
              or (job_target='SPV Non Agent' and item.job_siad='SPV') then 'Cocok'
            else 'Tidak cocok' end
          where a.id=item.id returning jsonb_build_object('job',a.job,'kpi_included',a.kpi_included,
            'kuadran_ask',a.kuadran_ask,'validasi_kpi',a.validasi_kpi,
            'catatan_validasi',a.catatan_validasi,'cek_job',a.cek_job) into after_fields;
      else
        before_fields := jsonb_build_object('ctp',item.ctp,'unit_id',item.unit_id,'unit_name',item.unit_name,
          'area',item.area,'regional',item.regional,'business_model',item.business_model,
          'mitra_pengelola',item.mitra_pengelola);
        update public.ask_employees as a set ctp=case_row.target->>'ctp',
          unit_id=nullif(case_row.target->>'unit_id','')::bigint,
          unit_name=case_row.target->>'unit_name',area=case_row.target->>'area',
          regional=case_row.target->>'regional',business_model=case_row.target->>'business_model',
          mitra_pengelola=case_row.target->>'mitra_pengelola'
          where a.id=item.id returning jsonb_build_object('ctp',a.ctp,'unit_id',a.unit_id,
            'unit_name',a.unit_name,'area',a.area,'regional',a.regional,
            'business_model',a.business_model,'mitra_pengelola',a.mitra_pengelola) into after_fields;
      end if;
      insert into public.ask_review_decision_changes (history_id,nik,month,before_fields,after_fields)
        values (history_id,case_row.nik,to_char(item.periode_date,'YYYY-MM'),before_fields,after_fields);
      affected := affected+1;
    end loop;
  end if;

  select coalesce(jsonb_object_agg(to_char(periode_date,'YYYY-MM'),skor_akhir),'{}'::jsonb)
    into scores from public.ask_employees where nik_siad=case_row.nik;
  history_payload := case_row.payload || jsonb_build_object('type',case_row.event_type,
    'scores',scores,'confirmation',jsonb_build_object('nik',case_row.nik,'month',month,
      'decision',p_decision,'reason',trim(p_reason),'note',trim(p_reason),
      'confirmedBy',trim(p_confirmed_by),'confirmedAt',v_confirmed_at,
      'actorUserId',p_actor_user_id,
      'eventId',case_row.id,'targetJob',job_target));
  update public.ask_review_cases set status='confirmed',
    payload=history_payload,confirmed_at=v_confirmed_at where id=case_row.id;
  insert into public.ask_audit_confirmation_history
    (id,event_type,nik,case_month,confirmed_at,payload)
    values (history_id,case_row.event_type,case_row.nik,case_row.case_month,v_confirmed_at,history_payload);
  return jsonb_build_object('saved',true,'changed',affected,'historyId',history_id);
end $$;
revoke all on function public.confirm_ask_review_case(text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.confirm_ask_review_case(text,text,text,text,text,text) to service_role;

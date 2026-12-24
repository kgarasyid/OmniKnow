-- Server-only monthly ASK decisions. A single RPC updates the decision and KPI row atomically.
create table if not exists public.ask_monthly_confirmations (
  nik text not null,
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  from_month text not null,
  to_month text not null,
  decision text not null check (decision in ('verified','excluded','include_review','exclude_review')),
  reason text not null,
  confirmed_by text not null,
  confirmed_at timestamptz not null,
  actor_user_id text,
  history jsonb not null default '[]'::jsonb,
  primary key (nik, month)
);
alter table public.ask_monthly_confirmations enable row level security;
revoke all on public.ask_monthly_confirmations from public, anon, authenticated;
grant select, insert, update on public.ask_monthly_confirmations to service_role;

create or replace function public.confirm_ask_monthly_decision(
  p_nik text, p_from_month text, p_to_month text, p_decision text,
  p_reason text, p_confirmed_by text, p_actor_user_id text
) returns integer
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  item public.ask_employees%rowtype;
  current_month text;
  end_month text;
  note text;
  label text;
  quadrant text;
  included boolean;
  changed integer := 0;
begin
  if p_nik is null or length(trim(p_nik)) = 0 or length(p_nik) > 40
    or p_from_month !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'
    or p_to_month !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'
    or p_from_month > p_to_month
    or p_decision not in ('verified','excluded','include_review','exclude_review')
    or length(trim(coalesce(p_reason,''))) not between 3 and 500
    or length(trim(coalesce(p_confirmed_by,''))) not between 2 and 100
    or p_actor_user_id is null or length(p_actor_user_id) > 80 then
    raise exception 'Invalid monthly ASK decision';
  end if;
  if (to_date(p_to_month || '-01','YYYY-MM-DD') - to_date(p_from_month || '-01','YYYY-MM-DD')) > 366 then
    raise exception 'Monthly ASK range is too long';
  end if;
  included := p_decision in ('verified','include_review');
  label := case p_decision
    when 'verified' then 'Masuk KPI — sudah diverifikasi'
    when 'excluded' then 'Tidak masuk KPI — sudah terkonfirmasi'
    when 'include_review' then 'Masuk KPI — perlu review nilai ASK'
    else 'Tidak masuk KPI — perlu review nilai ASK' end;
  current_month := p_from_month;
  while current_month <= p_to_month loop
    select * into item from public.ask_employees
      where nik_siad = p_nik and to_char(periode_date,'YYYY-MM') = current_month
      for update;
    if not found then raise exception 'ASK row missing for %', current_month; end if;
    if (select count(*) from public.ask_employees where nik_siad=p_nik and to_char(periode_date,'YYYY-MM')=current_month) <> 1 then
      raise exception 'ASK row is not unique for %', current_month;
    end if;
    if included and (item.skor_akhir is null or item.attitude is null or item.skill is null or item.knowledge is null
      or item.skor_akhir < 0 or item.skor_akhir > 100 or item.attitude < 0 or item.attitude > 100
      or item.skill < 0 or item.skill > 100 or item.knowledge < 0 or item.knowledge > 100) then
      raise exception 'ASK score is incomplete for %', current_month;
    end if;
    quadrant := case
      when not included then 'Non Kuadran'
      when item.attitude >= 80 and item.skill >= 80 and item.knowledge >= 80 then 'HAHAKO (HA)'
      when item.attitude >= 80 and item.skill >= 80 then 'HALOKO (HA)'
      when item.attitude >= 80 and item.knowledge >= 80 then 'LOHAKO (HA)'
      when item.attitude >= 80 then 'LOLOKO (HA)'
      when item.skill >= 80 and item.knowledge >= 80 then 'HAHAKO (LA)'
      when item.skill >= 80 then 'HALOKO (LA)'
      when item.knowledge >= 80 then 'LOHAKO (LA)'
      else 'LOLOKO (LA)' end;
    note := label || '; bulan ' || current_month || '; ' || trim(p_reason) || '; pemeriksa ' || trim(p_confirmed_by);
    update public.ask_employees set
      kpi_included = included,
      kuadran_ask = quadrant,
      validasi_kpi = case when included then 'Masuk KPI' else 'Tidak Masuk KPI' end,
      catatan_validasi = case when position(note in coalesce(item.catatan_validasi,'')) > 0 then item.catatan_validasi
        else concat_ws(' | ', nullif(item.catatan_validasi,''), note) end
    where id = item.id;
    insert into public.ask_monthly_confirmations
      (nik,month,from_month,to_month,decision,reason,confirmed_by,confirmed_at,actor_user_id)
    values (p_nik,current_month,p_from_month,p_to_month,p_decision,trim(p_reason),trim(p_confirmed_by),now(),p_actor_user_id)
    on conflict (nik,month) do update set
      history = ask_monthly_confirmations.history || jsonb_build_array(jsonb_build_object(
        'decision',ask_monthly_confirmations.decision,'reason',ask_monthly_confirmations.reason,
        'confirmedBy',ask_monthly_confirmations.confirmed_by,'confirmedAt',ask_monthly_confirmations.confirmed_at,
        'actorUserId',ask_monthly_confirmations.actor_user_id)),
      from_month=excluded.from_month,to_month=excluded.to_month,decision=excluded.decision,
      reason=excluded.reason,confirmed_by=excluded.confirmed_by,
      confirmed_at=excluded.confirmed_at,actor_user_id=excluded.actor_user_id;
    changed := changed + 1;
    end_month := to_char((to_date(current_month || '-01','YYYY-MM-DD') + interval '1 month')::date,'YYYY-MM');
    current_month := end_month;
  end loop;
  return changed;
end $$;
revoke all on function public.confirm_ask_monthly_decision(text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.confirm_ask_monthly_decision(text,text,text,text,text,text,text) to service_role;

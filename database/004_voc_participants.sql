-- VOC Participants responses from Google Sheets (Offline GraPARI, Offline CC, and future Online/Offline feeds)
begin;

create table if not exists public.voc_participant_responses (
    id bigint generated always as identity primary key,
    source_key text not null check (btrim(source_key) <> ''),
    source_sheet_id text,
    source_gid text,
    source_row_hash text not null check (btrim(source_row_hash) <> ''),
    submitted_at timestamptz,
    report_date date not null,
    report_month date not null check (extract(day from report_month) = 1),
    delivery_method text not null default 'Offline' check (delivery_method in ('Offline', 'Online')),
    ctp text not null check (ctp in ('GraPARI', 'Call Center', 'E-Care')),
    area text not null default '',
    region text not null default '',
    site_or_unit text not null default '',
    program_name text not null default '',
    respondent_email text not null default '',
    material_score numeric,
    speaker_score numeric,
    usefulness_score numeric,
    overall_score numeric,
    star_bucket smallint check (star_bucket between 1 and 5),
    sentiment text not null check (sentiment in ('positive', 'neutral', 'negative')),
    is_constructive boolean not null default false,
    topics jsonb not null default '[]'::jsonb,
    useful_insight text not null default '',
    comment_text text not null default '',
    raw_payload jsonb not null default '{}'::jsonb,
    synced_at timestamptz not null default current_timestamp,
    unique (source_key, source_row_hash)
);

create index if not exists idx_voc_responses_scope
    on public.voc_participant_responses (report_month, ctp, area, region, site_or_unit);

create index if not exists idx_voc_responses_sentiment_date
    on public.voc_participant_responses (sentiment, report_date desc);

create or replace view public.v_voc_monthly_summary as
with monthly as (
    select
        report_month,
        ctp,
        area,
        region,
        site_or_unit,
        count(*)::integer as total_responses,
        round(avg(overall_score), 2) as avg_score,
        count(*) filter (where sentiment = 'positive')::integer as pos_count,
        count(*) filter (where sentiment = 'neutral')::integer as net_count,
        count(*) filter (where sentiment = 'negative')::integer as neg_count,
        count(*) filter (where star_bucket = 1)::integer as star_1,
        count(*) filter (where star_bucket = 2)::integer as star_2,
        count(*) filter (where star_bucket = 3)::integer as star_3,
        count(*) filter (where star_bucket = 4)::integer as star_4,
        count(*) filter (where star_bucket = 5)::integer as star_5
    from public.voc_participant_responses
    group by report_month, ctp, area, region, site_or_unit
)
select
    report_month,
    ctp,
    area,
    region,
    site_or_unit,
    total_responses,
    avg_score,
    pos_count,
    net_count,
    neg_count,
    star_1,
    star_2,
    star_3,
    star_4,
    star_5,
    lag(total_responses) over (partition by ctp, area, region, site_or_unit order by report_month) as prior_total_responses,
    lag(avg_score) over (partition by ctp, area, region, site_or_unit order by report_month) as prior_avg_score,
    lag(pos_count) over (partition by ctp, area, region, site_or_unit order by report_month) as prior_pos_count,
    lag(net_count) over (partition by ctp, area, region, site_or_unit order by report_month) as prior_net_count,
    lag(neg_count) over (partition by ctp, area, region, site_or_unit order by report_month) as prior_neg_count
from monthly;

commit;

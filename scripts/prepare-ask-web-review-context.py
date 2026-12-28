"""Emit one idempotent SQL batch for reviewed ASK web context.

The source files remain ignored under private-data. Do not commit the emitted SQL.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SNAPSHOTS = ROOT / 'private-data/ask-siad-location-history-2026.json'
HISTORY = ROOT / 'private-data/ask-web-review-history-2026.json'
CASES = ROOT / 'private-data/ask-web-pending-cases-2026.json'
MONTH = re.compile(r'^2026-(0[1-9]|1[0-2])$')


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def status_batches():
    snapshots = json.loads(SNAPSHOTS.read_text())['snapshots']
    batches = []
    seen = set()
    for snapshot in snapshots:
        date = snapshot['date']
        month = date[:7]
        if not MONTH.fullmatch(month) or month in seen:
            raise ValueError(f'Invalid or repeated snapshot month: {month}')
        seen.add(month)
        ambiguous = set(snapshot.get('ambiguousNiks', []))
        statuses = {}
        for row in snapshot['rows']:
            nik = str(row['nik'])
            if nik in ambiguous:
                continue
            status = str(row['employeeStatus'])
            if status not in ('0', '1') or nik in statuses:
                raise ValueError(f'Invalid or repeated status for {nik} in {month}')
            statuses[nik] = status
        batches.append("insert into public.ask_siad_status_snapshots "
                       "(snapshot_month,snapshot_date,source_file,statuses) values "
                       f"({literal(month)},{literal(date)}::date,{literal(snapshot['file'])},"
                       f"{literal(json.dumps(statuses, separators=(',', ':')))}::jsonb) "
                       "on conflict (snapshot_month) do update set "
                       "snapshot_date=excluded.snapshot_date,source_file=excluded.source_file,"
                       "statuses=excluded.statuses,synced_at=now();")
    return batches


def history_batches(size=50):
    source = json.loads(HISTORY.read_text())
    rows = source['rows']
    if source['total'] != len(rows):
        raise ValueError('History export is incomplete')
    values = []
    ids = set()
    for row in rows:
        kind, nik, month = row['type'], str(row['nik']), row['month']
        confirmation = row['confirmation']
        confirmed_at = confirmation['confirmedAt']
        if kind not in ('job', 'location', 'mapping') or not MONTH.fullmatch(month) or not confirmed_at:
            raise ValueError(f'Invalid history row: {kind}, {nik}, {month}')
        identifier = hashlib.sha256(json.dumps([
            kind, nik, month, row.get('id'), confirmation.get('month'), confirmed_at,
        ], separators=(',', ':')).encode()).hexdigest()
        if identifier in ids:
            raise ValueError(f'Repeated confirmation: {identifier}')
        ids.add(identifier)
        payload = dict(row)
        payload['confirmation'] = {key: value for key, value in confirmation.items()
                                   if key not in ('original', 'target')}
        values.append(f"({literal(identifier)},{literal(kind)},{literal(nik)},"
                      f"{literal(month)},{literal(confirmed_at)}::timestamptz,"
                      f"{literal(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))}::jsonb)")
    return ["insert into public.ask_audit_confirmation_history "
            "(id,event_type,nik,case_month,confirmed_at,payload) values "
            + ','.join(values[start:start + size])
            + " on conflict (id) do update set event_type=excluded.event_type,"
            "nik=excluded.nik,case_month=excluded.case_month,confirmed_at=excluded.confirmed_at,"
            "payload=excluded.payload,synced_at=now();"
            for start in range(0, len(values), size)]


def case_batches(size=50):
    source = json.loads(CASES.read_text())
    values = []
    seen = set()
    for kind in ('job', 'location'):
        for row in source[kind]:
            nik, month = str(row['nik']), row['month']
            case_id = str(row.get('id') or f"legacy:{nik}|{month}|{row.get('currentJob', '')}")
            next_month = row.get('nextMonth') or '2026-12'
            if case_id in seen or not MONTH.fullmatch(month) or not MONTH.fullmatch(next_month):
                raise ValueError(f'Invalid or repeated case: {case_id}')
            seen.add(case_id)
            target = row.get('target') if kind == 'location' else None
            if kind == 'location' and not target:
                raise ValueError(f'Location target missing for {case_id}')
            payload = {**row, 'id': case_id}
            values.append(f"({literal(case_id)},{literal(kind)},{literal(nik)},{literal(month)},"
                          f"{literal(next_month)},'pending',"
                          f"{literal(json.dumps(target, ensure_ascii=False, separators=(',', ':')))}::jsonb,"
                          f"{literal(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))}::jsonb)" if target else
                          f"({literal(case_id)},{literal(kind)},{literal(nik)},{literal(month)},"
                          f"{literal(next_month)},'pending',null,"
                          f"{literal(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))}::jsonb)")
    return ["insert into public.ask_review_cases "
            "(id,event_type,nik,case_month,next_month,status,target,payload) values "
            + ','.join(values[start:start + size])
            + " on conflict (id) do update set event_type=excluded.event_type,nik=excluded.nik,"
            "case_month=excluded.case_month,next_month=excluded.next_month,"
            "target=case when ask_review_cases.status='pending' then excluded.target else ask_review_cases.target end,"
            "payload=case when ask_review_cases.status='pending' then excluded.payload else ask_review_cases.payload end,"
            "synced_at=now();"
            for start in range(0, len(values), size)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('kind', choices=('status', 'history', 'cases'))
    parser.add_argument('--batch', type=int)
    args = parser.parse_args()
    batches = status_batches() if args.kind == 'status' else history_batches() if args.kind == 'history' else case_batches()
    if args.batch is None:
        print(json.dumps({'kind': args.kind, 'batches': len(batches),
                          'rows': len(batches) if args.kind == 'status' else
                          len(json.loads(HISTORY.read_text())['rows']) if args.kind == 'history' else
                          sum(len(rows) for rows in json.loads(CASES.read_text()).values())}))
    elif 0 <= args.batch < len(batches):
        print(batches[args.batch])
    else:
        raise ValueError('Batch out of range')


if __name__ == '__main__':
    main()

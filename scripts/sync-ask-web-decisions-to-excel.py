"""Apply a private export of web JOB/unit decisions to local clean Excel and review JSON.

The input is a JSON object with `history` and `changes` rows from the two secured
Supabase tables. It must stay in private-data and is never committed to Git.
"""
import json
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

from xlsx_rows import xlsx_rows


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'private-data'
BOOKS = DATA / 'ask-clean-2026'
JOB = {'job': 'JOB', 'kpi_included': 'kpi_included', 'kuadran_ask': 'Kuadran ASK',
       'validasi_kpi': 'Validasi KPI', 'catatan_validasi': 'Catatan Validasi', 'cek_job': 'Cek JOB'}
LOCATION = {'ctp': 'CTP', 'unit_id': 'Unit ID', 'unit_name': 'Unit Name', 'area': 'Area',
            'regional': 'Regional', 'business_model': 'Business Model',
            'mitra_pengelola': 'Mitra Pengelola'}


def value(field, item):
    if field == 'kpi_included':
        return '1' if item in (True, 1, '1') else '0'
    return '' if item is None else str(item).strip()


def selected_rows(niks):
    result = {}
    for number in range(1, 12):
        month = f'2026-{number:02d}'
        book = BOOKS / month / f'ASK_Data_Clean_{month}_final_copy.xlsx'
        rows = iter(xlsx_rows(book, 'final'))
        header = {name.casefold(): column for column, name in next(rows).items()}
        nik_column = header['nik siad']
        for row in rows:
            nik = row.get(nik_column, '')
            if nik not in niks:
                continue
            key = (nik, month)
            if key in result:
                raise ValueError(f'NIK ganda pada {month}: {nik}')
            result[key] = {name: row.get(column, '') for name, column in header.items()}
    return result


def run_writer(updates, records_key, records):
    if not updates and not records:
        return None
    payload={'updates': updates, records_key: records}
    command=['python3', '-B', str(ROOT / 'scripts/write-ask-transfer-excel.py'), str(BOOKS)]
    result=subprocess.run(command, input=json.dumps(payload, ensure_ascii=False), text=True,
                          capture_output=True, check=True)
    return json.loads(result.stdout)


def sync(export):
    histories={row['id']: row for row in export['history'] if row['id'].startswith('web-')}
    changes=defaultdict(list)
    for row in export['changes']:
        if row['history_id'] in histories:
            changes[row['history_id']].append(row)
    if any(row['history_id'] not in histories for row in export['changes'] if row['history_id'].startswith('web-')):
        raise ValueError('Riwayat konfirmasi web tidak lengkap')
    niks={row['nik'] for row in histories.values()}
    excel=selected_rows(niks)
    job_path=DATA / 'ask-job-transfer-confirmations-2026.json'
    location_path=DATA / 'ask-location-transfer-confirmations-2026.json'
    job_records=json.loads(job_path.read_text())
    location_records=json.loads(location_path.read_text())
    updates={'job': {}, 'location': {}}
    new_counts={'job': 0, 'location': 0}
    for history_id, history in sorted(histories.items(), key=lambda pair: pair[1]['confirmed_at']):
        kind=history['event_type']
        if kind not in updates:
            continue
        payload=history['payload']
        confirmation=payload['confirmation']
        nik=history['nik']
        key=f"{nik}|{confirmation['month']}" if kind=='job' else payload['id']
        records=job_records if kind=='job' else location_records
        current=records.get(key)
        if current:
            if current.get('confirmedAt')!=confirmation['confirmedAt']:
                raise ValueError(f'Keputusan lokal berbeda: {key}')
            continue
        fields=JOB if kind=='job' else LOCATION
        originals={}
        for change in changes[history_id]:
            month=change['month']
            local=excel.get((nik,month))
            if not local:
                raise ValueError(f'Baris Excel tidak ditemukan: {nik} {month}')
            before,after=change['before_fields'],change['after_fields']
            for field,label in fields.items():
                if value(field,before.get(field))!=local.get(label.casefold(),'').strip():
                    raise ValueError(f'Excel berbeda dari sebelum konfirmasi web: {nik} {month} {label}')
            originals[month]=before
            update={'nik':nik,'month':month,**after}
            if kind=='location':
                update['expected']=updates[kind].get((nik,month),{}).get('expected',before)
            updates[kind][(nik,month)]=update
            for field,label in fields.items():
                local[label.casefold()]=value(field,after.get(field))
        if kind=='job':
            record={field:confirmation.get(field) for field in
                    ('nik','month','decision','reason','confirmedBy','confirmedAt','eventId','targetJob')}
            if str(record.get('eventId') or '').startswith('legacy:'):
                record.pop('eventId')
            record['original']=originals
        else:
            original={month:{field:local.get(label.casefold(),'') for field,label in LOCATION.items()}
                      for (person,month),local in excel.items() if person==nik}
            original.update(originals)
            record={'id':payload['id'],'nik':nik,'decision':confirmation['decision'],
                    'month':confirmation['month'],'confirmedBy':confirmation['confirmedBy'],
                    'note':confirmation.get('note') or confirmation.get('reason'),
                    'confirmedAt':confirmation['confirmedAt'],'original':original,
                    'target':payload.get('target')}
        records[key]=record
        new_counts[kind]+=1
    results={}
    if new_counts['job']:
        results['job']=run_writer(list(updates['job'].values()),'jobRecords',job_records)
    if new_counts['location']:
        results['location']=run_writer(list(updates['location'].values()),'locationRecords',location_records)
    return {'new_confirmations':new_counts,'excel_sync':results}


if __name__=='__main__':
    if len(sys.argv)!=2:
        raise SystemExit('Usage: sync-ask-web-decisions-to-excel.py PRIVATE_EXPORT.json')
    print(json.dumps(sync(json.loads(Path(sys.argv[1]).read_text())),ensure_ascii=False))

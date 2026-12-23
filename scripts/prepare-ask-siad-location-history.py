"""Extract SIAD placement snapshots for NIKs present in ASK clean files.

Usage: python3 -B scripts/prepare-ask-siad-location-history.py CLEAN_ROOT OUTPUT_JSON
February is deliberately omitted: its CTP column contains truncated, unrelated labels.
"""
import csv
from datetime import date, timedelta
import json
from pathlib import Path
import sys

from xlsx_rows import xlsx_rows, xlsx_sheet_names


SOURCES = (
    ('2026-01-26', 'SIAD JANUARY 26012026.xlsx'),
    ('2026-03-31', 'SIAD MARET 31032026 .xlsx'),
    ('2026-04-27', 'SIAD APRIL 27042026.xlsx'),
    ('2026-05-05', 'SIAD MEI 05052026.xlsx'),
    ('2026-06-30', 'SIAD JUNI 30062026.xlsx'),
    ('2026-07-31', 'SIAD JULY 31072026.xlsx'),
    ('2026-08-31', 'SIAD AGUSTUS 31082026.xlsx'),
    ('2026-09-14', 'SIAD SEPTEMBER 14092026.xlsx'),
    ('2026-10-31', 'SIAD 31OCT2026.xlsx'),
    ('2026-11-30', 'SIAD 30NOV2026 clean.xlsx'),
    ('2026-12-07', 'SIAD 07DES2026 clean.xlsx'),
)


def ask_niks(root):
    result = set()
    for month in range(1, 12):
        folder = root / f'2026-{month:02d}'
        final = folder / f'ASK_Data_Clean_2026-{month:02d}_final_copy.xlsx'
        if final.is_file():
            rows = iter(xlsx_rows(final, 'final'))
            headers = {value.strip().casefold(): key for key, value in next(rows).items()}
            column = headers['nik siad']
            result.update(value for row in rows if (value := row.get(column, '').strip()))
        else:
            path = folder / 'clean_rows.csv'
            with path.open(encoding='utf-8-sig', newline='') as source:
                result.update(row['nik_siad'].strip() for row in csv.DictReader(source) if row['nik_siad'].strip())
    return result


def channel(unit_type):
    value = unit_type.strip().casefold().replace('-', '_').replace(' ', '_')
    if value in {'gerai', 'grapari', 'grapari_lite'}:
        return 'GraPARI'
    if value == 'callcenter':
        return 'Call Center'
    if value == 'webservice':
        return 'E-Care'
    return ''


def iso_date(value):
    if not value:
        return ''
    try:
        number = float(value)
        if 20000 <= number <= 100000:
            return (date(1899, 12, 30) + timedelta(days=number)).isoformat()
    except (ValueError, OverflowError):
        pass
    return value[:10] if len(value) >= 10 else ''


def extract(clean_root, siad_root):
    nik_set = ask_niks(clean_root)
    snapshots = []
    for date, filename in SOURCES:
        path = siad_root / filename
        if not path.is_file():
            continue
        sheet = xlsx_sheet_names(path)[0]
        rows = iter(xlsx_rows(path, sheet))
        headers = {value.strip().casefold(): key for key, value in next(rows).items()}
        if not {'nik', 'unit_id', 'unit_name', 'unit_type'} <= headers.keys():
            raise ValueError(f'Missing placement columns: {filename}')
        records = {}
        ambiguous = set()
        for row in rows:
            nik = row.get(headers['nik'], '').strip()
            if nik not in nik_set or nik in ambiguous:
                continue
            unit_id = row.get(headers['unit_id'], '').strip()
            unit_name = row.get(headers['unit_name'], '').strip()
            unit_type = row.get(headers['unit_type'], '').strip()
            if not unit_id and not unit_name:
                continue
            current = {'nik': nik, 'unitId': unit_id, 'unitName': unit_name,
                       'unitType': unit_type, 'ctp': channel(unit_type),
                       'jobName': row.get(headers.get('job_name'), '').strip(),
                       'startDate': iso_date(row.get(headers.get('contract_start_date'), '').strip()),
                       'employeeStatus': row.get(headers.get('employee_status'), '').strip()}
            if nik in records and records[nik] != current:
                ambiguous.add(nik)
                del records[nik]
            else:
                records[nik] = current
        snapshots.append({'date': date, 'file': filename, 'rows': list(records.values()),
                          'ambiguousNiks': sorted(ambiguous)})
    return {'snapshots': snapshots}


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    output = Path(sys.argv[2])
    output.parent.mkdir(parents=True, exist_ok=True)
    data = extract(Path(sys.argv[1]), Path('private-data/data siad'))
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    print(json.dumps({'snapshots': len(data['snapshots']), 'rows': sum(len(s['rows']) for s in data['snapshots'])}))

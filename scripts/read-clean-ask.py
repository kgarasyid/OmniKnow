"""Project clean ASK CSV columns into the same row shape as Supabase ASK data."""
import csv
import json
from pathlib import Path
import sys
from xlsx_rows import xlsx_rows

COLUMNS = ('periode_date', 'nik_siad', 'employee_name', 'job', 'job_name', 'ctp', 'business_model',
           'area', 'regional', 'unit_id', 'unit_name', 'mitra_pengelola', 'attitude',
           'skill', 'knowledge', 'to_1', 'to_2', 'to_3', 'ifest', 'tapping_attitude',
           'tapping_skill', 'tapping_knowledge', 'skor_akhir', 'talent_pool', 'kpi_included',
           'start_date_siad', 'end_date_siad', 'employee_status_siad', 'job_siad',
           'job_name_siad', 'cek_job', 'cek_job_name', 'validasi_kpi',
           'catatan_validasi', 'sumber_siad')
NUMERIC = {'attitude', 'skill', 'knowledge', 'to_1', 'to_2', 'to_3', 'ifest',
           'tapping_attitude', 'tapping_skill', 'tapping_knowledge', 'skor_akhir'}

WORKBOOK_HEADERS = {
    'periode_date': 'periode_date', 'nik_siad': 'NIK SIAD', 'employee_name': 'Employee Name',
    'job': 'JOB', 'job_name': 'Job Name', 'unit_id': 'Unit ID', 'unit_name': 'Unit Name',
    'regional': 'Regional', 'area': 'Area', 'ctp': 'CTP', 'mitra_pengelola': 'Mitra Pengelola',
    'business_model': 'Business Model', 'to_1': 'TO 1', 'to_2': 'TO 2', 'to_3': 'TO 3',
    'ifest': 'iFest', 'tapping_attitude': 'Tapping Attitude', 'tapping_skill': 'Tapping Skill',
    'tapping_knowledge': 'Tapping Knowledge', 'attitude': 'Attitude', 'skill': 'Skill',
    'knowledge': 'Knowledge', 'kuadran_ask': 'Kuadran ASK', 'skor_akhir': 'Skor Akhir',
    'talent_pool': 'Talent Pool', 'kpi_included': 'kpi_included',
    'start_date_siad': 'Start Date SIAD', 'end_date_siad': 'End Date SIAD',
    'employee_status_siad': 'Status Employee SIAD', 'job_siad': 'JOB SIAD',
    'job_name_siad': 'Job Name SIAD', 'cek_job': 'Cek JOB',
    'cek_job_name': 'Cek Job Name', 'validasi_kpi': 'Validasi KPI',
    'catatan_validasi': 'Catatan Validasi', 'sumber_siad': 'Sumber SIAD',
}

def read_final_workbook(path):
    rows = iter(xlsx_rows(path, 'final'))
    header_cells = next(rows, None)
    if not header_cells:
        raise ValueError(f'Empty final worksheet: {path}')
    headers = {value.strip().casefold(): column for column, value in header_cells.items() if value.strip()}
    optional = {'start_date_siad', 'end_date_siad', 'employee_status_siad',
                'job_siad', 'job_name_siad', 'cek_job', 'cek_job_name',
                'validasi_kpi', 'catatan_validasi', 'sumber_siad'}
    required = {field for field in COLUMNS if field not in optional}
    required.add('kuadran_ask')
    missing = [WORKBOOK_HEADERS[field] for field in required if WORKBOOK_HEADERS[field].casefold() not in headers]
    if missing:
        raise ValueError(f'Missing final workbook headers in {path}: {missing}')
    projected_rows = []
    for source_row in rows:
        projected = {}
        for field in COLUMNS:
            column = headers.get(WORKBOOK_HEADERS[field].casefold())
            value = source_row.get(column, '') if column else ''
            if field == 'kpi_included':
                projected[field] = str(value).strip() == '1'
            elif field in NUMERIC and str(value).strip():
                projected[field] = float(value)
            else:
                projected[field] = str(value).strip() or None
        q_column = headers[WORKBOOK_HEADERS['kuadran_ask'].casefold()]
        projected['kuadran_ask'] = source_row.get(q_column, '').strip() or None
        projected_rows.append(projected)
    return projected_rows

def read_clean(folder):
    month_dirs = sorted(path for path in folder.glob('2026-??') if path.is_dir())
    if not month_dirs:
        raise ValueError('No active clean ASK CSV files found')
    rows = []
    for month_dir in month_dirs:
        final_workbook = month_dir / f'ASK_Data_Clean_{month_dir.name}_final_copy.xlsx'
        if final_workbook.is_file():
            rows.extend(read_final_workbook(final_workbook))
            continue
        path = month_dir / 'clean_rows.csv'
        if not path.is_file():
            continue
        with path.open(encoding='utf-8-sig', newline='') as source:
            for row in csv.DictReader(source):
                if row['periode_date'][:7] != path.parent.name:
                    raise ValueError(f'ASK month mismatch: {path}')
                projected = {key: row.get('quadrant' if key == 'kuadran_ask' else key) or None
                             for key in COLUMNS}
                projected['kuadran_ask'] = row.get('quadrant') or None
                projected['kpi_included'] = row['kpi_included'] == '1'
                for key in NUMERIC:
                    if projected[key] is not None:
                        projected[key] = float(projected[key])
                rows.append(projected)
    if not rows:
        raise ValueError('No active clean ASK workbooks or CSV files found')
    return rows

if __name__ == '__main__':
    json.dump(read_clean(Path(sys.argv[1])), sys.stdout, ensure_ascii=False, separators=(',', ':'))

"""Recover only the five JOB fields for one person from pre-confirmation backups."""
import json
from pathlib import Path
import sys
from xlsx_rows import xlsx_rows

folder = Path(sys.argv[1]) / 'backup-before-transfer-confirmation'
request = json.load(sys.stdin)
result = {}
for month in request['months']:
    for path in sorted(folder.glob(f'*/ASK_Data_Clean_{month}_final_copy.xlsx'), reverse=True):
        rows = iter(xlsx_rows(path, 'final'))
        columns = {value.strip().casefold(): key for key, value in next(rows).items()}
        for row in rows:
            def get(name):
                return row.get(columns[name], '').strip()
            if get('nik siad') != request['nik']:
                continue
            if 'Konfirmasi perpindahan:' not in get('catatan validasi'):
                result[month] = dict(job=get('job'), kpi_included=get('kpi_included') == '1',
                                     kuadran_ask=get('kuadran ask'), validasi_kpi=get('validasi kpi'),
                                     catatan_validasi=get('catatan validasi'))
            break
        if month in result:
            break
print(json.dumps(result))

"""Read employee status, job and contract start from the selected SIAD snapshot."""
import json
from datetime import datetime, timedelta
from pathlib import Path
import sys
from xlsx_rows import xlsx_records

path = Path(sys.argv[1])
sheet = 'v_idam_202611301604'
result = {}
for row in xlsx_records(path, sheet, ('nik', 'employee_status'), ('job_name', 'unit_type', 'contract_start_date')):
    nik = row['nik'].strip()
    if nik:
        start_date = ''
        raw_start = row.get('contract_start_date', '').strip()
        if raw_start:
            try:
                serial = float(raw_start)
                if 20000 <= serial <= 100000:
                    start_date = (datetime(1899, 12, 30) + timedelta(days=serial)).date().isoformat()
            except (ValueError, OverflowError):
                pass
        result[nik] = {
            'employeeStatus': row['employee_status'].strip(),
            'jobName': row.get('job_name', '').strip(),
            'unitType': row.get('unit_type', '').strip(),
            'contractStartDate': start_date,
        }
json.dump(result, sys.stdout, separators=(',', ':'))

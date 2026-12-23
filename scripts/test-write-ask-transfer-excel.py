"""Fictional workbook regression for the local confirmation writer."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

from xlsx_rows import xlsx_rows


def make_book(path):
    headers = ['NIK SIAD', 'JOB', 'kpi_included', 'Kuadran ASK', 'Validasi KPI', 'Catatan Validasi']
    values = ['SYN-001', 'Agent', '1', 'HAHAKO (HA)', 'Masuk KPI', 'Fictional original']
    def cell(col, row, value):
        return f'<c r="{col}{row}" t="inlineStr"><is><t>{value}</t></is></c>'
    sheet = ('<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
             '<sheetData><row r="1">' + ''.join(cell(chr(65+i), 1, value) for i, value in enumerate(headers)) +
             '</row><row r="2">' + ''.join(cell(chr(65+i), 2, value) for i, value in enumerate(values)) +
             '</row></sheetData></worksheet>')
    with zipfile.ZipFile(path, 'w') as book:
        book.writestr('xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="final" sheetId="1" r:id="rId1"/></sheets></workbook>')
        book.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        book.writestr('xl/worksheets/sheet1.xml', sheet)


with tempfile.TemporaryDirectory() as temporary:
    folder = Path(temporary) / 'clean'
    folder.mkdir()
    month = folder / '2026-03'
    month.mkdir()
    path = month / 'ASK_Data_Clean_2026-03_final_copy.xlsx'
    make_book(path)
    payload = {'updates': [{'month': '2026-03', 'nik': 'SYN-001', 'job': 'Non Agent',
                            'kpi_included': 0, 'kuadran_ask': 'Non Kuadran',
                            'validasi_kpi': 'Tidak Masuk KPI', 'catatan_validasi': 'Fictional confirmation'}]}
    command = [sys.executable, '-B', str(Path(__file__).with_name('write-ask-transfer-excel.py')), str(folder)]
    result = subprocess.run(command, input=json.dumps(payload), text=True, capture_output=True, check=True)
    assert json.loads(result.stdout)['files'] == 1
    rows = list(xlsx_rows(path, 'final'))
    assert rows[1] == {'A': 'SYN-001', 'B': 'Non Agent', 'C': '0', 'D': 'Non Kuadran',
                       'E': 'Tidak Masuk KPI', 'F': 'Fictional confirmation'}
    result = subprocess.run(command, input=json.dumps(payload), text=True, capture_output=True, check=True)
    assert json.loads(result.stdout)['files'] == 0
    payload['mappingRecords'] = {'SYN-001|2026-03': {'decision': 'mapping'}}
    subprocess.run(command, input=json.dumps(payload), text=True, capture_output=True, check=True)
    record_path = folder.parent / 'ask-mapping-confirmations-2026.json'
    assert json.loads(record_path.read_text()) == payload['mappingRecords']
    payload['updates'][0].update(job='Agent', kpi_included=1, kuadran_ask='HAHAKO (HA)',
                                 validasi_kpi='Masuk KPI', catatan_validasi='Fictional original')
    payload['mappingRecords'] = {}
    subprocess.run(command, input=json.dumps(payload), text=True, capture_output=True, check=True)
    assert list(xlsx_rows(path, 'final'))[1]['B'] == 'Agent'
    assert list(xlsx_rows(path, 'final'))[1]['C'] == '1'
    assert list(xlsx_rows(path, 'final'))[1]['D'] == 'HAHAKO (HA)'
    assert json.loads(record_path.read_text()) == {}
    monthly = {'updates': [{'month': '2026-03', 'nik': 'SYN-001', 'kpi_included': 0,
                            'kuadran_ask': 'Non Kuadran', 'validasi_kpi': 'Tidak Masuk KPI',
                            'catatan_validasi': 'Fictional monthly review'}],
               'monthlyRecords': {'SYN-001|2026-03': {'decision': 'exclude_review'}}}
    result = subprocess.run(command, input=json.dumps(monthly), text=True, capture_output=True, check=True)
    assert json.loads(result.stdout)['files'] == 1
    row = list(xlsx_rows(path, 'final'))[1]
    assert row == {'A': 'SYN-001', 'B': 'Agent', 'C': '0', 'D': 'Non Kuadran',
                   'E': 'Tidak Masuk KPI', 'F': 'Fictional monthly review'}
    monthly_path = folder.parent / 'ask-monthly-kpi-decisions.json'
    assert json.loads(monthly_path.read_text()) == monthly['monthlyRecords']
    assert json.loads(subprocess.run(command, input=json.dumps(monthly), text=True,
                                     capture_output=True, check=True).stdout)['files'] == 0
    invalid = {**monthly, 'updates': [{**monthly['updates'][0], 'nik': 'SYN-MISSING'}],
               'monthlyRecords': {'SYN-MISSING|2026-03': {'decision': 'excluded'}}}
    assert subprocess.run(command, input=json.dumps(invalid), text=True, capture_output=True).returncode != 0
    assert json.loads(monthly_path.read_text()) == monthly['monthlyRecords']
    assert list(xlsx_rows(path, 'final'))[1] == row
    print('PASS: fictional job and monthly KPI Excel sync, decisions, backup and idempotency')

"""Apply confirmed ASK transfer decisions to final sheets, with local backups."""
import json
import os
from pathlib import Path
import posixpath
import shutil
import sys
import tempfile
from datetime import datetime
import xml.etree.ElementTree as ET
import zipfile

NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
ET.register_namespace('x', NS)
FIELDS = {
    'nik': 'NIK SIAD', 'job': 'JOB', 'kpi_included': 'kpi_included',
    'kuadran_ask': 'Kuadran ASK', 'validasi_kpi': 'Validasi KPI',
    'catatan_validasi': 'Catatan Validasi',
}


LOCATION_FIELDS = {'nik':'NIK SIAD', 'ctp':'CTP', 'unit_id':'Unit ID', 'unit_name':'Unit Name',
                   'area':'Area', 'regional':'Regional', 'business_model':'Business Model',
                   'mitra_pengelola':'Mitra Pengelola'}
MONTHLY_FIELDS = {'nik': 'NIK SIAD', 'kpi_included': 'kpi_included',
                  'kuadran_ask': 'Kuadran ASK', 'validasi_kpi': 'Validasi KPI',
                  'catatan_validasi': 'Catatan Validasi'}


def sheet_path(book):
    workbook = ET.fromstring(book.read('xl/workbook.xml'))
    sheet = next((item for item in workbook.iterfind('.//{*}sheet')
                  if item.get('name', '').casefold() == 'final'), None)
    if sheet is None:
        raise ValueError('Sheet final tidak ditemukan')
    relationship = next(value for key, value in sheet.attrib.items() if key.endswith('}id'))
    relations = ET.fromstring(book.read('xl/_rels/workbook.xml.rels'))
    target = next(item.get('Target') for item in relations if item.get('Id') == relationship)
    return target.lstrip('/') if target.startswith('/') else posixpath.join('xl', target)


def cell_value(cell, strings):
    value = cell.findtext(f'{{{NS}}}v', '')
    if cell.get('t') == 's':
        return strings[int(value)]
    if cell.get('t') == 'inlineStr':
        return ''.join(node.text or '' for node in cell.iterfind('.//{*}t'))
    return value


def set_cell(row, column, value, numeric=False):
    row_number = row.get('r')
    ref = f'{column}{row_number}'
    cell = next((node for node in row if node.get('r') == ref), None)
    if cell is None:
        cell = ET.SubElement(row, f'{{{NS}}}c', {'r': ref})
    style = cell.get('s')
    cell.clear()
    cell.set('r', ref)
    if style is not None:
        cell.set('s', style)
    if numeric:
        cell.set('t', 'n')
        ET.SubElement(cell, f'{{{NS}}}v').text = str(int(value))
    else:
        cell.set('t', 'inlineStr')
        inline = ET.SubElement(cell, f'{{{NS}}}is')
        ET.SubElement(inline, f'{{{NS}}}t').text = str(value or '')[:32767]


def stage_workbook(path, updates, fields):
    with zipfile.ZipFile(path) as source:
        strings = []
        if 'xl/sharedStrings.xml' in source.namelist():
            strings = [''.join(node.text or '' for node in item.iterfind('.//{*}t'))
                       for item in ET.fromstring(source.read('xl/sharedStrings.xml'))]
        target = sheet_path(source)
        root = ET.fromstring(source.read(target))
        rows = list(root.iterfind('.//{*}row'))
        if not rows:
            raise ValueError(f'Sheet final kosong: {path}')
        header = {cell_value(cell, strings).strip().casefold():
                  ''.join(char for char in cell.get('r') if char.isalpha())
                  for cell in rows[0]}
        missing = [value for value in fields.values() if value.casefold() not in header]
        if missing:
            raise ValueError(f'Kolom final tidak ditemukan: {missing}')
        columns = {key: header[value.casefold()] for key, value in fields.items()}
        seen = set()
        changed = 0
        for row in rows[1:]:
            cells = {''.join(char for char in cell.get('r') if char.isalpha()): cell for cell in row}
            nik_cell = cells.get(columns['nik'])
            nik = cell_value(nik_cell, strings).strip() if nik_cell is not None else ''
            update = updates.get(nik)
            if update is None:
                continue
            if nik in seen:
                raise ValueError('NIK ganda pada sheet final')
            seen.add(nik)
            for field in fields:
                if field == 'nik':
                    continue
                value = update[field]
                existing = cells.get(columns[field])
                old = cell_value(existing, strings) if existing is not None else ''
                new = str(int(value)) if field == 'kpi_included' else str(value or '')
                if fields is LOCATION_FIELDS and old.strip() != str(update['expected'][field] or '').strip():
                    raise ValueError('Lokasi Excel berubah sejak dashboard dimuat')
                if old != new:
                    set_cell(row, columns[field], value, field == 'kpi_included')
                    changed += 1
        if seen != set(updates):
            raise ValueError(f'NIK tidak ditemukan pada {path.name}: {sorted(set(updates) - seen)}')
        if not changed:
            return None, 0
        fd, temporary = tempfile.mkstemp(prefix='.ask-transfer-', suffix='.xlsx', dir=path.parent)
        os.close(fd)
        try:
            with zipfile.ZipFile(temporary, 'w') as output:
                for item in source.infolist():
                    output.writestr(item, ET.tostring(root, encoding='utf-8', xml_declaration=True)
                                    if item.filename == target else source.read(item.filename))
            with zipfile.ZipFile(temporary) as check:
                if check.testzip() is not None:
                    raise ValueError(f'Workbook rusak: {path.name}')
            return Path(temporary), changed
        except BaseException:
            Path(temporary).unlink(missing_ok=True)
            raise


def apply_updates(folder, payload):
    fields = (LOCATION_FIELDS if 'locationRecords' in payload else
              MONTHLY_FIELDS if 'monthlyRecords' in payload else FIELDS)
    if fields is FIELDS and payload['updates'] and all('cek_job' in item for item in payload['updates']):
        fields = {**FIELDS, 'cek_job': 'Cek JOB'}
    grouped = {}
    for item in payload['updates']:
        grouped.setdefault(item['month'], {})[str(item['nik'])] = item
    staged = []
    try:
        for month, updates in sorted(grouped.items()):
            if not month.startswith('2026-') or len(month) != 7:
                raise ValueError(f'Bulan tidak valid: {month}')
            path = folder / month / f'ASK_Data_Clean_{month}_final_copy.xlsx'
            if not path.is_file():
                raise FileNotFoundError(path)
            temporary, count = stage_workbook(path, updates, fields)
            if temporary:
                staged.append((path, temporary, count))
        if any(k in payload for k in ('locationRecords','jobRecords','mappingRecords','monthlyRecords')):
            kind = ('location' if 'locationRecords' in payload else 'mapping' if 'mappingRecords' in payload
                    else 'monthly' if 'monthlyRecords' in payload else 'job')
            record_path = folder.parent / ('ask-monthly-kpi-decisions.json' if kind == 'monthly' else
                                           'ask-mapping-confirmations-2026.json' if kind == 'mapping' else
                                           f'ask-{kind}-transfer-confirmations-2026.json')
            fd, temp = tempfile.mkstemp(dir=folder.parent)
            staged.append((record_path, Path(temp), 0))
            with os.fdopen(fd, 'w', encoding='utf8') as stream:
                json.dump(payload[kind+'Records'], stream, ensure_ascii=False, indent=2)
        if not staged:
            return {'files': 0, 'cells': 0, 'backup': None}
        backup = folder / 'backup-before-transfer-confirmation' / datetime.now().strftime('%Y%m%dT%H%M%S%f')
        backup.mkdir(parents=True)
        for path, _, _ in staged:
            if path.exists():
                shutil.copy2(path, backup / path.name)
        replaced = []
        try:
            for path, temporary, _ in staged:
                os.replace(temporary, path)
                replaced.append(path)
        except BaseException:
            for path in replaced:
                shutil.copy2(backup / path.name, path)
            raise
        return {'files': sum(path.suffix == '.xlsx' for path, _, _ in staged), 'cells': sum(item[2] for item in staged), 'backup': str(backup)}
    finally:
        for _, temporary, _ in staged:
            temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    print(json.dumps(apply_updates(Path(sys.argv[1]), json.load(sys.stdin)), ensure_ascii=False))

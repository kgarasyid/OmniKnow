"""Apply the approved ASK role labels to local clean CSV and final workbooks.

Keeps dated backups so the same final workbooks can be compared before Supabase sync.
"""
import csv
from collections import Counter
from datetime import datetime
import json
import os
from pathlib import Path
import posixpath
import shutil
import tempfile
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parent.parent / 'private-data' / 'ask-clean-2026'
TARGET = {'SPV_CHOSPV_CHO': ('SPV', 'SPV Non Agent'),
          'SPV_CHO': ('SPV', 'SPV Non Agent'),
          'SPV_QA': ('SPV', 'SPV Non Agent'),
          'TL_CHO': ('TL', 'TL Non Agent'),
          'TL_QA': ('TL', 'TL Non Agent'),
          'TL_DESK': ('TL', 'Non Agent')}
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
ET.register_namespace('x', NS)


def value(cell, strings):
    if cell is None:
        return ''
    raw = cell.findtext(f'{{{NS}}}v', '')
    if cell.get('t') == 's':
        return strings[int(raw)]
    if cell.get('t') == 'inlineStr':
        return ''.join(t.text or '' for t in cell.iterfind('.//{*}t'))
    return raw


def put(row, column, new, numeric=False):
    ref = f"{column}{row.get('r')}"
    cell = next((c for c in row if c.get('r') == ref), None)
    if cell is None:
        cell = ET.SubElement(row, f'{{{NS}}}c', {'r': ref})
    style = cell.get('s')
    cell.clear()
    cell.set('r', ref)
    if style is not None:
        cell.set('s', style)
    if numeric:
        cell.set('t', 'n')
        ET.SubElement(cell, f'{{{NS}}}v').text = str(new)
    else:
        cell.set('t', 'inlineStr')
        inline = ET.SubElement(cell, f'{{{NS}}}is')
        ET.SubElement(inline, f'{{{NS}}}t').text = str(new)


def patch_workbook(path):
    with zipfile.ZipFile(path) as source:
        strings = []
        if 'xl/sharedStrings.xml' in source.namelist():
            strings = [''.join(t.text or '' for t in item.iterfind('.//{*}t'))
                       for item in ET.fromstring(source.read('xl/sharedStrings.xml'))]
        book = ET.fromstring(source.read('xl/workbook.xml'))
        sheet = next(s for s in book.iterfind('.//{*}sheet') if s.get('name') == 'final')
        relation = next(v for k, v in sheet.attrib.items() if k.endswith('}id'))
        rels = ET.fromstring(source.read('xl/_rels/workbook.xml.rels'))
        target = next(r.get('Target') for r in rels if r.get('Id') == relation)
        target = target.lstrip('/') if target.startswith('/') else posixpath.join('xl', target)
        root = ET.fromstring(source.read(target))
        rows = list(root.iterfind('.//{*}row'))
        header = {value(c, strings).casefold(): ''.join(x for x in c.get('r') if x.isalpha()) for c in rows[0]}
        columns = {name: header[name.casefold()] for name in ('JOB', 'Job Name', 'kpi_included', 'Validasi KPI', 'Catatan Validasi')}
        counts = Counter()
        for row in rows[1:]:
            cells = {''.join(x for x in c.get('r') if x.isalpha()): c for c in row}
            def get(name):
                return value(cells.get(columns[name]), strings).strip()
            name = get('Job Name')
            if name not in TARGET:
                continue
            before, after = TARGET[name]
            if get('JOB') == after and get('kpi_included') == '0':
                continue
            if get('JOB') != before:
                raise ValueError(f'Unexpected JOB {path.name} row {row.get("r")}: {name}')
            counts[(name, get('kpi_included'))] += 1
            put(row, columns['JOB'], after)
            put(row, columns['kpi_included'], 0, numeric=True)
            put(row, columns['Validasi KPI'], 'Tidak Masuk KPI')
            note = get('Catatan Validasi')
            note = ' | '.join(filter(None, [note, f'Klasifikasi JOB {name} menjadi {after}; tidak masuk KPI']))
            put(row, columns['Catatan Validasi'], note)
        fd, temp = tempfile.mkstemp(suffix='.xlsx', dir=path.parent)
        os.close(fd)
        with zipfile.ZipFile(temp, 'w') as output:
            for item in source.infolist():
                output.writestr(item, ET.tostring(root, encoding='utf-8', xml_declaration=True)
                                if item.filename == target else source.read(item.filename))
        with zipfile.ZipFile(temp) as check:
            if check.testzip() is not None:
                raise ValueError(f'Invalid workbook: {path}')
        return Path(temp), counts


def patch_csv(path):
    with path.open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream)
        fields = reader.fieldnames
        rows = list(reader)
    counts = Counter()
    for row in rows:
        name = row['job_name']
        if name not in TARGET:
            continue
        before, after = TARGET[name]
        if row['job'] == after and row['kpi_included'] == '0':
            continue
        if row['job'] != before:
            raise ValueError(f'Unexpected CSV JOB: {path} {name}')
        counts[(name, row['kpi_included'])] += 1
        row['job'] = after
        row['kpi_included'] = '0'
    fd, temp = tempfile.mkstemp(suffix='.csv', dir=path.parent)
    with os.fdopen(fd, 'w', encoding='utf-8-sig', newline='') as stream:
        writer = csv.DictWriter(stream, fields)
        writer.writeheader()
        writer.writerows(rows)
    return Path(temp), counts


def main():
    staged = []
    summary = Counter()
    for month in range(1, 12):
        period = f'2026-{month:02d}'
        folder = ROOT / period
        workbook = folder / f'ASK_Data_Clean_{period}_final_copy.xlsx'
        csv_path = folder / 'clean_rows.csv'
        work_temp, work_counts = patch_workbook(workbook)
        csv_temp, csv_counts = patch_csv(csv_path)
        if sum(work_counts.values()) != sum(csv_counts.values()):
            raise ValueError(f'Workbook/CSV role count mismatch: {period}')
        staged.extend(((workbook, work_temp), (csv_path, csv_temp)))
        summary.update(work_counts)
    backup = ROOT / 'backup-before-non-agent-roles' / datetime.now().strftime('%Y%m%dT%H%M%S')
    for path, temp in staged:
        destination = backup / path.parent.name / path.name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, destination)
        os.replace(temp, path)
    report = {'backup': str(backup), 'rows_changed': sum(summary.values()),
              'kpi_removed': sum(n for (_, old), n in summary.items() if old == '1'),
              'by_job_name_and_previous_kpi': [{'job_name': name, 'previous_kpi': old, 'rows': n}
                                               for (name, old), n in sorted(summary.items())]}
    (backup / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()

"""Clean GraPARI active mapping (.xlsx or .csv) into a dated Excel (.xlsx) or CSV file.

Usage: python3 -B scripts/clean-grapari-mapping.py [INPUT_PATH] [OUTPUT_PATH]
"""

import csv
from datetime import date
from pathlib import Path
import re
import sys
from xml.sax.saxutils import escape
import zipfile

from xlsx_rows import xlsx_rows, xlsx_sheet_names

RAW_DIR = Path("private-data/mapping/raw mapping")
FINAL_DIR = Path("private-data/mapping/mapping final")
KEEP_COLUMNS = (
    "NO",
    "GraPARI",
    "Nama Lama",
    "New Name GraPARI 2026",
    "Branch",
    "Area",
    "Region",
    "Bisnis Model",
    "Mitra Pengelola",
    "BU CODE",
    "UNIT ID SIAD",
)


def default_input_path(raw_dir=RAW_DIR):
    candidates = sorted(
        (
            p
            for p in raw_dir.iterdir()
            if p.is_file() and p.suffix.lower() in {".xlsx", ".csv"} and not p.name.startswith("~$")
        ),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if not candidates:
        raise FileNotFoundError(f"No .xlsx or .csv mapping file found in {raw_dir}")
    return candidates[0]


def default_output_path(final_dir=FINAL_DIR, run_date=None):
    stamp = (run_date or date.today()).isoformat()
    return final_dir / f"grapari-aktif-{stamp}.xlsx"


def clean_cell(value):
    return re.sub(r"\s+", " ", str(value or "").strip())


def _iter_raw_rows(src):
    if src.suffix.lower() == ".xlsx":
        sheet = xlsx_sheet_names(src)[0]
        for row in xlsx_rows(src, sheet):
            yield row
        return
    with src.open("r", newline="", encoding="utf-8-sig") as handle:
        for row in csv.reader(handle):
            yield {str(i): val for i, val in enumerate(row)}


def _col_letter(index):
    result = ""
    while index > 0:
        index, rem = divmod(index - 1, 26)
        result = chr(65 + rem) + result
    return result


def _write_xlsx(dst, headers, rows):
    all_rows = [list(headers)] + [[row.get(col, "") for col in headers] for row in rows]
    sheet_rows = []
    for r_idx, row_vals in enumerate(all_rows, 1):
        cells = []
        for c_idx, val in enumerate(row_vals, 1):
            ref = f"{_col_letter(c_idx)}{r_idx}"
            text = escape(str(val or ""))
            cells.append(f'<c r="{ref}" t="inlineStr"><is><t>{text}</t></is></c>')
        sheet_rows.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<sheetData>{"".join(sheet_rows)}</sheetData>'
        '</worksheet>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        '</Types>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>'
        '</workbook>'
    )
    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        '</Relationships>'
    )

    with zipfile.ZipFile(dst, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
        zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)


def clean_mapping(input_path=None, output_path=None):
    src = Path(input_path) if input_path else default_input_path()
    dst = Path(output_path) if output_path else default_output_path()

    raw_iter = iter(_iter_raw_rows(src))
    header_map = None
    for row in raw_iter:
        lowered = {clean_cell(v).casefold(): k for k, v in row.items() if clean_cell(v)}
        if "new name grapari 2026" in lowered:
            header_map = lowered
            break
    if not header_map:
        raise ValueError(f"Header row with 'New Name GraPARI 2026' not found in {src}")

    missing = [col for col in KEEP_COLUMNS if col.casefold() not in header_map]
    if missing:
        raise ValueError(f"Missing expected columns in {src}: {missing}")

    rows = []
    for row in raw_iter:
        cleaned = {
            col: clean_cell(row.get(header_map[col.casefold()], ""))
            for col in KEEP_COLUMNS
        }
        if any(cleaned.values()):
            rows.append(cleaned)

    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.suffix.lower() == ".csv":
        with dst.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=KEEP_COLUMNS)
            writer.writeheader()
            writer.writerows(rows)
    else:
        _write_xlsx(dst, KEEP_COLUMNS, rows)

    return src, dst, len(rows), list(KEEP_COLUMNS)


def main():
    input_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    output_path = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    src, dst, count, kept = clean_mapping(input_path, output_path)
    print(f"Source: {src}")
    print(f"Cleaned {count} rows -> {dst}")
    print(f"Kept columns ({len(kept)}): {', '.join(kept)}")


if __name__ == "__main__":
    main()

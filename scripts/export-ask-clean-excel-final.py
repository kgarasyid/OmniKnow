"""Export private ASK cleaning CSVs to reviewable XLSX workbooks (zero-dependency).

Usage:
  python3 -B scripts/export-ask-clean-excel-final.py INPUT_DIR OUTPUT.xlsx
  python3 -B scripts/export-ask-clean-excel-final.py INPUT_DIR --split
  python3 -B scripts/export-ask-clean-excel-final.py INPUT_DIR --cms OUTPUT.xlsx
"""

import csv
from pathlib import Path
import sys
from xml.sax.saxutils import escape
import zipfile


CLEAN_COLUMNS = (
    "periode_date",
    "nik_siad", "employee_name", "job", "job_name",
    "unit_id", "unit_name", "regional", "area", "ctp",
    "mitra_pengelola", "business_model",
    "to_1", "to_2", "to_3", "ifest", "to_ifest",
    "tapping_attitude", "tapping_skill", "tapping_knowledge", "tnps_people",
    "attitude", "skill", "knowledge",
    "level_attitude", "level_skill", "level_knowledge",
    "quadrant", "recommendation_ask", "skor_akhir", "talent_pool", "notes_qa",
    "kpi_included", "employee_status_siad", "contract_end_date_siad", "siad_cutoff_date",
    "employee_status_siad_source",
    "excluded_quality_reason", "imputed_fields", "siad_source",
)
CMS_COLUMNS = tuple(field for field in CLEAN_COLUMNS if field not in {
    "employee_status_siad", "contract_end_date_siad", "siad_cutoff_date",
    "employee_status_siad_source",
    "excluded_quality_reason", "imputed_fields", "siad_source",
})
FLOAT_FIELDS = {
    "to_1", "to_2", "to_3", "ifest", "to_ifest",
    "tapping_attitude", "tapping_skill", "tapping_knowledge", "tnps_people",
    "attitude", "skill", "knowledge", "skor_akhir", "skor_akhir_source",
}
INT_FIELDS = {
    "excel_row", "kpi_included", "identity_review",
    "imputed_rows", "imputed_nik",
    "raw_rows", "non_agent", "cs_sar", "non_kuadran",
    "excluded_policy", "excluded_quality", "issue_rows",
    "high_attitude", "high_skill", "high_knowledge",
    "momo", "tomo", "call_in", "e_care",
}
HEADERS = {
    "periode_date": "periode_date",
    "nik_siad": "NIK SIAD",
    "employee_name": "Employee Name",
    "job": "JOB",
    "job_name": "Job Name",
    "unit_id": "Unit ID",
    "unit_name": "Unit Name",
    "regional": "Regional",
    "area": "Area",
    "ctp": "CTP",
    "mitra_pengelola": "Mitra Pengelola",
    "business_model": "Business Model",
    "to_1": "TO 1",
    "to_2": "TO 2",
    "to_3": "TO 3",
    "ifest": "iFest",
    "to_ifest": "TO - iFEST",
    "tapping_attitude": "Tapping Attitude",
    "tapping_skill": "Tapping Skill",
    "tapping_knowledge": "Tapping Knowledge",
    "tnps_people": "TNPS (People)",
    "attitude": "Attitude",
    "skill": "Skill",
    "knowledge": "Knowledge",
    "level_attitude": "Level Attitude",
    "level_skill": "Level Skill",
    "level_knowledge": "Level Knowledge",
    "quadrant": "Kuadran ASK",
    "recommendation_ask": "Recommendation ASK",
    "skor_akhir": "Skor Akhir",
    "talent_pool": "Talent Pool",
    "notes_qa": "Notes QA",
    "excluded_quality_reason": "Alasan Excluded Quality",
    "excluded_quality_reasons": "Ringkasan Alasan Excluded Quality",
    "imputed_fields": "Kolom Imputasi",
    "siad_source": "Sumber SIAD",
    "employee_status_siad": "Status Employee SIAD",
    "contract_end_date_siad": "End Date Kontrak SIAD",
    "siad_cutoff_date": "Cut Off SIAD",
    "employee_status_siad_source": "Sumber Status SIAD",
    "issue": "Kode Temuan",
    "explanation": "Penjelasan",
    "kpi_included": "kpi_included",
}


def text_cell(value):
    s = str(value or "")
    return "'" + s if s.startswith(("=", "+", "-", "@")) else s


def xml_clean(value):
    s = "".join(ch for ch in str(value) if ch >= " " or ch in "\t\n\r")
    return escape(s[:32767])


def col_letter(index):
    out = ""
    while index > 0:
        index, rem = divmod(index - 1, 26)
        out = chr(65 + rem) + out
    return out


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not reader.fieldnames:
            raise ValueError(f"Empty CSV: {path}")
        return list(reader.fieldnames), list(reader)


def _col_width(field):
    if field in {"source_file", "employee_name", "unit_name", "mitra_pengelola",
                 "issue", "explanation", "recommendation_ask", "talent_pool",
                 "excluded_quality_reason", "excluded_quality_reasons"}:
        return 35
    if field in {"period", "sheet", "ctp", "business_model", "job_name"}:
        return 20
    return 16


def _sheet_xml(title, fields, rows, highlight_excluded=False):
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    freeze = {"Data Clean": ("C2", 2, 1), "Data ASK": ("C2", 2, 1),
              "Kolom Terpilih": ("C2", 2, 1), "Temuan": ("F2", 5, 1)}.get(title, ("A2", 0, 1))
    top_left, x_split, y_split = freeze
    x_attr = f' xSplit="{x_split}"' if x_split else ""
    cols_xml = "".join(
        f'<col min="{i}" max="{i}" width="{_col_width(f)}" customWidth="1"/>'
        for i, f in enumerate(fields, 1)
    )
    header_cells = "".join(
        f'<c r="{col_letter(i)}1" s="1" t="inlineStr"><is><t>{xml_clean(HEADERS.get(f, f.replace("_", " ").title()))}</t></is></c>'
        for i, f in enumerate(fields, 1)
    )
    row_xmls = [f'<row r="1" ht="30" customHeight="1">{header_cells}</row>']

    for r_idx, row in enumerate(rows, 2):
        is_red = highlight_excluded and str(row.get("kpi_included", "")).strip() == "0"
        style_attr = ' s="2"' if is_red else ""
        cells = []
        for c_idx, field in enumerate(fields, 1):
            ref = f"{col_letter(c_idx)}{r_idx}"
            raw = row.get(field, "")
            if raw == "" or raw is None:
                if is_red:
                    cells.append(f'<c r="{ref}"{style_attr}/>')
                continue
            if field in FLOAT_FIELDS:
                try:
                    num = float(raw)
                    cells.append(f'<c r="{ref}"{style_attr} t="n"><v>{num}</v></c>')
                    continue
                except ValueError:
                    pass
            elif field in INT_FIELDS:
                try:
                    num = int(raw)
                    cells.append(f'<c r="{ref}"{style_attr} t="n"><v>{num}</v></c>')
                    continue
                except ValueError:
                    pass
            cells.append(f'<c r="{ref}"{style_attr} t="inlineStr"><is><t xml:space="preserve">{xml_clean(text_cell(raw))}</t></is></c>')
        row_xmls.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

    last_col = col_letter(max(1, len(fields)))
    last_row = max(1, len(rows) + 1)
    return (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<worksheet xmlns="{ns}">'
        f'<sheetViews><sheetView workbookViewId="0">'
        f'<pane{x_attr} ySplit="{y_split}" topLeftCell="{top_left}" activePane="bottomRight" state="frozen"/>'
        f'</sheetView></sheetViews>'
        f'<cols>{cols_xml}</cols>'
        f'<sheetData>{"".join(row_xmls)}</sheetData>'
        f'<autoFilter ref="A1:{last_col}{last_row}"/>'
        f'</worksheet>'
    )


def write_xlsx(output_path, sheets):
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rels = "http://schemas.openxmlformats.org/package/2006/relationships"
    styles_xml = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<styleSheet xmlns="{ns}">'
        f'<fonts count="3">'
        f'<font><sz val="11"/><name val="Calibri"/></font>'
        f'<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
        f'<font><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/></font>'
        f'</fonts>'
        f'<fills count="4">'
        f'<fill><patternFill patternType="none"/></fill>'
        f'<fill><patternFill patternType="gray125"/></fill>'
        f'<fill><patternFill patternType="solid"><fgColor rgb="FF17365D"/><bgColor indexed="64"/></patternFill></fill>'
        f'<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>'
        f'</fills>'
        f'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        f'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        f'<cellXfs count="3">'
        f'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        f'<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
        f'<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
        f'</cellXfs>'
        f'</styleSheet>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + "".join(
            f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        + '</Types>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<Relationships xmlns="{rels}">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<workbook xmlns="{ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
        + "".join(
            f'<sheet name="{xml_clean(title)}" sheetId="{i}" r:id="rId{i}"/>'
            for i, (title, _, _, _) in enumerate(sheets, 1)
        )
        + '</sheets></workbook>'
    )
    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<Relationships xmlns="{rels}">'
        + "".join(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        + f'<Relationship Id="rId{len(sheets) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        + '</Relationships>'
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
        zf.writestr("xl/styles.xml", styles_xml)
        for i, (title, fields, rows, highlight) in enumerate(sheets, 1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", _sheet_xml(title, fields, rows, highlight))
    return output_path


def build_data_and_notes(input_dir):
    summary_fields, summary_rows = read_csv(input_dir / "reconciliation.csv")
    clean_fields, clean_rows = read_csv(input_dir / "clean_rows.csv")
    if "mitra_pengelola" not in clean_fields:
        raise ValueError("clean_rows.csv masih memakai format lama; jalankan ulang cleaning agar Mitra Pengelola diambil dari raw.")
    row_lookup = {(r["source_file"], r["excel_row"]): r for r in clean_rows}
    issue_fields, issue_rows = read_csv(input_dir / "issues.csv")
    temuan_fields = [*issue_fields, *CLEAN_COLUMNS]
    temuan_rows = [
        {**issue, **{col: row_lookup.get((issue["source_file"], issue["excel_row"]), {}).get(col, "")
                     for col in CLEAN_COLUMNS}}
        for issue in issue_rows
    ]
    selected_fields, selected_rows = read_csv(input_dir / "selected_columns.csv")
    export_rows = sorted(clean_rows, key=lambda row: row.get("kpi_included") != "1")
    period = summary_rows[0].get("period", input_dir.name) if summary_rows else input_dir.name
    return period, summary_fields, summary_rows, temuan_fields, temuan_rows, selected_fields, selected_rows, export_rows


def export(input_dir, output_path):
    _, summary_fields, summary_rows, temuan_fields, temuan_rows, selected_fields, selected_rows, export_rows = build_data_and_notes(input_dir)
    return write_xlsx(output_path, [
        ("Ringkasan", summary_fields, summary_rows, False),
        ("Temuan", temuan_fields, temuan_rows, False),
        ("Kolom Terpilih", selected_fields, selected_rows, False),
        ("Data Clean", CLEAN_COLUMNS, export_rows, True),
    ])


def export_split(input_dir):
    period, summary_fields, summary_rows, temuan_fields, temuan_rows, selected_fields, selected_rows, export_rows = build_data_and_notes(input_dir)
    clean_xlsx = write_xlsx(input_dir / f"ASK_Data_Clean_{period}.xlsx", [
        ("Data ASK", CMS_COLUMNS, export_rows, True),
    ])
    notes_xlsx = write_xlsx(input_dir / f"ASK_Catatan_Cleaning_{period}.xlsx", [
        ("Ringkasan", summary_fields, summary_rows, False),
        ("Temuan", temuan_fields, temuan_rows, False),
        ("Kolom Terpilih", selected_fields, selected_rows, False),
    ])
    return clean_xlsx, notes_xlsx


def export_cms(input_dir, output_path):
    """Write review-ready ASK rows; Supabase still needs the kpi_included column."""
    *_, export_rows = build_data_and_notes(input_dir)
    return write_xlsx(output_path, [("Data ASK", CMS_COLUMNS, export_rows, True)])


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        raise SystemExit(__doc__)
    in_dir = Path(sys.argv[1])
    if len(sys.argv) == 4 and sys.argv[2] == "--cms":
        print(export_cms(in_dir, Path(sys.argv[3])))
    elif len(sys.argv) == 3 and sys.argv[2] == "--split":
        c_path, n_path = export_split(in_dir)
        print(c_path)
        print(n_path)
    elif len(sys.argv) == 3:
        print(export(in_dir, Path(sys.argv[2])))
    else:
        raise SystemExit(__doc__)

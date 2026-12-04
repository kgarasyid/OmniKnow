"""Export private ASK cleaning CSVs to a reviewable XLSX workbook.

Usage: python scripts/export-ask-clean-excel.py INPUT_DIR OUTPUT.xlsx
Requires openpyxl. The output contains individual ASK data; keep it private.
"""

import csv
from pathlib import Path
import sys

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


CLEAN_COLUMNS = (
    "periode_date",
    "nik_siad", "employee_name", "job", "job_name",
    "unit_id", "unit_name", "regional", "area", "ctp",
    "unit_third_party", "business_model",
    "to_1", "to_2", "to_3", "ifest", "to_ifest",
    "tapping_attitude", "tapping_skill", "tapping_knowledge", "tnps_people",
    "attitude", "skill", "knowledge",
    "level_attitude", "level_skill", "level_knowledge",
    "quadrant", "recommendation_ask", "skor_akhir", "talent_pool",
    "excluded_quality_reason", "imputed_fields", "siad_source",
)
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
    "unit_third_party": "Unit Third Party",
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
    "excluded_quality_reason": "Alasan Excluded Quality",
    "excluded_quality_reasons": "Ringkasan Alasan Excluded Quality",
    "imputed_fields": "Kolom Imputasi",
    "siad_source": "Sumber SIAD",
    "issue": "Kode Temuan",
    "explanation": "Penjelasan",
    "kpi_included": "Masuk KPI",
}


def text_cell(value):
    # Prevent a workbook value from being interpreted as an Excel formula.
    return "'" + value if value.startswith(("=", "+", "-", "@")) else value


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if not reader.fieldnames:
            raise ValueError(f"Empty CSV: {path}")
        return list(reader.fieldnames), list(reader)


def write_sheet(workbook, title, fields, rows):
    sheet = workbook.create_sheet(title)
    sheet.freeze_panes = {"Data Clean": "C2", "Kolom Terpilih": "C2", "Temuan": "F2"}.get(title, "A2")
    header = []
    for field in fields:
        cell = WriteOnlyCell(sheet, value=HEADERS.get(field, field.replace("_", " ").title()))
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="17365D")
        cell.alignment = Alignment(wrap_text=True, vertical="center")
        header.append(cell)
    sheet.append(header)
    sheet.row_dimensions[1].height = 30
    row_count = 1
    for row in rows:
        values = []
        for field in fields:
            value = row.get(field, "")
            if value == "":
                values.append(None)
            elif field in FLOAT_FIELDS:
                values.append(float(value))
            elif field in INT_FIELDS:
                values.append(int(value))
            else:
                values.append(text_cell(value))
        sheet.append(values)
        row_count += 1
    sheet.auto_filter.ref = f"A1:{get_column_letter(len(fields))}{row_count}"
    for index, field in enumerate(fields, 1):
        width = 16
        if field in {"source_file", "employee_name", "unit_name", "unit_third_party",
                     "issue", "explanation", "recommendation_ask", "talent_pool",
                     "excluded_quality_reason", "excluded_quality_reasons"}:
            width = 35
        elif field in {"period", "sheet", "ctp", "business_model", "job_name"}:
            width = 20
        sheet.column_dimensions[get_column_letter(index)].width = width


def export(input_dir, output_path):
    workbook = Workbook(write_only=True)
    summary_fields, summary_rows = read_csv(input_dir / "reconciliation.csv")
    write_sheet(workbook, "Ringkasan", summary_fields, summary_rows)

    clean_fields, clean_rows = read_csv(input_dir / "clean_rows.csv")
    row_lookup = {(r["source_file"], r["excel_row"]): r for r in clean_rows}

    issue_fields, issue_rows = read_csv(input_dir / "issues.csv")
    temuan_fields = [*issue_fields, *CLEAN_COLUMNS]
    temuan_rows = [{**issue, **{col: row_lookup.get((issue["source_file"], issue["excel_row"]), {}).get(col, "")
                                for col in CLEAN_COLUMNS}}
                   for issue in issue_rows]
    write_sheet(workbook, "Temuan", temuan_fields, temuan_rows)

    selected_fields, selected_rows = read_csv(input_dir / "selected_columns.csv")
    write_sheet(workbook, "Kolom Terpilih", selected_fields, selected_rows)

    kpi_rows = [row for row in clean_rows if row.get("kpi_included") == "1"]
    write_sheet(workbook, "Data Clean", CLEAN_COLUMNS, kpi_rows)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    workbook.save(output_path)
    return output_path


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    print(export(Path(sys.argv[1]), Path(sys.argv[2])))

"""Prepare private, reviewable SQL batches from the ASK final worksheets."""

from collections import Counter
from decimal import Decimal, InvalidOperation
from hashlib import sha256
import json
from pathlib import Path
import sys

from xlsx_rows import xlsx_rows


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "private-data" / "ask-clean-2026"
OUTPUT = ROOT / "private-data" / "ask-final-supabase-sync-2026"
HEADERS = {
    "periode_date": "periode_date",
    "NIK SIAD": "nik_siad",
    "Employee Name": "employee_name",
    "JOB": "job",
    "Job Name": "job_name",
    "Unit ID": "unit_id",
    "Unit Name": "unit_name",
    "Regional": "regional",
    "Area": "area",
    "CTP": "ctp",
    "Mitra Pengelola": "mitra_pengelola",
    "Business Model": "business_model",
    "TO 1": "to_1",
    "TO 2": "to_2",
    "TO 3": "to_3",
    "iFest": "ifest",
    "TO - iFEST": "to_ifest",
    "Tapping Attitude": "tapping_attitude",
    "Tapping Skill": "tapping_skill",
    "Tapping Knowledge": "tapping_knowledge",
    "TNPS (People)": "tnps_people",
    "Attitude": "attitude",
    "Skill": "skill",
    "Knowledge": "knowledge",
    "Level Attitude": "level_attitude",
    "Level Skill": "level_skill",
    "Level Knowledge": "level_knowledge",
    "Kuadran ASK": "kuadran_ask",
    "Recommendation ASK": "recommendation_ask",
    "Skor Akhir": "skor_akhir",
    "Talent Pool": "talent_pool",
    "Notes QA": "notes_qa",
    "kpi_included": "kpi_included",
    "Start Date SIAD": "start_date_siad",
    "End Date SIAD": "end_date_siad",
    "Status Employee SIAD": "employee_status_siad",
    "JOB SIAD": "job_siad",
    "Job Name SIAD": "job_name_siad",
    "Cek JOB": "cek_job",
    "Cek Job Name": "cek_job_name",
    "Validasi KPI": "validasi_kpi",
    "Catatan Validasi": "catatan_validasi",
    "Sumber SIAD": "sumber_siad",
}
NUMERIC = {
    "to_1", "to_2", "to_3", "ifest", "to_ifest", "tapping_attitude",
    "tapping_skill", "tapping_knowledge", "tnps_people", "attitude", "skill",
    "knowledge", "skor_akhir",
}


def normalize(header, raw):
    value = str(raw).strip()
    if not value:
        return None
    if header == "Recommendation ASK" and value.startswith("'++"):
        return value[1:]
    field = HEADERS[header]
    if field == "kpi_included":
        if value not in {"0", "1"}:
            raise ValueError(f"Invalid kpi_included: {value}")
        return value == "1"
    if field == "unit_id":
        try:
            number = Decimal(value)
            if number != number.to_integral_value():
                raise ValueError(f"Non-integer Unit ID: {value}")
            return int(number)
        except InvalidOperation as exc:
            raise ValueError(f"Invalid Unit ID: {value}") from exc
    if field in NUMERIC:
        try:
            number = Decimal(value)
            if not number.is_finite():
                raise ValueError(f"Non-finite {header}: {value}")
            return str(number)
        except InvalidOperation as exc:
            raise ValueError(f"Invalid {header}: {value}") from exc
    return value


def save_batch(number, records):
    tag = f"$askfinal{number}$"
    body = json.dumps(records, ensure_ascii=False, separators=(",", ":"))
    if tag in body:
        raise ValueError("Unexpected SQL dollar tag in workbook data")
    statement = (
        "insert into ask_final_sync_20261218.stage (source_row,payload) "
        f"select source_row,payload from jsonb_to_recordset({tag}{body}{tag}::jsonb) "
        "as r(source_row integer,payload jsonb) on conflict (source_row) do nothing;"
    )
    path = OUTPUT / f"batch-{number:04d}.sql"
    path.write_text(statement, encoding="utf-8")
    return {"file": path.name, "rows": len(records), "bytes": path.stat().st_size,
            "sha256": sha256(path.read_bytes()).hexdigest()}


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    months = {}
    batches = []
    buffer = []
    seen = Counter()
    global_row = 0
    recommendation_apostrophes = 0
    for month_number in range(1, 12):
        month = f"2026-{month_number:02d}"
        path = SOURCE / month / f"ASK_Data_Clean_{month}_final_copy.xlsx"
        source_sha = sha256(path.read_bytes()).hexdigest()
        iterator = iter(xlsx_rows(path, "final"))
        header_cells = next(iterator)
        columns = {value: column for column, value in header_cells.items()}
        if set(columns) != set(HEADERS):
            raise ValueError(f"Unexpected final headers for {month}: {set(columns) ^ set(HEADERS)}")
        count = kpi = 0
        for row in iterator:
            payload = {field: normalize(header, row.get(columns[header], ""))
                       for header, field in HEADERS.items()}
            if str(payload["periode_date"])[:7] != month:
                raise ValueError(f"Period mismatch in {month} row {count + 2}")
            if not payload["nik_siad"]:
                raise ValueError(f"Missing NIK in {month} row {count + 2}")
            recommendation_apostrophes += str(row.get(columns["Recommendation ASK"], "")).startswith("'++")
            global_row += 1
            count += 1
            kpi += payload["kpi_included"]
            seen[(month, payload["nik_siad"])] += 1
            buffer.append({"source_row": global_row, "payload": payload})
            if len(buffer) == 400:
                batches.append(save_batch(len(batches) + 1, buffer))
                buffer = []
        months[month] = {"rows": count, "kpi": kpi, "source_sha256": source_sha}
    if buffer:
        batches.append(save_batch(len(batches) + 1, buffer))
    manifest = {"rows": global_row, "kpi": sum(v["kpi"] for v in months.values()),
                "months": months, "duplicate_month_nik_keys": sum(v > 1 for v in seen.values()),
                "recommendation_apostrophes_removed": recommendation_apostrophes,
                "batches": batches}
    (OUTPUT / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"rows": manifest["rows"], "kpi": manifest["kpi"],
                      "duplicate_keys": manifest["duplicate_month_nik_keys"],
                      "batches": len(batches), "largest_batch_bytes": max(b["bytes"] for b in batches)}))


if __name__ == "__main__":
    main()

"""Build a private, local ASK review page from one month's existing clean files.

Usage: python3 -B scripts/ask-cleaning-review.py YYYY-MM
The page records reviewer decisions in browser localStorage and exports them;
this generator never edits clean ASK data or submits anything to a database.
"""

import csv
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parents[1]
CLEAN_ROOT = ROOT / "private-data/ask-clean-2026"
OUTPUT_ROOT = ROOT / "private-data/ask-cleaning-review"
TEMPLATE = Path(__file__).with_name("ask-cleaning-review-template.html")


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def review_rows(folder):
    files = [folder / name for name in ("selected_columns.csv", "clean_rows.csv", "issues.csv", "reconciliation.csv")]
    for path in files:
        if not path.is_file():
            raise ValueError(f"Missing cleaning file: {path}")
    raw, clean = read_csv(files[0]), read_csv(files[1])
    summary = read_csv(files[3])
    if len(raw) != len(clean) or len(summary) != 1:
        raise ValueError("Raw, clean, and reconciliation row counts differ")
    if int(summary[0]["raw_rows"]) != len(clean):
        raise ValueError("Reconciliation raw_rows does not match clean data")
    if int(summary[0]["kpi_included"]) != sum(row["kpi_included"] == "1" for row in clean):
        raise ValueError("Reconciliation KPI does not match clean data")
    digest = sha256()
    for path in files:
        digest.update(path.name.encode())
        digest.update(path.read_bytes())
    rows = []
    tags = Counter()
    for source, row in zip(raw, clean):
        if (source.get("source_file"), source.get("excel_row")) != (row["source_file"], row["excel_row"]):
            raise ValueError(f"Raw and clean row alignment differs at {row['excel_row']}")
        findings = []
        status = row.get("employee_status_siad", "")
        end_date = row.get("contract_end_date_siad", "")
        cutoff = row.get("siad_cutoff_date", "")
        score = row.get("skor_akhir_source", "")
        kpi = row["kpi_included"]
        if status == "Belum terverifikasi":
            findings.append("status_belum_terverifikasi")
        if status == "Tidak Aktif" and kpi == "1":
            findings.append("status_tidak_aktif_kpi")
        if end_date and cutoff and end_date < cutoff and kpi == "1":
            findings.append("kontrak_berakhir_sebelum_cutoff")
        if bool(score) != (kpi == "1"):
            findings.append("nilai_kpi_tidak_cocok")
        if source.get("nik siad", "").strip() != row["nik_siad"].strip():
            findings.append("nik_berubah")
        if source.get("unit id", "").strip() != row["unit_id"].strip():
            findings.append("unit_berubah")
        if source.get("job", "").strip() != row["job"].strip():
            findings.append("job_berubah")
        if row.get("issues"):
            findings.append("catatan_cleaning")
        tags.update(findings)
        rows.append({
            "id": f"{row['period']}:{row['source_file']}:{row['excel_row']}",
            "period": row["period"], "source_file": row["source_file"], "excel_row": row["excel_row"],
            "nik_raw": source.get("nik siad", ""), "nik_clean": row["nik_siad"],
            "name": row["employee_name"], "job_raw": source.get("job", ""), "job_clean": row["job"],
            "unit_raw": source.get("unit name", ""), "unit_clean": row["unit_name"],
            "unit_id_raw": source.get("unit id", ""), "unit_id_clean": row["unit_id"],
            "score_raw": source.get("skor akhir", ""), "score_clean": row["skor_akhir"],
            "score_source": score, "kpi": kpi, "siad_status": status,
            "siad_end_date": end_date, "siad_cutoff": cutoff,
            "siad_source": row.get("employee_status_siad_source", ""),
            "issues": row.get("issues", ""), "findings": findings,
        })
    return rows, dict(tags), digest.hexdigest(), summary[0]


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])", sys.argv[1]):
        raise SystemExit(__doc__)
    period = sys.argv[1]
    rows, tags, digest, summary = review_rows(CLEAN_ROOT / period)
    payload = {
        "period": period, "source_hash": digest,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "summary": summary, "tags": tags, "rows": rows,
    }
    json_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    page = TEMPLATE.read_text(encoding="utf-8").replace("__REVIEW_DATA__", json_text)
    page = page.replace("__PERIOD__", escape(period))
    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    output = OUTPUT_ROOT / f"{period}.html"
    output.write_text(page, encoding="utf-8")
    print(json.dumps({"file": str(output), "rows": len(rows), "finding_rows": sum(bool(row["findings"]) for row in rows),
                      "tags": tags, "source_hash": digest}, ensure_ascii=False))


if __name__ == "__main__":
    main()

"""Check ASK review findings and source integrity with fictional records."""

import csv
import importlib.util
from pathlib import Path
import tempfile


spec = importlib.util.spec_from_file_location("ask_review", Path(__file__).with_name("ask-cleaning-review.py"))
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)


def write(path, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)


def main():
    with tempfile.TemporaryDirectory() as directory:
        folder = Path(directory)
        raw = [
            {"source_file": "ASK_2026-01.xlsx", "excel_row": str(n), "nik siad": f"TEST-{n}",
             "unit id": "1", "job": "Agent", "skor akhir": value}
            for n, value in ((2, "0"), (3, ""), (4, "85"))
        ]
        clean = [
            {"period": "2026-01", "source_file": "ASK_2026-01.xlsx", "excel_row": str(n),
             "nik_siad": f"TEST-{n}", "employee_name": f"Fictional Person {n}",
             "job": "Agent", "unit_id": "1", "unit_name": "Fictional Unit",
             "skor_akhir": value, "skor_akhir_source": value, "kpi_included": kpi,
             "employee_status_siad": status, "contract_end_date_siad": end,
             "siad_cutoff_date": "2026-01-31", "employee_status_siad_source": "Fictional SIAD.xlsx",
             "issues": issue}
            for n, value, kpi, status, end, issue in (
                (2, "0", "1", "Tidak Aktif", "2025-12-31", "fictional_issue"),
                (3, "", "0", "Belum terverifikasi", "", ""),
                (4, "85", "1", "Aktif", "2026-03-31", ""))
        ]
        write(folder / "selected_columns.csv", raw)
        write(folder / "clean_rows.csv", clean)
        write(folder / "issues.csv", [{"issue": "fictional_issue"}])
        write(folder / "reconciliation.csv", [{"raw_rows": "3", "kpi_included": "2"}])
        rows, tags, digest, _ = review.review_rows(folder)
        assert len(rows) == 3 and len(digest) == 64
        assert set(rows[0]["findings"]) == {"status_tidak_aktif_kpi", "kontrak_berakhir_sebelum_cutoff", "catatan_cleaning"}
        assert rows[1]["findings"] == ["status_belum_terverifikasi"]
        assert rows[2]["findings"] == []
        assert tags["status_tidak_aktif_kpi"] == 1
        clean[0]["kpi_included"] = "0"
        write(folder / "clean_rows.csv", clean)
        try:
            review.review_rows(folder)
        except ValueError as error:
            assert "Reconciliation KPI" in str(error)
        else:
            raise AssertionError("Review must reject inconsistent KPI totals")
    print("ASK cleaning review checks passed")


if __name__ == "__main__":
    main()

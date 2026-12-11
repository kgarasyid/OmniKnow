"""Regression checks for ASK cleaning rules using fictional records only."""

import csv
import importlib.util
from io import StringIO
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent))
spec = importlib.util.spec_from_file_location("ask_clean", Path(__file__).with_name("clean-ask-raw-final.py"))
cleaner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cleaner)

BASE = {
    "job": "Agent", "ctp": "GraPARI", "business model": "MOMO",
    "kuadran ask": "HAHAKO (HA)", "area": "Area Test", "regional": "Region Test",
    "unit id": "1", "unit name": "GraPARI Test", "attitude": "90", "skill": "90",
    "knowledge": "90", "level attitude": "High Attitude",
    "level skill": "High Skill", "level knowledge": "High Knowledge",
}


def check_model_and_status():
    blank_model = {**BASE, "nik siad": "TEST-001", "business model": "",
                   "mitra pengelola": "PT Infomedia Nusantara"}
    clean, issues, *_ = cleaner.clean_row("2026-10", "ASK_2026-10.xlsx", 2, blank_model)
    assert clean["business_model"] == ""
    assert clean["kpi_included"] == 0
    assert "unmapped_business_model" in issues
    assert cleaner._is_active_siad("Active")
    assert cleaner._is_active_siad("Aktif")
    assert not cleaner._is_active_siad("Inactive")
    assert not cleaner._is_active_siad("Tidak Aktif")
    assert not cleaner._is_active_siad("Not Active")


def check_regional_uses_master_spelling():
    mapping = {"grapari test": {
        "unit_name": "GraPARI Test", "area": "Area Test",
        "regional": "Jawa Barat", "model": "MOMO",
    }}
    clean, *_ = cleaner.clean_row("2026-10", "ASK_2026-10.xlsx", 2,
                                  {**BASE, "regional": "Jabar"},
                                  grapari_mapping=mapping)
    assert clean["regional"] == "Jawa Barat"

    clean, *_ = cleaner.clean_row("2026-10", "ASK_2026-10.xlsx", 3,
                                  {**BASE, "ctp": "Call Center", "unit name": "Call Center Bandung",
                                   "regional": "Headquarter", "business model": "Call Center"})
    assert clean["regional"] == "Jawa Barat"


def check_duplicate_policy():
    fields = ("nik siad", *BASE)
    header = {str(index): name for index, name in enumerate(fields)}
    records = []
    for number, nik in enumerate(("TEST-002", "TEST-002", ""), 2):
        values = {"nik siad": nik, **BASE}
        records.append((number, {column: values[name] for column, name in header.items()}))
    original = cleaner.workbook_rows
    cleaner.workbook_rows = lambda *_: iter([(1, header), *records])
    try:
        clean_stream, issue_stream = StringIO(), StringIO()
        clean_writer = csv.DictWriter(clean_stream, cleaner.FIELDS)
        issue_writer = csv.DictWriter(issue_stream, cleaner.ISSUE_FIELDS)
        clean_writer.writeheader()
        issue_writer.writeheader()
        summary = cleaner.process_file(Path("ASK_2026-10.xlsx"), clean_writer, issue_writer)
    finally:
        cleaner.workbook_rows = original
    rows = list(csv.DictReader(StringIO(clean_stream.getvalue())))
    assert [row["kpi_included"] for row in rows] == ["0", "0", "1"]
    assert summary["excluded_quality"] == 2
    assert summary["identity_review"] == 1
    assert summary["kpi_included"] == 1


def check_non_grapari_unit_id_precedence():
    mapping = {"TEST-CC": {"unit_name": "Call Center Test", "ctp": "Call Center",
                           "model": "Call Center", "regional": "Jawa Barat", "area": "Call Center"}}
    clean, issues, *_ = cleaner.clean_row("2026-07", "ASK_2026-07.xlsx", 2,
        {**BASE, "unit id": "TEST-CC", "unit name": "CC Test", "ctp": "E-Care",
         "business model": "E-Care", "nik siad": "TEST-003"}, non_grapari_mapping=mapping)
    assert clean["ctp"] == clean["business_model"] == "Call Center"
    assert clean["unit_name"] == "Call Center Test" and clean["regional"] == "Jawa Barat"
    assert clean["segment"] == "Call In" and clean["kpi_included"] == 1
    assert "corrected_non_grapari_mapping" in issues
    assert "unit_channel_mismatch" not in issues


if __name__ == "__main__":
    check_model_and_status()
    check_regional_uses_master_spelling()
    check_duplicate_policy()
    check_non_grapari_unit_id_precedence()
    print("ASK cleaning regression checks passed")

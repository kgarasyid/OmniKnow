"""Regression checks for ASK cleaning rules using fictional records only."""

import csv
from datetime import date
import importlib.util
from io import StringIO
from pathlib import Path
import sys
import tempfile

from xlsx_rows import xlsx_rows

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


def check_approved_operator_scope():
    source = {**BASE, "nik siad": "TEST-APPROVED", "employee name": "Fictional Agent",
              "mitra pengelola": "PT Fictional Previous"}
    rule = {"period": "2026-07", **{field:source[field] for field in
        ("nik siad", "employee name", "unit id", "unit name", "mitra pengelola")},
        "corrected_mitra_pengelola": "CV Fictional Operator"}
    clean, issues, *_ = cleaner.clean_row("2026-07", "ASK_2026-07.xlsx", 2, source,
                                        approved_operator_corrections=[rule])
    assert clean["mitra_pengelola"] == "CV Fictional Operator"
    assert "corrected_mitra_pengelola_approved" in issues
    assert clean["kpi_included"] == 1 and source["mitra pengelola"] == "PT Fictional Previous"
    assert cleaner.approved_operator_value("2026-08", source, [rule]) is None
    for field in ("nik siad", "employee name", "unit id", "unit name", "mitra pengelola"):
        assert cleaner.approved_operator_value("2026-07", {**source, field:"Different"}, [rule]) is None


def check_operator_alias_scope():
    rule = {"period":"2026-09", "source":"PT Fictional Seluler", "mapping":"PT. Fictional Selular"}
    match = cleaner.approved_operator_alias_value
    assert match("2026-09", "PT. FICTIONAL SELULER", "PT. Fictional Selular", [rule]) == "PT. Fictional Selular"
    assert match("2026-10", rule["source"], rule["mapping"], [rule]) is None
    assert match("2026-09", "CV. Fictional Seluler", rule["mapping"], [rule]) is None
    assert match("2026-09", rule["source"], "PT. Other Company", [rule]) is None
    assert match("2026-09", rule["source"], "", [rule]) is None
    general_rule = {key:value for key,value in rule.items() if key != "period"}
    for period in ("2026-01", "2026-09", "2026-10", "2027-01"):
        assert match(period, rule["source"], rule["mapping"], [general_rule]) == rule["mapping"]
    assert match("2026-10", "CV. Fictional Seluler", rule["mapping"], [general_rule]) is None
    mapping={"grapari test":{"unit_name":"GraPARI Test","regional":"Region Test","area":"Area Test",
                            "model":"MOMO","mitra_pengelola":rule["mapping"]}}
    source={**BASE,"nik siad":"TEST-ALIAS","mitra pengelola":rule["source"]}
    clean,issues,*_=cleaner.clean_row("2026-09","ASK_2026-09.xlsx",2,source,grapari_mapping=mapping,
                                    approved_operator_aliases=[rule])
    assert clean["mitra_pengelola"]==rule["mapping"] and clean["kpi_included"]==1
    assert "standardized_mitra_pengelola_mapping_approved" in issues
    assert source["mitra pengelola"]==rule["source"]


def check_operator_spelling_without_company_substitution():
    mapping={"grapari test":{"unit_name":"GraPARI Test","regional":"Region Test","area":"Area Test",
                            "model":"MOMO","mitra_pengelola":"PT. Fictional Operator"}}
    source={**BASE,"nik siad":"TEST-SPELLING","mitra pengelola":"PT FICTIONAL OPERATOR"}
    clean,issues,*_=cleaner.clean_row("2026-09","ASK_2026-09.xlsx",2,source,grapari_mapping=mapping)
    assert clean["mitra_pengelola"]=="PT. Fictional Operator"
    assert "standardized_mitra_pengelola_spelling" in issues and clean["kpi_included"]==1
    for vendor in ("CV. Fictional Operator", "PT. Another Vendor", ""):
        result,*_=cleaner.clean_row("2026-09","ASK_2026-09.xlsx",2,
                                  {**source,"mitra pengelola":vendor},grapari_mapping=mapping)
        assert result["mitra_pengelola"]==vendor
    deferred,*_=cleaner.clean_row("2026-09","ASK_2026-09.xlsx",2,source,grapari_mapping=mapping,
                                  deferred_operator_units=("grapari test",))
    assert deferred["mitra_pengelola"]==source["mitra pengelola"]


def check_operator_source_and_export():
    # Distinct values protect against silently substituting a staffing vendor.
    source = {**BASE, "nik siad": "TEST-OPERATOR", "employee name": "Fictional Agent",
              "unit third party": "PT Fictional Staffing", "mitra pengelola": "CV Fictional Operator",
              "notes qa": "Fictional QA note"}
    clean, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2, source)
    assert clean["mitra_pengelola"] == "CV Fictional Operator"
    assert clean["notes_qa"] == source["notes qa"]
    assert "unit_third_party" not in clean
    november, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2,
                                    {**source, "unit third party": ""})
    assert november == clean
    blank, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2,
                                 {**source, "mitra pengelola": ""})
    assert blank["mitra_pengelola"] == ""
    assert blank["kpi_included"] == clean["kpi_included"]

    export_spec = importlib.util.spec_from_file_location("ask_export", Path(__file__).with_name("export-ask-clean-excel-final.py"))
    exporter = importlib.util.module_from_spec(export_spec)
    export_spec.loader.exec_module(exporter)
    with tempfile.TemporaryDirectory() as folder:
        folder = Path(folder)
        for name, fields, rows in [
            ("clean_rows.csv", cleaner.FIELDS, [clean]),
            ("reconciliation.csv", ("period",), [{"period": "2026-11"}]),
            ("issues.csv", cleaner.ISSUE_FIELDS, []),
            ("selected_columns.csv", ("unit third party", "mitra pengelola"), [
                {key: source[key] for key in ("unit third party", "mitra pengelola")}]),
        ]:
            with (folder / name).open("w", encoding="utf-8-sig", newline="") as stream:
                writer = csv.DictWriter(stream, fields)
                writer.writeheader()
                writer.writerows(rows)
        path = exporter.export_cms(folder, folder / "fictional.xlsx")
        header, data = list(xlsx_rows(path, "Data ASK"))
        col = next(k for k, v in header.items() if v == "Mitra Pengelola")
        assert data[col] == "CV Fictional Operator"
        notes_col = next(k for k, v in header.items() if v == "Notes QA")
        assert data[notes_col] == source["notes qa"]
        assert "Unit Third Party" not in header.values()
        # Old CSVs must fail explicitly instead of exporting a blank operator.
        (folder / "clean_rows.csv").write_text("unit_third_party\nPT Fictional Staffing\n", encoding="utf-8")
        try:
            exporter.export_cms(folder, folder / "old-format.xlsx")
        except ValueError as error:
            assert "format lama" in str(error)
        else:
            raise AssertionError("Old CSV format should require cleaning again")


def check_call_center_third_party_source():
    source = {**BASE, "nik siad": "TEST-CC-OPERATOR", "ctp": "Call Center",
              "business model": "Call Center", "unit name": "CC Test",
              "mitra pengelola": "", "unit third party": "PT Fictional CC Vendor"}
    clean, issues, *_ = cleaner.clean_row("2026-01", "ASK_2026-01.xlsx", 2, source)
    assert clean["mitra_pengelola"] == source["unit third party"]
    assert "sourced_call_center_mitra_from_third_party" in issues
    assert clean["kpi_included"] == 1 and source["mitra pengelola"] == ""
    conflict, issues, *_ = cleaner.clean_row("2026-01", "ASK_2026-01.xlsx", 2,
        {**source, "mitra pengelola": "PT Fictional Other"})
    assert conflict["mitra_pengelola"] == source["unit third party"]
    assert "sourced_call_center_mitra_from_third_party" in issues
    no_third, issues, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2,
        {**source, "unit third party": ""})
    assert no_third["mitra_pengelola"] == ""
    assert "sourced_call_center_mitra_from_third_party" not in issues
    ecare, issues, *_ = cleaner.clean_row("2026-01", "ASK_2026-01.xlsx", 2,
        {**source, "ctp": "E-Care", "business model": "E-Care"})
    assert ecare["mitra_pengelola"] == source["unit third party"]
    assert "sourced_ecare_mitra_from_third_party" in issues
    assert "sourced_call_center_mitra_from_third_party" not in issues
    ecare_no_third, issues, *_ = cleaner.clean_row("2026-01", "ASK_2026-01.xlsx", 2,
        {**source, "ctp": "E-Care", "business model": "E-Care", "unit third party": ""})
    assert ecare_no_third["mitra_pengelola"] == ""
    assert "sourced_ecare_mitra_from_third_party" not in issues


def check_november_siad_vendor_requires_unit_and_ctp():
    serial = lambda day: str((day - date(1899, 12, 30)).days)
    record = {"nik": "SIAD-001", "full_name": "Fictional Agent", "unit_id": "50003",
              "unit_name": "CC Test", "ctp": "Call Center",
              "company_or_vendor": "PT Fictional SIAD Vendor",
              "contract_start_date": serial(date(2026, 10, 1)),
              "contract_end_date": serial(date(2026, 12, 31))}
    reference = {"file_name": "FICTIONAL SIAD.xlsx", "by_nik": {record["nik"]: [record]},
                 "by_name": {"fictional agent": [record]}}
    source = {**BASE, "nik siad": record["nik"], "employee name": record["full_name"],
              "unit id": record["unit_id"], "unit name": record["unit_name"],
              "ctp": "Call Center", "business model": "Call Center",
              "mitra pengelola": "", "unit third party": ""}
    clean, issues, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2, source,
                                         november_vendor_ref=reference)
    assert clean["mitra_pengelola"] == record["company_or_vendor"]
    assert clean["siad_source"] == reference["file_name"]
    assert clean["kpi_included"] == 1 and clean["identity_review"] == 0
    assert "imputed_mitra_pengelola_siad_november" in issues
    for field, value in (("employee name", "Different Agent"), ("unit id", "90001"),
                         ("unit name", "CC Different"), ("ctp", "E-Care")):
        result, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2,
                                      {**source, field: value}, november_vendor_ref=reference)
        assert result["mitra_pengelola"] == ""
    old_month, *_ = cleaner.clean_row("2026-10", "ASK_2026-10.xlsx", 2, source,
                                     november_vendor_ref=reference)
    assert old_month["mitra_pengelola"] == ""
    by_name, issues, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2,
        {**source, "nik siad": "ASK-DIFFERENT"}, november_vendor_ref=reference)
    assert by_name["mitra_pengelola"] == record["company_or_vendor"]
    assert by_name["nik_siad"] == "ASK-DIFFERENT" and by_name["identity_review"] == 1
    assert "imputed_mitra_pengelola_siad_november_name" in issues
    outside = {**record, "contract_start_date": serial(date(2026, 12, 1))}
    outside_ref = {**reference, "by_nik": {record["nik"]: [outside]}}
    result, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2, source,
                                   november_vendor_ref=outside_ref)
    assert result["mitra_pengelola"] == ""
    ecare_record = {**record, "nik": "SIAD-ECARE", "unit_id": "90001",
                    "unit_name": "ECARE Test", "ctp": "E-Care"}
    ecare_ref = {"file_name": "FICTIONAL SIAD.xlsx",
                 "by_nik": {ecare_record["nik"]: [ecare_record]},
                 "by_name": {"fictional agent": [ecare_record]}}
    ecare_source = {**source, "nik siad": ecare_record["nik"], "unit id": "90001",
                    "unit name": "E-Care Test", "ctp": "E-Care", "business model": "E-Care"}
    ecare, issues, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 3,
                                         ecare_source, november_vendor_ref=ecare_ref)
    assert ecare["mitra_pengelola"] == ecare_record["company_or_vendor"]
    assert ecare["kpi_included"] == 1
    assert "imputed_mitra_pengelola_siad_november" in issues


if __name__ == "__main__":
    check_model_and_status()
    check_regional_uses_master_spelling()
    check_duplicate_policy()
    check_non_grapari_unit_id_precedence()
    check_operator_source_and_export()
    check_approved_operator_scope()
    check_operator_alias_scope()
    check_operator_spelling_without_company_substitution()
    check_call_center_third_party_source()
    check_november_siad_vendor_requires_unit_and_ctp()
    print("ASK cleaning regression checks passed")

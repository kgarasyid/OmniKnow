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


def check_snapshot_status_requires_matching_identity():
    reference = {"file_name": "SIAD FICTIONAL JANUARY.xlsx", "by_nik": {
        "TEST-001": {"full_name": "Fictional Agent", "employee_status": "1", "contract_end_date": "2026-03-31"},
        "TEST-002": {"full_name": "Fictional Colleague", "employee_status": "0", "contract_end_date": "2026-01-20"},
    }}
    status = cleaner.employee_status_from_siad
    assert status(reference, "TEST-001", " fictional  agent ")[0] == "Aktif"
    assert status(reference, "TEST-002", "Fictional Colleague")[0] == "Tidak Aktif"
    assert status(reference, "TEST-002", "Fictional Agent")[0] == "Belum terverifikasi"
    assert status(reference, "TEST-003", "Fictional Agent")[0] == "Belum terverifikasi"
    assert status(reference, "TEST-001", "Fictional Agent")[1:] == ("2026-03-31", reference["file_name"])
    assert status(reference, "TEST-002", "Fictional Agent")[1] == ""


def check_kpi_by_score_includes_zero_and_excludes_missing():
    records = [
        {**BASE, "nik siad": "TEST-001", "employee name": "Fictional One",
         "job": "Non Agent", "kuadran ask": "Non Kuadran", "skor akhir": "0"},
        {**BASE, "nik siad": "TEST-002", "employee name": "Fictional Two",
         "skor akhir": ""},
    ]
    fields = tuple(dict.fromkeys(key for row in records for key in row))
    header = {str(index): name for index, name in enumerate(fields)}
    workbook = [(1, header), *((number, {column: row.get(name, "") for column, name in header.items()})
                                for number, row in enumerate(records, 2))]
    original = cleaner.workbook_rows
    cleaner.workbook_rows = lambda *_: iter(workbook)
    try:
        clean_stream, issue_stream = StringIO(), StringIO()
        clean_writer = csv.DictWriter(clean_stream, cleaner.FIELDS)
        issue_writer = csv.DictWriter(issue_stream, cleaner.ISSUE_FIELDS)
        clean_writer.writeheader()
        issue_writer.writeheader()
        summary = cleaner.process_file(Path("ASK_2026-01.xlsx"), clean_writer, issue_writer,
                                       kpi_by_score=True, status_cutoff_date="2026-01-31")
    finally:
        cleaner.workbook_rows = original
    clean_rows = list(csv.DictReader(StringIO(clean_stream.getvalue())))
    assert [row["kpi_included"] for row in clean_rows] == ["1", "0"]
    assert clean_rows[0]["siad_cutoff_date"] == "2026-01-31"
    assert summary["kpi_included"] == 1 and summary["excluded_quality"] == 1
    assert summary["excluded_policy"] == 0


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
    cleaner.workbook_rows = lambda *_: iter([(1, header), *records])
    try:
        clean_stream, issue_stream = StringIO(), StringIO()
        clean_writer = csv.DictWriter(clean_stream, cleaner.FIELDS)
        issue_writer = csv.DictWriter(issue_stream, cleaner.ISSUE_FIELDS)
        clean_writer.writeheader()
        issue_writer.writeheader()
        selection = {("2026-10", 3): {
            "action": "review", "reason": "Fictional duplicate review",
            "raw_match": {"nik siad": "TEST-002"},
            "clean_match": {"nik_siad": "TEST-002"},
            "duplicate_kpi_selection": {"match": {"nik_siad": "TEST-002", "unit_id": "1"},
                                        "reason": "Fictional approved unit selection"}}}
        summary = cleaner.process_file(Path("ASK_2026-10.xlsx"), clean_writer, issue_writer,
                                       placement_decisions=selection)
    finally:
        cleaner.workbook_rows = original
    rows = list(csv.DictReader(StringIO(clean_stream.getvalue())))
    assert [row["kpi_included"] for row in rows] == ["0", "1", "1"]
    assert summary["excluded_quality"] == 1 and summary["kpi_included"] == 2
    assert "duplicate_nik_kpi_selected_approved" in rows[1]["issues"]
    assert "duplicate_nik_siad" not in rows[1]["issues"]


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


def check_approved_unit_id_scope():
    source = {**BASE, "nik siad": "TEST-UNIT", "employee name": "Fictional Agent",
              "unit id": "OLD-UNIT"}
    mapping = {"grapari test": {"unit_name": "GraPARI Test", "unit_id": "NEW-UNIT",
                                "area": "Area Test", "regional": "Region Test", "model": "MOMO"}}
    rule = {"period": "2026-01", **{field:source[field] for field in
        ("nik siad", "employee name", "unit id", "unit name")},
        "corrected_unit_id": "NEW-UNIT"}
    changed, issues, *_ = cleaner.clean_row("2026-01", "ASK_2026-01.xlsx", 2, source,
        grapari_mapping=mapping, approved_unit_id_corrections=[rule])
    assert changed["unit_id"] == "NEW-UNIT" and changed["kpi_included"] == 1
    assert "corrected_unit_id_mapping_approved" in issues
    assert source["unit id"] == "OLD-UNIT"
    unchanged, issues, *_ = cleaner.clean_row("2026-02", "ASK_2026-02.xlsx", 2, source,
        grapari_mapping=mapping, approved_unit_id_corrections=[rule])
    assert unchanged["unit_id"] == "OLD-UNIT"
    assert "corrected_unit_id_mapping_approved" not in issues
    for field in ("nik siad", "employee name", "unit id", "unit name"):
        assert cleaner.approved_unit_id_value("2026-01", {**source, field:"Different"}, [rule]) is None


def check_approved_kpi_exclusion_scope():
    source = {**BASE, "nik siad": "TEST-EXCLUDED", "employee name": "Fictional Agent"}
    rule = {"period": "2026-02", **{field:source[field] for field in
        ("nik siad", "employee name", "unit id", "unit name")}}
    excluded, issues, policy_excluded, quality_excluded, _ = cleaner.clean_row(
        "2026-02", "ASK_2026-02.xlsx", 2, source, approved_kpi_exclusions=[rule])
    assert excluded["kpi_included"] == 0 and policy_excluded and not quality_excluded
    assert "excluded_kpi_approved_inactive_siad" in issues
    included, issues, *_ = cleaner.clean_row(
        "2026-01", "ASK_2026-01.xlsx", 2, source, approved_kpi_exclusions=[rule])
    assert included["kpi_included"] == 1 and "excluded_kpi_approved_inactive_siad" not in issues
    for field in ("nik siad", "employee name", "unit id", "unit name"):
        assert not cleaner.approved_kpi_exclusion("2026-02", {**source, field:"Different"}, [rule])


def check_grapari_mapping_uses_final_operator():
    from grapari_mapping import load_grapari_mapping
    export_spec = importlib.util.spec_from_file_location("ask_export_mapping", Path(__file__).with_name("export-ask-clean-excel-final.py"))
    exporter = importlib.util.module_from_spec(export_spec)
    export_spec.loader.exec_module(exporter)
    fields = ("New Name GraPARI 2026", "Area", "Region", "Bisnis Model",
              "Mitra Pengelola", "UNIT ID SIAD")
    exporter.HEADERS.update({field:field for field in fields})
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "fictional-mapping.xlsx"
        exporter.write_xlsx(path, [("List GraPARI Update", fields, [{
            "New Name GraPARI 2026": "GraPARI Fictional", "Area": "Area Test",
            "Region": "Region Test", "Bisnis Model": "MOMO",
            "Mitra Pengelola": "PT Fictional New",
            "UNIT ID SIAD": "TEST-UNIT",
        }], False)])
        entry = load_grapari_mapping(path)["grapari fictional"]
        assert entry["mitra_pengelola"] == "PT Fictional New"
        assert entry["unit_id"] == "TEST-UNIT"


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
    clean,issues,*_=cleaner.clean_row("2025-08","ASK_2025-08.xlsx",2,source,grapari_mapping=mapping)
    assert clean["mitra_pengelola"]=="PT. Fictional Operator"
    assert "standardized_mitra_pengelola_spelling" in issues and clean["kpi_included"]==1
    for vendor in ("CV. Fictional Operator", "PT. Another Vendor", ""):
        result,*_=cleaner.clean_row("2025-08","ASK_2025-08.xlsx",2,
                                  {**source,"mitra pengelola":vendor},grapari_mapping=mapping)
        assert result["mitra_pengelola"]==vendor
    deferred,*_=cleaner.clean_row("2025-08","ASK_2025-08.xlsx",2,source,grapari_mapping=mapping,
                                  deferred_operator_units=("grapari test",))
    assert deferred["mitra_pengelola"]==source["mitra pengelola"]


def check_jan_nov_grapari_operator_uses_final_mapping():
    mapping = {"grapari test": {"unit_name": "GraPARI Test", "regional": "Region Test",
                               "area": "Area Test", "model": "MOMO", "unit_id": "TEST-UNIT",
                               "mitra_pengelola": "PT. Fictional Mapping Operator"}}
    source = {**BASE, "unit id": "TEST-UNIT", "nik siad": "TEST-MAPPING",
              "mitra pengelola": "CV. Fictional Previous Operator"}
    for period in ("2026-01", "2026-08", "2026-09", "2026-10", "2026-11"):
        clean, issues, *_ = cleaner.clean_row(period, f"ASK_{period}.xlsx", 2, source,
            grapari_mapping=mapping, deferred_operator_units=("grapari test",))
        assert clean["mitra_pengelola"] == mapping["grapari test"]["mitra_pengelola"]
        expected_issue = ("aligned_mitra_pengelola_grapari_mapping_sep_oct" if period in {"2026-09", "2026-10"}
                          else "aligned_mitra_pengelola_grapari_mapping_approved")
        assert expected_issue in issues
        assert clean["kpi_included"] == 1
    for period in ("2025-12", "2026-12"):
        clean, issues, *_ = cleaner.clean_row(period, f"ASK_{period}.xlsx", 2, source,
            grapari_mapping=mapping, deferred_operator_units=("grapari test",))
        assert clean["mitra_pengelola"] == source["mitra pengelola"]
        assert "aligned_mitra_pengelola_grapari_mapping_sep_oct" not in issues
        assert "aligned_mitra_pengelola_grapari_mapping_approved" not in issues
    unmatched, issues, *_ = cleaner.clean_row("2026-09", "ASK_2026-09.xlsx", 2,
        {**source, "unit name": "GraPARI Unknown"}, grapari_mapping=mapping)
    assert unmatched["mitra_pengelola"] == source["mitra pengelola"]
    assert "aligned_mitra_pengelola_grapari_mapping_sep_oct" not in issues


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


def check_contact_center_approved_operator():
    source = {**BASE, "nik siad": "TEST-CC-OPERATOR", "ctp": "Call Center",
              "business model": "Call Center", "unit name": "CC Test",
              "mitra pengelola": "", "unit third party": "PT Fictional CC Vendor"}
    for period in ("2026-01", "2026-11"):
        for channel in ("Call Center", "E-Care"):
            for raw_operator, third_party in (("", "PT Fictional CC Vendor"),
                                              ("PT Fictional Other", ""), ("", ""),
                                              ("PT. INFOMEDIA NUSANTARA", "PT Fictional Vendor")):
                row = {**source, "ctp": channel, "business model": channel,
                       "mitra pengelola": raw_operator, "unit third party": third_party}
                clean, issues, *_ = cleaner.clean_row(period, f"ASK_{period}.xlsx", 2, row)
                assert clean["mitra_pengelola"] == "PT. INFOMEDIA NUSANTARA"
                assert clean["kpi_included"] == 1
                assert "imputed_mitra_pengelola_siad_november" not in issues
                assert "sourced_call_center_mitra_from_third_party" not in issues
                assert "sourced_ecare_mitra_from_third_party" not in issues
                assert ("aligned_mitra_pengelola_contact_center_approved" in issues) == \
                       ((third_party or raw_operator) != "PT. INFOMEDIA NUSANTARA")
    serial = lambda day: str((day - date(1899, 12, 30)).days)
    siad_record = {"nik": "SIAD-OTHER", "full_name": "Fictional Agent",
                   "unit_id": "1", "unit_name": "CC Test", "ctp": "Call Center",
                   "company_or_vendor": "PT Fictional Staffing",
                   "contract_start_date": serial(date(2026, 1, 1)),
                   "contract_end_date": serial(date(2026, 12, 31))}
    reference = {"by_nik": {siad_record["nik"]: [siad_record]},
                 "by_name": {"fictional agent": [siad_record]}}
    reviewed, _, *_ = cleaner.clean_row("2026-11", "ASK_2026-11.xlsx", 2,
        {**source, "nik siad": "ASK-OTHER", "employee name": "Fictional Agent",
         "unit id": "1", "unit third party": ""}, november_identity_ref=reference)
    assert reviewed["identity_review"] == 1
    assert reviewed["mitra_pengelola"] == "PT. INFOMEDIA NUSANTARA"
    assert reviewed["siad_source"] == ""


if __name__ == "__main__":
    check_model_and_status()
    check_snapshot_status_requires_matching_identity()
    check_kpi_by_score_includes_zero_and_excludes_missing()
    check_regional_uses_master_spelling()
    check_duplicate_policy()
    check_non_grapari_unit_id_precedence()
    check_operator_source_and_export()
    check_approved_operator_scope()
    check_approved_unit_id_scope()
    check_approved_kpi_exclusion_scope()
    check_grapari_mapping_uses_final_operator()
    check_operator_alias_scope()
    check_operator_spelling_without_company_substitution()
    check_jan_nov_grapari_operator_uses_final_mapping()
    check_contact_center_approved_operator()
    print("ASK cleaning regression checks passed")

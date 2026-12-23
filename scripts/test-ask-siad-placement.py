"""Fictional regression cases for effective-month placement and identity changes."""
from copy import deepcopy
from ask_siad_placement import apply_decision, APPLIED, REVIEW
from ask_siad_placement import explanation

baseline = {"period": "2026-06", "nik_siad": "SYN-OLD", "employee_name": "Nama Fiksi",
            "unit_id": "OLD", "unit_name": "GraPARI Lama Fiksi", "kpi_included": 1,
            "attitude": "90", "skill": "91", "knowledge": "92", "skor_akhir": "90.9000",
            "identity_review": 0, "issues": "", "siad_source": "", "segment": "TOMO"}
source = {"nik siad": "SYN-OLD", "unit id": "OLD", "unit name": "GraPARI Lama Fiksi"}
target = {"nik_siad": "SYN-NEW", "unit_id": "NEW", "unit_name": "GraPARI Baru Fiksi",
          "ctp": "GraPARI", "area": "Area 2", "regional": "Regional Fiksi", "business_model": "MOMO",
          "mitra_pengelola": "PT Fiksi"}
master = {"grapari baru fiksi": {"unit_id": "NEW", "unit_name": "GraPARI Baru Fiksi",
          "area": "Area 2", "regional": "Regional Fiksi", "model": "MOMO", "mitra_pengelola": "PT Fiksi"}}
rule = {"action": "apply", "start_date": "2026-06-22", "raw_match": source,
        "clean_match": {k: baseline[k] for k in ("nik_siad", "unit_id", "unit_name", "kpi_included")}, "target": target}
for period in ("2026-06", "2026-07", "2026-11"):
    clean = {**baseline, "period": period}; issues = []
    apply_decision(clean, issues, source, rule, master, {})
    assert clean["nik_siad"] == "SYN-NEW" and clean["unit_id"] == "NEW"
    assert clean["segment"] == "MOMO" and APPLIED in issues
    for key in ("attitude", "skill", "knowledge", "skor_akhir", "kpi_included"):
        assert clean[key] == baseline[key]
clean = {**baseline, "period": "2026-05"}
try:
    apply_decision(clean, [], source, rule, master, {})
except ValueError:
    assert clean["unit_id"] == "OLD" and clean["nik_siad"] == "SYN-OLD"
else:
    raise AssertionError("Pre-start changes must fail")
clean = deepcopy(baseline); issues = []
apply_decision(clean, issues, source, {**rule, "action": "review"}, master, {})
assert clean["unit_id"] == "OLD" and clean["nik_siad"] == "SYN-OLD" and REVIEW in issues
try:
    apply_decision(deepcopy(baseline), [], {**source, "nik siad": "OTHER"}, rule, master, {})
except ValueError:
    pass
else:
    raise AssertionError("A changed raw identity must not inherit a prior decision")
same_nik = deepcopy(rule); same_nik["target"]["nik_siad"] = "SYN-OLD"
clean = deepcopy(baseline)
apply_decision(clean, [], source, same_nik, master, {})
assert clean["nik_siad"] == "SYN-OLD" and clean["unit_id"] == "NEW"
november_rule = {**rule, "siad_source": "SIAD 30NOV2026 clean.xlsx", "method": "Fictional linked identity"}
clean = deepcopy(baseline)
apply_decision(clean, [], source, november_rule, master, {})
assert clean["siad_source"] == "SIAD 30NOV2026 clean.xlsx"
assert "SIAD 30NOV2026 clean.xlsx" in explanation(november_rule)
assert "07DES2026" not in explanation(november_rule)
history_rule = {**november_rule, "siad_source": "SIAD 23NOV2026 clean.xlsx", "start_date": "2025-12-29"}
clean = {**baseline, "period": "2026-01"}
apply_decision(clean, [], source, history_rule, master, {})
assert clean["unit_id"] == "NEW" and clean["siad_source"] == "SIAD 23NOV2026 clean.xlsx"
assert "2025-12" in explanation(history_rule)
name_rule = {"action": "name", "raw_match": source, "clean_match": rule["clean_match"],
             "reference_nik": "SYN-OLD", "target_name": "Nama Lengkap Fiksi"}
clean = deepcopy(baseline); issues = [REVIEW]
apply_decision(clean, issues, source, name_rule, {}, {})
assert clean["employee_name"] == "Nama Lengkap Fiksi" and REVIEW not in issues
for key in baseline:
    if key not in {"employee_name", "issues"}:
        assert clean[key] == baseline[key]
clean = deepcopy(baseline); issues = [REVIEW]
apply_decision(clean, issues, source, {**name_rule, "remaining_review_reason": "No active record"}, {}, {})
assert clean["employee_name"] == "Nama Lengkap Fiksi" and REVIEW in issues
clean = deepcopy(baseline); issues = [REVIEW]
confirmed = {**name_rule, "action": "nik", "reference_nik": "SYN-NEW", "target_nik": "SYN-NEW"}
apply_decision(clean, issues, source, confirmed, {}, {})
assert clean["nik_siad"] == "SYN-NEW" and clean["employee_name"] == baseline["employee_name"]
for key in ("unit_id", "unit_name", "skor_akhir", "attitude", "skill", "knowledge"):
    assert clean[key] == baseline[key]
print("PASS: apply from start month, preserve earlier history and scores, handle old/new NIK, flag reviews, reject stale identities.")

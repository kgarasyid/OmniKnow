"""Apply auditable, row-scoped SIAD placement decisions after ordinary ASK cleaning."""
import hashlib
import json
from datetime import date
from pathlib import Path

MANIFEST = Path("private-data/mapping/mapping final/ask-approved-siad-placement-corrections.json")
SOURCE = Path("private-data/data siad/SIAD 07DES2026 clean.xlsx")
APPLIED = "placement_siad_start_approved"
REVIEW = "placement_siad_needs_review"
NAME = "name_siad07_approved"
NIK = "nik_siad07_confirmed"


def load_decisions():
    if not MANIFEST.exists():
        return {}
    payload = json.loads(MANIFEST.read_text())
    if payload["siad_source"] != SOURCE.name or hashlib.sha256(SOURCE.read_bytes()).hexdigest() != payload["source_sha256"]:
        raise ValueError("Placement decisions do not match the authorized SIAD 7 December snapshot")
    sources = {SOURCE.name}
    for item in payload.get("additional_sources", []):
        path = Path(item["path"])
        if hashlib.sha256(path.read_bytes()).hexdigest() != item["sha256"]:
            raise ValueError("Additional placement source checksum changed")
        sources.add(path.name)
    if any(r.get("siad_source", SOURCE.name) not in sources for r in payload["decisions"]):
        raise ValueError("Placement decision references an unverified SIAD source")
    result = {(r["period"], r["excel_row"]): r for r in payload["decisions"]}
    if len(result) != len(payload["decisions"]):
        raise ValueError("Duplicate placement decision rows")
    return result


def apply_decision(clean, issues, source, decision, grapari, non_grapari):
    if not decision:
        return
    if any(str(source.get(k, "")).strip() != v for k, v in decision["raw_match"].items()):
        raise ValueError("Placement decision no longer matches the raw ASK row")
    if any(str(clean[k]) != str(v) for k, v in decision["clean_match"].items()):
        raise ValueError("Placement decision no longer matches the baseline clean identity and unit")
    if decision["action"] == "nik":
        if not decision["target_nik"] or decision["target_nik"] != decision["reference_nik"]:
            raise ValueError("Confirmed NIK must match the explicitly reviewed SIAD record")
        clean["nik_siad"] = decision["target_nik"]
        issues[:] = [issue for issue in issues if issue != REVIEW]
        issues.append(NIK)
        if decision.get("remaining_review_reason"):
            issues.append(REVIEW)
        clean["issues"] = "|".join(issues)
        return
    if decision["action"] == "name":
        if decision["reference_nik"] != clean["nik_siad"] or not decision["target_name"]:
            raise ValueError("Name correction requires the exact same SIAD NIK")
        clean["employee_name"] = decision["target_name"]
        issues[:] = [issue for issue in issues if issue != REVIEW]
        issues.append(NAME)
        if decision.get("remaining_review_reason"):
            issues.append(REVIEW)
        clean["issues"] = "|".join(issues)
        return
    if decision["action"] == "review":
        issues.append(REVIEW)
        clean["issues"] = "|".join(issues)
        return
    if clean["period"] < date.fromisoformat(decision["start_date"]).strftime("%Y-%m"):
        raise ValueError("A placement change cannot precede its start month")
    target = decision["target"]
    if target["ctp"] == "GraPARI":
        master = (grapari or {}).get(target["unit_name"].strip().casefold())
        fields = [("unit_id", "unit_id"), ("unit_name", "unit_name"), ("area", "area"),
                  ("regional", "regional"), ("business_model", "model"), ("mitra_pengelola", "mitra_pengelola")]
    else:
        master = (non_grapari or {}).get(target["unit_id"])
        fields = [("unit_name", "unit_name"), ("area", "area"), ("regional", "regional"),
                  ("business_model", "model"), ("ctp", "ctp")]
        if target["mitra_pengelola"] != "PT. INFOMEDIA NUSANTARA":
            raise ValueError("Invalid Contact Center unit operator")
    if not master or any(target[a] != master[b] for a, b in fields):
        raise ValueError("Placement target no longer agrees with the final unit mapping")
    if not target["nik_siad"]:
        raise ValueError("Placement target requires a SIAD NIK")
    clean.update(target)
    clean["segment"] = target["business_model"] if target["ctp"] == "GraPARI" else {"Call Center": "Call In", "E-Care": "E-Care"}[target["ctp"]]
    clean["siad_source"] = decision.get("siad_source", SOURCE.name)
    clean["identity_review"] = 0
    resolved = {"missing_unit_id", "missing_nik_siad", "unmapped_grapari_unit",
                "unit_channel_mismatch", "ctp_business_model_mismatch", "siad_unit_conflict"}
    issues[:] = [issue for issue in issues if issue not in resolved]
    issues.append(APPLIED)
    clean["issues"] = "|".join(issues)


def explanation(decision, issue=None):
    source = decision.get("siad_source", SOURCE.name)
    if decision["action"] == "nik":
        if issue == REVIEW:
            return decision["remaining_review_reason"]
        return (f"NIK {decision['clean_match']['nik_siad']} dikoreksi menjadi {decision['target_nik']} "
                "sesuai konfirmasi pengguna dan kandidat SIAD 07DES2026. Nilai raw dipertahankan; baris tidak dihapus.")
    if decision["action"] == "name":
        if issue == REVIEW:
            return "Nama sudah disamakan pada NIK yang sama; penempatan belum diubah: " + decision["remaining_review_reason"]
        return (f"Nama {decision['clean_match']['employee_name']} disamakan menjadi {decision['target_name']} "
                f"berdasarkan NIK yang sama {decision['reference_nik']} pada SIAD 07DES2026. Unit, NIK, skor, KPI, dan raw dipertahankan.")
    if decision["action"] == "review":
        return "Belum diubah: " + decision["reason"] + f". Acuan {source}; data raw tetap di Kolom Terpilih."
    before = decision["clean_match"]
    target = decision["target"]
    return (f"Mulai bulan {decision['start_date'][:7]} mengikuti {source} (start date {decision['start_date']}). "
            f"Unit {before['unit_name']} menjadi {target['unit_name']}; NIK {before['nik_siad']} menjadi {target['nik_siad']}. "
            f"Metode identitas: {decision['method']}. ID, mitra, model, wilayah mengikuti mapping final; nilai raw dipertahankan.")

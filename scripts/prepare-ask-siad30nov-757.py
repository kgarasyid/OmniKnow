"""Replace only the original 757 people's placement decisions from the archived baseline.

Preserve other approvals, score fields and KPI policy. No database operations.
"""
import csv
import hashlib
import io
import json
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path

from ask_siad_placement import MANIFEST, SOURCE
from grapari_mapping import load_grapari_mapping, load_non_grapari_mapping, normalize_unit_key
from xlsx_rows import xlsx_rows

BASE = Path("private-data/ask-clean-2026")
ARCHIVE = BASE / "archive-before-approved-siad07-20261216-165710.zip"
NOV = Path("private-data/data siad/SIAD 30NOV2026 clean.xlsx")
OUT = Path("private-data/ask-review-siad-jan-nov/siad30nov-reapplied-757")
LIST = Path("private-data/ask-review-siad-jan-nov/Review_757_NIK_Menurut_Start_Date_SIAD.csv")


def records(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def norm(text):
    return " ".join(text.upper().split())


def date_value(value):
    if not value:
        return ""
    try:
        return (datetime(1899, 12, 30) + timedelta(days=float(value))).date().isoformat()
    except (ValueError, OverflowError):
        return ""


def load_siad(path, sheet):
    rows = iter(xlsx_rows(path, sheet))
    headers = next(rows)
    result = defaultdict(list)
    for number, cells in enumerate(rows, 2):
        r = {label: cells.get(column, "") for column, label in headers.items()}
        r.update(start=date_value(r.get("contract_start_date", "")),
                 end=date_value(r.get("contract_end_date", "")), source_row=number)
        if r.get("nik"):
            result[r["nik"]].append(r)
    return result


def main():
    if (OUT / "plan-summary.json").exists():
        raise ValueError("Plan already exists; do not overwrite the archived approved manifest")
    people = records(LIST)
    scope = {p["nik"] for p in people}
    assert len(scope) == 757
    old = json.loads(MANIFEST.read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    backup = OUT / "before-siad30nov-reapply.zip"
    with zipfile.ZipFile(backup, "w", zipfile.ZIP_DEFLATED) as z:
        for month in range(1, 12):
            for f in (BASE / f"2026-{month:02d}").iterdir():
                if f.is_file():
                    z.write(f, str(f))
        z.write(MANIFEST, str(MANIFEST))
    (OUT / "manifest-before.json").write_text(json.dumps(old, ensure_ascii=False, indent=2) + "\n")
    nov = load_siad(NOV, "v_idam_202611301604")
    dec = load_siad(SOURCE, "v_idam_202612070920")
    names = defaultdict(list)
    for rows in nov.values():
        for r in rows:
            names[norm(r["full_name"])].append(r)
    grapari, other = load_grapari_mapping(), load_non_grapari_mapping()
    decisions, audit, scoped_keys = [], [], set()
    baseline_by_month = {}
    with zipfile.ZipFile(ARCHIVE) as z:
        for month in range(1, 12):
            period = f"2026-{month:02d}"
            clean = list(csv.DictReader(io.StringIO(z.read(f"{period}/clean_rows.csv").decode("utf-8-sig"))))
            raw = {r["excel_row"]: r for r in records(BASE / period / "selected_columns.csv")}
            baseline_by_month[period] = clean
            for row in clean:
                if row["nik_siad"] not in scope:
                    continue
                key = (period, int(row["excel_row"]))
                scoped_keys.add(key)
                source = raw[row["excel_row"]]
                rule = {"period": period, "excel_row": key[1], "siad_source": NOV.name,
                        "raw_match": {k: source.get(k, "") for k in ("nik siad", "unit id", "unit name")},
                        "clean_match": {k: row[k] for k in ("nik_siad", "employee_name", "unit_id", "unit_name", "kpi_included")},
                        "action": "review"}
                info = {"nik_awal": row["nik_siad"], "nama": row["employee_name"], "period": period,
                        "excel_row": key[1], "unit_lama": row["unit_name"], "nik_tujuan": "",
                        "unit_tujuan": "", "start_date": "", "end_date": "", "status_siad": "",
                        "action": "review", "reason": ""}
                refs = [r for r in nov[row["nik_siad"]] if norm(r["full_name"]) == norm(row["employee_name"])]
                if len(refs) != 1:
                    info["reason"] = "NIK dan nama tidak menunjuk satu identitas SIAD 30 November"
                else:
                    ref = refs[0]
                    # A different NIK needs both the same name and an independent contact link.
                    def linked(a, b):
                        return bool((a.get("phone") and a["phone"] == b.get("phone")) or
                                    (a.get("email") and a["email"].casefold() == b.get("email", "").casefold()))
                    newer = [r for r in names[norm(ref["full_name"])]
                             if r["nik"] != ref["nik"] and r.get("employee_status") == "1"
                             and r["start"] and r["start"][:7] <= period and linked(ref, r)]
                    if ref.get("employee_status") == "0" and newer:
                        if len(newer) == 1:
                            ref = newer[0]
                        else:
                            info["reason"] = "Lebih dari satu kandidat NIK baru terhubung"
                    info.update(nik_tujuan=ref["nik"], unit_tujuan=ref["unit_name"], start_date=ref["start"],
                                end_date=ref["end"], status_siad=ref.get("employee_status", ""))
                    rule.update(reference_nik=ref["nik"], reference_row=ref["source_row"],
                                reference_unit=ref["unit_name"], start_date=ref["start"],
                                method="NIK dan nama sama; status snapshot tidak menggugurkan riwayat" if ref["nik"] == row["nik_siad"]
                                else "NIK lama-baru; nama dan kontak sama")
                    if not info["reason"]:
                        if not ref["start"] or not ref["end"]:
                            info["reason"] = "Tanggal kontrak tidak lengkap; bulan penempatan belum pasti"
                        elif period < ref["start"][:7]:
                            info.update(action="preserve_before_start", reason="Sebelum bulan mulai penempatan; pertahankan data lama")
                        elif period > ref["end"][:7]:
                            info["reason"] = "Bulan ASK melewati akhir kontrak SIAD; perlu konfirmasi riwayat"
                        elif row["nik_siad"] == "23249111" and period == "2026-05" and key[1] == 3218:
                            info.update(action="preserve_approved_duplicate",
                                        reason="Baris Central Park tetap disimpan di luar KPI; pengguna sudah memilih baris Emporium Pluit Mei")
                        else:
                            later = [r for r in dec.get(ref["nik"], []) if norm(r["full_name"]) == norm(ref["full_name"])]
                            if any(r["unit_id"] != ref["unit_id"] and r["start"] == ref["start"] for r in later):
                                info["reason"] = "Unit SIAD 30 Nov dan 7 Des berbeda tetapi start date sama; tanggal mutasi belum pasti"
                            else:
                                master = grapari.get(normalize_unit_key(ref["unit_name"]))
                                if master:
                                    target = {"nik_siad": ref["nik"], "unit_id": master["unit_id"], "unit_name": master["unit_name"],
                                              "ctp": "GraPARI", "area": master["area"], "regional": master["regional"],
                                              "business_model": master["model"], "mitra_pengelola": master["mitra_pengelola"]}
                                elif ref["unit_id"] in other:
                                    master = other[ref["unit_id"]]
                                    target = {"nik_siad": ref["nik"], "unit_id": ref["unit_id"], "unit_name": master["unit_name"],
                                              "ctp": master["ctp"], "area": master["area"], "regional": master["regional"],
                                              "business_model": master["model"], "mitra_pengelola": "PT. INFOMEDIA NUSANTARA"}
                                else:
                                    target = None
                                if not target or not all(target.values()):
                                    info["reason"] = "Unit tujuan SIAD belum tersedia lengkap di mapping final"
                                elif row["excluded_quality_reason"]:
                                    info["reason"] = "Baris memiliki masalah kualitas; perlu review sebelum mengubah penempatan"
                                elif all(str(row[k]) == str(v) for k, v in target.items()):
                                    info.update(action="already_matches", reason="Data lama sudah sesuai SIAD dan mapping")
                                else:
                                    rule.update(action="apply", target=target)
                                    info.update(action="apply", reason=rule["method"])
                if info["action"] == "review":
                    rule["reason"] = info["reason"]
                if info["action"] in {"review", "apply"}:
                    decisions.append(rule)
                audit.append(info)
    retained = [r for r in old["decisions"] if (r["period"], r["excel_row"]) not in scoped_keys]
    # Check collisions against the complete projected month, including retained approvals.
    combined = {(r["period"], r["excel_row"]): r for r in retained + decisions}
    collision_keys = set()
    for period, rows in baseline_by_month.items():
        identities = []
        for row in rows:
            key = (period, int(row["excel_row"]))
            d = combined.get(key, {})
            nik = d.get("target", {}).get("nik_siad", row["nik_siad"]) if d.get("action") == "apply" else d.get("target_nik", row["nik_siad"]) if d.get("action") == "nik" else row["nik_siad"]
            identities.append((key, nik))
        counts = Counter(n for _, n in identities if n)
        for key, nik in identities:
            d = combined.get(key, {})
            if key in scoped_keys and d.get("action") == "apply" and counts[nik] > 1:
                collision_keys.add(key)
    for r in decisions:
        if (r["period"], r["excel_row"]) in collision_keys:
            r.update(action="review", reason="NIK tujuan menjadi duplikat pada bulan yang sama; penempatan dipertahankan dulu")
            for info in audit:
                if (info["period"], info["excel_row"]) == (r["period"], r["excel_row"]):
                    info.update(action="review", reason=r["reason"])
    updated = {**old, "additional_sources": [{"path": str(NOV), "sha256": hashlib.sha256(NOV.read_bytes()).hexdigest()}],
               "policy_757": "SIAD 30 Nov; preserve baseline before start; ambiguous movements retained for review; inactive historical records allowed",
               "decisions": retained + decisions}
    MANIFEST.write_text(json.dumps(updated, ensure_ascii=False, indent=2) + "\n")
    with (OUT / "Rincian_757_Per_Bulan.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, list(audit[0])); w.writeheader(); w.writerows(audit)
    statuses = Counter(r["action"] for r in audit)
    report = {"people": len(scope), "scope_rows": len(scoped_keys), "row_actions": dict(statuses),
              "review_reasons": dict(Counter(r["reason"] for r in audit if r["action"] == "review")),
              "retained_other_decisions": len(retained), "new_decisions": len(decisions),
              "backup": str(backup)}
    (OUT / "plan-summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

"""Apply the user's explicit start-month rule to the 77 remaining review identities."""
import csv
import hashlib
import importlib.util
import io
import json
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

from ask_siad_placement import MANIFEST
from grapari_mapping import load_grapari_mapping, load_non_grapari_mapping, normalize_unit_key

spec = importlib.util.spec_from_file_location("siad30_planner", Path(__file__).with_name("prepare-ask-siad30nov-757.py"))
util = importlib.util.module_from_spec(spec)
spec.loader.exec_module(util)
BASE = util.BASE
NOV23 = Path("private-data/data siad/SIAD 23NOV2026 clean.xlsx")
OUT = Path("private-data/ask-review-siad-jan-nov/siad77-start-date-final")


def main():
    if (OUT / "plan-summary.json").exists():
        raise ValueError("Existing plan must not be overwritten")
    old = json.loads(MANIFEST.read_text())
    a = util.load_siad(NOV23, "v_idam_202611231001")
    b = util.load_siad(util.NOV, "v_idam_202611301604")
    def find(index, nik):
        direct = index.get(nik, [])
        if direct:
            return direct
        return [r for k, rows in index.items() if k.lstrip("0") == nik.lstrip("0") for r in rows]
    categories, refs = {}, {}
    people = util.records(Path("private-data/ask-review-siad-jan-nov/siad23-30-contract-history/Perlu_Review_Terkini.csv"))
    assert len(people) == 77
    for p in people:
        nik = p["nik_awal"]
        history = nik in {"23255290", "25287728"}
        candidates = find(a if history else b, nik)
        if len(candidates) != 1:
            raise ValueError("Remaining review identity must have exactly one SIAD reference")
        categories[nik] = "contract_history_23nov" if history else "start_month_30nov"
        refs[nik] = candidates[0]
    assert len(categories) == 77
    OUT.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT / "before-77-start-date.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for month in range(1, 12):
            for p in (BASE / f"2026-{month:02d}").iterdir():
                if p.is_file():
                    z.write(p, str(p))
        z.write(MANIFEST, str(MANIFEST))
    gp, other = load_grapari_mapping(), load_non_grapari_mapping()
    new, audit, keys, baseline = [], [], set(), {}
    with zipfile.ZipFile(util.ARCHIVE) as z:
        for month in range(1, 12):
            period = f"2026-{month:02d}"
            rows = list(csv.DictReader(io.StringIO(z.read(f"{period}/clean_rows.csv").decode("utf-8-sig"))))
            baseline[period] = rows
            raw = {r["excel_row"]: r for r in util.records(BASE / period / "selected_columns.csv")}
            for row in rows:
                nik = row["nik_siad"]
                if nik not in categories:
                    continue
                ref, category = refs[nik], categories[nik]
                key = (period, int(row["excel_row"]))
                keys.add(key)
                source = NOV23 if category == "contract_history_23nov" else util.NOV
                rule = {"period": period, "excel_row": key[1], "siad_source": source.name,
                        "raw_match": {k: raw[row["excel_row"]].get(k, "") for k in ("nik siad", "unit id", "unit name")},
                        "clean_match": {k: row[k] for k in ("nik_siad", "employee_name", "unit_id", "unit_name", "kpi_included")},
                        "action": "review", "reference_nik": ref["nik"], "reference_row": ref["source_row"],
                        "start_date": ref["start"], "reference_unit": ref["unit_name"],
                        "method": "Aturan start date disetujui pengguna; riwayat SIAD 23 Nov" if category == "contract_history_23nov" else "Aturan start date SIAD 30 Nov disetujui pengguna; perbedaan snapshot bukan penghalang"}
                info = {"nik_awal": nik, "nama": row["employee_name"], "period": period, "excel_row": key[1],
                        "category": category, "unit_lama": row["unit_name"], "nik_tujuan": ref["nik"],
                        "unit_tujuan": ref["unit_name"], "start_date": ref["start"], "end_date": ref["end"],
                        "siad_source": source.name, "action": "review", "reason": ""}
                if util.norm(ref["full_name"]) not in {util.norm(x) for x in row["employee_name"].split("|")}:
                    info["reason"] = "NIK dan nama belum cocok pasti dengan referensi"
                elif not ref["start"]:
                    info["reason"] = "Start date SIAD tidak tersedia"
                elif period < ref["start"][:7]:
                    info.update(action="preserve_before_start", reason="Sebelum bulan mulai; pertahankan ASK lama")
                else:
                    master = gp.get(normalize_unit_key(ref["unit_name"]))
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
                        info["reason"] = "Unit referensi belum tersedia lengkap di mapping final"
                    elif row["excluded_quality_reason"]:
                        info["reason"] = "Kualitas baris perlu review sebelum penyesuaian"
                    elif all(str(row[k]) == str(v) for k, v in target.items()):
                        info.update(action="already_matches", reason="ASK lama sudah sesuai referensi dan mapping")
                    else:
                        rule.update(action="apply", target=target)
                        info.update(action="apply", reason=rule["method"])
                if info["action"] == "review":
                    rule["reason"] = info["reason"]
                if info["action"] in {"review", "apply"}:
                    new.append(rule)
                audit.append(info)
    retained = [r for r in old["decisions"] if (r["period"], r["excel_row"]) not in keys]
    combined = {(r["period"], r["excel_row"]): r for r in retained + new}
    collisions = set()
    for period, rows in baseline.items():
        projected = []
        for row in rows:
            key = (period, int(row["excel_row"]))
            d = combined.get(key, {})
            target_nik = d["target"]["nik_siad"] if d.get("action") == "apply" else d["target_nik"] if d.get("action") == "nik" else row["nik_siad"]
            projected.append((key, target_nik))
        counts = Counter(n for _, n in projected if n)
        collisions.update(key for key, n in projected if key in keys and combined.get(key, {}).get("action") == "apply" and counts[n] > 1)
    for rule in new:
        key = (rule["period"], rule["excel_row"])
        if key in collisions:
            rule.update(action="review", reason="NIK target akan menjadi duplikat pada bulan ini; pertahankan ASK lama")
            info = next(r for r in audit if (r["period"], r["excel_row"]) == key)
            info.update(action="review", reason=rule["reason"])
    extra = [r for r in old.get("additional_sources", []) if r["path"] != str(NOV23)]
    extra.append({"path": str(NOV23), "sha256": hashlib.sha256(NOV23.read_bytes()).hexdigest()})
    updated = {**old, "additional_sources": extra, "remaining_77_policy": "User-approved start month only: preserve archived ASK before start; use SIAD from start; mapping required; no snapshot-unit-conflict or contract-end gate; keep existing KPI", "decisions": retained + new}
    MANIFEST.write_text(json.dumps(updated, ensure_ascii=False, indent=2) + "\n")
    with (OUT / "Rincian_Penyesuaian_Kontrak.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, list(audit[0])); w.writeheader(); w.writerows(audit)
    report = {"people_categories": dict(Counter(categories.values())), "scope_rows": len(keys),
              "row_actions": dict(Counter(r["action"] for r in audit)),
              "review_reasons": dict(Counter(r["reason"] for r in audit if r["action"] == "review"))}
    (OUT / "plan-summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

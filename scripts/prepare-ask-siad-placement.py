"""Prepare private row-scoped placement decisions using SIAD 7 December only.

Run before regeneration, while clean_rows.csv still contains the reviewed baseline.
"""
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path

from ask_siad_placement import MANIFEST, SOURCE
from grapari_mapping import load_grapari_mapping, load_non_grapari_mapping, normalize_unit_key
from xlsx_rows import xlsx_rows

BASE = Path("private-data/ask-clean-2026")
OUT = Path("private-data/ask-review-siad-jan-nov/siad07-approved-placement")
norm = lambda text: " ".join(text.upper().split())


def phone(text):
    digits = re.sub(r"\D", "", text)
    return "62" + digits[1:] if digits.startswith("0") else "62" + digits if digits.startswith("8") else digits


def linked(a, b):
    return bool((a["phone"] and b["phone"] and phone(a["phone"]) == phone(b["phone"])) or
                (a["email"] and b["email"] and a["email"].casefold() == b["email"].casefold()))


def start_date(text):
    try:
        return (datetime(1899, 12, 30) + timedelta(days=float(text))).date().isoformat() if text else ""
    except (ValueError, OverflowError):
        return ""


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def main():
    if MANIFEST.exists():
        raise ValueError("Active placement manifest already exists; preserve the baseline before replanning")
    grapari = load_grapari_mapping()
    other = load_non_grapari_mapping()
    by_nik, by_name, zero_keys = defaultdict(list), defaultdict(list), defaultdict(set)
    rows = iter(xlsx_rows(SOURCE, "v_idam_202612070920"))
    header = {value: key for key, value in next(rows).items()}
    for number, cells in enumerate(rows, 2):
        record = {key: cells.get(header[key], "").strip() for key in
                  ("nik", "full_name", "unit_id", "unit_name", "employee_status", "phone", "email", "contract_start_date")}
        record["start_date"] = start_date(record["contract_start_date"])
        record["source_row"] = number
        by_nik[record["nik"]].append(record)
        by_name[norm(record["full_name"])].append(record)
        zero_keys[record["nik"].lstrip("0")].add(record["nik"])
    decisions, preserved, all_rows = [], Counter(), []
    for month in range(1, 12):
        period = f"2026-{month:02d}"
        raw = {r["excel_row"]: r for r in read_csv(BASE / period / "selected_columns.csv")}
        cleaned = read_csv(BASE / period / "clean_rows.csv")
        period_decisions = []
        for clean in cleaned:
            original = raw[clean["excel_row"]]
            rule = {"period": period, "excel_row": int(clean["excel_row"]),
                    "raw_match": {k: original.get(k, "") for k in ("nik siad", "unit id", "unit name")},
                    "clean_match": {k: clean[k] for k in ("nik_siad", "employee_name", "unit_id", "unit_name", "kpi_included")},
                    "action": "review"}
            anchors = by_nik.get(clean["nik_siad"], [])
            method = "NIK dan nama sama"
            if not anchors:
                keys = zero_keys.get(clean["nik_siad"].lstrip("0"), set()) if clean["nik_siad"] else set()
                if len(keys) == 1:
                    anchors = by_nik[next(iter(keys))]
                    method = "NIK berbeda nol depan; nama sama"
            anchors = [r for r in anchors if norm(r["full_name"]) == norm(clean["employee_name"])]
            if not anchors:
                rule["reason"] = "NIK dan nama ASK belum terhubung pasti ke SIAD"
                period_decisions.append(rule)
                continue
            candidates = [r for r in anchors if r["employee_status"] == "1"]
            if not candidates:
                candidates = [b for a in anchors for b in by_name[norm(a["full_name"])]
                              if b["employee_status"] == "1" and linked(a, b)]
                method = "NIK lama ke baru; nama dan telepon/email cocok"
            options = {(r["nik"], r["unit_id"], r["unit_name"], r["start_date"]): r for r in candidates}
            if len(options) != 1:
                rule["reason"] = "Tidak ada NIK aktif 1 yang terhubung" if not options else "Beberapa NIK atau penempatan aktif yang mungkin"
                period_decisions.append(rule)
                continue
            reference = next(iter(options.values()))
            rule.update({"method": method, "start_date": reference["start_date"],
                         "reference_nik": reference["nik"], "reference_unit": reference["unit_name"],
                         "reference_row": reference["source_row"]})
            if not reference["start_date"]:
                rule["reason"] = "Tanggal mulai kontrak SIAD kosong atau tidak valid"
                period_decisions.append(rule)
                continue
            if period < reference["start_date"][:7]:
                preserved[period] += 1
                continue
            master = grapari.get(normalize_unit_key(reference["unit_name"]))
            if master:
                target = {"nik_siad": reference["nik"], "unit_id": master["unit_id"], "unit_name": master["unit_name"],
                          "ctp": "GraPARI", "area": master["area"], "regional": master["regional"],
                          "business_model": master["model"], "mitra_pengelola": master["mitra_pengelola"]}
            elif reference["unit_id"] in other:
                master = other[reference["unit_id"]]
                target = {"nik_siad": reference["nik"], "unit_id": reference["unit_id"], "unit_name": master["unit_name"],
                          "ctp": master["ctp"], "area": master["area"], "regional": master["regional"],
                          "business_model": master["model"], "mitra_pengelola": "PT. INFOMEDIA NUSANTARA"}
            else:
                rule["reason"] = "Unit tujuan aktif SIAD tidak tersedia di mapping final"
                period_decisions.append(rule)
                continue
            if all(str(clean[k]) == str(v) for k, v in target.items()):
                continue
            if not all(target.values()) or clean["excluded_quality_reason"]:
                rule["reason"] = "Tujuan mapping belum lengkap atau baris memiliki pengecualian kualitas yang perlu review"
                period_decisions.append(rule)
                continue
            rule.update({"action": "apply", "target": target})
            period_decisions.append(rule)
        proposed = {str(r["excel_row"]): r for r in period_decisions if r["action"] == "apply"}
        resulting = Counter(proposed[r["excel_row"]]["target"]["nik_siad"] if r["excel_row"] in proposed else r["nik_siad"] for r in cleaned)
        for rule in period_decisions:
            if rule["action"] == "apply" and resulting[rule["target"]["nik_siad"]] > 1:
                rule["action"] = "review"
                rule["reason"] = "NIK tujuan akan menjadi duplikat pada bulan ASK ini"
        decisions.extend(period_decisions)
        all_rows.extend(cleaned)
    payload = {"siad_source": SOURCE.name, "source_sha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
               "policy": "Preserve before start month; apply active SIAD NIK and master-mapped placement from start month onward", "decisions": decisions}
    OUT.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    public = []
    for r in decisions:
        target = r.get("target", {})
        public.append({"period": r["period"], "excel_row": r["excel_row"], "nama": r["clean_match"]["employee_name"],
                       "nik_sebelum": r["clean_match"]["nik_siad"], "nik_siad_tujuan": target.get("nik_siad", r.get("reference_nik", "")),
                       "unit_sebelum": r["clean_match"]["unit_name"], "unit_siad_tujuan": target.get("unit_name", r.get("reference_unit", "")),
                       "start_date": r.get("start_date", ""), "action": r["action"], "alasan": r.get("reason", r.get("method", ""))})
    for filename, rows in (("Perubahan_Dan_Review_SIAD07.csv", public),
                           ("Perlu_Review_Belum_Diubah.csv", [r for r in public if r["action"] == "review"])):
        with (OUT / filename).open("w", encoding="utf-8-sig", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=list(public[0]))
            writer.writeheader(); writer.writerows(rows)
    applied = [r for r in decisions if r["action"] == "apply"]
    report = {"rows": len(all_rows), "apply_rows": len(applied), "apply_people": len({r["clean_match"]["nik_siad"] for r in applied}),
              "nik_change_rows": sum(r["clean_match"]["nik_siad"] != r["target"]["nik_siad"] for r in applied),
              "review_rows": sum(r["action"] == "review" for r in decisions),
              "review_reasons": dict(Counter(r["reason"] for r in decisions if r["action"] == "review")),
              "before_start_preserved": sum(preserved.values()),
              "monthly_apply": dict(Counter(r["period"] for r in applied))}
    (OUT / "plan-summary.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()

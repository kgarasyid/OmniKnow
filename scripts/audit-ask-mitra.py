"""Audit two distinct raw ASK partner fields without changing raw/clean data.

Usage: python3 -B scripts/audit-ask-mitra.py PAYLOAD.json
The payload is private input to the spreadsheet audit builder.
"""
from collections import Counter, defaultdict
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import re
import sys

from grapari_mapping import load_grapari_mapping, normalize_unit_key, resolve_mapping_csv, _iter_mapping_rows

CATEGORIES = ["Sama persis", "Beda penulisan", "Berbeda setelah normalisasi",
              "Unit Third Party kosong", "Mitra Pengelola kosong", "Keduanya kosong"]

def company_key(value):
    # Preserve legal entity letters: PT and CV never become interchangeable.
    return re.sub(r"[^a-z0-9]", "", str(value).casefold())

def classify(third, mitra):
    if not third and not mitra:
        return CATEGORIES[5]
    if not third:
        return CATEGORIES[3]
    if not mitra:
        return CATEGORIES[4]
    if third == mitra:
        return CATEGORIES[0]
    if company_key(third) == company_key(mitra):
        return CATEGORIES[1]
    return CATEGORIES[2]

def variants(counter):
    return " | ".join(f"{name or '[kosong]'} ({n})" for name, n in counter.most_common())

def audit():
    spec = importlib.util.spec_from_file_location("ask_reader", Path(__file__).with_name("clean-ask-raw-final.py"))
    reader = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(reader)
    mapping = load_grapari_mapping()
    master_rows = list(_iter_mapping_rows(resolve_mapping_csv()))
    master_mitra = {normalize_unit_key(r.get("New Name GraPARI 2026", "")): r.get("Mitra Pengelola", "").strip()
                    for r in master_rows if r.get("New Name GraPARI 2026", "").strip()}
    detail = []
    monthly = {}
    grouped = {}
    pair_counts = Counter()
    pair_units = defaultdict(set)
    raw_hashes = {}
    for month in range(1, 12):
        period = f"2026-{month:02d}"
        source = reader.source_for_month(Path("private-data/ask-raw-2026"), period)
        raw_hashes[str(source)] = sha256(source.read_bytes()).hexdigest()
        rows = iter(reader.workbook_rows(source, "Data ASK"))
        _, header = next(rows)
        cols = {v.strip().casefold(): c for c, v in header.items() if v.strip()}
        assert {"mitra pengelola", "unit third party", "unit name", "unit id"} <= cols.keys()
        counts = Counter()
        for number, cells in rows:
            if not any(cells.values()):
                continue
            get = lambda key: cells.get(cols.get(key, ""), "").strip()
            raw_unit, uid = get("unit name"), get("unit id").removesuffix(".0")
            m = mapping.get(normalize_unit_key(raw_unit))
            unit = m["unit_name"] if m else raw_unit
            reference = master_mitra.get(normalize_unit_key(unit), "")
            third, mitra = get("unit third party"), get("mitra pengelola")
            status = classify(third, mitra)
            counts[status] += 1
            detail.append([period, uid, raw_unit, unit, get("ctp"), get("business model"),
                           third, mitra, status, company_key(third), company_key(mitra),
                           source.name, number, reference])
            identity = "ID:" + uid if uid else "NAME:" + normalize_unit_key(unit)
            key = (identity, period)
            group = grouped.setdefault(key, {"unit": unit, "id": uid, "raw_names": Counter(),
                "third": Counter(), "mitra": Counter(), "status": Counter(), "ctp": Counter(), "master": reference})
            group["raw_names"][raw_unit] += 1
            group["third"][third] += 1
            group["mitra"][mitra] += 1
            group["status"][status] += 1
            group["ctp"][get("ctp")] += 1
            pair = (period, third, mitra, status)
            pair_counts[pair] += 1
            pair_units[pair].add(unit)
        monthly[period] = counts
        print(period, dict(counts), flush=True)
    unit_months = []
    histories = defaultdict(list)
    for (identity, period), g in sorted(grouped.items(), key=lambda x: (x[0][1], x[1]["unit"])):
        third_keys = {company_key(v) for v in g["third"] if v}
        mitra_keys = {company_key(v) for v in g["mitra"] if v}
        observations = []
        if len(third_keys) > 1:
            observations.append("Lebih dari satu Unit Third Party terisi")
        if len(mitra_keys) > 1:
            observations.append("Lebih dari satu Mitra Pengelola terisi")
        if len(g["third"]) > len(third_keys) + int("" in g["third"]):
            observations.append("Variasi penulisan Unit Third Party")
        if len(g["mitra"]) > len(mitra_keys) + int("" in g["mitra"]):
            observations.append("Variasi penulisan Mitra Pengelola")
        unit_months.append([period, g["id"], g["unit"], variants(g["ctp"]), sum(g["status"].values()),
            variants(g["third"]), variants(g["mitra"]), len(third_keys), len(mitra_keys),
            g["status"][CATEGORIES[2]], g["third"][""], g["mitra"][""],
            "; ".join(observations) or "Tidak ada variasi teramati", g["master"]])
        histories[identity].append((period, g))
    transitions = []
    for identity, history in histories.items():
        history.sort(key=lambda v: v[0])
        for (before_month, before), (after_month, after) in zip(history, history[1:]):
            for field, label in [("third", "Unit Third Party"), ("mitra", "Mitra Pengelola")]:
                raw_before, raw_after = set(before[field]), set(after[field])
                norm_before = {company_key(v) for v in raw_before if v}
                norm_after = {company_key(v) for v in raw_after if v}
                if raw_before == raw_after:
                    continue
                if norm_before != norm_after:
                    kind = "Kosong/terisi berubah" if not norm_before or not norm_after else "Isi terisi berubah"
                elif ("" in raw_before) != ("" in raw_after):
                    kind = "Kelengkapan berubah"
                else:
                    kind = "Penulisan berubah"
                transitions.append([after["id"], after["unit"], before_month, after_month, label,
                                    variants(before[field]), variants(after[field]), kind])
    pairs = [[*key, count, len(pair_units[key]), " | ".join(sorted(pair_units[key]))]
             for key, count in sorted(pair_counts.items(), key=lambda x: (x[0][0], x[0][3], -x[1]))]
    totals = sum(monthly.values(), Counter())
    assert sum(totals.values()) == len(detail) == 58201
    for source, digest in raw_hashes.items():
        assert sha256(Path(source).read_bytes()).hexdigest() == digest
    metrics = {"total": dict(totals), "monthly": {k: dict(v) for k, v in monthly.items()},
               "detail_rows": len(detail), "unit_month_rows": len(unit_months), "pair_rows": len(pairs),
               "transition_rows": len(transitions),
               "multiple_third_unit_months": sum(r[7] > 1 for r in unit_months),
               "multiple_mitra_unit_months": sum(r[8] > 1 for r in unit_months),
               "transition_types": dict(Counter(r[-1] for r in transitions))}
    print("METRICS", json.dumps(metrics, ensure_ascii=False), flush=True)
    return {"categories": CATEGORIES, "monthly": [[p, *[c[k] for k in CATEGORIES]] for p, c in monthly.items()],
            "metrics": metrics, "detail": detail, "pairs": pairs, "unit_months": unit_months,
            "transitions": transitions, "raw_hashes": raw_hashes}

def compare_with_master(payload):
    mapping_path = resolve_mapping_csv()
    mapping = load_grapari_mapping(mapping_path)
    master = {normalize_unit_key(r["New Name GraPARI 2026"]): r
              for r in _iter_mapping_rows(mapping_path) if r.get("New Name GraPARI 2026", "").strip()}
    index = defaultdict(dict)
    for key, r in master.items():
        uid = r.get("UNIT ID SIAD", "").strip().removesuffix(".0")
        if uid:
            index[uid][key] = r
    def compare(value, partner, lookup_status):
        if lookup_status != "Ditemukan":
            return lookup_status
        if not partner:
            return "Mitra mapping kosong"
        if not value:
            return "Raw kosong"
        if value == partner:
            return "Sama persis"
        return "Beda penulisan" if company_key(value) == company_key(partner) else "Berbeda isi"
    monthly = defaultdict(Counter)
    per_unit = {}
    pair_rows = defaultdict(list)
    detail = []
    for row in payload["detail"]:
        period, uid, raw_unit, _, ctp, model, third, mitra, pair_status, _, _, source, number, _ = row
        m = mapping.get(normalize_unit_key(raw_unit))
        entry = master.get(normalize_unit_key(m["unit_name"])) if m else None
        method = "Nama/alias" if entry else ""
        id_entries = index.get(uid, {})
        if len(id_entries) == 1:
            id_entry = next(iter(id_entries.values()))
            if entry is None or entry["New Name GraPARI 2026"] == id_entry["New Name GraPARI 2026"]:
                entry, method = id_entry, "Unit ID"
            else:
                method = "Nama/alias; Unit ID mengarah ke unit lain"
        elif entry and uid:
            method += "; Unit ID tidak ditemukan/ambigu di master"
        channel = ctp.casefold().replace("-", "").replace(" ", "")
        if channel != "grapari":
            lookup_status, entry, method = "Non-GraPARI", None, "Tidak dicakup master GraPARI"
        else:
            lookup_status = "Ditemukan" if entry else "Unit tidak ditemukan"
        unit = entry["New Name GraPARI 2026"] if entry else raw_unit
        partner = entry.get("Mitra Pengelola", "").strip() if entry else ""
        third_status = compare(third, partner, lookup_status)
        mitra_status = compare(mitra, partner, lookup_status)
        monthly[period][("third", third_status)] += 1
        monthly[period][("mitra", mitra_status)] += 1
        identity = "ID:" + uid if uid else "NAME:" + normalize_unit_key(unit)
        key = period, identity
        g = per_unit.setdefault(key, {"unit": unit, "id": uid, "partner": partner,
            "third": Counter(), "mitra": Counter(), "third_status": Counter(), "mitra_status": Counter(),
            "pair_status": Counter(), "raw_units": Counter(), "method": Counter(), "ctp": Counter(), "rows": 0})
        for field, value in [("third", third), ("mitra", mitra), ("third_status", third_status),
                             ("mitra_status", mitra_status), ("pair_status", pair_status),
                             ("raw_units", raw_unit), ("method", method), ("ctp", ctp)]:
            g[field][value] += 1
        g["rows"] += 1
        pair_key = (period, uid, unit, raw_unit, ctp, third, mitra, partner,
                    third_status, mitra_status, pair_status, source, method)
        pair_rows[pair_key].append(number)
        detail.append([period, uid, unit, raw_unit, ctp, model, third, mitra, partner,
                       third_status, mitra_status, pair_status, source, number, method])
    unit_rows = []
    for (period, identity), g in sorted(per_unit.items(), key=lambda x: (x[0][0], x[1]["unit"])):
        flags = []
        for field, label in [("third_status", "Third Party"), ("mitra_status", "Mitra raw")]:
            for value in ["Berbeda isi", "Raw kosong", "Unit tidak ditemukan", "Mitra mapping kosong", "Beda penulisan"]:
                if g[field][value]:
                    flags.append(f"{label}: {value}")
        unit_rows.append([period, g["id"], g["unit"], variants(g["ctp"]), g["rows"],
            variants(g["third"]), variants(g["mitra"]), g["partner"],
            variants(g["third_status"]), variants(g["mitra_status"]), variants(g["pair_status"]),
            "; ".join(flags) or "Sama / non-GraPARI", variants(g["method"])])
    pair_output = [[*key[:11], len(numbers), key[11], ", ".join(map(str, numbers)), key[12]]
                   for key, numbers in sorted(pair_rows.items(), key=lambda x: (x[0][0], x[0][2], x[0][5], x[0][6]))]
    metrics = {}
    totals = sum(monthly.values(), Counter())
    for field in ["third", "mitra"]:
        metrics[field] = {status: count for (f, status), count in totals.items() if f == field}
    metrics["distinct_units"] = len({identity for _, identity in per_unit})
    metrics["units_with_third_difference"] = len({identity for (_, identity), g in per_unit.items() if g["third_status"]["Berbeda isi"]})
    metrics["units_with_mitra_difference"] = len({identity for (_, identity), g in per_unit.items() if g["mitra_status"]["Berbeda isi"]})
    assert sum(metrics["third"].values()) == sum(metrics["mitra"].values()) == len(detail)
    return {"mapping_file": mapping_path.name, "unit_rows": unit_rows, "pair_rows": pair_output,
            "detail": detail, "metrics": metrics,
            "monthly": {period: {f: {status: count for (field, status), count in c.items() if field == f}
                                for f in ["third", "mitra"]} for period, c in monthly.items()}}


if __name__ == "__main__":
    output = Path(sys.argv[1])
    output.parent.mkdir(parents=True, exist_ok=True)
    payload = audit()
    payload["comparison"] = compare_with_master(payload)
    output.write_text(json.dumps(payload, ensure_ascii=False))

"""Prepare private ASK review data for the spreadsheet exporter.

Usage: python3 -B scripts/prepare-ask-review.py RAW_DIR CLEAN_DIR
"""

import csv
import importlib.util
import json
from pathlib import Path
import re
import sys


def load_reader():
    path = Path(__file__).with_name("clean-ask-raw-final.py")
    spec = importlib.util.spec_from_file_location("ask_clean", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.workbook_rows


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def model_value(source):
    original = source.get("business model", "").strip()
    if source.get("ctp", "").strip().casefold().replace("-", "").replace(" ", "") != "grapari":
        return original
    if original.casefold() == "mitra":
        return "MOMO"
    if original:
        return original
    mitra = re.sub(r"[^a-z0-9]+", " ", source.get("mitra pengelola", "").casefold()).strip()
    if not mitra:
        return ""
    return "TOMO" if mitra == "pt infomedia nusantara" else "MOMO"


def main(raw_path, clean_dir):
    selected = read_csv(clean_dir / "selected_columns.csv")
    cleaned = read_csv(clean_dir / "clean_rows.csv")
    issues = read_csv(clean_dir / "issues.csv")
    reconciliation = read_csv(clean_dir / "reconciliation.csv")[0]
    period = reconciliation["period"]
    if len(selected) != len(cleaned):
        raise ValueError("Selected and cleaned row counts differ")
    if raw_path.is_dir():
        raw_path = raw_path / cleaned[0]["source_file"]
    if not raw_path.is_file():
        raise ValueError(f"Missing ASK source workbook: {raw_path}")

    _, raw_headers = next(iter(load_reader()(raw_path, "Data ASK")))
    raw_labels = [label.strip() for label in raw_headers.values() if label.strip()]
    selected_names = set(selected[0]) - {"source_file", "excel_row"}
    labels = [label for label in raw_labels if label.casefold() in selected_names]
    if len(labels) != len(selected_names):
        raise ValueError("Selected columns are missing from raw header")

    clean_map = {
        "nik siad": "nik_siad", "employee name": "employee_name",
        "job name": "job_name", "unit id": "unit_id", "unit name": "unit_name",
        "area": "area", "attitude": "attitude", "skill": "skill",
        "knowledge": "knowledge", "to - ifest": "to_ifest",
        "tapping attitude": "tapping_attitude", "tapping skill": "tapping_skill",
        "tapping knowledge": "tapping_knowledge", "tnps (people)": "tnps_people",
        "skor akhir": "skor_akhir",
    }
    for name in selected_names:
        if match := re.fullmatch(r"to ([123]) [a-z]+", name):
            clean_map[name] = "to_" + match[1]
        elif re.fullmatch(r"ifest [a-z]+", name):
            clean_map[name] = "ifest"
    numeric_names = {"attitude", "skill", "knowledge", "to - ifest", "skor akhir",
                     "tapping attitude", "tapping skill", "tapping knowledge", "tnps (people)"}
    numeric_names.update(name for name in clean_map if name.startswith("to ") or name.startswith("ifest "))
    data_rows = []
    selected_rows = []
    changes = []
    for source, clean in zip(selected, cleaned):
        if source["excel_row"] != clean["excel_row"]:
            raise ValueError("Selected and cleaned row order differs")
        selected_rows.append([source["source_file"], int(source["excel_row"]),
                              *[source[label.casefold()] or None for label in labels]])
        if clean["kpi_included"] != "1":
            continue
        row = []
        for label in labels:
            key = label.casefold()
            if key == "business model":
                value = model_value(source)
            elif key in clean_map:
                value = clean[clean_map[key]]
            else:
                value = source[key]
            if key in numeric_names and value not in ("", None):
                value = float(value)
            row.append(value if value != "" else None)
        data_rows.append(row)
        for field in filter(None, clean["imputed_fields"].split("|")):
            label = {"nik_siad": "Nik SIAD", "unit_id": "Unit ID",
                     "unit_name": "Unit Name", "job_name": "Job Name",
                     "area": "Area", "business_model": "Business Model"}.get(field, field)
            changes.append([int(source["excel_row"]), label, "Imputasi SIAD",
                            clean["siad_source"]])
        if source["business model"].strip() != model_value(source):
            changes.append([int(source["excel_row"]), "Business Model",
                            "Mitra menjadi MOMO" if source["business model"].strip() else "Diisi dari Mitra Pengelola",
                            "Aturan GraPARI"])

    controls = {"2026-09": (5068, 3957, 4461, 4162),
                "2026-10": (5166, 3775, 4438, 4319)}.get(period, (None,) * 4)
    summary = [["Ukuran", "Hasil cleaning", "Angka kontrol", "Selisih"]]
    for (label, key), control in zip((("CSR masuk KPI", "kpi_included"),
                                       ("High Attitude", "high_attitude"),
                                       ("High Skill", "high_skill"),
                                       ("High Knowledge", "high_knowledge")), controls):
        value = int(reconciliation[key])
        summary.append([label, value, control, value - control if control is not None else None])
    summary.extend([["Baris raw", int(reconciliation["raw_rows"]), None, None],
                    ["Dikecualikan sesuai kebijakan", int(reconciliation["excluded_policy"]), None, None],
                    ["Dikecualikan karena kualitas", int(reconciliation["excluded_quality"]), None, None],
                    ["Baris imputasi", int(reconciliation["imputed_rows"]), None, None],
                    ["Baris temuan", int(reconciliation["issue_rows"]), None, None]])
    payload = {
        "data": {"headers": labels, "rows": data_rows},
        "notes": {
            "summary": summary,
            "changes": [["Excel Row", "Kolom", "Perubahan", "Sumber"], *changes],
            "issues": [["Excel Row", "Temuan", "Penjelasan", "Masuk KPI"],
                       *[[int(r["excel_row"]), r["issue"], r["explanation"],
                          int(r["kpi_included"])] for r in issues]],
            "selected": {"headers": ["Source File", "Excel Row", *labels],
                         "rows": selected_rows},
        },
    }
    print(json.dumps(payload, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]))

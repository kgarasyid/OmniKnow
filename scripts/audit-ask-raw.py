"""Summarize ASK workbook quality without printing employee identifiers or names.

Usage: python3 -B scripts/audit-ask-raw.py /path/to/monthly/workbooks
The command reads .xlsx files and writes aggregate JSON to stdout only.
"""

from collections import Counter
from decimal import Decimal, InvalidOperation
import json
from pathlib import Path
import re
import sys

from xlsx_rows import xlsx_rows, xlsx_sheet_names

MONTHS = {name: number for number, aliases in enumerate((
    ("jan", "januari"), ("feb", "februari"), ("mar", "maret"),
    ("apr", "april"), ("mei",), ("jun", "juni"), ("jul", "juli"),
    ("agu", "ags", "agt", "agustus"), ("sep", "sept", "september"),
    ("okt", "oktober"), ("nov", "november"), ("des", "desember"),
), 1) for name in aliases}
REQUIRED = ("nik siad", "job", "ctp", "business model", "kuadran ask", "area",
            "regional", "unit id", "unit name", "attitude", "skill", "knowledge")
QUADRANT = re.compile(r"(?:HAHAKO|HALOKO|LOHAKO|LOLOKO) \((?:HA|LA)\)", re.I)


def period_from_name(name):
    match = re.fullmatch(r"ASK_(\d{4})-(0[1-9]|1[0-2])\.xlsx", name, re.I)
    if match:
        return f"{match[1]}-{match[2]}"
    match = re.fullmatch(r"Data Attitude Skill Knowledge - ([A-Za-z]+) (\d{4})\.xlsx", name, re.I)
    if match and (month := MONTHS.get(match[1].casefold())):
        return f"{match[2]}-{month:02d}"
    return None


def valid_score(value):
    if not value:
        return None
    try:
        score = Decimal(value.replace(",", "."))
    except InvalidOperation:
        return False
    return score.is_finite() and 0 <= score <= 100


def expected_quadrant(values):
    attitude, skill, knowledge = (Decimal(value.replace(",", ".")) for value in values)
    return ("HA" if skill >= 80 else "LO") + ("HA" if knowledge >= 80 else "LO") + \
        "KO (" + ("HA" if attitude >= 80 else "LA") + ")"


def audit(path):
    sheets = xlsx_sheet_names(path)
    result = {"period": period_from_name(path.name), "sheets": sheets,
              "rows": 0, "missing_columns": [], "missing": {}, "issues": {},
              "ctp": {}, "business_model": {}, "job": {}, "id_lengths": {}}
    if not any(sheet.strip().casefold() == "data ask" for sheet in sheets):
        result["issues"] = {"missing_data_ask_sheet": 1}
        return result
    rows = iter(xlsx_rows(path, "Data ASK"))
    header = {label.strip().casefold(): column for column, label in next(rows, {}).items() if label.strip()}
    result["missing_columns"] = sorted(set(REQUIRED) - header.keys())
    missing, issues, ctp_counts, model_counts, job_counts, id_lengths = (Counter() for _ in range(6))
    seen = set()
    for cells in rows:
        if not any(value for value in cells.values()):
            continue
        result["rows"] += 1
        value = lambda label: cells.get(header.get(label, ""), "").strip()
        for label in REQUIRED:
            if not value(label):
                missing[label] += 1
        agent_id = value("nik siad")
        if agent_id:
            id_lengths[len(agent_id)] += 1
            if agent_id in seen:
                issues["duplicate_nik_siad"] += 1
            seen.add(agent_id)
        else:
            issues["missing_nik_siad"] += 1
        ctp = value("ctp").casefold()
        model = value("business model").casefold()
        job = value("job").casefold()
        ctp_counts[ctp or "(blank)"] += 1
        model_counts[model or "(blank)"] += 1
        job_counts[job or "(blank)"] += 1
        if ctp not in {"grapari", "call center", "ecare", "e-care"}:
            issues["unmapped_ctp"] += 1
        if ctp == "grapari" and model not in {"momo", "tomo"}:
            issues["unmapped_grapari_model"] += 1
        quadrant = value("kuadran ask")
        if quadrant and quadrant.casefold() != "non kuadran" and not QUADRANT.fullmatch(quadrant):
            issues["unrecognized_quadrant"] += 1
        if job == "non agent":
            issues["non_agent"] += 1
        if quadrant.casefold() == "non kuadran":
            issues["non_kuadran"] += 1
        scores = [value(label) for label in ("attitude", "skill", "knowledge")]
        score_results = [valid_score(score) for score in scores]
        if any(status is False for status in score_results):
            issues["invalid_score"] += 1
        if any(status is None for status in score_results):
            issues["incomplete_ask"] += 1
        if all(status is True for status in score_results) and QUADRANT.fullmatch(quadrant):
            if quadrant.upper() != expected_quadrant(scores):
                issues["quadrant_score_mismatch"] += 1
    result.update(missing=dict(sorted(missing.items())), issues=dict(sorted(issues.items())),
                  ctp=dict(sorted(ctp_counts.items())), business_model=dict(sorted(model_counts.items())),
                  job=dict(sorted(job_counts.items())), id_lengths=dict(sorted(id_lengths.items())))
    return result


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    files = sorted(path for path in folder.glob("*.xlsx") if not path.name.startswith("~$"))
    print(json.dumps({path.name: audit(path) for path in files}, ensure_ascii=False, indent=2))

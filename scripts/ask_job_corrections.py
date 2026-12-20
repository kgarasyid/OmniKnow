"""Apply approved, month-scoped ASK JOB corrections from a private manifest."""

import json
from functools import lru_cache
import math
from pathlib import Path
import re


RULES_PATH = (Path(__file__).resolve().parent.parent / "private-data" / "mapping" /
              "mapping final" / "ask-approved-cs-job-corrections-2026.json")


def _normalize(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").casefold()).strip()


@lru_cache(maxsize=1)
def load_rules(path=RULES_PATH):
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    through_month = data["through_month"]
    rules = {}
    for rule in data["rules"]:
        nik = str(rule["nik"])
        if nik in rules or not re.fullmatch(r"\d{1,12}", nik):
            raise ValueError("Duplicate or invalid NIK in approved JOB rules")
        if not re.fullmatch(r"\d{4}-(?:0[1-9]|1[0-2])-\d{2}", rule["start_date"]):
            raise ValueError("Invalid start date in approved JOB rules")
        rules[nik] = {**rule, "through_month": through_month}
    return rules


def corrected_job(period, nik, name, job, job_name, rules):
    rule = rules.get(str(nik))
    if not rule or not (rule["start_date"][:7] <= period <= rule["through_month"]):
        return job, False
    if _normalize(name) != _normalize(rule["name"]):
        raise ValueError(f"Approved JOB correction identity mismatch for {nik} {period}")
    if _normalize(job_name) not in {_normalize(value) for value in rule["expected_job_name"]}:
        raise ValueError(f"Approved JOB correction Job Name mismatch for {nik} {period}")
    if _normalize(job) == _normalize(rule["to_job"]):
        return job, False
    if _normalize(job) != _normalize(rule["from_job"]):
        raise ValueError(f"Approved JOB correction original JOB mismatch for {nik} {period}")
    return rule["to_job"], True


def quadrant_from_scores(attitude, skill, knowledge):
    """Recover the standard ASK quadrant for a newly eligible CS record."""
    try:
        values = [float(value) for value in (attitude, skill, knowledge)]
    except (TypeError, ValueError):
        return None
    if not all(math.isfinite(value) and 0 <= value <= 100 for value in values):
        return None
    a, s, k = values
    quadrant = f"{'HA' if s >= 80 else 'LO'}{'HA' if k >= 80 else 'LO'}KO ({'HA' if a >= 80 else 'LA'})"
    low = [label for value, label in ((s, "Skill"), (k, "Knowledge"), (a, "Attitude")) if value < 80]
    recommendation = "++ " + ", ".join(low) if low else "Dipertahankan"
    return quadrant, recommendation

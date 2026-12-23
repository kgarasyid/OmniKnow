"""Build a private ASK versus SIAD Agent/Non Agent review snapshot.

Usage: python3 -B scripts/prepare-ask-agent-role-audit.py CLEAN_ROOT OUTPUT_JSON
       JAN_SIAD MAR_SIAD MAY_SIAD JUN_SIAD NOV23_SIAD NOV30_SIAD
"""

import csv
from datetime import date, timedelta
import json
from pathlib import Path
import sys

from xlsx_rows import xlsx_rows


SNAPSHOTS = (
    ("2026-01", "26 Jan 2026", "Raw"),
    ("2026-03", "31 Mar 2026", "RAW"),
    ("2026-05", "5 Mei 2026", "v_idam_202605051051"),
    ("2026-06", "2 Jun 2026", "v_idam_202606020953"),
    ("2026-11", "30 Nov 2026", "v_idam_202611301604"),
)
AGENT_NAMES = {
    "agent_corporate", "agent_mkios", "agent_postpaid_nontechnical",
    "agent_postpaid_technical", "agent_prepaid_nontechnical", "agent_prepaid_technical",
    "agent_priority", "agent_video_call", "agent_webservice",
    "agent c4_salam_simpatik", "agent_bes_fixed", "agent_c4_helpdesk",
}
NON_AGENT_NAMES = {"cho_ecare", "complaint_handling_officer"}


def roster(path, sheet):
    rows = iter(xlsx_rows(path, sheet))
    headers = next(rows)
    columns = {name: column for column, name in headers.items()}
    required = {"nik", "job_name", "unit_type", "employee_status"}
    if required - columns.keys():
        raise ValueError(f"Missing SIAD fields in {path}: {required - columns.keys()}")
    return {row.get(columns["nik"], ""): {
        key: row.get(column, "") for key, column in columns.items()
    } for row in rows}


def expected_job(record):
    unit = record.get("unit_type", "").strip().casefold()
    name = record.get("job_name", "").strip().casefold()
    if name in AGENT_NAMES and unit in {"callcenter", "webservice", "headquarter", "qao_kp"}:
        return "Agent"
    if name == "be_support_headoffice" and unit in {"headquarter", "qao_kp"}:
        return "Non Agent"
    if name in NON_AGENT_NAMES and unit in {"callcenter", "webservice"}:
        return "Non Agent"
    return ""


def iso_date(value):
    if not value:
        return ""
    try:
        return (date(1899, 12, 30) + timedelta(days=float(value))).isoformat()
    except ValueError:
        return value[:10] if len(value) >= 10 else ""


def build(clean_root, paths):
    snapshot_rosters = {snapshot: roster(path, sheet)
                        for (_, snapshot, sheet), path in zip(SNAPSHOTS, (*paths[:4], paths[5]))}
    jan_siad = snapshot_rosters["26 Jan 2026"]
    jan_ask = {}
    with (clean_root / "2026-01" / "clean_rows.csv").open(encoding="utf-8-sig", newline="") as stream:
        for ask in csv.DictReader(stream):
            jan_ask[ask["nik_siad"]] = ask
    nov23 = roster(paths[4], "v_idam_202611231001")
    siad_history = [(snapshot, snapshot_rosters[snapshot]) for _, snapshot, _ in SNAPSHOTS[:4]]
    siad_history.extend([("23 Nov 2026", nov23), ("30 Nov 2026", snapshot_rosters["30 Nov 2026"])])
    result = []
    for (month, snapshot, sheet), path in zip(SNAPSHOTS, (*paths[:4], paths[5])):
        siad = snapshot_rosters[snapshot]
        with (clean_root / month / "clean_rows.csv").open(encoding="utf-8-sig", newline="") as stream:
            for ask in csv.DictReader(stream):
                job = ask["job"].strip()
                if job.casefold() not in {"agent", "non agent"}:
                    continue
                record = siad.get(ask["nik_siad"])
                if not record:
                    continue
                expected = expected_job(record)
                if not expected or expected.casefold() == job.casefold():
                    continue
                prior = nov23.get(ask["nik_siad"]) if month == "2026-11" else None
                prior_job = expected_job(prior) if prior else ""
                note = (f"SIAD 23 Nov masih {prior_job}" if prior_job == job
                        else f"SIAD 23 Nov sudah {prior_job}" if prior_job
                        else "Job Name ASK berbeda dari SIAD; bulan perubahan belum pasti")
                result.append({
                    "month": month,
                    "nik": ask["nik_siad"],
                    "name": ask["employee_name"],
                    "askJob": job,
                    "askJobName": ask["job_name"],
                    "siadExpectedJob": expected,
                    "siadJobName": record["job_name"],
                    "siadUnitType": record["unit_type"],
                    "siadStatus": record["employee_status"],
                    "siadStartDate": iso_date(record.get("contract_start_date", "")),
                    "siadSnapshot": snapshot,
                    "priorSiadJob": prior_job,
                    "channel": ask["ctp"],
                    "areaSite": ask["area"],
                    "unit": ask["unit_name"],
                    "score": float(ask["skor_akhir"]) if ask["skor_akhir"] else None,
                    "kpiIncluded": int(ask["kpi_included"]),
                    "note": note,
                })
    result.sort(key=lambda row: (row["month"], row["name"].casefold(), row["nik"]))
    audit_niks = {row["nik"] for row in result}
    score_history = {nik: {} for nik in audit_niks}
    for month_number in range(1, 12):
        month = f"2026-{month_number:02d}"
        with (clean_root / month / "clean_rows.csv").open(encoding="utf-8-sig", newline="") as stream:
            for ask in csv.DictReader(stream):
                nik = ask["nik_siad"]
                if nik not in audit_niks or not ask["skor_akhir"]:
                    continue
                score = float(ask["skor_akhir"])
                if month in score_history[nik] and score_history[nik][month] != score:
                    raise ValueError(f"Conflicting ASK scores for {nik} {month}")
                score_history[nik][month] = score
    for row in result:
        row["scores"] = score_history[row["nik"]]
        ask = jan_ask.get(row["nik"])
        siad = jan_siad.get(row["nik"])
        expected = expected_job(siad) if siad else ""
        job = ask["job"].strip() if ask else ""
        row["janAskJob"] = job
        row["janAskJobName"] = ask["job_name"] if ask else ""
        row["janSiadJobName"] = siad["job_name"] if siad else ""
        row["janSiadExpectedJob"] = expected
        row["janSiadStartDate"] = iso_date(siad.get("contract_start_date", "")) if siad else ""
        row["janMatch"] = ("match" if job and expected and job.casefold() == expected.casefold()
                           else "mismatch" if job and expected else "unavailable")
        roles = [(label, expected_job(records[row["nik"]]) if row["nik"] in records else "")
                 for label, records in siad_history]
        first_non_agent = next((index for index, (_, role) in enumerate(roles)
                                if role == "Non Agent"), None)
        row["siadNov23Job"] = roles[-2][1]
        row["siadNov30Job"] = roles[-1][1]
        if first_non_agent is not None:
            previous_agent = next((label for label, role in reversed(roles[:first_non_agent])
                                   if role == "Agent"), "")
            row["siadTransferStatus"] = "confirmed"
            row["siadTransitionNote"] = (
                f"SIAD Agent terakhir {previous_agent}; Non Agent pertama terlihat {roles[first_non_agent][0]}. "
                "Tanggal efektif perpindahan belum tersedia."
            )
        else:
            last_record = snapshot_rosters["30 Nov 2026"].get(row["nik"], {})
            last_job_name = last_record.get("job_name", "").strip()
            row["siadTransferStatus"] = "unconfirmed"
            row["siadTransitionNote"] = (
                f"SIAD Januari masih Agent; Job Name SIAD 30 Nov {last_job_name or 'tidak tersedia'} "
                "belum terpetakan sebagai Agent/Non Agent. Perpindahan belum dapat dipastikan."
            )
    return {"available": True, "snapshotMonths": [item[0] for item in SNAPSHOTS],
            "scoreMonths": [f"2026-{number:02d}" for number in range(1, 12)], "rows": result}


if __name__ == "__main__":
    if len(sys.argv) != 9:
        raise SystemExit(__doc__)
    output = Path(sys.argv[2])
    output.parent.mkdir(parents=True, exist_ok=True)
    data = build(Path(sys.argv[1]), [Path(value) for value in sys.argv[3:]])
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps({"rows": len(data["rows"]), "snapshotMonths": data["snapshotMonths"]}))

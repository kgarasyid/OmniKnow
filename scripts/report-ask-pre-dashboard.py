"""Read-only, screenshot-friendly ASK preparation audit for January–November 2026.

Run from the repository root:
    python3 -B scripts/report-ask-pre-dashboard.py

The report reads existing raw-selected and clean CSVs plus same-month SIAD
snapshots. It never regenerates or edits ASK cleaning output.
"""

import csv
from decimal import Decimal, InvalidOperation
from datetime import datetime
from html import escape
import json
from pathlib import Path
import subprocess
import sys

from xlsx_rows import xlsx_records, xlsx_sheet_names
from ask_siad_placement import load_decisions


ROOT = Path(__file__).resolve().parents[1]
CLEAN_ROOT = ROOT / "private-data/ask-clean-2026"
SIAD_ROOT = ROOT / "private-data/data siad"
OUTPUT = ROOT / "private-data/ask-pre-dashboard-2026"
MONTHS = ("Januari", "Februari", "Maret", "April", "Mei", "Juni",
          "Juli", "Agustus", "September", "Oktober", "November")
SIAD = {
    "2026-01": ("SIAD JANUARY 26012026.xlsx", "26 Januari"),
    "2026-03": ("SIAD MARET 31032026 .xlsx", "31 Maret"),
    "2026-04": ("SIAD APRIL 27042026.xlsx", "27 April"),
    "2026-05": ("SIAD MEI 05052026.xlsx", "5 Mei"),
    "2026-06": ("SIAD JUNI 30062026.xlsx", "30 Juni"),
    "2026-07": ("SIAD JULY 14072026.xlsx", "14 Juli"),
    "2026-08": ("SIAD AGUSTUS 03082026 .xlsx", "3 Agustus"),
    "2026-09": ("SIAD SEPTEMBER 14092026.xlsx", "14 September"),
    "2026-11": ("SIAD 30NOV2026 clean.xlsx", "30 November"),
}
CORE_RAW = ("nik siad", "job", "job name", "unit id", "unit name", "ctp",
            "business model", "attitude", "skill", "knowledge", "skor akhir")
CASE_FIELDS = ("month", "excel_row", "nik_raw", "nik_clean", "name", "ask_job",
               "ask_job_name", "raw_unit_id", "clean_unit_id", "siad_unit_id",
               "siad_status", "siad_job_name", "siad_expected_job", "kpi_included",
               "categories", "source_file", "raw_job", "clean_job", "raw_job_name",
               "clean_job_name", "siad_unit_type", "siad_start_date", "raw_ctp",
               "clean_ctp", "issues", "nik_reason", "nik_method", "nik_start_date",
               "nik_reference_source", "nik_reference_row", "nik_reference_nik",
               "nik_reference_name", "nik_reference_check", "siad_full_name")


def blank(value):
    return str(value or "").strip() in {"", "-", "—"}


def norm_name(value):
    return " ".join(str(value or "").replace("_", " ").strip().casefold().split())


def percent(value, denominator):
    return f"{value / denominator * 100:.2f}".replace(".", ",") + "%" if denominator else "—"


def number(value):
    return f"{value:,}".replace(",", ".") if value is not None else "—"


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def siad_roster(path):
    sheet = xlsx_sheet_names(path)[0]
    result = {}
    for row in xlsx_records(path, sheet, ("nik", "job_name", "unit_id", "employee_status"),
                            ("full_name", "unit_name", "unit_type", "contract_start_date", "contract_end_date")):
        nik = row["nik"].strip()
        if nik:
            result[nik] = row
    return result, sheet


def job_mappings(payload):
    script = (
        'import {askJobMapping} from "./scripts/ask-job-mapping.mjs";'
        'let input="";for await(const chunk of process.stdin)input+=chunk;'
        'process.stdout.write(JSON.stringify(JSON.parse(input).map(row=>({'
        'ask:askJobMapping(row.unitType,row.askJobName,row.askJob),'
        'siad:askJobMapping(row.unitType,row.siadJobName,row.askJob)}))));'
    )
    process = subprocess.run(["node", "--input-type=module", "-e", script],
                             input=json.dumps(payload), text=True, capture_output=True,
                             cwd=ROOT, check=True)
    return json.loads(process.stdout)


def numeric_change(old, new):
    if blank(old) or blank(new):
        return False
    try:
        return abs(Decimal(old) - Decimal(new)) > Decimal("0.0001")
    except InvalidOperation:
        return True


def audit_month(month, index, decisions):
    folder = CLEAN_ROOT / month
    raw = read_csv(folder / "selected_columns.csv")
    clean = read_csv(folder / "clean_rows.csv")
    reconciliation = read_csv(folder / "reconciliation.csv")
    if len(raw) != len(clean) or len(reconciliation) != 1:
        raise ValueError(f"Raw/clean/reconciliation row count is inconsistent for {month}")
    if any(a["source_file"] != b["source_file"] or a["excel_row"] != b["excel_row"]
           for a, b in zip(raw, clean)):
        raise ValueError(f"Raw/clean row alignment differs for {month}")
    source = SIAD.get(month)
    roster, sheet = siad_roster(SIAD_ROOT / source[0]) if source else ({}, "")
    payload = []
    for row in clean:
        person = roster.get(row["nik_siad"], {})
        payload.append({"unitType": person.get("unit_type", ""), "askJobName": row["job_name"],
                        "askJob": row["job"], "siadJobName": person.get("job_name", "")})
    mapped = job_mappings(payload) if source else [None] * len(clean)
    counts = {key: 0 for key in (
        "raw_rows", "clean_rows", "core_blank_raw", "imputed_rows", "nik_changed",
        "job_changed", "job_name_changed", "unit_id_changed", "ctp_changed",
        "mitra_blank_filled", "score_changed", "kpi_1", "kpi_0", "issue_rows",
        "placement_applied", "placement_review", "siad_found", "siad_missing",
        "siad_status_1", "siad_status_0", "siad_status_other", "status_0_kpi_1",
        "unit_id_mismatch", "job_mapped", "job_mismatch", "job_name_mismatch",
        "siad_mapping_missing", "ask_mapping_missing", "ask_mapping_mismatch")}
    counts["raw_rows"] = len(raw)
    counts["clean_rows"] = len(clean)
    cases = []
    for source_row, row, mapping in zip(raw, clean, mapped):
        categories = []
        person = roster.get(row["nik_siad"]) if source else None
        decision = decisions.get((month, int(row["excel_row"])))
        if any(blank(source_row[field]) for field in CORE_RAW):
            counts["core_blank_raw"] += 1
            categories.append("raw_core_blank")
        if row["imputed_fields"]:
            counts["imputed_rows"] += 1
            categories.append("imputed")
        for raw_field, clean_field, counter in (
            ("nik siad", "nik_siad", "nik_changed"),
            ("job", "job", "job_changed"),
            ("job name", "job_name", "job_name_changed"),
            ("unit id", "unit_id", "unit_id_changed"),
            ("ctp", "ctp", "ctp_changed"),
        ):
            if source_row[raw_field].strip() != row[clean_field].strip():
                counts[counter] += 1
                categories.append(counter)
        if blank(source_row["mitra pengelola"]) and not blank(row["mitra_pengelola"]):
            counts["mitra_blank_filled"] += 1
        if numeric_change(source_row["skor akhir"], row["skor_akhir"]):
            counts["score_changed"] += 1
            categories.append("score_changed")
        if row["kpi_included"] not in {"0", "1"}:
            raise ValueError(f"Invalid KPI flag for {month} row {row['excel_row']}")
        counts[f"kpi_{row['kpi_included']}"] += 1
        issues = row["issues"].split("|") if row["issues"] else []
        counts["issue_rows"] += bool(issues)
        counts["placement_applied"] += "placement_siad_start_approved" in issues
        counts["placement_review"] += "placement_siad_needs_review" in issues
        if source:
            if not person:
                counts["siad_missing"] += 1
                categories.append("siad_missing")
            else:
                counts["siad_found"] += 1
                status = person.get("employee_status", "").strip()
                counts[f"siad_status_{status}" if status in {"0", "1"} else "siad_status_other"] += 1
                if status == "0" and row["kpi_included"] == "1":
                    counts["status_0_kpi_1"] += 1
                    categories.append("status_0_kpi_1")
                if row["unit_id"].strip() != person["unit_id"].strip():
                    counts["unit_id_mismatch"] += 1
                    categories.append("unit_id_mismatch")
                if norm_name(row["job_name"]) != norm_name(person["job_name"]):
                    counts["job_name_mismatch"] += 1
                    categories.append("job_name_mismatch")
                if mapping["siad"]["expectedJob"]:
                    counts["job_mapped"] += 1
                    if not mapping["siad"]["matches"]:
                        counts["job_mismatch"] += 1
                        categories.append("job_mismatch")
                else:
                    counts["siad_mapping_missing"] += 1
                    categories.append("siad_mapping_missing")
                if not mapping["ask"]["expectedJob"]:
                    counts["ask_mapping_missing"] += 1
                elif not mapping["ask"]["matches"]:
                    counts["ask_mapping_mismatch"] += 1
                    categories.append("ask_mapping_mismatch")
        if categories:
            nik_changed = "nik_changed" in categories
            nik_reason = ""
            if nik_changed:
                target_nik = (decision["target"]["nik_siad"] if decision and decision["action"] == "apply"
                              else decision["target_nik"] if decision and decision["action"] == "nik" else "")
                if target_nik == row["nik_siad"]:
                    nik_reason = "NIK lama disesuaikan ke identitas SIAD menurut keputusan cleaning yang disetujui."
                elif "corrected_nik_siad_approved" in issues:
                    nik_reason = "Koreksi NIK disetujui dan dicocokkan ke identitas SIAD oleh cleaner."
                elif "nik_siad" in row["imputed_fields"].split("|"):
                    nik_reason = "NIK raw kosong; diisi dari satu identitas SIAD yang cocok."
                else:
                    nik_reason = "Alasan spesifik belum tersedia pada bukti audit ini; perlu review."
            cases.append({
                "month": month, "excel_row": row["excel_row"],
                "nik_raw": source_row["nik siad"], "nik_clean": row["nik_siad"],
                "name": row["employee_name"], "ask_job": row["job"],
                "ask_job_name": row["job_name"], "raw_unit_id": source_row["unit id"],
                "clean_unit_id": row["unit_id"],
                "siad_unit_id": person.get("unit_id", "") if person else "",
                "siad_status": person.get("employee_status", "") if person else "",
                "siad_job_name": person.get("job_name", "") if person else "",
                "siad_expected_job": mapping["siad"]["expectedJob"] if person else "",
                "kpi_included": row["kpi_included"], "categories": "|".join(categories),
                "source_file": row["source_file"], "raw_job": source_row["job"],
                "clean_job": row["job"], "raw_job_name": source_row["job name"],
                "clean_job_name": row["job_name"],
                "siad_unit_type": person.get("unit_type", "") if person else "",
                "siad_start_date": person.get("contract_start_date", "") if person else "",
                "raw_ctp": source_row["ctp"], "clean_ctp": row["ctp"],
                "issues": row["issues"],
                "nik_reason": nik_reason,
                "nik_method": decision.get("method", "") if nik_changed and decision else "",
                "nik_start_date": decision.get("start_date", "") if nik_changed and decision else "",
                "nik_reference_source": (decision.get("siad_source") or "SIAD 07DES2026 clean.xlsx") if nik_changed and decision else "",
                "nik_reference_row": decision.get("reference_row", "") if nik_changed and decision else "",
                "nik_reference_nik": decision.get("reference_nik", "") if nik_changed and decision else "",
                "nik_reference_name": "", "nik_reference_check": "",
                "siad_full_name": person.get("full_name", "") if person else "",
            })
    if counts["kpi_1"] + counts["kpi_0"] != counts["clean_rows"]:
        raise ValueError(f"KPI count differs from clean rows for {month}")
    if int(reconciliation[0]["raw_rows"]) != counts["raw_rows"]:
        raise ValueError(f"Reconciliation count differs for {month}")
    print(f"[{index}/11] {MONTHS[index-1]:<10} raw={counts['raw_rows']:,} clean={counts['clean_rows']:,} "
          f"SIAD={source[1] if source else 'belum ada snapshot'} "
          f"review={counts['placement_review']:,}", flush=True)
    return {"month": month, "label": MONTHS[index - 1],
            "siad_file": source[0] if source else "",
            "siad_label": source[1] if source else "",
            "siad_sheet": sheet, "counts": counts}, cases


def check_nik_references(cases):
    by_source = {}
    for case in cases:
        if case["nik_reference_source"] and case["nik_reference_row"]:
            by_source.setdefault(case["nik_reference_source"], {}).setdefault(
                int(case["nik_reference_row"]), []).append(case)
    for source, references in by_source.items():
        path = SIAD_ROOT / source
        if not path.is_file():
            raise ValueError(f"Missing NIK reference snapshot: {source}")
        sheet = xlsx_sheet_names(path)[0]
        for excel_row, record in enumerate(xlsx_records(path, sheet, ("nik",), ("full_name",)), 2):
            for case in references.get(excel_row, ()):
                case["nik_reference_name"] = record["full_name"]
                case["nik_reference_check"] = (
                    "NIK dan nama cocok" if record["nik"] == case["nik_clean"]
                    and norm_name(record["full_name"]) == norm_name(case["name"])
                    else "NIK cocok; ejaan nama berbeda, cek keputusan nama"
                    if record["nik"] == case["nik_clean"] else
                    "NIK berbeda; perlu review")
        for case_group in references.values():
            for case in case_group:
                if not case["nik_reference_check"]:
                    case["nik_reference_check"] = "Baris rujukan tidak ditemukan; perlu review"


def render_html(months, reproduction):
    total = sum(item["counts"]["clean_rows"] for item in months)
    mismatches = sum(item["counts"]["job_mismatch"] for item in months)
    reviews = sum(item["counts"]["placement_review"] for item in months)
    generated = datetime.now().strftime("%d %B %Y, %H:%M")
    rows = []
    for item in months:
        c = item["counts"]
        siad = f"{item['siad_label']} 2026" if item["siad_label"] else "Belum ada snapshot"
        rows.append("<tr>" + "".join(f"<td>{value}</td>" for value in (
            escape(item["label"]), number(c["raw_rows"]), number(c["clean_rows"]),
            number(c["imputed_rows"]), number(c["unit_id_changed"]),
            number(c["job_changed"]), escape(siad),
            number(c["siad_status_0"]) if item["siad_file"] else "—",
            number(c["unit_id_mismatch"]) if item["siad_file"] else "—",
            number(c["job_mismatch"]) if item["siad_file"] else "—",
            number(c["placement_review"]),
        )) + "</tr>")
    sections = []
    for item in months:
        c = item["counts"]
        blocks = [
            ("Jumlah baris", number(c["clean_rows"]), f"Raw = clean: {'ya' if c['raw_rows']==c['clean_rows'] else 'tidak'}"),
            ("Kosong pada kolom inti raw", number(c["core_blank_raw"]), percent(c["core_blank_raw"], c["raw_rows"])),
            ("Baris diimputasi", number(c["imputed_rows"]), percent(c["imputed_rows"], c["clean_rows"])),
            ("NIK diubah", number(c["nik_changed"]), percent(c["nik_changed"], c["clean_rows"])),
            ("Unit ID diubah", number(c["unit_id_changed"]), percent(c["unit_id_changed"], c["clean_rows"])),
            ("JOB diubah", number(c["job_changed"]), percent(c["job_changed"], c["clean_rows"])),
            ("Job Name diubah", number(c["job_name_changed"]), percent(c["job_name_changed"], c["clean_rows"])),
            ("Mitra kosong diisi", number(c["mitra_blank_filled"]), percent(c["mitra_blank_filled"], c["raw_rows"])),
            ("Skor Akhir berubah >0,0001", number(c["score_changed"]), percent(c["score_changed"], c["clean_rows"])),
            ("KPI 1 / KPI 0", f"{number(c['kpi_1'])} / {number(c['kpi_0'])}", "Berdasarkan hasil clean"),
        ]
        if item["siad_file"]:
            blocks.extend([
                ("NIK ditemukan di SIAD", number(c["siad_found"]), percent(c["siad_found"], c["clean_rows"])),
                ("Status SIAD 1 / 0", f"{number(c['siad_status_1'])} / {number(c['siad_status_0'])}", "Status pada tanggal snapshot"),
                ("Status 0 tetapi KPI 1", number(c["status_0_kpi_1"]), "Perlu cek tanggal efektif"),
                ("Unit ID berbeda dari SIAD", number(c["unit_id_mismatch"]), percent(c["unit_id_mismatch"], c["siad_found"])),
                ("JOB berbeda dari mapping SIAD", number(c["job_mismatch"]), percent(c["job_mismatch"], c["job_mapped"])),
                ("Job Name berbeda dari SIAD", number(c["job_name_mismatch"]), percent(c["job_name_mismatch"], c["siad_found"])),
                ("Job Name SIAD belum terpetakan", number(c["siad_mapping_missing"]), percent(c["siad_mapping_missing"], c["siad_found"])),
            ])
        cards = "".join(
            f'<a class="metric metric-link" href="/ask-preparation-cases?month={item["month"]}&amp;category=nik_changed" aria-label="Lihat bukti NIK diubah {escape(item["label"])}"><span>{escape(label)}</span><strong>{value}</strong><small>{escape(note)} · Buka bukti →</small></a>'
            if label == "NIK diubah" and c["nik_changed"] else
            f'<div class="metric"><span>{escape(label)}</span><strong>{value}</strong><small>{escape(note)}</small></div>'
            for label, value, note in blocks)
        source = (f"SIAD {escape(item['siad_label'])} 2026, sheet {escape(item['siad_sheet'])}"
                  if item["siad_file"] else "Tidak ada snapshot SIAD bulan ini di folder data siad")
        sections.append(f'<section class="month" id="{item["month"]}"><div class="section-head"><h2>{escape(item["label"])} 2026</h2><span>{source}</span></div><div class="metrics">{cards}</div></section>')
    nav = "".join(f'<a href="#{item["month"]}">{escape(item["label"])}</a>' for item in months)
    reproduction_text = ("LULUS: empat output staging Januari identik dengan clean aktif"
                         if reproduction["matches"] else
                         "PERLU REVIEW: output staging Januari berbeda dari clean aktif")
    return f'''<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pemeriksaan ASK sebelum dashboard 2026</title><style>
    :root{{--navy:#142c4d;--blue:#1c5c85;--pale:#eef6fa;--line:#d5e3ed;--text:#21334a;--muted:#60748b;--red:#a84242;--green:#167252}}
    *{{box-sizing:border-box}}html{{scroll-behavior:smooth}}body{{margin:0;background:#f5f8fb;color:var(--text);font:15px/1.5 Arial,sans-serif}}main{{max-width:1300px;margin:auto;padding:32px 28px 70px}}header{{background:linear-gradient(110deg,#142c4d,#1c5c85);color:#fff;border-radius:24px;padding:34px 38px}}header .eyebrow{{text-transform:uppercase;letter-spacing:.15em;font-size:12px;color:#c8e7f7}}h1{{font-size:34px;line-height:1.1;margin:12px 0}}header p{{max-width:720px;color:#e2eff7;margin:0}}.meta{{margin-top:20px;font-size:12px;color:#c8e7f7}}.verified{{background:#e9f7ef;border-left:4px solid var(--green);border-radius:9px;padding:12px 16px;margin-top:16px;font-size:14px;color:#245941}}.flow{{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:22px 0}}.step{{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px}}.step b{{display:block;color:var(--blue);font-size:20px}}.step span{{font-size:13px;color:var(--muted)}}.overview{{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:20px}}.overview div{{background:#fff;border:1px solid var(--line);padding:18px;border-radius:14px}}.overview strong{{display:block;font-size:30px;color:var(--navy)}}.overview span{{color:var(--muted);font-size:13px}}.panel,.month{{background:#fff;border:1px solid var(--line);border-radius:18px;padding:22px;margin:18px 0}}h2{{font-size:22px;margin:0 0 6px;color:var(--navy)}}.panel p,.section-head span{{color:var(--muted);font-size:13px;margin:0 0 12px}}.tablewrap{{overflow:auto}}table{{border-collapse:collapse;width:100%;min-width:1120px}}th,td{{border-bottom:1px solid var(--line);padding:10px 8px;text-align:right;white-space:nowrap}}th:first-child,td:first-child{{text-align:left;position:sticky;left:0;background:#fff}}th{{background:var(--pale);font-size:12px;color:var(--navy)}}tbody tr:nth-child(even) td{{background:#fafcfe}}nav{{display:flex;gap:6px;flex-wrap:wrap;margin-top:18px}}nav a{{color:var(--blue);text-decoration:none;background:#e6f2f8;padding:7px 10px;border-radius:8px;font-size:12px}}.section-head{{display:flex;justify-content:space-between;align-items:baseline;gap:16px}}.metrics{{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-top:18px}}.metric{{border:1px solid var(--line);border-radius:12px;padding:13px;min-height:100px}}.metric span,.metric small{{display:block;color:var(--muted);font-size:12px}}.metric strong{{display:block;color:var(--navy);font-size:22px;margin:5px 0}}.note{{background:#fff9ef;border-left:4px solid #d69a35;padding:12px 16px;border-radius:8px;font-size:13px}}footer{{color:var(--muted);font-size:12px;margin-top:22px}}@media(max-width:850px){{main{{padding:14px}}header{{padding:24px}}h1{{font-size:27px}}.flow{{grid-template-columns:repeat(2,1fr)}}.overview{{grid-template-columns:1fr}}.metrics{{grid-template-columns:repeat(2,1fr)}}.section-head{{display:block}}}}@media print{{body{{background:#fff}}main{{max-width:none;padding:0}}header,.panel,.month{{break-inside:avoid}}.month{{page-break-before:always}}nav{{display:none}}}}
    .metric-link{{display:block;text-decoration:none;color:inherit;cursor:pointer}}.metric-link:hover,.metric-link:focus-visible{{border-color:#1c5c85;background:#eef6fa;outline:2px solid #1c5c85;outline-offset:2px}}
    </style></head><body><main><header><div class="eyebrow">Data preparation · pemeriksaan sebelum dashboard</div><h1>Audit cleaning ASK Januari–November 2026</h1><p>Raw ASK → hasil clean → SIAD pada snapshot bulan yang tersedia → pemeriksaan KPI. Angka adalah hasil audit Python atas file lokal, bukan perubahan data.</p><div class="meta">Dijalankan {escape(generated)} · SIAD Februari dan Oktober belum tersedia di folder sumber</div></header>
    <div class="verified"><strong>Uji ulang cleaning Januari:</strong> {escape(reproduction_text)}. Uji ini dilakukan pada folder staging; clean aktif tidak ditimpa.</div><div class="flow"><div class="step"><b>01</b>Raw ASK<span>Jumlah baris dan nilai inti</span></div><div class="step"><b>02</b>Hasil clean<span>Perubahan, imputasi, skor</span></div><div class="step"><b>03</b>SIAD<span>Status, unit, JOB dan Job Name</span></div><div class="step"><b>04</b>Review KPI<span>Kasus 0/1 dan pengecualian</span></div><div class="step"><b>05</b>Dashboard<span>Dipakai setelah keputusan disetujui</span></div></div>
    <div class="overview"><div><strong>{number(total)}</strong><span>Total baris ASK Jan–Nov</span></div><div><strong>{number(mismatches)}</strong><span>Perbedaan JOB pada bulan dengan SIAD</span></div><div><strong>{number(reviews)}</strong><span>Penanda review penempatan dalam clean</span></div></div>
    <section class="panel"><h2>Kasus before–after</h2><p>Lihat nilai JOB, Job Name, unit, dan CTP dari raw ke clean; bandingkan JOB clean dengan mapping SIAD pada bulan yang tersedia. Perbedaan yang belum dikoreksi ditandai untuk review.</p><a href="/ask-preparation-cases?category=job_changed">Lihat {number(sum(item['counts']['job_changed'] for item in months))} perubahan JOB →</a> · <a href="/ask-preparation-cases?category=job_mismatch">Lihat {number(mismatches)} JOB beda SIAD →</a> · <a href="/ask-preparation-cases">Semua kasus →</a></section>
    <section class="panel"><h2>Ringkasan setiap bulan</h2><p>Angka SIAD hanya dihitung jika tersedia snapshot pada bulan tersebut. Perbedaan adalah kandidat review; tanggal snapshot bukan tanggal efektif perubahan.</p><div class="tablewrap"><table><thead><tr><th>Bulan</th><th>Raw</th><th>Clean</th><th>Imputasi</th><th>Unit ID diubah</th><th>JOB diubah</th><th>Snapshot SIAD</th><th>Status 0</th><th>Unit beda SIAD</th><th>JOB beda SIAD</th><th>Review penempatan</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div><nav>{nav}</nav></section>
    <p class="note">Persentase tiap kartu memakai penyebut yang disebutkan: baris raw, baris clean, NIK yang ditemukan di SIAD, atau JOB yang bisa dipetakan. Kolom kosong pada SIAD Februari/Oktober berarti belum ada snapshot, bukan nol kasus. Status 0 pada snapshot tidak otomatis membatalkan skor historis. Mitra Pengelola kosong yang diisi lewat aturan channel dihitung terpisah dari kolom audit imputed_fields.</p>{''.join(sections)}
    <footer>Sumber: selected_columns.csv, clean_rows.csv, reconciliation.csv per bulan; snapshot SIAD pada folder data siad; mapping JOB pada scripts/ask-job-mapping.mjs. Detail per NIK tersimpan lokal dan tidak ditampilkan di halaman ringkasan.</footer></main></body></html>'''


def render_cases_html(cases):
    # JSON is embedded in a script tag; escape HTML-significant characters first.
    data = json.dumps(cases, ensure_ascii=False, separators=(",", ":"))
    data = data.replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")
    page = r'''<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kasus before–after ASK 2026</title><style>
    :root{--navy:#142c4d;--blue:#1c5c85;--line:#d5e3ed;--muted:#60748b}*{box-sizing:border-box}body{margin:0;background:#f5f8fb;color:#21334a;font:14px/1.5 Arial,sans-serif}main{max-width:1450px;margin:auto;padding:28px}header{background:linear-gradient(110deg,#142c4d,#1c5c85);color:white;border-radius:20px;padding:26px 30px}h1{margin:8px 0;font-size:29px}header p{color:#e2eff7;max-width:850px;margin:0}a{color:var(--blue)}header a{color:#d9f1ff}.panel{background:white;border:1px solid var(--line);border-radius:16px;padding:20px;margin-top:16px}.filters{display:flex;gap:10px;flex-wrap:wrap;align-items:end}label{display:grid;gap:4px;font-weight:bold;color:var(--navy)}select,input{font:inherit;padding:9px;border:1px solid #b9cddc;border-radius:8px;background:white;min-width:180px}input{min-width:260px}#count{margin:16px 0 8px;color:var(--muted)}.tablewrap{overflow:auto}table{border-collapse:collapse;width:100%;min-width:1250px}th,td{border-bottom:1px solid var(--line);padding:9px;text-align:left;vertical-align:top;white-space:pre-line}th{position:sticky;top:0;background:#eaf3f8;color:var(--navy);font-size:12px}tbody tr:nth-child(even){background:#f9fcfe}.before{color:#864b31}.after{color:#166c51;font-weight:bold}.review{color:#9b4b1b;font-weight:bold}.ok{color:#166c51;font-weight:bold}.small{font-size:12px;color:var(--muted)}button{font:inherit;padding:8px 12px;background:#e7f1f7;color:var(--blue);border:0;border-radius:8px;cursor:pointer}button:disabled{opacity:.45;cursor:default}.pager{display:flex;align-items:center;gap:12px;margin-top:14px}.note{background:#fff8e8;border-left:4px solid #d69a35;padding:12px 16px;border-radius:8px}.num{white-space:nowrap}@media print{body{background:white}main{padding:0}header,.panel{break-inside:avoid}.filters,.pager{display:none}thead{display:table-header-group}}
    </style></head><body><main><header><a href="/ask-preparation-report">← Kembali ke ringkasan</a><h1>Kasus before–after ASK</h1><p>Raw ASK → hasil clean → mapping SIAD. Perubahan raw ke clean adalah hasil yang sudah ada. Selisih JOB clean terhadap SIAD hanya kandidat review; halaman ini tidak mengubah data.</p></header><section class="panel"><div class="filters"><label>Bulan<select id="month"><option value="">Semua bulan</option></select></label><label>Jenis kasus<select id="category"><option value="">Semua kasus</option><option value="nik_changed">NIK diubah raw → clean</option><option value="job_changed">JOB diubah raw → clean</option><option value="job_mismatch">JOB clean beda mapping SIAD</option><option value="ask_mapping_mismatch">JOB clean beda mapping Job Name ASK</option><option value="job_name_changed">Job Name diubah</option><option value="job_name_mismatch">Job Name beda SIAD</option><option value="unit_id_changed">Unit ID diubah</option><option value="unit_id_mismatch">Unit ID beda SIAD</option><option value="ctp_changed">CTP diubah</option><option value="siad_missing">NIK tidak ada di SIAD</option></select></label><label>Cari NIK/nama/baris<input id="search" type="search" placeholder="Ketik NIK, nama, atau nomor baris"></label></div><p id="count"></p><div class="tablewrap"><table><thead><tr><th>Bulan / baris sumber</th><th>NIK / nama</th><th>NIK before → after</th><th>JOB before → after</th><th>Job Name before → after</th><th>Unit ID before → after</th><th>CTP before → after</th><th>SIAD bulan itu</th><th>Alasan dan bukti</th></tr></thead><tbody id="rows"></tbody></table></div><div class="pager"><button id="prev">Sebelumnya</button><span id="page"></span><button id="next">Berikutnya</button></div></section><p class="note">“After” berarti nilai di file clean, bukan usulan koreksi baru. Bukti perubahan NIK berasal dari raw ASK, hasil clean, keputusan cleaning yang disetujui, dan snapshot SIAD yang disebutkan. Snapshot SIAD tidak membuktikan tanggal efektif perpindahan. Detail ini hanya disajikan di localhost.</p></main><script>
    const cases=__CASE_DATA__;
    const month=document.getElementById('month'),category=document.getElementById('category'),search=document.getElementById('search'),rows=document.getElementById('rows'),count=document.getElementById('count'),pageText=document.getElementById('page');
    const names=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November'];
    names.forEach((name,i)=>{const option=document.createElement('option');option.value='2026-'+String(i+1).padStart(2,'0');option.textContent=name;month.append(option)});
    let page=0,filtered=[];const size=35;
    function cell(tr,value,cls=''){const td=document.createElement('td');td.textContent=value||'—';if(cls)td.className=cls;tr.append(td);return td}
    function stacked(tr,oldValue,newValue){const td=document.createElement('td');const before=document.createElement('div'),after=document.createElement('div');before.className='before';after.className='after';before.textContent='Before: '+(oldValue||'—');after.textContent='After: '+(newValue||'—');td.append(before,after);tr.append(td)}
    function evidence(tr,r,tags){const td=document.createElement('td');if(tags.includes('nik_changed')){const box=document.createElement('details'),title=document.createElement('summary'),body=document.createElement('div');title.textContent='Buka alasan & bukti NIK';body.className='evidence';body.style.whiteSpace='pre-line';body.style.minWidth='320px';body.style.padding='10px';body.style.background='#eef6fa';const lines=['Alasan: '+(r.nik_reason||'Perlu review.'),'Before: NIK '+(r.nik_raw||'—')+' pada '+r.source_file+' baris '+r.excel_row,'After: NIK '+(r.nik_clean||'—')+' pada clean_rows.csv baris sumber '+r.excel_row];if(r.nik_method)lines.push('Metode pada keputusan: '+r.nik_method);if(r.nik_start_date)lines.push('Start date pada keputusan: '+r.nik_start_date);if(r.nik_reference_nik)lines.push('NIK rujukan SIAD: '+r.nik_reference_nik);if(r.nik_reference_source)lines.push('Snapshot rujukan: '+r.nik_reference_source+(r.nik_reference_row?' · baris '+r.nik_reference_row:''));if(r.nik_reference_check)lines.push('Cek baris rujukan: '+r.nik_reference_check+(r.nik_reference_name?' · nama '+r.nik_reference_name:''));if(r.siad_full_name)lines.push('SIAD bulan laporan: '+r.siad_full_name+' · NIK '+r.nik_clean+' · status '+(r.siad_status||'—'));else lines.push('SIAD bulan laporan: identitas belum dapat diverifikasi pada snapshot ini.');if(r.issues)lines.push('Catatan clean: '+r.issues);body.textContent=lines.join('\n');box.append(title,body);td.append(box)}else{let result=tags.includes('job_changed')?'JOB berubah pada clean. ':'JOB tetap pada clean. ';if(tags.includes('job_mismatch'))result+='JOB clean masih beda mapping SIAD; review.';else if(r.siad_expected_job)result+='JOB clean cocok dengan mapping SIAD.';else result+='Belum dapat dipastikan dari mapping SIAD.';if(r.issues)result+='\nCatatan clean: '+r.issues;td.textContent=result}tr.append(td)}
    function draw(){rows.replaceChildren();const begin=page*size;for(const r of filtered.slice(begin,begin+size)){const tr=document.createElement('tr');cell(tr,r.month+' · baris '+r.excel_row+'\n'+r.source_file,'small');cell(tr,r.nik_clean+'\n'+r.name);stacked(tr,r.nik_raw,r.nik_clean);stacked(tr,r.raw_job,r.clean_job);stacked(tr,r.raw_job_name,r.clean_job_name);stacked(tr,r.raw_unit_id,r.clean_unit_id);stacked(tr,r.raw_ctp,r.clean_ctp);const siad=r.siad_job_name?'Unit type: '+(r.siad_unit_type||'—')+'\nJob Name: '+r.siad_job_name+'\nJOB mapping: '+(r.siad_expected_job||'belum terpetakan')+'\nStatus: '+(r.siad_status||'—')+'\nStart date: '+(r.siad_start_date||'—'):'Tidak ada data SIAD bulan ini / NIK tidak ditemukan';cell(tr,siad,'small');evidence(tr,r,r.categories.split('|'));rows.append(tr)}count.textContent=filtered.length.toLocaleString('id-ID')+' kasus ditemukan';pageText.textContent=filtered.length?'Halaman '+(page+1)+' dari '+Math.ceil(filtered.length/size):'Tidak ada kasus';document.getElementById('prev').disabled=page===0;document.getElementById('next').disabled=begin+size>=filtered.length}
    function apply(){const q=search.value.trim().toLocaleLowerCase('id');filtered=cases.filter(r=>(!month.value||r.month===month.value)&&(!category.value||r.categories.split('|').includes(category.value))&&(!q||[r.nik_raw,r.nik_clean,r.name,r.excel_row].some(v=>String(v||'').toLocaleLowerCase('id').includes(q))));page=0;draw()}
    for(const control of [month,category,search])control.addEventListener(control===search?'input':'change',apply);
    document.getElementById('prev').onclick=()=>{if(page>0){page--;draw()}};document.getElementById('next').onclick=()=>{if((page+1)*size<filtered.length){page++;draw()}};
    const params=new URLSearchParams(location.search);if(params.has('month'))month.value=params.get('month');if(params.has('category'))category.value=params.get('category');apply();
    </script></body></html>'''
    return page.replace("__CASE_DATA__", data)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    results, cases = [], []
    decisions = load_decisions()
    print("Pemeriksaan ASK sebelum dashboard, Januari–November 2026", flush=True)
    for index in range(1, 12):
        month = f"2026-{index:02d}"
        result, month_cases = audit_month(month, index, decisions)
        results.append(result)
        cases.extend(month_cases)
    check_nik_references(cases)
    (OUTPUT / "summary.json").write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with (OUTPUT / "summary.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        fields = ["month", "label", "siad_file", "siad_label", "siad_sheet", *results[0]["counts"]]
        writer = csv.DictWriter(stream, fields)
        writer.writeheader()
        writer.writerows({**{key:result[key] for key in fields[:5]}, **result["counts"]} for result in results)
    with (OUTPUT / "review_cases.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, CASE_FIELDS)
        writer.writeheader()
        writer.writerows(cases)
    staging = OUTPUT / "staging-2026-01"
    outputs = ("selected_columns.csv", "clean_rows.csv", "issues.csv", "reconciliation.csv")
    matching = {name: (CLEAN_ROOT / "2026-01" / name).read_bytes() == (staging / name).read_bytes()
                for name in outputs if (staging / name).is_file()}
    reproduction = {"checked_files": matching, "matches": len(matching) == len(outputs) and all(matching.values())}
    (OUTPUT / "reproduction.json").write_text(json.dumps(reproduction, indent=2) + "\n", encoding="utf-8")
    (OUTPUT / "report.html").write_text(render_html(results, reproduction), encoding="utf-8")
    (OUTPUT / "cases.html").write_text(render_cases_html(cases), encoding="utf-8")
    print(f"SELESAI · {sum(r['counts']['clean_rows'] for r in results):,} baris · "
          f"{len(cases):,} baris review · {OUTPUT / 'report.html'}", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"GAGAL: {error}", file=sys.stderr, flush=True)
        raise

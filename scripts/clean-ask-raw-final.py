"""Dry-run ASK cleaning. Keep source workbooks unchanged and output files private.

Usage: python3 -B scripts/clean-ask-raw-final.py RAW_DIR OUTPUT_DIR YYYY-MM [SIAD_PATH [STATUS_CUTOFF_YYYY-MM-DD]] [--kpi-by-score]
"""

import csv
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
import os
from pathlib import Path
import posixpath
import re
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile

from ask_siad_placement import load_decisions, apply_decision, explanation as placement_explanation, APPLIED as PLACEMENT_APPLIED, REVIEW as PLACEMENT_REVIEW, NAME as SIAD_NAME_APPROVED, NIK as SIAD_NIK_CONFIRMED
from ask_job_corrections import corrected_job, load_rules as load_job_rules, quadrant_from_scores

from grapari_mapping import load_grapari_mapping, normalize_grapari_unit, normalize_regional, normalize_unit_key, load_non_grapari_mapping

MONTHS = {alias: month for month, aliases in enumerate((
    ("jan", "januari"), ("feb", "februari"), ("mar", "maret"),
    ("apr", "april"), ("mei", "may"), ("jun", "juni"), ("jul", "juli"),
    ("agu", "aug", "agustus"), ("sep", "sept", "september"),
    ("okt", "oct", "oktober"), ("nov", "november"), ("des", "desember"),
), 1) for alias in aliases}
QUADRANT = re.compile(r"(?:HAHAKO|HALOKO|LOHAKO|LOLOKO) \((?:HA|LA)\)", re.I)
REQUIRED = ("nik siad", "job", "ctp", "business model",
            "kuadran ask", "area", "regional", "unit id", "unit name",
            "attitude", "skill", "knowledge")
DETAIL_REQUIRED = ("job name", "unit third party", "mitra pengelola", "to - ifest",
                   "tapping attitude", "tapping skill", "tapping knowledge", "tnps (people)",
                   "skor akhir", "level attitude", "level skill", "level knowledge",
                   "recommendation ask", "talent pool")
FIELDS = ("period", "periode_date", "source_file", "sheet", "excel_row", "nik_siad", "employee_name",
          "job", "job_name", "unit_id", "unit_name", "regional", "area", "ctp",
          "mitra_pengelola", "business_model",
          "to_1", "to_2", "to_3", "ifest", "ifest_source_column", "to_ifest",
          "tapping_attitude", "tapping_skill", "tapping_knowledge", "tnps_people",
          "attitude", "skill", "knowledge",
          "level_attitude", "level_skill", "level_knowledge", "quadrant",
          "recommendation_ask", "skor_akhir", "skor_akhir_source", "talent_pool", "notes_qa",
          "segment", "kpi_included", "excluded_quality_reason", "identity_review",
          "imputed_fields", "siad_source", "employee_status_siad", "contract_end_date_siad",
          "siad_cutoff_date", "employee_status_siad_source", "issues")
ISSUE_FIELDS = ("period", "source_file", "sheet", "excel_row", "issue", "explanation", "kpi_included")
ISSUE_DESCRIPTIONS = {
    "corrected_non_agent_role_approved": "JOB SPV_CHO, SPV_CHOSPV_CHO, SPV_QA, TL_CHO, TL_QA, atau TL_DESK disesuaikan ke kategori Non Agent yang disetujui; baris tidak masuk KPI dan JOB raw tersedia di Kolom Terpilih.",
    "corrected_job_cs_mapping_approved": "JOB CS SAR disesuaikan menjadi CS mulai bulan start date SIAD yang disetujui; JOB raw tetap tersedia di Kolom Terpilih.",
    "corrected_quadrant_cs_mapping_approved": "Kuadran dan rekomendasi dihitung dari skor A/S/K setelah JOB disetujui menjadi CS; kuadran raw tetap tersedia di Kolom Terpilih.",
    "corrected_nik_siad_approved": "NIK dikoreksi sesuai SIAD dan persetujuan pengguna untuk identitas dan bulan ini; NIK raw tetap tersedia di Kolom Terpilih.",
    "aligned_mitra_pengelola_contact_center_approved": "Mitra Pengelola Call Center/E-Care mengikuti keputusan pengguna: PT. INFOMEDIA NUSANTARA. Unit Third Party dan Mitra Pengelola raw tetap tersedia di Kolom Terpilih.",
    "standardized_mitra_pengelola_spelling": "Kapital, spasi, dan tanda baca Mitra Pengelola diseragamkan dengan ejaan perusahaan yang sama pada mapping final; tidak mengganti perusahaan atau PT/CV.",
    "standardized_mitra_pengelola_mapping_approved": "Penulisan Mitra Pengelola diseragamkan persis dengan mapping unit berdasarkan pasangan nama dan bulan yang disetujui pengguna; nilai raw tetap tersedia di Kolom Terpilih.",
    "aligned_mitra_pengelola_grapari_mapping_sep_oct": "Mitra Pengelola GraPARI September/Oktober 2026 disamakan dengan daftar GraPARI aktif mapping final sesuai keputusan pengguna; nilai raw tetap tersedia di Kolom Terpilih.",
    "aligned_mitra_pengelola_grapari_mapping_approved": "Mitra Pengelola GraPARI disamakan dengan mapping final yang berlaku untuk bulan Januari–November 2026 sesuai keputusan pengguna; nilai raw tetap tersedia di Kolom Terpilih.",
    "corrected_mitra_pengelola_approved": "Mitra Pengelola dikoreksi sesuai keputusan pengguna untuk identitas, unit, dan bulan yang disetujui; nilai raw tetap tersedia di Kolom Terpilih.",
    "corrected_unit_id_mapping_approved": "Unit ID dikoreksi ke mapping final untuk identitas dan bulan yang disetujui; Unit ID raw tetap tersedia di Kolom Terpilih.",
    "corrected_business_model_mapping_approved": "Business Model dikoreksi ke mapping final untuk identitas dan bulan yang disetujui; model raw tetap tersedia di Kolom Terpilih.",
    "excluded_kpi_approved_inactive_siad": "Baris dikeluarkan dari KPI bulan ini sesuai keputusan pengguna setelah review status SIAD; nilai raw tetap tersedia di Kolom Terpilih.",
    "siad_unit_conflict": "Unit pada snapshot SIAD berbeda dari unit raw bulan laporan; data penempatan yang kosong tidak diisi dari SIAD.",
    "imputed_unit_id_mapping": "Unit ID kosong diisi dari UNIT ID SIAD pada mapping final setelah nama unit, regional dan area cocok.",
    "imputed_unit_id": "Unit ID kosong diisi dari referensi SIAD.",
    "imputed_unit_name": "Unit Name kosong diisi dari referensi SIAD.",
    "imputed_area": "Area kosong diisi dari referensi SIAD.",
    "imputed_regional": "Regional kosong diisi dari SIAD atau mapping final berdasarkan unit SIAD.",
    "imputed_job_name": "Job Name kosong diisi dari referensi SIAD.",
    "imputed_nik_siad": "NIK kosong diisi dari SIAD berdasarkan satu identitas dengan nama yang sama.",
    "imputed_business_model": "Business Model kosong diisi dari mapping final setelah unit, regional, area dan Unit ID yang tersedia cocok.",
    "unmapped_grapari_unit": "Nama GraPARI tidak ditemukan pada mapping final; nama raw dipertahankan.",
    "corrected_non_grapari_mapping": "CTP/Business Model raw dikoreksi mengikuti mapping final non-GraPARI berdasarkan Unit ID; nilai raw tersedia di Kolom Terpilih.",
    "unit_channel_mismatch": "Nama unit dan CTP raw tidak selaras; perlu konfirmasi sebelum koreksi channel.",
    "missing_nik_siad": "NIK SIAD kosong; tetap dihitung di agregat jika skor & segmen valid, perlu dilengkapi.",
    "duplicate_nik_siad": "NIK SIAD duplikat dalam file yang sama; baris duplikat dikeluarkan dari KPI.",
    "missing_final_score_for_kpi": "Skor Akhir sumber kosong atau tidak valid; dikeluarkan dari KPI menurut aturan nilai tersedia.",
    "missing_unit_id": "Unit ID kosong; perlu dilengkapi untuk pemetaan unit.",
    "unmapped_ctp": "CTP tidak dikenali (bukan GraPARI, Call Center, atau E-Care); dikeluarkan dari KPI.",
    "unmapped_business_model": "Business Model GraPARI kosong/tidak dikenali (bukan MOMO/Mitra/TOMO); dikeluarkan dari KPI.",
    "ctp_business_model_mismatch": "Business Model tidak sama dengan CTP pada channel non-GraPARI.",
    "invalid_attitude": "Skor Attitude kosong, bukan angka, atau di luar 0–100; dikeluarkan dari KPI.",
    "invalid_skill": "Skor Skill kosong, bukan angka, atau di luar 0–100; dikeluarkan dari KPI.",
    "invalid_knowledge": "Skor Knowledge kosong, bukan angka, atau di luar 0–100; dikeluarkan dari KPI.",
    "invalid_to_1": "Nilai TO 1 bukan angka valid atau di luar 0–100.",
    "invalid_to_2": "Nilai TO 2 bukan angka valid atau di luar 0–100.",
    "invalid_to_3": "Nilai TO 3 bukan angka valid atau di luar 0–100.",
    "invalid_ifest": "Nilai iFest bukan angka valid atau di luar 0–100.",
    "invalid_to_ifest": "Nilai TO - iFEST bukan angka valid atau di luar 0–100.",
    "invalid_tapping_attitude": "Nilai Tapping Attitude bukan angka valid atau di luar 0–100.",
    "invalid_tapping_skill": "Nilai Tapping Skill bukan angka valid atau di luar 0–100.",
    "invalid_tapping_knowledge": "Nilai Tapping Knowledge bukan angka valid atau di luar 0–100.",
    "invalid_tnps_people": "Nilai TNPS (People) bukan angka valid atau di luar -100–100.",
    "invalid_skor_akhir_source": "Skor Akhir sumber bukan angka valid atau di luar 0–100.",
    "skor_akhir_403030_mismatch": "Skor Akhir sumber berbeda >0,0001 dari hitungan 40% A + 30% S + 30% K.",
    "level_attitude_score_mismatch": "Label Level Attitude tidak sesuai dengan skor (High >= 80, Low < 80).",
    "level_skill_score_mismatch": "Label Level Skill tidak sesuai dengan skor (High >= 80, Low < 80).",
    "level_knowledge_score_mismatch": "Label Level Knowledge tidak sesuai dengan skor (High >= 80, Low < 80).",
    "unrecognized_quadrant": "Format Kuadran ASK tidak dikenali; dikeluarkan dari KPI.",
    "quadrant_score_mismatch": "Kuadran ASK tidak sesuai dengan kombinasi skor A/S/K (batas >= 80); dikeluarkan dari KPI.",
}
QUALITY_ISSUES = (
    "unmapped_ctp",
    "unmapped_business_model",
    "invalid_attitude",
    "invalid_skill",
    "invalid_knowledge",
    "unrecognized_quadrant",
    "quadrant_score_mismatch",
    "duplicate_nik_siad",
    "missing_final_score_for_kpi",
)
SUMMARY_FIELDS = ("period", "raw_rows", "non_agent", "cs_sar", "non_kuadran",
                  "excluded_policy", "excluded_quality", "excluded_quality_reasons",
                  "kpi_included", "identity_review", "imputed_rows", "imputed_nik",
                  "issue_rows", "high_attitude", "high_skill",
                  "high_knowledge", "momo", "tomo", "call_in", "e_care")


def month_from_name(name):
    match = re.fullmatch(r"Data Attitude Skill Knowledge - ([A-Za-z]+) (\d{4})\s*\.xlsx", name, re.I)
    if match and (month := MONTHS.get(match[1].casefold())):
        return f"{match[2]}-{month:02d}"
    match = re.fullmatch(r"ASK_(\d{4})-(0[1-9]|1[0-2])\.xlsx", name, re.I)
    return f"{match[1]}-{match[2]}" if match else None


def workbook_rows(path, sheet_name):
    """Yield actual Excel row numbers, including when source rows are skipped."""
    with zipfile.ZipFile(path) as book:
        strings = []
        if "xl/sharedStrings.xml" in book.namelist():
            root = ET.fromstring(book.read("xl/sharedStrings.xml"))
            strings = ["".join(t.text or "" for t in node.iterfind(".//{*}t"))
                       for node in root]
        workbook = ET.fromstring(book.read("xl/workbook.xml"))
        sheet = next((s for s in workbook.iterfind(".//{*}sheet")
                      if s.get("name", "").strip().casefold() == sheet_name.casefold()), None)
        if sheet is None:
            raise ValueError(f"Missing sheet {sheet_name}: {path}")
        relation_id = next(value for key, value in sheet.attrib.items() if key.endswith("}id"))
        relations = ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))
        target = next(rel.get("Target") for rel in relations if rel.get("Id") == relation_id)
        sheet_path = target.lstrip("/") if target.startswith("/") else posixpath.join("xl", target)
        with book.open(sheet_path) as sheet_data:
            for _, row in ET.iterparse(sheet_data, events=("end",)):
                if not row.tag.endswith("}row"):
                    continue
                values = {}
                for cell in row:
                    if not cell.tag.endswith("}c"):
                        continue
                    value = cell.findtext("{*}v", "")
                    if cell.get("t") == "s":
                        value = strings[int(value)]
                    elif cell.get("t") == "inlineStr":
                        value = "".join(t.text or "" for t in cell.iterfind(".//{*}t"))
                    values[re.sub(r"\d", "", cell.get("r"))] = value.strip()
                yield int(row.get("r")), values
                row.clear()


def score_value(value, minimum=0, maximum=100):
    if not value:
        return None
    try:
        score = Decimal(value.replace(",", "."))
    except InvalidOperation:
        return None
    return score if score.is_finite() and minimum <= score <= maximum else None


def clean_unit_id(value):
    return value[:-2] if re.fullmatch(r"\d+\.0", value) else value


def normalize_text(value):
    return re.sub(r"\s+", " ", value.strip().casefold())


def siad_snapshot_key(path):
    name = path.stem
    if match := re.search(r"(\d{4})[-_ ]?(0[1-9]|1[0-2])[-_ ]?(0[1-9]|[12]\d|3[01])", name):
        try:
            return (1, date(int(match[1]), int(match[2]), int(match[3])).toordinal(), path.stat().st_mtime)
        except ValueError:
            pass
    if match := re.search(r"(\d{1,2})\s*([A-Za-z]+)\s*(\d{4})", name):
        month = MONTHS.get(match[2].casefold())
        if month:
            try:
                return (1, date(int(match[3]), month, int(match[1])).toordinal(), path.stat().st_mtime)
            except ValueError:
                pass
    return (0, 0, path.stat().st_mtime)


def find_siad_file(siad_path=None, raw_dir=None):
    if siad_path is not None:
        candidate = Path(siad_path)
        if candidate.is_file():
            return candidate
        if candidate.is_dir():
            files = [p for p in candidate.glob("*.xlsx") if not p.name.startswith("~$")]
            if not files:
                raise ValueError(f"No SIAD .xlsx files found in {candidate}")
            return max(files, key=siad_snapshot_key)
        raise ValueError(f"SIAD path not found: {candidate}")
    for default_dir in (raw_dir.parent / "data siad" if raw_dir else None, Path("private-data/data siad")):
        if default_dir and default_dir.is_dir():
            files = [p for p in default_dir.glob("*.xlsx") if not p.name.startswith("~$")]
            if files:
                return max(files, key=siad_snapshot_key)
    return None


def _is_active_siad(status):
    norm = re.sub(r"[^a-z]+", " ", status.casefold()).strip()
    if re.search(r"\b(?:inactive|nonaktif|non active|tidak aktif|not active)\b", norm):
        return False
    return bool(re.search(r"\b(?:active|aktif)\b", norm))


def load_siad_reference(siad_file):
    if not siad_file:
        return None
    with zipfile.ZipFile(siad_file) as book:
        workbook = ET.fromstring(book.read("xl/workbook.xml"))
        sheet_names = [s.get("name", "") for s in workbook.iterfind(".//{*}sheet")]
    master_sheet = None
    grapari_sheet = None
    for name in sheet_names:
        try:
            _, header_cells = next(iter(workbook_rows(siad_file, name)))
        except StopIteration:
            continue
        cols = {label.strip().casefold() for label in header_cells.values() if label.strip()}
        if master_sheet is None and {"nik", "full_name"} <= cols:
            master_sheet = name
        if grapari_sheet is None and name.strip().casefold() == "grapari" and {"nik", "area"} <= cols:
            grapari_sheet = name
    if master_sheet is None:
        raise ValueError(f"Missing SIAD master sheet with nik and full_name in {siad_file.name}")

    grapari_area = {}
    if grapari_sheet:
        g_rows = iter(workbook_rows(siad_file, grapari_sheet))
        _, g_header_cells = next(g_rows)
        g_header = {label.strip().casefold(): col for col, label in g_header_cells.items() if label.strip()}
        for _, cells in g_rows:
            nik = cells.get(g_header.get("nik", ""), "").strip()
            area = cells.get(g_header.get("area", ""), "").strip()
            if nik and area and nik not in grapari_area:
                grapari_area[nik] = area

    by_nik = {}
    by_name = {}
    rows = iter(workbook_rows(siad_file, master_sheet))
    _, header_cells = next(rows)
    header = {label.strip().casefold(): col for col, label in header_cells.items() if label.strip()}
    for _, cells in rows:
        nik = cells.get(header["nik"], "").strip()
        full_name = cells.get(header["full_name"], "").strip()
        if not nik and not full_name:
            continue
        record = {
            "nik": nik,
            "full_name": full_name,
            "unit_id": clean_unit_id(cells.get(header.get("unit_id", ""), "").strip()),
            "unit_name": cells.get(header.get("unit_name", ""), "").strip(),
            "job_name": cells.get(header.get("job_name", ""), "").strip(),
            "company_or_vendor": cells.get(header.get("company_or_vendor", ""), "").strip(),
            "employee_status": cells.get(header.get("employee_status", ""), "").strip(),
            "contract_end_date": cells.get(header.get("contract_end_date", ""), "").strip(),
            "area": grapari_area.get(nik, "") or cells.get(header.get("area", ""), "").strip(),
            "regional": cells.get(header.get("regional", header.get("region", "")), "").strip(),
        }
        if nik:
            existing = by_nik.get(nik)
            if existing is None or (_is_active_siad(record["employee_status"]) and not _is_active_siad(existing["employee_status"])):
                by_nik[nik] = record
        if full_name:
            by_name.setdefault(normalize_text(full_name), []).append(record)
    return {"file_name": siad_file.name, "by_nik": by_nik, "by_name": by_name}


def match_siad_record(siad_ref, nik, employee_name, unit_id, unit_name, job_name):
    if not siad_ref:
        return None
    if nik:
        return siad_ref["by_nik"].get(nik)
    if not employee_name:
        return None
    candidates = siad_ref["by_name"].get(normalize_text(employee_name), [])
    by_identity = {c["nik"]: c for c in candidates if c["nik"]}
    return next(iter(by_identity.values())) if len(by_identity) == 1 else None


def employee_status_from_siad(siad_ref, nik, employee_name):
    """Report snapshot status only when final NIK and name identify the same person."""
    if not siad_ref:
        return "Belum terverifikasi", "", ""
    record = siad_ref["by_nik"].get(nik) if nik else None
    if not record or normalize_text(record["full_name"]) != normalize_text(employee_name):
        return "Belum terverifikasi", "", siad_ref["file_name"]
    status = {"1": "Aktif", "0": "Tidak Aktif"}.get(record["employee_status"], "Belum terverifikasi")
    return status, record.get("contract_end_date", ""), siad_ref["file_name"]


def load_november_identity_reference(siad_file):
    """Read the November SIAD roster to preserve name-only identity review."""
    rows = iter(workbook_rows(siad_file, "clean data"))
    _, header_cells = next(rows)
    header = {label.strip().casefold(): column for column, label in header_cells.items() if label.strip()}
    required = {"nik", "full_name", "unit_id", "unit_name", "ctp", "company_or_vendor",
                "contract_start_date", "contract_end_date"}
    if missing := required - header.keys():
        raise ValueError(f"Missing SIAD November identity columns: {sorted(missing)}")
    by_nik, by_name = {}, {}
    for _, cells in rows:
        record = {label: cells.get(header[label], "").strip() for label in required}
        if record["nik"]:
            by_nik.setdefault(record["nik"], []).append(record)
        if record["full_name"]:
            by_name.setdefault(normalize_text(record["full_name"]), []).append(record)
    return {"by_nik": by_nik, "by_name": by_name}


def november_name_identity_review(source, unit_id, unit_name, channel, reference):
    """Flag the same uniquely qualified name-only SIAD match as before."""
    if not reference or channel not in {"Call Center", "E-Care"}:
        return False
    nik = source.get("nik siad", "").strip()
    name = normalize_text(source.get("employee name", ""))
    if not nik or nik in reference["by_nik"] or not name:
        return False
    candidates = reference["by_name"].get(name, [])
    if len(candidates) != 1:
        return False
    record = candidates[0]
    ctp_key = lambda value: re.sub(r"[^a-z0-9]", "", value.casefold())
    if (clean_unit_id(record["unit_id"]) != unit_id
            or ctp_key(record["unit_name"]) != ctp_key(unit_name)
            or ctp_key(record["ctp"]) != ctp_key(channel)
            or not record["company_or_vendor"]):
        return False
    try:
        start, end = (date(1899, 12, 30) + timedelta(days=int(Decimal(record[field])))
                      for field in ("contract_start_date", "contract_end_date"))
    except (InvalidOperation, OverflowError, ValueError):
        return False
    return start <= date(2026, 11, 30) and end >= date(2026, 11, 1)


def approved_operator_value(period, source, rules):
    """Apply narrowly scoped private approvals without altering raw values."""
    matches = [rule for rule in rules if rule["period"] == period and all(
        str(source.get(field, "")).strip() == rule[field]
        for field in ("nik siad", "employee name", "unit id", "unit name", "mitra pengelola"))]
    if len(matches) > 1:
        raise ValueError("Ambiguous approved Mitra Pengelola correction")
    return matches[0]["corrected_mitra_pengelola"] if matches else None


def approved_unit_id_value(period, source, rules):
    """Match an approved correction to one exact raw identity and placement."""
    matches = [rule for rule in rules if rule["period"] == period and all(
        str(source.get(field, "")).strip() == rule[field]
        for field in ("nik siad", "employee name", "unit id", "unit name"))]
    if len(matches) > 1:
        raise ValueError("Ambiguous approved Unit ID correction")
    return matches[0]["corrected_unit_id"] if matches else None


def approved_kpi_exclusion(period, source, rules):
    """Exclude only an explicitly approved raw identity and placement."""
    matches = [rule for rule in rules if rule["period"] == period and all(
        str(source.get(field, "")).strip() == rule[field]
        for field in ("nik siad", "employee name", "unit id", "unit name"))]
    if len(matches) > 1:
        raise ValueError("Ambiguous approved KPI exclusion")
    return bool(matches)


def approved_operator_alias_value(period, value, mapped_value, rules):
    key = lambda text: re.sub(r"[^a-z0-9]", "", str(text or "").casefold())
    if value and mapped_value and any(rule.get("period") in (None, period)
            and key(rule["source"]) == key(value)
            and key(rule["mapping"]) == key(mapped_value) for rule in rules):
        return mapped_value
    return None


def operator_spelling_lookup(mapping):
    names = {}
    for entry in (mapping or {}).values():
        value = entry.get("mitra_pengelola", "")
        if value:
            key = re.sub(r"[^a-z0-9]", "", value.casefold())
            names.setdefault(key, set()).add(value)
    # Do not choose silently if the master itself has competing spellings.
    return {key:next(iter(values)) for key,values in names.items() if len(values) == 1}


def clean_row(period, source_file, number, source, siad_ref=None, grapari_mapping=None, non_grapari_mapping=None,
              approved_operator_corrections=(), approved_operator_aliases=(),
              operator_spellings=None, deferred_operator_units=(), november_identity_ref=None,
              approved_unit_id_corrections=(), approved_kpi_exclusions=(), approved_business_model_corrections=(), approved_nik_corrections=(), placement_decisions=None,
              approved_job_name_corrections=None):
    get = lambda label: source.get(label, "").strip()
    nik_siad = get("nik siad")
    nik_rules = [rule for rule in approved_nik_corrections if rule["period"] == period and all(
        get(field) == rule[field] for field in ("nik siad", "employee name", "unit id", "unit name"))]
    if len(nik_rules) > 1:
        raise ValueError("Ambiguous approved NIK correction")
    corrected_nik = bool(nik_rules)
    if corrected_nik:
        nik_siad = nik_rules[0]["corrected_nik"]
        reference = (siad_ref or {}).get("by_nik", {}).get(nik_siad)
        if not reference or normalize_text(reference["full_name"]) != normalize_text(get("employee name")):
            raise ValueError("Approved NIK does not match SIAD identity")
    employee_name = get("employee name")
    job = get("job")
    job_name = get("job name")
    role_job = {"SPV_CHOSPV_CHO": "SPV Non Agent", "SPV_CHO": "SPV Non Agent", "SPV_QA": "SPV Non Agent",
                "TL_CHO": "TL Non Agent", "TL_QA": "TL Non Agent",
                "TL_DESK": "Non Agent"}.get(job_name)
    role_job_changed = bool(role_job and job != role_job)
    if role_job:
        job = role_job
    unit_id = clean_unit_id(get("unit id"))
    unit_name = get("unit name")
    area = get("area")
    regional = get("regional")
    imputed_fields = []
    siad = match_siad_record(siad_ref, nik_siad, employee_name, unit_id, unit_name, job_name)
    placement_matches = False
    if siad:
        def unit_key(name):
            entry = (grapari_mapping or {}).get(normalize_unit_key(name))
            return normalize_unit_key(entry["unit_name"] if entry else name)
        placement_matches = not unit_name or unit_key(unit_name) == unit_key(siad["unit_name"])
        if unit_id and siad["unit_id"] and unit_id != siad["unit_id"]:
            placement_matches = False
        if not nik_siad and siad["nik"]:
            nik_siad = siad["nik"]
            imputed_fields.append("nik_siad")
        if placement_matches and not unit_name and siad["unit_name"]:
            unit_name = siad["unit_name"]
            imputed_fields.append("unit_name")
        if not job_name and siad["job_name"]:
            job_name = siad["job_name"]
            imputed_fields.append("job_name")
        if placement_matches and not area and siad["area"]:
            area = siad["area"]
            imputed_fields.append("area")

    if siad and placement_matches and not regional:
        siad_mapping = (grapari_mapping or {}).get(normalize_unit_key(siad["unit_name"]))
        regional = siad.get("regional", "") or (siad_mapping or {}).get("regional", "")
        if regional:
            imputed_fields.append("regional")
    mapping_match = (grapari_mapping or {}).get(normalize_unit_key(unit_name))
    raw_regional = normalize_regional(regional)
    raw_area = area
    raw_unit_id = unit_id
    ctp = get("ctp").casefold().replace("-", "").replace(" ", "")
    channel = {"grapari": "GraPARI", "callcenter": "Call Center", "ecare": "E-Care"}.get(ctp, "")
    if channel == "GraPARI" and grapari_mapping:
        unit_name, regional, area = normalize_grapari_unit(unit_name, regional, area, grapari_mapping)
    elif channel in {"E-Care", "Call Center"}:
        area = channel
        if regional.casefold() == "headquarter":
            unit_lower = unit_name.casefold()
            if "bandung" in unit_lower:
                regional = "Jabar"
            elif "semarang" in unit_lower:
                regional = "Jateng"
    regional = normalize_regional(regional)
    unit_aliases = {
        "cc bandung": "CC Bandung", "cc semarang": "CC Semarang",
        "ecare bandung": "E-Care Bandung", "ecare semarang": "E-Care Semarang",
    }
    raw_unit_key = normalize_unit_key(unit_name)
    if channel in {"E-Care", "Call Center"}:
        unit_name = unit_aliases.get(raw_unit_key, unit_name)
    model_raw = get("business model").casefold()
    if channel == "GraPARI":
        model = {"momo": "MOMO", "mitra": "MOMO", "tomo": "TOMO"}.get(model_raw, "")
        if (not model_raw and mapping_match and mapping_match.get("model")
                and raw_regional and raw_area
                and raw_regional == mapping_match["regional"]
                and raw_area == mapping_match["area"]
                and (not raw_unit_id or raw_unit_id == mapping_match.get("unit_id", ""))):
            model = mapping_match["model"]
            imputed_fields.append("business_model")
    else:
        model = channel
    non_grapari_match = (non_grapari_mapping or {}).get(unit_id)
    corrected_non_grapari = False
    if non_grapari_match:
        corrected_non_grapari = (channel != non_grapari_match["ctp"] or model != non_grapari_match["model"])
        unit_name = non_grapari_match["unit_name"]
        channel = non_grapari_match["ctp"]
        model = non_grapari_match["model"]
        regional = non_grapari_match["regional"]
        area = non_grapari_match["area"]
    approved_unit_id = approved_unit_id_value(period, source, approved_unit_id_corrections)
    corrected_unit_id = False
    if approved_unit_id is not None:
        if channel != "GraPARI" or not mapping_match or approved_unit_id != mapping_match.get("unit_id"):
            raise ValueError("Approved Unit ID does not match the GraPARI mapping")
        corrected_unit_id = unit_id != approved_unit_id
        unit_id = approved_unit_id
    corrected_business_model = False
    for rule in approved_business_model_corrections:
        if rule["period"] == period and all(str(source.get(field, "")).strip() == rule[field]
                for field in ("nik siad", "employee name", "unit id", "unit name", "business model")):
            if channel != "GraPARI" or not mapping_match or rule["corrected_business_model"] != mapping_match["model"]:
                raise ValueError("Approved business model does not match the GraPARI mapping")
            if model != rule["corrected_business_model"]:
                model = rule["corrected_business_model"]
                corrected_business_model = True
    segment = ({"MOMO": "MOMO", "TOMO": "TOMO"}.get(model, "") if channel == "GraPARI"
               else {"Call Center": "Call In", "E-Care": "E-Care"}.get(channel, ""))
    quadrant = get("kuadran ask")
    recommendation = get("recommendation ask")
    scores = [score_value(get(key)) for key in ("attitude", "skill", "knowledge")]
    to_scores = [score_value(get(key)) for key in ("to 1", "to 2", "to 3", "ifest", "to - ifest")]
    tapping_scores = [score_value(get(key)) for key in ("tapping attitude", "tapping skill", "tapping knowledge")]
    tnps_score = score_value(get("tnps (people)"), minimum=-100, maximum=100)
    calculated_final = (sum((score * weight for score, weight in zip(scores, (4, 3, 3))), Decimal(0)) / 10
                        if all(score is not None for score in scores) else None)
    source_final = score_value(get("skor akhir"))
    issues = ["imputed_" + field for field in imputed_fields]
    if role_job_changed:
        issues.append("corrected_non_agent_role_approved")
    if corrected_nik:
        issues.append("corrected_nik_siad_approved")
    if corrected_business_model:
        issues.append("corrected_business_model_mapping_approved")
    if corrected_unit_id:
        issues.append("corrected_unit_id_mapping_approved")
    approved_exclusion = approved_kpi_exclusion(period, source, approved_kpi_exclusions)
    if approved_exclusion:
        issues.append("excluded_kpi_approved_inactive_siad")
    mitra_pengelola = get("mitra pengelola")
    third_party = get("unit third party")
    approved_mitra = approved_operator_value(period, source, approved_operator_corrections)
    if approved_mitra is not None and approved_mitra != mitra_pengelola:
        mitra_pengelola = approved_mitra
        issues.append("corrected_mitra_pengelola_approved")
    if channel in {"Call Center", "E-Care"}:
        canonical_operator = "PT. INFOMEDIA NUSANTARA"
        if (third_party or mitra_pengelola) != canonical_operator:
            issues.append("aligned_mitra_pengelola_contact_center_approved")
        mitra_pengelola = canonical_operator
    matched_by_name = (period == "2026-11" and not third_party and not get("mitra pengelola")
                       and november_name_identity_review(source, unit_id, unit_name,
                                                         channel, november_identity_ref))
    operator_deferred = (normalize_unit_key(get("unit name")) in deferred_operator_units
                         or normalize_unit_key(unit_name) in deferred_operator_units)
    if channel == "GraPARI" and mapping_match and not operator_deferred:
        alias_value = approved_operator_alias_value(period, mitra_pengelola,
            mapping_match.get("mitra_pengelola", ""), approved_operator_aliases)
        if alias_value is not None and alias_value != mitra_pengelola:
            mitra_pengelola = alias_value
            issues.append("standardized_mitra_pengelola_mapping_approved")
    if channel == "GraPARI" and mitra_pengelola and not operator_deferred:
        spellings = operator_spelling_lookup(grapari_mapping) if operator_spellings is None else operator_spellings
        company_key = re.sub(r"[^a-z0-9]", "", mitra_pengelola.casefold())
        canonical = spellings.get(company_key)
        if canonical and canonical != mitra_pengelola:
            mitra_pengelola = canonical
            issues.append("standardized_mitra_pengelola_spelling")
    if ("2026-01" <= period <= "2026-11" and channel == "GraPARI"
            and mapping_match and mapping_match.get("mitra_pengelola")
            and mitra_pengelola != mapping_match["mitra_pengelola"]):
        mitra_pengelola = mapping_match["mitra_pengelola"]
        issues.append("aligned_mitra_pengelola_grapari_mapping_sep_oct" if period in {"2026-09", "2026-10"}
                      else "aligned_mitra_pengelola_grapari_mapping_approved")
    if siad and not placement_matches and (not get("unit id") or not get("area") or not get("regional")):
        issues.append("siad_unit_conflict")
    if channel == "GraPARI" and grapari_mapping and not mapping_match:
        issues.append("unmapped_grapari_unit")
    if corrected_non_grapari:
        issues.append("corrected_non_grapari_mapping")
    if not non_grapari_match and ((channel == "E-Care" and raw_unit_key.startswith("cc "))
            or (channel == "Call Center" and raw_unit_key.startswith("ecare "))):
        issues.append("unit_channel_mismatch")
    if not nik_siad:
        issues.append("missing_nik_siad")
    if not unit_id:
        issues.append("missing_unit_id")
    if not channel:
        issues.append("unmapped_ctp")
    if channel == "GraPARI" and not model:
        issues.append("unmapped_business_model")
    if not non_grapari_match and channel != "GraPARI" and model_raw.replace("-", "").replace(" ", "") != ctp:
        issues.append("ctp_business_model_mismatch")
    for key, score in zip(("attitude", "skill", "knowledge"), scores):
        if score is None:
            issues.append("invalid_" + key)
    for key, raw, score in zip(("to_1", "to_2", "to_3", "ifest", "to_ifest"),
                               (get("to 1"), get("to 2"), get("to 3"), get("ifest"), get("to - ifest")), to_scores):
        if raw and score is None:
            issues.append("invalid_" + key)
    for key, raw, score in zip(("tapping_attitude", "tapping_skill", "tapping_knowledge"),
                               (get("tapping attitude"), get("tapping skill"), get("tapping knowledge")), tapping_scores):
        if raw and score is None:
            issues.append("invalid_" + key)
    if get("tnps (people)") and tnps_score is None:
        issues.append("invalid_tnps_people")
    if get("skor akhir") and source_final is None:
        issues.append("invalid_skor_akhir_source")
    if calculated_final is not None and source_final is not None and \
            abs(calculated_final - source_final) > Decimal("0.0001"):
        issues.append("skor_akhir_403030_mismatch")
    for label, score, expected_name in zip(("level attitude", "level skill", "level knowledge"),
                                            scores, ("Attitude", "Skill", "Knowledge")):
        if score is not None and get(label).casefold() != \
                ("High " if score >= 80 else "Low ").casefold() + expected_name.casefold():
            issues.append(label.replace(" ", "_") + "_score_mismatch")
    if quadrant.casefold() != "non kuadran" and not QUADRANT.fullmatch(quadrant):
        issues.append("unrecognized_quadrant")
    if all(score is not None for score in scores) and QUADRANT.fullmatch(quadrant):
        expected = ("HA" if scores[1] >= 80 else "LO") + \
            ("HA" if scores[2] >= 80 else "LO") + "KO (" + \
            ("HA" if scores[0] >= 80 else "LA") + ")"
        if quadrant.upper() != expected:
            issues.append("quadrant_score_mismatch")
    policy_excluded = (job.casefold() in {"non agent", "spv non agent", "tl non agent", "cs sar"}
                       or quadrant.casefold() == "non kuadran" or approved_exclusion)
    quality_excluded = not segment or any(score is None for score in scores) or \
        "unrecognized_quadrant" in issues or "quadrant_score_mismatch" in issues
    # A missing NIK does not change the national/segment score denominator.
    # It remains an identity issue and cannot become an identified DB observation yet.
    kpi_included = not policy_excluded and not quality_excluded
    quality_reasons = [item for item in issues if item in QUALITY_ISSUES] if not policy_excluded else []
    excluded_quality_reason = " | ".join(ISSUE_DESCRIPTIONS.get(item, item) for item in quality_reasons)
    siad_source = (siad_ref["file_name"] if (siad_ref and any(f not in {"business_model", "unit_id_mapping"} for f in imputed_fields)) else "")
    clean = dict(zip(FIELDS, (period, f"{period}-01", source_file, "Data ASK", number,
        nik_siad, employee_name, job, job_name,
        unit_id, unit_name, regional, area,
        # Call Center and E-Care follow the approved channel operator; GraPARI
        # follows raw Mitra Pengelola and its approved correction rules.
        # Keep both raw columns in selected_columns.csv for source review.
        channel or get("ctp"), mitra_pengelola, model,
        *(str(score) if score is not None else "" for score in to_scores[:4]),
        get("ifest source column"), str(to_scores[4]) if to_scores[4] is not None else "",
        *(str(score) if score is not None else "" for score in tapping_scores),
        str(tnps_score) if tnps_score is not None else "",
        *(str(score) if score is not None else "" for score in scores),
        get("level attitude"), get("level skill"), get("level knowledge"), quadrant,
        recommendation,
        str(calculated_final.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)) if calculated_final is not None else "",
        str(source_final.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)) if source_final is not None else "",
        get("talent pool"), get("notes qa"), segment,
        int(kpi_included), excluded_quality_reason, int(not nik_siad or (matched_by_name and not corrected_nik)),
        "|".join(imputed_fields), siad_source, "", "", "", "", "|".join(issues))))
    apply_decision(clean, issues, source, (placement_decisions or {}).get((period, int(number))),
                   grapari_mapping, non_grapari_mapping)
    job_name_decision = (approved_job_name_corrections or {}).get((period, int(number)))
    if job_name_decision:
        expected = job_name_decision["raw_match"]
        if any(get(field) != value for field, value in expected.items()) or clean["nik_siad"] != job_name_decision["nik_siad"]:
            raise ValueError("Approved Job Name correction no longer matches the ASK row")
        clean["job_name"] = job_name_decision["job_name"]
    corrected, changed = corrected_job(period, clean["nik_siad"], clean["employee_name"],
                                       clean["job"], clean["job_name"], load_job_rules())
    if changed:
        clean["job"] = corrected
        issues.append("corrected_job_cs_mapping_approved")
        if clean["quadrant"].casefold() == "non kuadran":
            derived = quadrant_from_scores(clean["attitude"], clean["skill"], clean["knowledge"])
            if derived:
                clean["quadrant"], clean["recommendation_ask"] = derived
                issues.append("corrected_quadrant_cs_mapping_approved")
        policy_excluded = (clean["job"].casefold() in {"non agent", "spv non agent", "tl non agent", "cs sar"}
                           or clean["quadrant"].casefold() == "non kuadran" or approved_exclusion)
        quality_excluded = not clean["segment"] or any(score is None for score in scores) or \
            "unrecognized_quadrant" in issues or "quadrant_score_mismatch" in issues
        clean["kpi_included"] = int(not policy_excluded and not quality_excluded)
        clean["issues"] = "|".join(issues)
    return clean, issues, policy_excluded, quality_excluded, scores


def process_file(path, clean_writer, issue_writer, selected_writer=None, selected_columns=None, detail_headers=None, siad_ref=None, grapari_mapping=None, non_grapari_mapping=None,
                 approved_operator_corrections=(), approved_operator_aliases=(),
                 operator_spellings=None, deferred_operator_units=(), november_identity_ref=None,
                 approved_unit_id_corrections=(), approved_kpi_exclusions=(), approved_business_model_corrections=(), approved_nik_corrections=(), placement_decisions=None,
                 approved_job_name_corrections=None, status_cutoff_date="", kpi_by_score=False):
    period = month_from_name(path.name)
    if not period:
        raise ValueError(f"Unrecognized ASK filename: {path.name}")
    rows = iter(workbook_rows(path, "Data ASK"))
    _, header_cells = next(rows)
    header = {label.strip().casefold(): column for column, label in header_cells.items() if label.strip()}
    missing = set(REQUIRED) - header.keys()
    if missing:
        raise ValueError(f"Missing columns in {path.name}: {sorted(missing)}")
    if selected_columns is not None:
        missing_selected = set(REQUIRED) - set(selected_columns)
        if missing_selected:
            raise ValueError(f"Required cleaning columns not selected: {sorted(missing_selected)}")
    counts = Counter(period=period)
    quality_reason_counts = Counter()
    pending_rows = []
    for number, cells in rows:
        if not any(cells.values()):
            continue
        source = {label: cells.get(column, "") for label, column in header.items()
                  if selected_columns is None or label in selected_columns}
        if selected_writer is not None:
            selected_writer.writerow({"source_file": path.name, "excel_row": number,
                **{label: source.get(label, "") for label in selected_columns}})
        if "employee name" not in source and "employee name" in header:
            source["employee name"] = cells.get(header["employee name"], "")
        for canonical, original in (detail_headers or {}).items():
            source[canonical] = source.get(original, "")
        if detail_headers:
            source["ifest source column"] = detail_headers["ifest"]
        clean, issues, policy_excluded, quality_excluded, scores = clean_row(
            period, path.name, number, source, siad_ref, grapari_mapping=grapari_mapping,
            non_grapari_mapping=non_grapari_mapping,
            approved_operator_corrections=approved_operator_corrections,
            approved_operator_aliases=approved_operator_aliases,
            operator_spellings=operator_spellings, deferred_operator_units=deferred_operator_units,
            november_identity_ref=november_identity_ref,
            approved_unit_id_corrections=approved_unit_id_corrections,
            approved_kpi_exclusions=approved_kpi_exclusions,
            approved_business_model_corrections=approved_business_model_corrections,
            approved_nik_corrections=approved_nik_corrections, placement_decisions=placement_decisions,
            approved_job_name_corrections=approved_job_name_corrections)
        clean["employee_status_siad"], clean["contract_end_date_siad"], clean["employee_status_siad_source"] = employee_status_from_siad(
            siad_ref, clean["nik_siad"], clean["employee_name"])
        clean["siad_cutoff_date"] = status_cutoff_date
        pending_rows.append((number, clean, issues, policy_excluded, quality_excluded, scores))
    nik_counts = Counter(clean["nik_siad"] for _, clean, *_ in pending_rows if clean["nik_siad"])
    duplicate_winners = {}
    for number, clean, *_ in pending_rows:
        decision = (placement_decisions or {}).get((period, int(number)), {})
        selection = decision.get("duplicate_kpi_selection")
        if selection:
            if any(str(clean[key]) != str(value) for key, value in selection["match"].items()):
                raise ValueError("Approved duplicate KPI selection no longer matches the cleaned record")
            nik = clean["nik_siad"]
            if nik in duplicate_winners:
                raise ValueError("Only one approved KPI record is allowed for a duplicate NIK")
            duplicate_winners[nik] = number
    for number, clean, issues, policy_excluded, quality_excluded, scores in pending_rows:
        nik = clean["nik_siad"]
        if kpi_by_score:
            has_score = bool(clean["skor_akhir_source"])
            clean["kpi_included"] = int(has_score)
            clean["excluded_quality_reason"] = "" if has_score else ISSUE_DESCRIPTIONS["missing_final_score_for_kpi"]
            policy_excluded = False
            quality_excluded = not has_score
            if not has_score:
                issues.append("missing_final_score_for_kpi")
            if clean["job"].casefold() in {"non agent", "spv non agent", "tl non agent"} and "corrected_non_agent_role_approved" in issues:
                clean["kpi_included"] = 0
                policy_excluded = True
                quality_excluded = False
        else:
            selected_duplicate = nik and nik_counts[nik] > 1 and duplicate_winners.get(nik) == number
            if selected_duplicate:
                issues.append("duplicate_nik_kpi_selected_approved")
            if nik and nik_counts[nik] > 1 and not selected_duplicate:
                issues.append("duplicate_nik_siad")
                clean["kpi_included"] = 0
                if not policy_excluded:
                    quality_reasons = [item for item in issues if item in QUALITY_ISSUES]
                    clean["excluded_quality_reason"] = " | ".join(
                        ISSUE_DESCRIPTIONS.get(item, item) for item in quality_reasons)
        clean["issues"] = "|".join(issues)
        clean_writer.writerow(clean)
        counts["raw_rows"] += 1
        counts["non_agent"] += clean["job"].casefold() == "non agent"
        counts["cs_sar"] += clean["job"].casefold() == "cs sar"
        counts["non_kuadran"] += clean["quadrant"].casefold() == "non kuadran"
        counts["excluded_policy"] += policy_excluded
        is_excluded_quality = not policy_excluded and (quality_excluded or "duplicate_nik_siad" in issues)
        counts["excluded_quality"] += is_excluded_quality
        if is_excluded_quality:
            for item in issues:
                if item in QUALITY_ISSUES:
                    quality_reason_counts[item] += 1
        counts["identity_review"] += bool(clean["identity_review"])
        counts["imputed_rows"] += bool(clean["imputed_fields"])
        counts["imputed_nik"] += "nik_siad" in clean["imputed_fields"].split("|")
        counts["issue_rows"] += bool(issues)
        for issue in issues:
            description = (placement_decisions[(period, int(number))]["duplicate_kpi_selection"]["reason"]
                if issue == "duplicate_nik_kpi_selected_approved" else
                placement_explanation(placement_decisions[(period, int(number))], issue)
                if issue in {PLACEMENT_APPLIED, PLACEMENT_REVIEW, SIAD_NAME_APPROVED, SIAD_NIK_CONFIRMED} else ISSUE_DESCRIPTIONS.get(issue, issue))
            issue_writer.writerow({"period": period, "source_file": path.name,
                "sheet": "Data ASK", "excel_row": number, "issue": issue,
                "explanation": description,
                "kpi_included": clean["kpi_included"]})
        if clean["kpi_included"]:
            counts["kpi_included"] += 1
            counts[{"MOMO": "momo", "TOMO": "tomo", "Call In": "call_in", "E-Care": "e_care"}[clean["segment"]]] += 1
            for key, score in zip(("high_attitude", "high_skill", "high_knowledge"), scores):
                counts[key] += score >= 80
    assert counts["raw_rows"] == counts["excluded_policy"] + counts["excluded_quality"] + counts["kpi_included"]
    summary = {key: counts[key] if key != "period" else period for key in SUMMARY_FIELDS}
    summary["excluded_quality_reasons"] = "; ".join(
        f"{reason}: {total}" for reason, total in sorted(quality_reason_counts.items()))
    return summary


def source_for_month(folder, period):
    if not re.fullmatch(r"\d{4}-(?:0[1-9]|1[0-2])", period):
        raise ValueError("Period must be YYYY-MM")
    files = [path for path in folder.glob("*.xlsx")
             if not path.name.startswith("~$") and month_from_name(path.name) == period]
    if len(files) != 1:
        raise ValueError(f"Expected exactly one ASK workbook for {period}; found {len(files)}")
    return files[0]


def available_columns(path):
    _, header = next(iter(workbook_rows(path, "Data ASK")))
    return tuple(label.strip().casefold() for label in header.values() if label.strip())


def month_detail_headers(available, period):
    month = int(period[-2:])
    selected = {}
    for slot in (1, 2, 3):
        matches = [label for label in available
                   if (match := re.fullmatch(rf"to {slot} ([a-z]+)", label))
                   and MONTHS.get(match[1]) == month]
        if len(matches) != 1:
            raise ValueError(f"Expected one TO {slot} column for {period}, found {matches}")
        selected[f"to {slot}"] = matches[0]
    ifest = [label for label in available if re.fullmatch(r"ifest [a-z]+", label)]
    if len(ifest) != 1:
        raise ValueError(f"Expected one iFest column, found {ifest}")
    selected["ifest"] = ifest[0]
    return selected


def clean_month(folder, output, period, extra_columns=(), siad_path=None, status_cutoff_date="", kpi_by_score=False):
    if status_cutoff_date:
        date.fromisoformat(status_cutoff_date)
    path = source_for_month(folder, period)
    available = available_columns(path)
    missing = set((*REQUIRED, *DETAIL_REQUIRED)) - set(available)
    if missing:
        raise ValueError(f"Missing cleaning columns: {sorted(missing)}")
    extra_columns = tuple(label.strip().casefold() for label in extra_columns)
    unknown = set(extra_columns) - set(available)
    if unknown:
        raise ValueError(f"Selected columns are absent from {path.name}: {sorted(unknown)}")
    detail_headers = month_detail_headers(available, period)
    selected_columns = tuple(dict.fromkeys((*REQUIRED, *DETAIL_REQUIRED,
                                            *detail_headers.values(),
                                            *(label for label in ("notes qa",) if label in available),
                                            *extra_columns)))
    siad_file = find_siad_file(siad_path, raw_dir=folder)
    siad_ref = load_siad_reference(siad_file) if siad_file else None
    november_identity_ref = (load_november_identity_reference(siad_file)
                            if period == "2026-11" and siad_file else None)
    grapari_mapping = load_grapari_mapping()
    non_grapari_mapping = load_non_grapari_mapping()
    approvals_path = Path("private-data/mapping/mapping final/ask-approved-operator-corrections.json")
    approved_operators = json.loads(approvals_path.read_text()) if approvals_path.is_file() else []
    unit_approvals_path = Path("private-data/mapping/mapping final/ask-approved-unit-id-corrections.json")
    approved_unit_ids = json.loads(unit_approvals_path.read_text()) if unit_approvals_path.is_file() else []
    nik_rules_path = Path("private-data/mapping/mapping final/ask-approved-nik-corrections.json")
    approved_niks = json.loads(nik_rules_path.read_text()) if nik_rules_path.is_file() else []
    job_name_rules_path = Path("private-data/mapping/mapping final/ask-approved-job-name-corrections.json")
    approved_job_names = json.loads(job_name_rules_path.read_text()) if job_name_rules_path.is_file() else []
    approved_job_names = {(rule["period"], rule["excel_row"]): rule for rule in approved_job_names}
    model_rules_path = Path("private-data/mapping/mapping final/ask-approved-business-model-corrections.json")
    approved_models = json.loads(model_rules_path.read_text()) if model_rules_path.is_file() else []
    placement_decisions = load_decisions()
    exclusions_path = Path("private-data/mapping/mapping final/ask-approved-kpi-exclusions.json")
    approved_exclusions = json.loads(exclusions_path.read_text()) if exclusions_path.is_file() else []
    aliases_path = Path("private-data/mapping/mapping final/ask-approved-operator-aliases.json")
    approved_aliases = json.loads(aliases_path.read_text()) if aliases_path.is_file() else []
    policy_path = Path("private-data/mapping/mapping final/ask-operator-formatting-policy.json")
    policy = json.loads(policy_path.read_text()) if policy_path.is_file() else {}
    deferred_units = tuple(normalize_unit_key(unit) for unit in policy.get("deferred_units", []))
    operator_spellings = operator_spelling_lookup(grapari_mapping)
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ask-clean-", dir=output.parent) as temp_dir:
        temp = Path(temp_dir)
        with (temp / "selected_columns.csv").open("w", newline="", encoding="utf-8-sig") as selected_file, \
             (temp / "clean_rows.csv").open("w", newline="", encoding="utf-8-sig") as clean_file, \
             (temp / "issues.csv").open("w", newline="", encoding="utf-8-sig") as issue_file, \
             (temp / "reconciliation.csv").open("w", newline="", encoding="utf-8-sig") as summary_file:
            selected_writer = csv.DictWriter(selected_file, ("source_file", "excel_row", *selected_columns))
            clean_writer = csv.DictWriter(clean_file, FIELDS)
            issue_writer = csv.DictWriter(issue_file, ISSUE_FIELDS)
            summary_writer = csv.DictWriter(summary_file, SUMMARY_FIELDS)
            for writer in (selected_writer, clean_writer, issue_writer, summary_writer):
                writer.writeheader()
            summary = process_file(path, clean_writer, issue_writer, selected_writer,
                                   selected_columns, detail_headers, siad_ref,
                                   grapari_mapping=grapari_mapping,
                                   non_grapari_mapping=non_grapari_mapping,
                                   approved_operator_corrections=approved_operators,
                                   approved_operator_aliases=approved_aliases,
                                   operator_spellings=operator_spellings, deferred_operator_units=deferred_units,
                                   november_identity_ref=november_identity_ref,
                                   approved_unit_id_corrections=approved_unit_ids,
                                   approved_kpi_exclusions=approved_exclusions,
                                   approved_business_model_corrections=approved_models,
                                   approved_nik_corrections=approved_niks, placement_decisions=placement_decisions,
                                   approved_job_name_corrections=approved_job_names,
                                   status_cutoff_date=status_cutoff_date, kpi_by_score=kpi_by_score)
            summary_writer.writerow(summary)
        for name in ("selected_columns.csv", "clean_rows.csv", "issues.csv", "reconciliation.csv"):
            os.replace(temp / name, output / name)
    print(json.dumps({"period": period, "source_file": path.name,
                      "siad_source": siad_ref["file_name"] if siad_ref else None,
                      "selected_columns": selected_columns, "summary": summary},
                     ensure_ascii=False, indent=2))
    return summary


if __name__ == "__main__":
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    args = sys.argv[4:]
    kpi_by_score = "--kpi-by-score" in args
    args = [item for item in args if item != "--kpi-by-score"]
    if len(args) > 2:
        raise SystemExit(__doc__)
    siad_arg = Path(args[0]) if args else None
    clean_month(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], siad_path=siad_arg,
                status_cutoff_date=args[1] if len(args) == 2 else "", kpi_by_score=kpi_by_score)

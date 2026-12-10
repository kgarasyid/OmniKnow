"""Clean Report Training.xlsx into dated CLEAN and CATATAN CLEANING workbooks.

Usage: python3 -B scripts/final-data-training.py [INPUT_XLSX] [OUTPUT_DIR]
"""

import csv
import importlib.util
import json
from datetime import date, timedelta
from pathlib import Path
import re
import sys
from xml.sax.saxutils import escape
import zipfile

from grapari_mapping import load_grapari_mapping, normalize_unit_key, load_non_grapari_mapping
from xlsx_rows import xlsx_rows, xlsx_sheet_names

DEFAULT_INPUT = Path("private-data/training-raw/Report Training.xlsx")
DEFAULT_OUTPUT_DIR = Path("private-data/DATA TRAINING CLEAN FINAL")
ASK_CLEAN_DIR = Path("private-data/ask-clean-2026")

DROP_COLUMNS = {"email", "gmail", "attitude", "skill", "knowledge", "ask"}

REGION_NORMALIZE = {
    "eastern": "Eastern Jabotabek",
    "eastern jabotabek": "Eastern Jabotabek",
    "east jakarta": "Eastern Jabotabek",
    "jakarta banten": "Jakarta Banten",
    "jakarta dan banten": "Jakarta Banten",
    "jawa barat": "Jawa Barat",
    "jabar": "Jawa Barat",
    "jawa tengah": "Jateng",
    "jateng": "Jateng",
    "jawa timur": "Jatim",
    "jatim": "Jatim",
    "balinusra": "BaliNusra",
    "bali nusra": "BaliNusra",
    "puma": "PapuaMaluku",
    "papua maluku": "PapuaMaluku",
    "papuamaluku": "PapuaMaluku",
    "sumbagut": "Sumbagut",
    "sumbagteng": "Sumbagteng",
    "sumbagsel": "Sumbagsel",
    "kalimantan": "Kalimantan",
    "sulawesi": "Sulawesi",
}

UNIT_TYPE_NORMALIZE = {
    "grapari": "GraPARI",
    "call center": "Call Center",
    "ecare": "E-Care",
    "e-care": "E-Care",
    "obc": "OBC",
}

NUMERIC_COLS = {"no", "nilai pre test", "nilai post test", "attitude", "skill", "knowledge", "ask"}



def clean_cell(value):
    return re.sub(r"\s+", " ", str(value or "").strip())


def xml_clean(value):
    s = "".join(ch for ch in str(value) if ch >= " " or ch in "\t\n\r")
    return escape(s[:32767])


def text_cell(value):
    s = "" if value is None else str(value)
    return "'" + s if s.startswith(("=", "+", "-", "@")) else s


def col_letter(index):
    out = ""
    while index > 0:
        index, rem = divmod(index - 1, 26)
        out = chr(65 + rem) + out
    return out


def normalize_name_key(value):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", str(value or "").casefold())).strip()


def load_ask_nik_lookup(ask_dir=ASK_CLEAN_DIR):
    by_nik = {}
    by_name = {}
    if not ask_dir.is_dir():
        return by_nik, by_name
    for month_dir in sorted(p for p in ask_dir.iterdir() if p.is_dir() and p.name.startswith("2026-")):
        csv_path = month_dir / "clean_rows.csv"
        if not csv_path.exists():
            continue
        with csv_path.open("r", newline="", encoding="utf-8-sig") as handle:
            for row in csv.DictReader(handle):
                nik = row.get("nik_siad", "").strip()
                if not nik:
                    continue
                info = {
                    "nik": nik,
                    "employee_name": row.get("employee_name", "").strip(),
                    "unit_name": row.get("unit_name", "").strip(),
                    "regional": row.get("regional", "").strip(),
                    "area": row.get("area", "").strip(),
                    "ctp": row.get("ctp", "").strip(),
                }
                period = month_dir.name
                by_nik[(period, nik)] = info
                nkey = normalize_name_key(row.get("employee_name", ""))
                if nkey:
                    by_name.setdefault((period, nkey), {})[nik] = info
    return by_nik, by_name


def _unit_consistent(form_unit, ask_unit):
    """True when the unit typed in the form is a shorthand/variant of the ASK unit."""
    def key(value):
        return re.sub(r"^grapari ", "", normalize_name_key(value))
    a, b = key(form_unit), key(ask_unit)
    return bool(a and b and (a in b or b in a))


def _name_match_compatible(ask_info, unit_type, area_val, regional_val):
    ctp = ask_info["ctp"]
    if unit_type in {"GraPARI", "Call Center", "E-Care"} and unit_type != ctp:
        return False
    area_cf = area_val.casefold()
    if area_cf.startswith("area ") and ask_info["area"].casefold() != area_cf:
        return False
    if area_cf.startswith("contact center") and ctp not in {"Call Center", "E-Care"}:
        return False
    if regional_val and normalize_region(regional_val) != normalize_region(ask_info["regional"]):
        return False
    return True


def normalize_region(value):
    cleaned = clean_cell(value)
    if not cleaned:
        return ""
    return REGION_NORMALIZE.get(cleaned.casefold(), cleaned)


def normalize_unit_type(value, area_val=""):
    cleaned = clean_cell(value)
    if cleaned:
        return UNIT_TYPE_NORMALIZE.get(cleaned.casefold(), cleaned)
    area_cf = area_val.casefold()
    if area_cf.startswith("area "):
        return "GraPARI"
    return ""


def format_tanggal(value):
    text = clean_cell(value)
    if not text:
        return ""
    if re.fullmatch(r"\d+(?:\.\d+)?", text):
        return (date(1899, 12, 30) + timedelta(days=int(float(text)))).isoformat()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}.*", text):
        return text[:10]
    return text


def parse_score(raw):
    text = clean_cell(raw).replace(",", ".")
    if not text:
        return None, True
    try:
        val = float(text)
        return (val, True) if 0 <= val <= 100 else (raw, False)
    except ValueError:
        return raw, False


def _sheet_xml(headers, rows, highlight_col=None):
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    def width(header):
        key = header.lower()
        if key in {"catatan imputasi", "catatan", "alasan"}:
            return 90
        if key in {"unit grapari", "training", "file"}:
            return 48
        if key in {"nama", "status imputasi"}:
            return 36
        return 18
    cols_xml = "".join(
        f'<col min="{i}" max="{i}" width="{width(h)}" customWidth="1"/>'
        for i, h in enumerate(headers, 1)
    )
    header_cells = "".join(
        f'<c r="{col_letter(i)}1" s="1" t="inlineStr"><is><t>{xml_clean(h)}</t></is></c>'
        for i, h in enumerate(headers, 1)
    )
    row_xmls = [f'<row r="1" ht="28" customHeight="1">{header_cells}</row>']

    for r_idx, row in enumerate(rows, 2):
        is_red = bool(highlight_col and row.get(highlight_col))
        style_attr = ' s="2"' if is_red else ""
        cells = []
        for c_idx, h in enumerate(headers, 1):
            ref = f"{col_letter(c_idx)}{r_idx}"
            val = row.get(h, "")
            if val == "" or val is None:
                if is_red:
                    cells.append(f'<c r="{ref}"{style_attr}/>')
                continue
            if h.casefold() in NUMERIC_COLS:
                try:
                    num = int(val) if h.casefold() == "no" else float(str(val).replace(",", "."))
                    cells.append(f'<c r="{ref}"{style_attr} t="n"><v>{num}</v></c>')
                    continue
                except ValueError:
                    pass
            cells.append(f'<c r="{ref}"{style_attr} t="inlineStr"><is><t xml:space="preserve">{xml_clean(text_cell(val))}</t></is></c>')
        lines = max((len(str(row.get(h, ""))) // max(8, int(width(h)) - 4) + 1 for h in headers), default=1)
        height = max(16, 15 * lines)
        row_xmls.append(f'<row r="{r_idx}" ht="{height}" customHeight="1">{"".join(cells)}</row>')

    last_col = col_letter(max(1, len(headers)))
    last_row = max(1, len(rows) + 1)
    return (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<worksheet xmlns="{ns}">'
        f'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
        f'<cols>{cols_xml}</cols>'
        f'<sheetData>{"".join(row_xmls)}</sheetData>'
        f'<autoFilter ref="A1:{last_col}{last_row}"/>'
        f'</worksheet>'
    )


def write_xlsx(output_path, sheets):
    ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rels = "http://schemas.openxmlformats.org/package/2006/relationships"
    styles_xml = (
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<styleSheet xmlns="{ns}">'
        f'<fonts count="3">'
        f'<font><sz val="11"/><name val="Calibri"/></font>'
        f'<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
        f'<font><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/></font>'
        f'</fonts>'
        f'<fills count="4">'
        f'<fill><patternFill patternType="none"/></fill>'
        f'<fill><patternFill patternType="gray125"/></fill>'
        f'<fill><patternFill patternType="solid"><fgColor rgb="FF17365D"/><bgColor indexed="64"/></patternFill></fill>'
        f'<fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor indexed="64"/></patternFill></fill>'
        f'</fills>'
        f'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        f'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        f'<cellXfs count="3">'
        f'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
        f'<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
        f'<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
        f'</cellXfs>'
        f'</styleSheet>'
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        + "".join(
            f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        + '</Types>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<Relationships xmlns="{rels}">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>'
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<workbook xmlns="{ns}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
        + "".join(
            f'<sheet name="{xml_clean(title)}" sheetId="{i}" r:id="rId{i}"/>'
            for i, (title, _, _, _) in enumerate(sheets, 1)
        )
        + '</sheets></workbook>'
    )
    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<Relationships xmlns="{rels}">'
        + "".join(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        + f'<Relationship Id="rId{len(sheets) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        + '</Relationships>'
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
        zf.writestr("xl/styles.xml", styles_xml)
        for i, (title, headers, rows, highlight_col) in enumerate(sheets, 1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", _sheet_xml(headers, rows, highlight_col))
    return output_path


def load_ask_cleaner():
    spec = importlib.util.spec_from_file_location("ask_training_reference", Path(__file__).with_name("clean-ask-raw-final.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def load_training_decisions():
    path = Path("private-data/mapping/mapping final/training-approved-record-corrections.json")
    if not path.is_file():
        raise FileNotFoundError(f"Missing approved private Training corrections: {path}")
    return json.loads(path.read_text())


def load_approved_name_corrections():
    path = Path("private-data/mapping/mapping final/training-approved-name-corrections.csv")
    if not path.exists():
        raise FileNotFoundError(f"Missing approved private Training name corrections: {path}")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return {(r["sheet"], r["nik"], r["tanggal"], clean_cell(r["nama_raw"]).upper()): r
                for r in csv.DictReader(stream)}


def clean_sheet(src_path, sheet_name, mapping, ask_by_nik, ask_by_name,
                siad_ref=None, non_grapari=None, reader=None, approved_names=None, decisions=None):
    reader = reader or load_ask_cleaner()
    raw_numbered = list(reader.workbook_rows(src_path, sheet_name))
    raw_rows = [row for _, row in raw_numbered]
    if not raw_rows:
        raise ValueError(f"Empty sheet {sheet_name} in {src_path}")

    header_cells = raw_rows[0]
    col_by_idx = [(col, clean_cell(name)) for col, name in header_cells.items() if clean_cell(name)]
    kept_headers = [name for _, name in col_by_idx if name.casefold() not in DROP_COLUMNS]
    col_for = {name: col for col, name in col_by_idx}

    stats = {
        "sheet": sheet_name,
        "raw_rows": len(raw_rows) - 1,
        "template_removed": 0,
        "duplicates_flagged": 0,
        "duplicates_removed_approved": 0,
        "nik_changed": 0,
        "name_standardized": 0,
        "unit_standardized_mapping": 0,
        "unit_standardized_ask_fallback": 0,
        "regional_filled_or_normalized": 0,
        "unit_type_filled_or_normalized": 0,
        "open_issues": 0,
        "clean_rows": 0,
    }
    cleaned_rows = []
    open_notes = []
    seen_keys = set()
    decisions = decisions or {}
    approved_records = {(r["sheet"], r["nik"], clean_cell(r["nama_raw"]).upper(), r["tanggal"]): r["changes"]
                        for r in decisions.get("record_corrections", [])}
    selected = decisions.get("duplicate_selection", {})

    def approved_session(raw):
        get = lambda key: clean_cell(raw.get(col_for.get(key, ""), ""))
        return (bool(selected) and sheet_name == selected["sheet"] and get("NIK SIAD") == selected["nik"]
                and get("Training") == selected["training"]
                and format_tanggal(get("Tanggal")) == selected["tanggal"] and get("Batch") == selected["batch"])

    selected_exists = any(approved_session(raw)
                          and parse_score(raw.get(col_for["NILAI PRE TEST"], ""))[0] == selected.get("keep_pre")
                          and parse_score(raw.get(col_for["NILAI POST TEST"], ""))[0] == selected.get("keep_post")
                          for _, raw in raw_numbered[1:])

    # Row 2 in both Online and Offline is the yellow example/template row (No=1, NIK=24282244, GraPARI Padang Panjang).
    for excel_row_num, raw in raw_numbered[1:]:
        if excel_row_num == 2 and clean_cell(raw.get(col_for.get("NIK SIAD", ""), "")) == "24282244":
            stats["template_removed"] += 1
            continue

        row = {h: clean_cell(raw.get(col_for[h], "")) for h in kept_headers}
        if not any(row.values()):
            continue

        if (selected_exists and approved_session(raw)
                and parse_score(row.get("NILAI PRE TEST", ""))[0] == selected.get("drop_pre")
                and parse_score(row.get("NILAI POST TEST", ""))[0] == selected.get("drop_post")):
            stats["duplicates_removed_approved"] += 1
            open_notes.append({"Sheet": sheet_name, "Baris Raw": excel_row_num,
                               "NIK SIAD": row["NIK SIAD"], "Kategori": "Duplikat Dikeluarkan (Disetujui)",
                               "Catatan": f"{row.get('Nama', '')}: catatan pre {selected['drop_pre']}/post {selected['drop_post']} dikeluarkan; pengguna memilih pre {selected['keep_pre']}/post {selected['keep_post']} pada sesi yang sama. Raw dipertahankan."})
            continue

        nik = row.get("NIK SIAD", "")
        training = row.get("Training", "")
        tanggal = row.get("Tanggal", "")
        # Duplikat hanya jika SEMUA kolom sama persis (kecuali nomor urut "No").
        dedup_key = tuple(value for header, value in row.items() if header != "No")
        is_duplicate = bool(nik and dedup_key in seen_keys)
        if is_duplicate:
            stats["duplicates_flagged"] += 1
        elif nik:
            seen_keys.add(dedup_key)

        orig_unit = row.get("Unit GraPARI", "")
        orig_reg = row.get("Regional", "")
        orig_area = row.get("Area", "")
        orig_utype = row.get("Unit Type", "")

        unit_type = normalize_unit_type(orig_utype, orig_area)
        regional = normalize_region(orig_reg)
        unit = orig_unit
        area = orig_area

        row_issues = []
        tanggal_clean = format_tanggal(tanggal)
        approved_changes = []
        approved_nik = False
        if sheet_name in {"Online", "Offline"}:
            correction = approved_records.get(
                (sheet_name, nik, clean_cell(row.get("Nama", "")).upper(), tanggal_clean), {})
            for field, value in correction.items():
                reason = ("nilai pre-test raw tersedia, disetujui pengguna" if field == "SUBMIT PRE TEST"
                          else "koreksi terverifikasi ASK/SIAD, disetujui pengguna")
                approved_changes.append(f"{field} '{row.get(field, '')}' → '{value}' ({reason})")
                row[field] = value
            approved_nik = "NIK SIAD" in correction
            nik = row.get("NIK SIAD", "")
            area = row.get("Area", "")
        if (sheet_name == "Offline"
                and training == "Training Refreshment From Bad Ticket To Best Resolution"):
            approved_date = {
                ("2016-11-26", "12"): "2026-11-26",
                ("2016-12-02", "13"): "2026-12-02",
            }.get((tanggal_clean, row.get("Batch", "")))
            if approved_date:
                approved_changes.append(f"Tanggal '{tanggal_clean}' → '{approved_date}' (koreksi tahun 2016 menjadi 2026, disetujui pengguna)")
                tanggal_clean = approved_date
        period = tanggal_clean[:7]
        try:
            parsed_date = date.fromisoformat(tanggal_clean)
            if parsed_date.year != 2026:
                row_issues.append(f"Tahun tanggal {parsed_date.year}, perlu konfirmasi; tanggal raw dipertahankan")
        except ValueError:
            row_issues.append(f"Tanggal tidak valid ({tanggal})")

        ask_info = ask_by_nik.get((period, nik)) if nik else None
        ask_source = f"NIK pada ASK {period}" if ask_info else ""
        if not nik:
            candidates = list(ask_by_name.get((period, normalize_name_key(row.get("Nama", ""))), {}).values())
            compatible = [c for c in candidates if _name_match_compatible(c, unit_type, orig_area, regional)]
            if len(compatible) == 1:
                ask_info = compatible[0]
                ask_source = f"nama unik pada ASK {period}"

        siad = reader.match_siad_record(siad_ref, nik, row.get("Nama", ""), "", unit, "")
        reference = ask_info
        reference_source = ask_source
        if reference is None and siad:
            master = mapping.get(normalize_unit_key(siad["unit_name"]))
            non = (non_grapari or {}).get(siad["unit_id"])
            reference = {
                "nik": siad["nik"], "unit_name": (master or non or {}).get("unit_name", siad["unit_name"]),
                "regional": (master or non or {}).get("regional", ""),
                "area": (master or non or {}).get("area", siad.get("area", "")),
                "ctp": "GraPARI" if master else (non or {}).get("ctp", ""),
            }
            reference_source = f"SIAD {siad_ref['file_name']} (snapshot, bukan bulan training)"

        # Only the two OBC identities verified by the user are reclassified.
        if unit_type == "OBC" and nik in decisions.get("obc_niks", []):
            unit_type = "Call Center"
            reference_source = "koreksi OBC terverifikasi melalui NIK pada ASK dan SIAD"

        cc_id = {
            ("contact center 1", "Call Center"): "50003",
            ("contact center 2", "Call Center"): "1001127",
            ("contact center 1", "E-Care"): "90001",
            ("contact center 2", "E-Care"): "1002755",
        }.get((orig_area.casefold(), unit_type))
        cc = (non_grapari or {}).get(cc_id)
        matched_map = mapping.get(normalize_unit_key(unit)) if unit else None
        if not matched_map and unit:
            matched_map = mapping.get(normalize_unit_key("GraPARI " + unit))
        # "Pahlawan" exists in Semarang and Madiun: require the supplied region/area.
        if not matched_map and normalize_unit_key(unit) in {"pahlawan", "grapari pahlawan"}:
            candidates = {entry["unit_name"]: entry for entry in mapping.values()
                          if "pahlawan" in normalize_unit_key(entry["unit_name"])
                          and regional and entry["regional"] == regional
                          and area and entry["area"] == area}
            if len(candidates) == 1:
                matched_map = next(iter(candidates.values()))
        source_label = "penyeragaman penamaan"
        if cc:
            if orig_unit and normalize_unit_key(orig_unit) not in {
                    normalize_unit_key(cc["unit_name"]), normalize_unit_key(cc["unit_name"].replace("CC ", "Call Center "))}:
                row_issues.append(f"Unit raw '{orig_unit}' berbeda dari aturan Contact Center/Unit Type")
            unit, regional = cc["unit_name"], cc["regional"]
            source_label = "aturan Contact Center 1=Bandung, 2=Semarang + mapping final non-GraPARI"
            if orig_utype.upper() == "OBC":
                source_label += "; OBC dikoreksi berdasarkan NIK terverifikasi"
        elif matched_map:
            stats["unit_standardized_mapping"] += unit != matched_map["unit_name"]
            unit = matched_map["unit_name"]
            regional, area = matched_map["regional"] or regional, matched_map["area"] or area
            unit_type = "GraPARI"
            source_label = "mapping final GraPARI"
        elif reference:
            compatible = _name_match_compatible(reference, unit_type, area, regional)
            same_unit = not orig_unit or _unit_consistent(orig_unit, reference["unit_name"])
            verified_identity = (
                sheet_name == "Offline" and ask_info is not None
                and ask_info["nik"] == nik
                and normalize_name_key(ask_info.get("employee_name", "")) == normalize_name_key(row.get("Nama", ""))
                and bool(normalize_name_key(row.get("Nama", ""))))
            if compatible and verified_identity:
                same_unit = True
            if compatible and same_unit:
                unit = reference["unit_name"] or unit
                regional = reference["regional"] or regional
                if not area:
                    area = reference["area"]
                unit_type = reference["ctp"] or unit_type
                stats["unit_standardized_ask_fallback"] += bool(unit != orig_unit)
                source_label = reference_source
            else:
                row_issues.append(f"Unit/wilayah raw berbeda dari referensi {reference_source}: {reference['unit_name']}; perlu review")
        if unit_type == "GraPARI" and unit:
            final_map = mapping.get(normalize_unit_key(unit))
            if final_map:
                unit, regional, area = final_map["unit_name"], final_map["regional"], final_map["area"]

        regional = normalize_region(regional)
        if regional != orig_reg and regional:
            stats["regional_filled_or_normalized"] += 1
        if unit_type != orig_utype and unit_type:
            stats["unit_type_filled_or_normalized"] += 1

        approved_name = (approved_names or {}).get(
            (sheet_name, nik, tanggal_clean, clean_cell(row.get("Nama", "")).upper()))
        if approved_name:
            old_name = row["Nama"]
            row["Nama"] = approved_name["nama_standar"]
            approved_changes.append(f"Nama '{old_name}' → '{row['Nama']}' (NIK terverifikasi; {approved_name['sumber']}; disetujui pengguna)")
            stats["name_standardized"] += 1
        row["Unit GraPARI"] = unit
        row["Regional"] = regional
        row["Area"] = area
        row["Unit Type"] = unit_type
        if "Tanggal" in row:
            row["Tanggal"] = tanggal_clean

        # Record every imputed/changed field with its reason in one column.
        changes = list(approved_changes)
        filled_empty = False
        nik_changed = approved_nik
        stats["nik_changed"] += int(approved_nik)
        if not nik and reference and reference.get("nik"):
            row["NIK SIAD"] = reference["nik"]
            nik = reference["nik"]
            changes.append(f"NIK kosong diisi dari {reference_source}")
            nik_changed = True
            stats["nik_changed"] += 1
        for label, before, after in (("Unit GraPARI", orig_unit, unit), ("Regional", orig_reg, regional),
                                     ("Area", orig_area, area), ("Unit Type", orig_utype, unit_type)):
            if after and before != after:
                if not before:
                    filled_empty = True
                changes.append(f"{label} '{before or 'kosong'}' → '{after}' ({source_label})")
        row["Status Imputasi"] = (
            "NIK Berubah & Diimputasi" if nik_changed and len(changes) > 1
            else "NIK Berubah" if nik_changed
            else "Diimputasi (Isi Kolom Kosong)" if filled_empty
            else "Standarisasi Penamaan" if changes
            else "Tidak"
        )
        row["Catatan Imputasi"] = " | ".join(changes)

        if is_duplicate:
            row_issues.append("Duplikat: seluruh kolom sama persis dengan baris sebelumnya")
        if not nik:
            row_issues.append("NIK SIAD kosong")
        if unit_type == "GraPARI" and (not unit or normalize_unit_key(unit) not in mapping):
            if unit:
                open_notes.append({"Sheet": sheet_name, "Baris Raw": excel_row_num, "NIK SIAD": nik,
                                   "Kategori": "Info GraPARI Lama", "Catatan": f"Unit di luar master terbaru: {unit}"})
        if not unit:
            row_issues.append("Unit kosong, belum dapat dilengkapi dengan referensi yang cocok")
        if not regional:
            row_issues.append("Regional kosong")
        if not unit_type:
            row_issues.append("Unit Type kosong")
        for score_col in ("NILAI PRE TEST", "NILAI POST TEST"):
            # "X" = peserta tidak submit tes tersebut (bukan data salah), jadi tidak ditandai.
            if score_col in row and row[score_col] and row[score_col].strip().upper() != "X":
                _, ok = parse_score(row[score_col])
                if not ok:
                    row_issues.append(f"{score_col} tidak valid ({row[score_col]})")
        for flag_col, score_col in (("SUBMIT PRE TEST", "NILAI PRE TEST"), ("SUBMIT POST TEST", "NILAI POST TEST")):
            flag, score = row.get(flag_col, "").upper(), row.get(score_col, "")
            if flag == "V" and (not score or score.upper() == "X"):
                if sheet_name == "Offline" and score_col == "NILAI PRE TEST" and not score:
                    open_notes.append({"Sheet": sheet_name, "Baris Raw": excel_row_num,
                                       "NIK SIAD": nik, "Kategori": "Info Diterima Pengguna",
                                       "Catatan": "Nilai pre-test kosong dengan submit V diterima pengguna; nilai tetap kosong, status raw dipertahankan. Tidak dihitung sebagai nilai nol."})
                else:
                    row_issues.append(f"{flag_col}=V tetapi {score_col} kosong/X")
            parsed, valid = parse_score(score)
            if flag == "X" and valid and isinstance(parsed, (int, float)) and parsed > 0:
                row_issues.append(f"{flag_col}=X tetapi {score_col} bernilai {score}")
        if changes:
            open_notes.append({"Sheet": sheet_name, "Baris Raw": excel_row_num, "NIK SIAD": row["NIK SIAD"],
                               "Kategori": "Perubahan/Imputasi", "Catatan": " | ".join(changes)})

        if row_issues:
            stats["open_issues"] += 1
            open_notes.append({
                "Sheet": sheet_name,
                "Baris Raw": excel_row_num,
                "NIK SIAD": nik,
                "Kategori": "Perlu Cek",
                "Catatan": "; ".join(row_issues),
            })

        row["_has_issue"] = "1" if row_issues else ""
        cleaned_rows.append(row)

    # Re-number after removing template; retain duplicates for review.
    for idx, row in enumerate(cleaned_rows, 1):
        if "No" in row:
            row["No"] = str(idx)

    stats["clean_rows"] = len(cleaned_rows)
    return [*kept_headers, "Status Imputasi", "Catatan Imputasi"], cleaned_rows, stats, open_notes


def run_clean(input_path=DEFAULT_INPUT, output_dir=DEFAULT_OUTPUT_DIR, run_date=None,
              clean_filename=None, notes_filename=None):
    stamp = (run_date or date.today()).isoformat()
    mapping = load_grapari_mapping()
    ask_by_nik, ask_by_name = load_ask_nik_lookup()
    reader = load_ask_cleaner()
    siad_path = reader.find_siad_file()
    siad_ref = reader.load_siad_reference(siad_path) if siad_path else None
    non_grapari = load_non_grapari_mapping()
    approved_names = load_approved_name_corrections()
    decisions = load_training_decisions()

    clean_sheets = []
    summary_rows = []
    all_notes = []

    for sheet in xlsx_sheet_names(input_path):
        headers, rows, stats, notes = clean_sheet(input_path, sheet, mapping, ask_by_nik, ask_by_name, siad_ref, non_grapari, reader, approved_names, decisions)
        clean_sheets.append((sheet, headers, rows, "_has_issue"))
        summary_rows.append({
            "Tanggal Cleaning": stamp,
            "Sheet": stats["sheet"],
            "Baris Raw": stats["raw_rows"],
            "Baris Template Dihapus": stats["template_removed"],
            "Duplikat Ditandai": stats["duplicates_flagged"],
            "Duplikat Dikeluarkan (Disetujui)": stats["duplicates_removed_approved"],
            "NIK Diganti": stats["nik_changed"],
            "Nama Distandarisasi": stats["name_standardized"],
            "Unit Standar (Mapping)": stats["unit_standardized_mapping"],
            "Unit Standar (Fallback NIK)": stats["unit_standardized_ask_fallback"],
            "Regional Diisi/Diseragamkan": stats["regional_filled_or_normalized"],
            "Unit Type Diisi/Diseragamkan": stats["unit_type_filled_or_normalized"],
            "Temuan Terbuka": stats["open_issues"],
            "Baris Clean Final": stats["clean_rows"],
        })
        all_notes.extend(notes)

    clean_out = output_dir / (clean_filename or "DATA TRAINING CLEAN FINAL.xlsx")
    notes_out = output_dir / (notes_filename or "CATATAN CLEANING TRAINING FINAL.xlsx")

    write_xlsx(clean_out, clean_sheets)
    summary_headers = list(summary_rows[0].keys()) if summary_rows else ["Tanggal Cleaning"]
    note_headers = ["Sheet", "Baris Raw", "NIK SIAD", "Kategori", "Catatan"]
    write_xlsx(notes_out, [
        ("Ringkasan", summary_headers, summary_rows, None),
        ("Catatan Terbuka", note_headers, all_notes, None),
    ])
    return clean_out, notes_out, summary_rows


if __name__ == "__main__":
    in_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_INPUT
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUTPUT_DIR
    clean_file, notes_file, summary = run_clean(in_path, out_dir)
    print("CLEAN:", clean_file)
    print("NOTES:", notes_file)
    for item in summary:
        print(" ", item)

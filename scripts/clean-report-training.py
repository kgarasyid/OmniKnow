"""Clean Report Training.xlsx into dated CLEAN and CATATAN CLEANING workbooks.

Usage: python3 -B scripts/clean-report-training.py [INPUT_XLSX] [OUTPUT_DIR]
"""

import csv
from datetime import date, timedelta
from pathlib import Path
import re
import sys
from xml.sax.saxutils import escape
import zipfile

from grapari_mapping import load_grapari_mapping, normalize_unit_key
from xlsx_rows import xlsx_rows, xlsx_sheet_names

DEFAULT_INPUT = Path("private-data/training-raw/Report Training.xlsx")
DEFAULT_OUTPUT_DIR = Path("private-data/DATA TRAINING CLEAN")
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
                    "unit_name": row.get("unit_name", "").strip(),
                    "regional": row.get("regional", "").strip(),
                    "area": row.get("area", "").strip(),
                    "ctp": row.get("ctp", "").strip(),
                }
                by_nik[nik] = info
                stripped = nik.lstrip("0")
                if stripped and stripped not in by_nik:
                    by_nik[stripped] = info
                nkey = normalize_name_key(row.get("employee_name", ""))
                if nkey:
                    by_name.setdefault(nkey, {})[nik] = info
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
    cols_xml = "".join(
        f'<col min="{i}" max="{i}" width="{70 if h.lower() == "catatan imputasi" else 26 if h.lower() in {"unit grapari", "training", "file", "catatan", "alasan"} else 16}" customWidth="1"/>'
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
        row_xmls.append(f'<row r="{r_idx}">{"".join(cells)}</row>')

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
        f'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        f'<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>'
        f'<xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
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


def clean_sheet(src_path, sheet_name, mapping, ask_by_nik, ask_by_name):
    raw_rows = list(xlsx_rows(src_path, sheet_name))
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
        "nik_changed": 0,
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

    # Row 2 in both Online and Offline is the yellow example/template row (No=1, NIK=24282244, GraPARI Padang Panjang).
    for excel_row_num, raw in enumerate(raw_rows[1:], 2):
        if excel_row_num == 2 and clean_cell(raw.get(col_for.get("NIK SIAD", ""), "")) == "24282244":
            stats["template_removed"] += 1
            continue

        row = {h: clean_cell(raw.get(col_for[h], "")) for h in kept_headers}
        if not any(row.values()):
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

        ask_info = (ask_by_nik.get(nik) or ask_by_nik.get(nik.lstrip("0"))) if nik else None
        ask_source = "lookup NIK di ASK" if ask_info else ""
        if not ask_info:
            nkey = normalize_name_key(row.get("Nama", ""))
            candidates = list(ask_by_name.get(nkey, {}).values())
            compatible = [c for c in candidates if _name_match_compatible(c, unit_type, orig_area, regional)]
            if len(compatible) == 1:
                ask_info = compatible[0]
                ask_source = "Nama persis di ASK, NIK tidak ketemu"

        # Step 1: Primary standardization via GraPARI active mapping
        matched_map = mapping.get(normalize_unit_key(unit)) if unit else None
        if matched_map:
            if unit != matched_map["unit_name"]:
                stats["unit_standardized_mapping"] += 1
            unit = matched_map["unit_name"]
            regional = matched_map["regional"] or regional
            area = matched_map["area"] or area
            if not unit_type:
                unit_type = "GraPARI"
        elif ask_info:
            # Step 2: Fallback via NIK SIAD in ASK when unit is blank/shorthand/unmatched
            if ask_info["ctp"] == "GraPARI":
                if ask_info["unit_name"] and unit != ask_info["unit_name"]:
                    stats["unit_standardized_ask_fallback"] += 1
                unit = ask_info["unit_name"] or unit
                regional = ask_info["regional"] or regional
                area = ask_info["area"] or area
                unit_type = "GraPARI"
            elif ask_info["ctp"] in {"Call Center", "E-Care"}:
                if not unit and ask_info["unit_name"]:
                    unit = ask_info["unit_name"]
                regional = ask_info["regional"] or regional
                if not unit_type or unit_type != ask_info["ctp"]:
                    unit_type = ask_info["ctp"]

        regional = normalize_region(regional)
        if regional != orig_reg and regional:
            stats["regional_filled_or_normalized"] += 1
        if unit_type != orig_utype and unit_type:
            stats["unit_type_filled_or_normalized"] += 1

        row["Unit GraPARI"] = unit
        row["Regional"] = regional
        row["Area"] = area
        row["Unit Type"] = unit_type
        if "Tanggal" in row:
            row["Tanggal"] = format_tanggal(row["Tanggal"])

        # Record every imputed/changed field with its reason in one column.
        changes = []
        filled_empty = False
        if matched_map:
            source_label = "sesuai mapping GraPARI aktif"
        elif ask_info:
            source_label = f"dari ASK: {ask_source}"
        else:
            source_label = "penyeragaman penamaan"
        nik_changed = False
        if ask_info and nik and ask_info["nik"] != nik:
            if ask_info["nik"] == nik.lstrip("0"):
                nik_reason = "nol di depan dihapus mengikuti format NIK di ASK"
            else:
                nik_reason = ("NIK tidak ketemu di ASK; Nama persis cocok dengan 1 agen ASK "
                              "dan Unit Type/Area/Regional konsisten")
            changes.append(f"NIK '{nik}' → '{ask_info['nik']}' ({nik_reason})")
            row["NIK SIAD"] = ask_info["nik"]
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

        row_issues = []
        if (ask_info and ask_source.startswith("Nama persis") and not matched_map and orig_unit
                and unit != orig_unit and not _unit_consistent(orig_unit, unit)):
            row_issues.append(f"Unit di form ('{orig_unit}') berbeda dengan unit ASK ('{unit}'), mohon dicek")
        if is_duplicate:
            row_issues.append("Duplikat: seluruh kolom sama persis dengan baris sebelumnya")
        if not nik:
            row_issues.append("NIK SIAD kosong")
        if unit_type == "GraPARI" and (not unit or normalize_unit_key(unit) not in mapping):
            row_issues.append(f"Unit GraPARI belum ada di mapping ({unit or 'kosong'})")
        if not regional:
            row_issues.append("Regional kosong")
        for score_col in ("NILAI PRE TEST", "NILAI POST TEST"):
            # "X" = peserta tidak submit tes tersebut (bukan data salah), jadi tidak ditandai.
            if score_col in row and row[score_col] and row[score_col].strip().upper() != "X":
                _, ok = parse_score(row[score_col])
                if not ok:
                    row_issues.append(f"{score_col} tidak valid ({row[score_col]})")
        if nik_changed:
            open_notes.append({
                "Sheet": sheet_name,
                "Baris Raw": excel_row_num,
                "NIK SIAD": row["NIK SIAD"],
                "Kategori": "Info NIK Diganti",
                "Catatan": changes[0],
            })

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

    # Re-number 'No' sequentially after removing template & duplicate rows
    for idx, row in enumerate(cleaned_rows, 1):
        if "No" in row:
            row["No"] = str(idx)

    stats["clean_rows"] = len(cleaned_rows)
    return [*kept_headers, "Status Imputasi", "Catatan Imputasi"], cleaned_rows, stats, open_notes


def run_clean(input_path=DEFAULT_INPUT, output_dir=DEFAULT_OUTPUT_DIR, run_date=None):
    stamp = (run_date or date.today()).isoformat()
    mapping = load_grapari_mapping()
    ask_by_nik, ask_by_name = load_ask_nik_lookup()

    clean_sheets = []
    summary_rows = []
    all_notes = []

    for sheet in xlsx_sheet_names(input_path):
        headers, rows, stats, notes = clean_sheet(input_path, sheet, mapping, ask_by_nik, ask_by_name)
        clean_sheets.append((sheet, headers, rows, "_has_issue"))
        summary_rows.append({
            "Tanggal Cleaning": stamp,
            "Sheet": stats["sheet"],
            "Baris Raw": stats["raw_rows"],
            "Baris Template Dihapus": stats["template_removed"],
            "Duplikat Ditandai": stats["duplicates_flagged"],
            "NIK Diganti": stats["nik_changed"],
            "Unit Standar (Mapping)": stats["unit_standardized_mapping"],
            "Unit Standar (Fallback NIK)": stats["unit_standardized_ask_fallback"],
            "Regional Diisi/Diseragamkan": stats["regional_filled_or_normalized"],
            "Unit Type Diisi/Diseragamkan": stats["unit_type_filled_or_normalized"],
            "Temuan Terbuka": stats["open_issues"],
            "Baris Clean Final": stats["clean_rows"],
        })
        all_notes.extend(notes)

    clean_out = output_dir / f"Report Training - CLEAN - {stamp}.xlsx"
    notes_out = output_dir / f"Report Training - CATATAN CLEANING - {stamp}.xlsx"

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

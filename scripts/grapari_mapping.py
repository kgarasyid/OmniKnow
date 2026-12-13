"""Shared GraPARI active mapping lookup for ASK cleaning and aggregation."""

import csv
from pathlib import Path
import re

from xlsx_rows import xlsx_rows, xlsx_sheet_names

FINAL_MAPPING_DIR = Path("private-data/mapping/mapping final")
DEFAULT_MAPPING_CSV = FINAL_MAPPING_DIR / "grapari-aktif-2026.csv"

REGION_TO_MASTER = {
    "jabar": "Jawa Barat",
    "jakarta dan banten": "Jakarta Banten",
    "east jakarta": "Eastern Jabotabek",
}


def normalize_regional(value):
    """Use the exact Region spelling from the final GraPARI mapping."""
    regional = str(value or "").strip()
    return REGION_TO_MASTER.get(regional.casefold(), regional)

UNIT_ALIASES = {
    "grapari bintaro jaya xchange": "grapari bintaro",
    "grapari ekstensi cipanas": "grapari cipanas",
    "grapari pamengpeuk": "grapari pameungpeuk",
    "grapari fakfak": "grapari fak fak",
    "grapari pondok indah mall jakarta": "grapari pondok indah",
    "grapari siantar": "grapari pematang siantar",
    "probolingho": "grapari probolinggo",
}


def normalize_unit_key(value):
    return re.sub(r"\s+", " ", str(value or "").strip().casefold())


def resolve_mapping_csv(path=None):
    if path is not None:
        return Path(path)
    if FINAL_MAPPING_DIR.is_dir():
        dated = sorted(
            (
                p
                for p in FINAL_MAPPING_DIR.iterdir()
                if p.is_file()
                and p.name.startswith("grapari-aktif-")
                and p.suffix.lower() in {".xlsx", ".csv"}
                and not p.name.startswith("~$")
            ),
            key=lambda p: (p.stem, p.suffix.lower() == ".xlsx"),
            reverse=True,
        )
        if dated:
            return dated[0]
    return DEFAULT_MAPPING_CSV


def _iter_mapping_rows(mapping_path):
    if mapping_path.suffix.lower() == ".xlsx":
        sheet = xlsx_sheet_names(mapping_path)[0]
        raw_iter = iter(xlsx_rows(mapping_path, sheet))
        header = next(raw_iter, {})
        col_names = {col: name.strip() for col, name in header.items() if name.strip()}
        for row in raw_iter:
            yield {name: row.get(col, "") for col, name in col_names.items()}
        return
    with mapping_path.open("r", newline="", encoding="utf-8-sig") as handle:
        for row in csv.DictReader(handle):
            yield row


def load_grapari_mapping(path=None):
    """Return a normalized unit-name -> {unit_name, area, regional, model} dict."""
    mapping_path = resolve_mapping_csv(path)
    if not mapping_path.exists():
        return {}

    lookup = {}
    fallback_aliases = []
    for row in _iter_mapping_rows(mapping_path):
        unit_name = re.sub(r"\s+", " ", str(row.get("New Name GraPARI 2026", "")).strip())
        if not unit_name:
            continue
        area = str(row.get("Area", "")).strip()
        raw_region = str(row.get("Region", "")).strip()
        regional = raw_region
        model = str(row.get("Bisnis Model", "")).strip().upper()
        entry = {
            "unit_name": unit_name,
            "unit_id": str(row.get("UNIT ID SIAD", "")).strip().removesuffix(".0"),
            "area": area,
            "regional": regional,
            "mitra_pengelola": str(row.get("Mitra Pengelola", "")).strip(),
            "model": model if model in {"MOMO", "TOMO"} else "",
        }
        lookup[normalize_unit_key(unit_name)] = entry
        for old_col in ("GraPARI", "Nama Lama"):
            old_name = normalize_unit_key(row.get(old_col, ""))
            if old_name:
                fallback_aliases.append((old_name, entry))

    for old_key, entry in fallback_aliases:
        if old_key not in lookup:
            lookup[old_key] = entry

    for alias_key, canonical_key in UNIT_ALIASES.items():
        if canonical_key in lookup and alias_key not in lookup:
            lookup[alias_key] = lookup[canonical_key]

    return lookup


def normalize_grapari_unit(unit_name, regional, area, mapping):
    """Normalize GraPARI unit_name, regional, and area against the active mapping."""
    if not mapping or not unit_name:
        return unit_name, regional, area
    matched = mapping.get(normalize_unit_key(unit_name))
    if not matched:
        return unit_name, regional, area
    return (
        matched["unit_name"],
        matched["regional"] or regional,
        matched["area"] or area,
    )


def load_non_grapari_mapping(path=None):
    """Read the separate final non-GraPARI workbook, keyed by Unit ID."""
    if path is None:
        files = sorted(FINAL_MAPPING_DIR.glob("non-grapari-aktif-*.xlsx"))
        if not files:
            raise ValueError("Final non-GraPARI mapping workbook is missing")
        path = files[-1]
    lookup = {}
    for row in _iter_mapping_rows(Path(path)):
        unit_id = str(row.get("Unit ID", "")).strip().removesuffix(".0")
        if not unit_id:
            continue
        entry = {key: str(row.get(label, "")).strip() for key, label in (
            ("unit_name", "Unit Name"), ("ctp", "CTP"),
            ("model", "Business Model"), ("regional", "Regional"), ("area", "Area"))}
        if not all(entry.values()) or entry["ctp"] not in {"Call Center", "E-Care"}:
            raise ValueError(f"Invalid non-GraPARI mapping for Unit ID {unit_id}")
        if unit_id in lookup:
            raise ValueError(f"Duplicate non-GraPARI Unit ID {unit_id}")
        lookup[unit_id] = entry
    return lookup

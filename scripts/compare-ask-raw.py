"""Compare two ASK workbooks by Data ASK row, without exposing agent records.

Usage: python3 -B scripts/compare-ask-raw.py old.xlsx new.xlsx
"""

from collections import Counter
import json
from pathlib import Path
import sys

from xlsx_rows import xlsx_rows


def read(path):
    rows = iter(xlsx_rows(path, "Data ASK"))
    header = {name.strip().casefold(): column for column, name in next(rows, {}).items() if name.strip()}
    if "nik siad" not in header:
        raise ValueError("Missing NIK SIAD column")
    records = {}
    for number, cells in enumerate(rows, 2):
        if not any(cells.values()):
            continue
        record = {label: cells.get(column, "") for label, column in header.items()}
        key = record["nik siad"] or f"(blank row {number})"
        if key in records:
            raise ValueError("Duplicate NIK SIAD")
        records[key] = record
    return records, set(header)


if __name__ == "__main__":
    old, old_columns = read(Path(sys.argv[1]))
    new, new_columns = read(Path(sys.argv[2]))
    changed = Counter()
    for agent in old.keys() & new.keys():
        for column in old_columns & new_columns:
            if old[agent][column] != new[agent][column]:
                changed[column] += 1
    print(json.dumps({"old_rows": len(old), "new_rows": len(new),
                      "only_old": len(old.keys() - new.keys()),
                      "only_new": len(new.keys() - old.keys()),
                      "changed_columns": dict(changed.most_common()),
                      "old_only_columns": sorted(old_columns - new_columns),
                      "new_only_columns": sorted(new_columns - old_columns)},
                     ensure_ascii=False))

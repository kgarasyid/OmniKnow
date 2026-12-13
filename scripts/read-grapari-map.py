"""Emit the local final GraPARI master in the map API shape."""
import json

from grapari_mapping import _iter_mapping_rows, resolve_mapping_csv

path = resolve_mapping_csv()
units = []
for row in _iter_mapping_rows(path):
    unit_id = row["UNIT ID SIAD"].strip().removesuffix(".0")
    unit = row["New Name GraPARI 2026"].strip()
    area = row["Area"].strip()
    region = row["Region"].strip()
    if not all((unit_id, unit, area, region)):
        raise ValueError("Final GraPARI mapping has incomplete rows")
    units.append({"id": unit_id, "unit": unit, "area": area, "region": region})
if not units or len({row["id"] for row in units}) != len(units):
    raise ValueError("Final GraPARI mapping has duplicate Unit IDs")
print(json.dumps({"sourceFile": path.name, "units": units}, ensure_ascii=False))

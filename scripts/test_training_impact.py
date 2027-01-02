"""Check cohort windows with fictional training and ticket records."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("read_local_learning", Path(__file__).with_name("read-local-learning.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
training_impact = module.training_impact


def session(day, channel="GraPARI"):
    return {"id": "99990001", "date": day, "channel": channel, "area": "Area 1",
            "region": "Region Fiktif", "unit": "Gerai Fiktif", "site": "",
            "method": "Online", "material": "Bad Ticket"}


events = [
    (("GraPARI", "99990001", "Fixed"), {"date": "2026-09-01", "category": "KIP fiktif"}),
    (("GraPARI", "99990001", "Fixed"), {"date": "2026-09-15", "category": "KIP fiktif"}),
    (("GraPARI", "99990001", "Fixed"), {"date": "2026-09-20", "category": "Mandatory fiktif"}),
    (("GraPARI", "99990001", "Fixed"), {"date": "2026-09-20", "category": "Mandatory fiktif"}),
    (("GraPARI", "99990001", "Mobile"), {"date": "2026-09-17", "category": "Mobile fiktif"}),
    (("GraPARI", "99990002", "Fixed"), {"date": "2026-08-01", "category": "Batas"}),
    (("GraPARI", "99990002", "Fixed"), {"date": "2026-12-01", "category": "Batas"}),
    (("GraPARI", "99990002", "Mobile"), {"date": "2026-08-01", "category": "Batas"}),
    (("GraPARI", "99990002", "Mobile"), {"date": "2026-12-01", "category": "Batas"}),
]
cohorts = training_impact([session("2026-09-15"), session("2026-10-01"),
                           {**session("2026-12-15"), "id": "99990003"}], events)
assert len(cohorts) == 2
first = cohorts[0]["services"]
assert first["Fixed"] == {"complete": True, "before": 0, "after": 4,
                           "monthly": {"2026-09": 4}, "coverage": {"from": "2026-08-01", "to": "2026-12-01"},
                           "afterCategories": {"KIP fiktif": 2, "Mandatory fiktif": 2}}
assert first["Mobile"] == {"complete": True, "before": 0, "after": 1,
                            "monthly": {"2026-09": 1}, "coverage": {"from": "2026-08-01", "to": "2026-12-01"},
                            "afterCategories": {"Mobile fiktif": 1}}
assert cohorts[1]["services"]["Fixed"]["complete"] is False
print("PASS: first attendance, previous and training month totals, and complete months.")

# A different channel cannot supply missing observation bounds.
other = training_impact([session("2026-09-15", "Call Center")], events)
assert other[0]["services"]["Fixed"]["complete"] is False
# Short NIKs remain exact strings, including leading zeros.
short = training_impact([{**session("2026-09-15"), "id":"009999"}],
 events + [(("GraPARI", "009999", "Fixed"), {"date":"2026-09-16", "category":"Fiktif"})])
assert short[0]["services"]["Fixed"]["after"] == 1
print("PASS: coverage is per CTP and short NIKs are retained.")

# A participant who returns with a different method belongs to both cohorts.
both_methods = training_impact([
    session("2026-09-15"),
    {**session("2026-10-05"), "method": "Offline"},
], events)
assert [(row["date"], row["method"]) for row in both_methods] == [
    ("2026-09-15", "Online"), ("2026-10-05", "Offline"),
]
print("PASS: Online and Offline attendance create separate cohorts.")

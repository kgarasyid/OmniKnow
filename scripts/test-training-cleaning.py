"""Training cleaning regression checks with fictional workbook rows."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory

spec = importlib.util.spec_from_file_location("training", Path(__file__).with_name("final-data-training.py"))
training = importlib.util.module_from_spec(spec)
spec.loader.exec_module(training)

headers = ["No", "NIK SIAD", "Nama", "Unit GraPARI", "Regional", "Area", "Unit Type",
           "Tanggal", "Training", "SUBMIT PRE TEST", "NILAI PRE TEST", "SUBMIT POST TEST", "NILAI POST TEST"]
def record(nik="TEST-1", **overrides):
    return {"No": "1", "NIK SIAD": nik, "Nama": "Test Person", "Unit GraPARI": "", "Regional": "",
            "Area": "Contact Center 1", "Unit Type": "Call Center", "Tanggal": "2016-11-26",
            "Training": "Fictional Training", "SUBMIT PRE TEST": "V", "NILAI PRE TEST": "",
            "SUBMIT POST TEST": "V", "NILAI POST TEST": "80", **overrides}

with TemporaryDirectory() as directory:
    path = Path(directory) / "raw.xlsx"
    training.write_xlsx(path, [("Online", headers, [record()], None)])
    non = {"50003": {"unit_name": "CC Bandung", "regional": "Jawa Barat", "ctp": "Call Center", "area": "Call Center", "model": "Call Center"}}
    _, rows, _, notes = training.clean_sheet(path, "Online", {}, {}, {}, non_grapari=non)
    assert rows[0]["Unit GraPARI"] == "CC Bandung"
    assert rows[0]["NIK SIAD"] == "TEST-1" and rows[0]["Tanggal"] == "2016-11-26"
    assert rows[0]["NILAI PRE TEST"] == "" and rows[0]["_has_issue"]
    assert any("Tahun tanggal 2016" in n["Catatan"] for n in notes)
    assert any("PRE TEST=V" in n["Catatan"] for n in notes)

    # December must not silently borrow a November placement or replace a supplied NIK.
    training.write_xlsx(path, [("Online", headers, [record(**{"Area": "Area 1", "Unit Type": "GraPARI", "Tanggal": "2026-12-03"})], None)])
    ask = {("2026-11", "TEST-1"): {"nik": "OTHER", "unit_name": "GraPARI Test", "regional": "Sumbagut", "area": "Area 1", "ctp": "GraPARI"}}
    _, rows, _, _ = training.clean_sheet(path, "Online", {}, ask, {})
    assert rows[0]["NIK SIAD"] == "TEST-1" and rows[0]["Unit GraPARI"] == ""

print("Training cleaning regression checks passed")

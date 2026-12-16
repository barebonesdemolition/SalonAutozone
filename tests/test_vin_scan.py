"""VIN photo scanning: the reader files are served, the pages have the button,
and the VIN-picking rules work on real-looking OCR text (run with node when available)."""
import json
import os
import shutil
import subprocess

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
JS = os.path.join(os.path.dirname(__file__), "..", "app", "static", "vinscan.js")


def test_reader_files_are_served_and_cached():
    for name in ["tesseract.min.js", "worker.min.js", "tesseract-core-simd-lstm.wasm.js",
                 "tesseract-core-lstm.wasm.js", "eng.traineddata.gz"]:
        r = client.get(f"/static/ocr/v5/{name}")
        assert r.status_code == 200, name
        assert "immutable" in r.headers["cache-control"]


def test_pages_have_scan_buttons():
    page = client.get("/vin-tool").text
    assert 'id="vin-cam"' in page and 'id="vin-photo-pick"' in page and "/static/vinscan.js" in page
    assert 'id="vin-cam"' in client.get("/garage").text
    assert 'id="vin-cam"' in client.get("/sell").text  # people selling their car


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
def test_vin_picking_rules():
    cases = {
        "VIN 1HGCM82633A004352": "1HGCM82633A004352",
        "MFD BY HONDA\n1HG CM826 33A004352\nGVWR 4000 LB": "1HGCM82633A004352",
        "1HGCM82633AOO4352": "1HGCM82633A004352",          # O read for 0
        "1HGCM8Z633A004352": "1HGCM82633A004352",          # Z for 2, fixed by the check digit
        "WVWZZZ1KZAW000001": "WVWZZZ1KZAW000001",          # European: no check digit, left alone
        "CHASSIS NO NZE121-3012345": "NZE121-3012345",     # Japanese chassis number
        "GAWR FRT 1110KG RR 1010KG\nVIN 4T1BF3EK8AU123456": "4T1BF3EK8AU123456",
        "TYPE 2 GVWR 1850KG MADE IN JAPAN BY TOYOTA MOTOR": None,
        "hello world 12345": None,
    }
    script = ("const v=require(process.argv[1]);const c=JSON.parse(process.argv[2]);"
              "console.log(JSON.stringify(Object.keys(c).map(t=>[t,v.extract(t).value])))")
    out = subprocess.run(["node", "-e", script, os.path.abspath(JS), json.dumps(cases)],
                         capture_output=True, text=True, check=True).stdout
    for text, got in json.loads(out):
        assert got == cases[text], (text, got)

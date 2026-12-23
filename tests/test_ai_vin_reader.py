"""Reading a VIN from a photo with the AI reader: checks and limits (no real AI calls in tests)."""
from fastapi.testclient import TestClient

from app.main import app
from app.routers import identify


def test_clean_read():
    assert identify.clean_read("1hgcm82633a004352", "vin") == {"value": "1HGCM82633A004352", "kind": "vin", "checked": True}
    assert identify.clean_read("WVWZZZ1KZ8W123456", "vin")["checked"] is False   # European: no check digit
    assert identify.clean_read("UA-KDJ120W 0012345", "chassis") == {"value": "KDJ120W-0012345", "kind": "chassis", "checked": False}
    assert identify.clean_read("12345", "vin") is None
    assert identify.clean_read(None, "none") is None


def test_quota_per_phone_and_total(monkeypatch):
    identify._vin_reads.clear()
    monkeypatch.setattr(identify, "VIN_READS_PER_IP_PER_DAY", 2)
    assert identify._vin_quota("1.1.1.1") and identify._vin_quota("1.1.1.1")
    assert not identify._vin_quota("1.1.1.1")
    assert identify._vin_quota("2.2.2.2")
    identify._vin_reads.clear()


def test_endpoint_off_without_key(monkeypatch):
    monkeypatch.setattr(identify.settings, "GEMINI_API_KEY", "")
    c = TestClient(app)
    assert c.get("/api/identify/vin/status").json() == {"available": False}
    r = c.post("/api/identify/vin", files={"file": ("v.jpg", b"\xff\xd8\xff", "image/jpeg")})
    assert r.status_code == 503

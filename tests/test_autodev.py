"""Auto.dev fills in cars NHTSA can't name (European, Asian, African-market VINs)."""
import asyncio

import pytest

from app.services import vin_decoder as vd
from app.services import vin_match

EURO = "WDB2030461A123456"   # Mercedes built for Europe: NHTSA has no model


@pytest.fixture
def autodev(monkeypatch):
    calls = []

    async def fake_nhtsa(vin):
        return {"Make": "", "Model": ""}

    async def fake_autodev(vin):
        calls.append(vin)
        return {"vin": vin, "make": "Mercedes-Benz", "model": "C-Class", "trim": "C 200",
                "body": "Sedan", "engine": "2.0L I4", "transmission": "Automatic", "drive": "RWD",
                "origin": "Germany", "vehicle": {"year": 2002, "manufacturer": "Daimler AG"}}

    monkeypatch.setattr(vd, "fetch_nhtsa", fake_nhtsa)
    monkeypatch.setattr(vd, "fetch_autodev", fake_autodev)
    monkeypatch.setattr(vd, "autodev_enabled", lambda: True)
    return calls


def test_autodev_fills_in_european_cars(autodev):
    r = asyncio.run(vd.decode(EURO))
    assert r["source"] == "auto.dev" and r["model"] == "C-Class" and r["year"] == "2002"
    assert r["engine"] == "2.0L I4" and r["title"] == "2002 Mercedes-Benz C-Class"
    assert not any("only basic details" in w for w in r["warnings"])
    assert autodev == [EURO]


def test_autodev_not_called_when_nhtsa_knows(monkeypatch, autodev):
    async def nhtsa_full(vin):
        return {"Make": "HONDA", "Model": "Accord", "ModelYear": "2003"}
    monkeypatch.setattr(vd, "fetch_nhtsa", nhtsa_full)
    r = asyncio.run(vd.decode("1HGCM82633A004352"))
    assert r["source"] == "NHTSA" and autodev == []


def test_badge_uses_autodev_model_and_year(autodev):
    assert asyncio.run(vin_match.check(EURO, "Mercedes-Benz", "C-Class", 2002))["status"] == "match"
    assert asyncio.run(vin_match.check(EURO, "Mercedes-Benz", "E-Class", 2002))["status"] == "mismatch"
    assert asyncio.run(vin_match.check(EURO, "Mercedes-Benz", "C 200", 2010))["status"] == "mismatch"


def test_autodev_off_without_key(monkeypatch):
    monkeypatch.delenv("AUTO_DEV_API_KEY", raising=False)
    assert vd.autodev_enabled() is False
    assert asyncio.run(vd.fetch_autodev(EURO)) is None

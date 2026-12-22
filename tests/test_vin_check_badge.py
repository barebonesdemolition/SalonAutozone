"""Japanese chassis numbers decode, and car listings get the VIN checked badge only when the VIN matches."""
import asyncio
import uuid

from fastapi.testclient import TestClient

from app.main import app
from app.services import jdm_chassis, vin_match


def test_chassis_numbers_decode():
    with TestClient(app) as c:
        r = c.get("/api/vin/decode/DBA-NZE121-3012345")
        assert r.status_code == 200
        d = r.json()
        assert d["kind"] == "chassis" and d["make"] == "Toyota" and d["model"] == "Corolla"
        assert (d["year_from"], d["year_to"]) == (2000, 2006) and d["vin"] == "NZE121-3012345"
        assert c.get("/api/vin/decode/KDJ120W-0012345").json()["model"] == "Land Cruiser Prado"
        unknown = c.get("/api/vin/decode/QQZ999-1234567")
        assert unknown.status_code == 400 and "model code" in unknown.json()["detail"]


def test_clean_vin_or_chassis():
    assert jdm_chassis.clean_vin_or_chassis(" 1hgcm82633a004352 ") == "1HGCM82633A004352"
    assert jdm_chassis.clean_vin_or_chassis("UA-KDJ120W 0012345") == "KDJ120W-0012345"
    assert jdm_chassis.clean_vin_or_chassis("") is None


def run(coro):
    return asyncio.run(coro)


def test_match_rules():
    # North American VIN: 2003 Honda (offline decode knows make and year)
    assert run(vin_match.check("1HGCM82633A004352", "Honda", "Accord", 2003))["status"] == "match"
    assert run(vin_match.check("1HGCM82633A004352", "Toyota", "Camry", 2003))["status"] == "mismatch"
    assert run(vin_match.check("1HGCM82633A004352", "Honda", "Accord", 2010))["status"] == "mismatch"
    assert run(vin_match.check("1HGCM82633A004353", "Honda", "Accord", 2003))["status"] == "mismatch"  # typo
    # Japanese chassis number: model and year range
    assert run(vin_match.check("NZE121-3012345", "Toyota", "Corolla", 2003))["status"] == "match"
    assert run(vin_match.check("NZE141-3012345", "Toyota", "Corolla Fielder", 2009))["status"] == "match"
    assert run(vin_match.check("NZE121-3012345", "Toyota", "Camry", 2003))["status"] == "mismatch"
    assert run(vin_match.check("NZE121-3012345", "Toyota", "Corolla", 2015))["status"] == "mismatch"
    assert run(vin_match.check(None, "Toyota", "Corolla", 2015))["status"] is None


def _seller(c):
    tag = uuid.uuid4().hex[:8]
    phone = "+2329" + str(int(tag, 16) % 10**7).zfill(7)
    r = c.post("/api/auth/register", json={"full_name": "Badge Tester", "phone": phone,
                                           "email": f"badge{tag}@example.com", "password": "badge-pass-123",
                                           "account_type": "seller"})
    assert r.status_code == 201, r.text
    login = c.post("/api/auth/login", json={"phone": phone, "password": "badge-pass-123"})
    assert login.status_code == 200, login.text
    return {"Authorization": "Bearer " + login.json()["access_token"]}


def test_listing_gets_badge_only_when_vin_matches():
    with TestClient(app) as c:
        auth = _seller(c)
        base = {"title": "Corolla for sale", "make": "Toyota", "model": "Corolla", "year": 2004,
                "price_sll": 85000, "location": "Freetown", "contact_phone": "+23276000000"}
        ok = c.post("/api/vehicles/", headers=auth, json={**base, "vin": "dba-nze121 3012345"})
        assert ok.status_code == 201, ok.text
        assert ok.json()["vin"] == "NZE121-3012345" and ok.json()["vin_check"] == "match"
        bad = c.post("/api/vehicles/", headers=auth, json={**base, "model": "Camry", "vin": "NZE121-3012345"}).json()
        assert bad["vin_check"] == "mismatch" and "Corolla" in bad["vin_check_note"]
        # Fixing the model re-checks it
        fixed = c.put(f"/api/vehicles/{bad['id']}", headers=auth, json={**base, "vin": "NZE121-3012345"}).json()
        assert fixed["vin_check"] == "match"
        none = c.post("/api/vehicles/", headers=auth, json=base).json()
        assert none["vin_check"] is None
        assert c.post("/api/vehicles/", headers=auth, json={**base, "vin": "12345"}).status_code == 422

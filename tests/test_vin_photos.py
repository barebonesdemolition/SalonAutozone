"""Photos for a VIN: this car from a dealer listing first, else an example of the model."""
import asyncio

from fastapi.testclient import TestClient

from app.main import app
from app.services import vehicle_photos as vp

DECODED = {"vin": "WVWZZZ1KZ8W123456", "make": "Volkswagen", "model": "Golf", "year": "2008"}


def test_dealer_photos_first(monkeypatch):
    async def listing(vin):
        return ["https://img.example/1.jpg", "https://img.example/2.jpg"]
    monkeypatch.setattr(vp, "_autodev_photos", listing)
    monkeypatch.delenv("VIN_DECODER_OFFLINE", raising=False)
    vp._cache.clear()
    p = asyncio.run(vp.photo_for(DECODED))
    assert p["kind"] == "this-car" and p["url"].endswith("1.jpg") and p["more"] == ["https://img.example/2.jpg"]


def test_model_photo_fallback(monkeypatch):
    async def none(vin):
        return []
    async def wiki(make, model, generation, year):
        assert (make, model, year) == ("Volkswagen", "Golf", "2008")
        return {"url": "https://upload.wikimedia.org/golf.jpg", "kind": "model",
                "caption": "Example photo of a Volkswagen Golf Mk5", "credit": "Wikimedia Commons",
                "credit_url": "https://commons.wikimedia.org/wiki/File:Golf.jpg"}
    monkeypatch.setattr(vp, "_autodev_photos", none)
    monkeypatch.setattr(vp, "_wikipedia_photo", wiki)
    monkeypatch.delenv("VIN_DECODER_OFFLINE", raising=False)
    vp._cache.clear()
    assert asyncio.run(vp.photo_for(DECODED))["kind"] == "model"


def test_offline_and_unknown_cars_have_no_photo():
    assert asyncio.run(vp.photo_for({"vin": "X", "make": None, "model": None})) is None
    with TestClient(app) as c:
        assert c.get("/api/vin/photo/1HGCM82633A004352").json() == {"photo": None}  # tests run offline
        assert c.get("/api/vin/photo/nonsense").json() == {"photo": None}


def test_model_photo_endpoint():
    with TestClient(app) as c:
        r = c.get("/api/vin/model-photo", params={"make": "Toyota", "model": "Corolla", "year": "2004"})
        assert r.status_code == 200 and r.json() == {"photo": None}  # tests run offline
        assert c.get("/api/vin/model-photo", params={"make": "Toyota"}).status_code == 422

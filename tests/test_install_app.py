"""The site installs as an app: manifest, service worker with an offline page, and the Get the app page."""
import json

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_manifest_is_installable():
    m = client.get("/static/manifest.webmanifest").json()
    assert m["display"] == "standalone" and m["start_url"] == "/" and m["id"] == "/"
    sizes = {i["sizes"] for i in m["icons"]}
    assert {"192x192", "512x512"} <= sizes
    assert any(s["url"] == "/orders" for s in m["shortcuts"])


def test_service_worker_serves_offline_page_only_for_failed_pages():
    sw = client.get("/sw.js").text
    assert "addEventListener('fetch'" in sw and "'/offline'" in sw and "showNotification" in sw
    r = client.get("/offline")
    assert r.status_code == 200 and "No internet connection" in r.text


def test_get_the_app_page():
    r = client.get("/app")
    assert r.status_code == 200 and "Install SalonAutoZone" in r.text and "Add to Home Screen" in r.text
    with TestClient(app) as c:  # the sitemap reads the database, so start the app properly
        assert "/app" in c.get("/sitemap.xml").text

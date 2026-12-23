"""A real photo for a decoded VIN.

1. Auto.dev retail photos: pictures of this exact car from a US dealer listing.
   Many cars in Sierra Leone come from US dealers and auctions, so this often hits.
2. Otherwise a photo of the same model from Wikipedia (Wikimedia Commons, with credit),
   picked by make, model, generation and year. It shows the model, not this car.

Answers are cached for 30 days; nothing is stored on disk.
"""
import logging
import os
import re
import time
from typing import Optional

import httpx

from app.services import vin_decoder

_log = logging.getLogger(__name__)
TTL = 30 * 24 * 3600
_cache: dict[str, tuple[float, Optional[dict]]] = {}
UA = {"User-Agent": "SalonAutoZone/1.0 (https://www.salonautozone.com; car parts marketplace)"}
WIKI_API = "https://en.wikipedia.org/w/api.php"


def _remember(key: str, value: Optional[dict]) -> Optional[dict]:
    if len(_cache) > 5000:
        _cache.pop(next(iter(_cache)))
    _cache[key] = (time.time(), value)
    return value


async def _autodev_photos(vin: str) -> list[str]:
    if not vin_decoder.autodev_enabled() or len(vin) != 17:
        return []
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            r = await client.get(f"https://api.auto.dev/photos/{vin}",
                                 headers={"Authorization": "Bearer " + os.environ["AUTO_DEV_API_KEY"].strip()})
        if r.status_code != 200:
            return []
        data = r.json().get("data") or {}
        urls = data.get("retail") if isinstance(data, dict) else None
        return [u for u in (urls or []) if isinstance(u, str) and u.startswith("https://")][:8]
    except (httpx.HTTPError, ValueError, AttributeError):
        return []


def _words(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", (text or "").lower()))


async def _wikipedia_photo(make: str, model: str, generation: Optional[str], year: Optional[str]) -> Optional[dict]:
    """Lead photo of the best-matching Wikipedia article (e.g. 'Volkswagen Golf Mk5')."""
    model_main = re.split(r"\s*/\s*", model)[0]
    queries = []
    if generation:
        queries.append(f"{make} {model_main} {generation}")
    if year:
        queries.append(f"{make} {model_main} {year}")
    queries.append(f"{make} {model_main}")
    need = _words(model_main) - {"class"}
    async with httpx.AsyncClient(timeout=8, headers=UA) as client:
        for q in queries:
            try:
                r = await client.get(WIKI_API, params={
                    "action": "query", "format": "json", "generator": "search", "gsrsearch": q,
                    "gsrlimit": 3, "gsrnamespace": 0, "prop": "pageimages", "piprop": "thumbnail|name",
                    "pithumbsize": 1600, "redirects": 1,
                })
                pages = (r.json().get("query") or {}).get("pages") or {}
            except (httpx.HTTPError, ValueError):
                return None
            for page in sorted(pages.values(), key=lambda p: p.get("index", 99)):
                title = page.get("title", "")
                thumb = (page.get("thumbnail") or {}).get("source")
                # The article must be about this make and model, not a list or a company page.
                if not thumb or not need <= _words(title) or _words(make).isdisjoint(_words(title)):
                    continue
                file_name = page.get("pageimage") or ""
                return {
                    "url": thumb,
                    "kind": "model",
                    "caption": f"Example photo of a {title}",
                    "credit": "Wikimedia Commons",
                    "credit_url": "https://commons.wikimedia.org/wiki/File:" + file_name if file_name
                    else "https://en.wikipedia.org/wiki/" + title.replace(" ", "_"),
                }
    return None


async def photo_for(decoded: dict) -> Optional[dict]:
    """{url, kind: 'this-car'|'model', caption, credit, credit_url, more: [...]} or None."""
    vin, make, model = decoded.get("vin") or "", decoded.get("make"), decoded.get("model")
    if not make or not model or os.getenv("VIN_DECODER_OFFLINE") == "1":
        return None
    key = f"v2|{vin}|{make}|{model}|{decoded.get('year')}"
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]

    photos = await _autodev_photos(vin)
    if photos:
        return _remember(key, {
            "url": photos[0], "kind": "this-car", "more": photos[1:],
            "caption": "Photo of this car from a dealer listing",
            "credit": "Auto.dev", "credit_url": "https://www.auto.dev",
        })
    try:
        found = await _wikipedia_photo(make.title() if make.isupper() else make, model,
                                       decoded.get("series") if decoded.get("kind") == "chassis" else None,
                                       decoded.get("year"))
    except Exception as exc:  # noqa: BLE001
        _log.warning("Wikipedia photo lookup failed: %s", exc)
        return None
    return _remember(key, found)

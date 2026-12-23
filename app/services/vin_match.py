"""Does a car listing's VIN match what the seller says the car is?

A listing gets the "VIN checked" badge when the VIN (or Japanese chassis number)
decodes to the same make, and nothing in it contradicts the model or year:

  match      make agrees; model and year agree or the VIN can't tell
  mismatch   the VIN points to a different make, model or year, or has a typo
  unchecked  we couldn't read enough from the VIN to compare (unknown maker, decoder down)
"""
import asyncio
import logging
import re
from typing import Optional

from sqlalchemy import select

from app.services import vin_decoder

_log = logging.getLogger(__name__)

_ALIASES = {"vw": "volkswagen", "mercedes": "mercedesbenz", "benz": "mercedesbenz",
            "chevy": "chevrolet", "landrover": "landrover", "rangerover": "landrover"}


def _norm(text: Optional[str]) -> str:
    value = re.sub(r"[^a-z0-9]", "", (text or "").lower())
    return _ALIASES.get(value, value)


def same_make(a: Optional[str], b: Optional[str]) -> bool:
    x, y = _norm(a), _norm(b)
    return bool(x and y) and (x == y or x.startswith(y) or y.startswith(x))


def same_model(decoded: Optional[str], listed: Optional[str]) -> bool:
    """Lenient: 'Corolla Axio / Fielder' matches 'Corolla'; 'Land Cruiser' matches 'Land Cruiser Prado'."""
    want = _norm(listed)
    if not want:
        return False
    for alt in re.split(r"\s*/\s*", decoded or ""):
        have = _norm(alt)
        if have and (have in want or want in have):
            return True
        first = _norm(alt.split()[0]) if alt.split() else ""
        if len(first) >= 4 and want.startswith(first):
            return True
    return False


async def check(vin: Optional[str], make: Optional[str], model: Optional[str], year) -> dict:
    """Returns {status, title, note}. title is what the VIN says the car is."""
    if not vin:
        return {"status": None, "title": None, "note": None}
    try:
        d = await vin_decoder.decode(vin)
    except vin_decoder.VinError as exc:
        return {"status": "mismatch", "title": None, "note": str(exc)}
    except Exception:  # noqa: BLE001  (network trouble: try again later)
        return {"status": "unchecked", "title": None, "note": "We couldn't check the VIN right now."}

    title = d.get("title")
    if d.get("check_digit_valid") is False and vin_decoder.is_north_american_spec(d["vin"]):
        return {"status": "mismatch", "title": title,
                "note": "One character of the VIN looks wrong. Compare it with the windscreen or door sticker."}
    if not d.get("make"):
        return {"status": "unchecked", "title": title, "note": "We don't recognise this VIN's manufacturer yet."}
    if not same_make(d["make"], make):
        return {"status": "mismatch", "title": title,
                "note": f"The VIN belongs to a {d['make'].title()}, but the listing says {make}."}
    if d.get("model") and not same_model(d["model"], model):
        return {"status": "mismatch", "title": title,
                "note": f"The VIN says this is a {d['model']}, but the listing says {model}."}

    try:
        listed_year = int(year)
    except (TypeError, ValueError):
        listed_year = None
    if listed_year:
        if d.get("year_from"):  # Japanese chassis number: a range of years
            if not (d["year_from"] - 1 <= listed_year <= d["year_to"] + 1):
                return {"status": "mismatch", "title": title,
                        "note": f"This model was built about {d['year_from']}–{d['year_to']}, but the listing says {listed_year}."}
        elif d.get("year") and (vin_decoder.is_north_american_spec(d["vin"]) or d.get("source") == "auto.dev"):
            # North American VINs hold the year; Auto.dev knows it for others.
            if abs(int(d["year"]) - listed_year) > 1:
                return {"status": "mismatch", "title": title,
                        "note": f"The VIN says the car is from {d['year']}, but the listing says {listed_year}."}
    return {"status": "match", "title": title, "note": None}


async def apply(listing) -> dict:
    result = await check(listing.vin, listing.make, listing.model, listing.year)
    listing.vin_check = result["status"]
    listing.vin_checked_as = (result["title"] or None) and result["title"][:120]
    listing.vin_check_note = (result["note"] or None) and result["note"][:300]
    return result


async def backfill(limit: int = 300) -> int:
    """Check car listings that have a VIN but were listed before this check existed."""
    from app import models
    from app.db import AsyncSessionLocal
    done = 0
    async with AsyncSessionLocal() as db:
        rows = (await db.execute(
            select(models.VehicleListing)
            .where(models.VehicleListing.vin.isnot(None), models.VehicleListing.vin != "",
                   models.VehicleListing.vin_check.is_(None))
            .limit(limit)
        )).scalars().all()
        for listing in rows:
            await apply(listing)
            done += 1
            await asyncio.sleep(0.3)  # be gentle with the free decoder
        await db.commit()
    if done:
        _log.info("VIN check: checked %s existing car listings", done)
    return done

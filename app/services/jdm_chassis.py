"""Japanese chassis (frame) numbers, e.g. NZE121-3012345.

Cars first sold in Japan don't have a 17-character VIN. Their chassis number is a
model code (NZE121) plus a serial number. The model code tells us the make, model,
generation and engine, but not the exact year, so we give the years that model was built.

Only common codes seen on Sierra Leone's roads are listed. Years are approximate
(production runs differ by a year or so between markets).
"""
import re
from typing import Optional

# code: (make, model, generation, engine, year_from, year_to, body)
CODES: dict[str, tuple] = {}


def _add(codes, make, model, gen, engine, y0, y1, body):
    for c in codes.split():
        CODES[c] = (make, model, gen, engine, y0, y1, body)


# ---- Toyota ----
_add("AE100 AE101 AE104", "Toyota", "Corolla", "E100", "4A / 5A petrol", 1991, 2000, "sedan")
_add("AE110 AE111 AE114", "Toyota", "Corolla", "E110", "4A / 5A petrol", 1995, 2002, "sedan")
_add("NZE120 NZE121 NZE124", "Toyota", "Corolla", "E120", "1NZ-FE 1.5 petrol", 2000, 2006, "sedan")
_add("ZZE120 ZZE121 ZZE122 ZZE123 ZZE124", "Toyota", "Corolla", "E120", "ZZ-series petrol", 2000, 2007, "sedan")
_add("NZE141 NZE144", "Toyota", "Corolla Axio / Fielder", "E140", "1NZ-FE 1.5 petrol", 2006, 2012, "sedan")
_add("ZRE142 ZRE144", "Toyota", "Corolla", "E140", "2ZR-FE 1.8 petrol", 2006, 2012, "sedan")
_add("ZRE152 ZRE151", "Toyota", "Corolla", "E150", "ZR-series petrol", 2007, 2013, "sedan")
_add("NZE161 NZE164 NRE161", "Toyota", "Corolla Axio / Fielder", "E160", "1.5 petrol", 2012, 2019, "sedan")
_add("SCP10 SCP13", "Toyota", "Vitz / Yaris", "XP10", "1SZ-FE 1.0 petrol", 1999, 2005, "hatchback")
_add("NCP10 NCP13 NCP15", "Toyota", "Vitz / Yaris", "XP10", "NZ-series petrol", 1999, 2005, "hatchback")
_add("KSP90 SCP90 NCP91 NCP95", "Toyota", "Vitz / Yaris", "XP90", "petrol", 2005, 2010, "hatchback")
_add("ZZT240 NZT240 AZT240", "Toyota", "Premio / Allion", "T240", "petrol", 2001, 2007, "sedan")
_add("ACV30 ACV35 MCV30", "Toyota", "Camry", "XV30", "petrol", 2001, 2006, "sedan")
_add("ACV40 ACV45 GSV40", "Toyota", "Camry", "XV40", "petrol", 2006, 2011, "sedan")
_add("ASV50 AVV50 GSV50", "Toyota", "Camry", "XV50", "petrol", 2011, 2017, "sedan")
_add("SXA10 SXA11 SXA15 SXA16", "Toyota", "RAV4", "XA10", "3S-FE 2.0 petrol", 1994, 2000, "suv")
_add("ACA20 ACA21 ACA22 ACA23 ZCA25 ZCA26", "Toyota", "RAV4", "XA20", "petrol", 2000, 2005, "suv")
_add("ACA31 ACA33 ACA36 ACA38 GSA33", "Toyota", "RAV4", "XA30", "petrol", 2005, 2012, "suv")
_add("MCU10 MCU15 SXU10 SXU15", "Toyota", "Harrier", "XU10", "petrol", 1997, 2003, "suv")
_add("MCU30 MCU31 MCU35 MCU36 ACU30 ACU35 GSU30 GSU35", "Toyota", "Harrier", "XU30", "petrol", 2003, 2013, "suv")
_add("KDJ120 KDJ121 KDJ125", "Toyota", "Land Cruiser Prado", "J120", "1KD-FTV 3.0 diesel", 2002, 2009, "suv")
_add("GRJ120 GRJ121 GRJ125", "Toyota", "Land Cruiser Prado", "J120", "1GR-FE 4.0 petrol", 2002, 2009, "suv")
_add("TRJ120 TRJ125 RZJ120 RZJ125", "Toyota", "Land Cruiser Prado", "J120", "2.7 petrol", 2002, 2009, "suv")
_add("KDJ150 KDJ155 GRJ150 GRJ151 TRJ150 GDJ150 GDJ151", "Toyota", "Land Cruiser Prado", "J150", "", 2009, 2023, "suv")
_add("KZJ90 KZJ95 KDJ90 KDJ95 VZJ90 VZJ95 RZJ90 RZJ95", "Toyota", "Land Cruiser Prado", "J90", "", 1996, 2002, "suv")
_add("HZJ70 HZJ71 HZJ73 HZJ75 HZJ76 HZJ77 HZJ78 HZJ79", "Toyota", "Land Cruiser 70", "J70", "1HZ 4.2 diesel", 1990, 2023, "suv")
_add("HDJ80 HZJ80 FZJ80", "Toyota", "Land Cruiser", "J80", "", 1990, 1997, "suv")
_add("HDJ100 HZJ105 UZJ100 FZJ100", "Toyota", "Land Cruiser", "J100", "", 1998, 2007, "suv")
_add("URJ200 URJ202 UZJ200 VDJ200", "Toyota", "Land Cruiser", "J200", "", 2007, 2021, "suv")
_add("LN106 LN107 LN111 LN130 LN165 LN166 LN167 LN170", "Toyota", "Hilux", "N100 / N140", "L-series diesel", 1988, 2005, "pickup")
_add("KUN15 KUN16 KUN25 KUN26 KUN35 KUN36", "Toyota", "Hilux", "AN10 / AN20", "KD-series diesel", 2004, 2015, "pickup")
_add("TGN16 TGN26 GGN15 GGN25", "Toyota", "Hilux", "AN10 / AN20", "petrol", 2004, 2015, "pickup")
_add("GUN122 GUN123 GUN125 GUN126 TGN121 TGN126", "Toyota", "Hilux", "AN120 / AN130", "", 2015, 2024, "pickup")
_add("KZH100 KZH106 KZH110 LH102 LH113 LH114 LH172 LH184 RZH112 RZH114", "Toyota", "HiAce", "H100", "", 1989, 2004, "van")
_add("KDH200 KDH201 KDH205 KDH206 KDH211 KDH222 KDH223 TRH200 TRH214 TRH223", "Toyota", "HiAce", "H200", "", 2004, 2019, "van")
_add("AZR60 AZR65", "Toyota", "Noah / Voxy", "R60", "1AZ-FSE 2.0 petrol", 2001, 2007, "minivan")
_add("ACM21 ACM26", "Toyota", "Ipsum", "M20", "2AZ-FE 2.4 petrol", 2001, 2009, "minivan")
_add("NCP30 NCP31 NCP35", "Toyota", "bB", "XP30", "NZ-series petrol", 2000, 2005, "hatchback")
_add("ZZT230 ZZT231", "Toyota", "Celica", "T230", "ZZ-series petrol", 1999, 2006, "coupe")
_add("SV40 SV41 SV43 SXV20", "Toyota", "Camry", "", "petrol", 1994, 2001, "sedan")
_add("GX100 GX110 JZX100 JZX110", "Toyota", "Mark II", "X100 / X110", "petrol", 1996, 2004, "sedan")

# ---- Nissan ----
_add("T30 NT30 PNT30", "Nissan", "X-Trail", "T30", "QR-series petrol", 2000, 2007, "suv")
_add("T31 NT31 TNT31 DNT31", "Nissan", "X-Trail", "T31", "", 2007, 2013, "suv")
_add("WGY61 WRGY61 WTY61 WYY61 JGY61", "Nissan", "Patrol / Safari", "Y61", "", 1997, 2010, "suv")
_add("B15 FB15 QB15 SB15", "Nissan", "Sunny", "B15", "QG-series petrol", 1998, 2004, "sedan")
_add("C11 SC11 NC11 JC11", "Nissan", "Tiida / Latio", "C11", "HR-series petrol", 2004, 2012, "hatchback")
_add("E11 NE11 ZE11", "Nissan", "Note", "E11", "HR-series petrol", 2005, 2012, "hatchback")
_add("Y11 VY11 VFY11 VHNY11 WFY11", "Nissan", "AD Van / Wingroad", "Y11", "petrol", 1999, 2008, "van")
_add("D22", "Nissan", "Navara / Hardbody", "D22", "", 1997, 2008, "pickup")
_add("D40", "Nissan", "Navara", "D40", "", 2004, 2015, "pickup")
_add("R50 PR50 TR50", "Nissan", "Pathfinder / Terrano", "R50", "", 1995, 2004, "suv")

# ---- Honda ----
_add("RD1 RD2", "Honda", "CR-V", "RD1", "B20B 2.0 petrol", 1995, 2001, "suv")
_add("RD4 RD5 RD7", "Honda", "CR-V", "RD4", "K20 / K24 petrol", 2001, 2006, "suv")
_add("RE3 RE4", "Honda", "CR-V", "RE", "K24 2.4 petrol", 2006, 2011, "suv")
_add("GD1 GD2 GD3 GD4", "Honda", "Fit / Jazz", "GD", "L-series petrol", 2001, 2007, "hatchback")
_add("GE6 GE7 GE8 GE9", "Honda", "Fit / Jazz", "GE", "L-series petrol", 2007, 2013, "hatchback")
_add("CL7 CL8 CL9 CM2", "Honda", "Accord", "7th generation", "K20 / K24 petrol", 2002, 2008, "sedan")
_add("FD1 FD2 FD3", "Honda", "Civic", "8th generation", "petrol", 2005, 2011, "sedan")
_add("RB1 RB2", "Honda", "Odyssey", "RB1", "K24 2.4 petrol", 2003, 2008, "minivan")
_add("RN1 RN2 RN3 RN4", "Honda", "Stream", "RN1", "petrol", 2000, 2006, "minivan")

# ---- Mitsubishi ----
_add("V73W V75W V77W V78W V63W V65W V68W", "Mitsubishi", "Pajero / Montero", "3rd generation", "", 1999, 2006, "suv")
_add("V83W V87W V88W V93W V97W V98W", "Mitsubishi", "Pajero / Montero", "4th generation", "", 2006, 2021, "suv")
_add("KB4T KB8T KB9T KA4T", "Mitsubishi", "L200 / Triton", "4th generation", "", 2005, 2015, "pickup")
_add("CS2A CS5A CS5W CS9A", "Mitsubishi", "Lancer / Cedia", "CS", "petrol", 2000, 2007, "sedan")

# ---- Suzuki, Mazda, Subaru ----
_add("TD54W TDA4W TD94W", "Suzuki", "Escudo / Grand Vitara", "3rd generation", "petrol", 2005, 2015, "suv")
_add("ZC71S ZC11S ZC21S ZD11S ZD21S", "Suzuki", "Swift", "2nd generation", "petrol", 2004, 2010, "hatchback")
_add("DY3W DY5W DY3R DY5R", "Mazda", "Demio", "DY", "petrol", 2002, 2007, "hatchback")
_add("SG5 SG9", "Subaru", "Forester", "SG", "EJ-series petrol", 2002, 2007, "suv")

# Japanese type designations often carry an emissions prefix: DBA-NZE121, UA-KDJ120W, CBA-...
PREFIX_RE = re.compile(r"^(?:[A-Z]{2,3})-(?=[A-Z]{1,5}\d)")
CHASSIS_FULL_RE = re.compile(r"^([A-Z]{1,5}\d{1,3}[A-Z]?)-?(\d{5,7})$")


def split(raw: str) -> Optional[tuple[str, str]]:
    """'dba-nze121 3012345' -> ('NZE121', '3012345')."""
    value = re.sub(r"[\s.]", "", (raw or "").upper())
    value = PREFIX_RE.sub("", value)
    m = CHASSIS_FULL_RE.match(value)
    if not m:
        return None
    return m.group(1), m.group(2)


def clean_vin_or_chassis(value: Optional[str]) -> Optional[str]:
    """For saving: a 17-character VIN, or a chassis number as CODE-SERIAL (fits 17 characters).
    Raises ValueError for anything else."""
    if value is None or not value.strip():
        return None
    raw = re.sub(r"\s", "", value.upper())
    vin = raw.replace("-", "").translate(str.maketrans({"I": "1", "O": "0", "Q": "0"}))
    if len(vin) == 17:
        if not re.fullmatch(r"[A-HJ-NPR-Z0-9]{17}", vin):
            raise ValueError("A VIN can only contain letters and numbers.")
        return vin
    parts = split(raw)
    if parts and len(parts[0]) + len(parts[1]) + 1 <= 17:
        return f"{parts[0]}-{parts[1]}"
    raise ValueError("A VIN has 17 characters. Japanese cars can use their chassis number instead, like NZE121-3012345.")


def lookup_code(code: str) -> Optional[tuple]:
    code = code.upper()
    if code in CODES:
        return CODES[code]
    # A trailing body letter (KDJ120W, GRJ150W, KUN26R) doesn't change the model.
    if len(code) > 3 and code[-1].isalpha() and code[:-1] in CODES:
        return CODES[code[:-1]]
    return None


def decode(raw: str) -> Optional[dict]:
    parts = split(raw)
    if not parts:
        return None
    code, serial = parts
    hit = lookup_code(code)
    if not hit:
        return {"chassis": f"{code}-{serial}", "model_code": code, "serial_number": serial, "known": False}
    make, model, gen, engine, y0, y1, body = hit
    return {
        "chassis": f"{code}-{serial}",
        "model_code": code,
        "serial_number": serial,
        "known": True,
        "make": make,
        "model": model,
        "generation": gen or None,
        "engine": engine or None,
        "year_from": y0,
        "year_to": y1,
        "body": body,
    }

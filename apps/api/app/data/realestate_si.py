"""Slovenian real-estate stats — NUTS-3 statistical regions (12 regions).

After v1.5: this module is intentionally thin. It just declares which 12
regions exist and exposes constants the routes use for source attribution.

ALL synthesised data (quarterly back-projection, YoY trajectory, annual deal
estimates, rental yields) was deleted because it was uniform across regions
and therefore misleading. The values shown to the user now come from one
of three real sources:
- GURS annual ETN report — per-region €/m² medians (via gurs_etn.py)
- ECB MIR — SI housing-loan rates (via ecb_mir.py)
- GURS LAO breakdown for Ljubljana (via gurs_etn.py)

If GURS is unreachable on a refresh tick, the worker writes nothing for that
region and the UI displays "ni podatkov" rather than a guess.
"""

from __future__ import annotations


# Public verification URL — surfaced in the UI so the user can confirm
# the numbers match what GURS publishes.
SOURCE_URL = (
    "https://www.e-prostor.gov.si/podrocja/trg-in-vrednosti-nepremicnin/"
    "trg-nepremicnin/"
)
SOURCE_LABEL = "GURS — letna poročila o trgu nepremičnin"


# NUTS-3 code -> Slovenian region label. Stable iteration order (northwest
# to southeast geography roughly).
REGIONS: dict[str, str] = {
    "SI041": "Osrednjeslovenska",
    "SI042": "Gorenjska",
    "SI043": "Goriška",
    "SI044": "Obalno-kraška",
    "SI038": "Primorsko-notranjska",
    "SI037": "Jugovzhodna Slovenija",
    "SI036": "Posavska",
    "SI035": "Zasavska",
    "SI034": "Savinjska",
    "SI033": "Koroška",
    "SI032": "Podravska",
    "SI031": "Pomurska",
}

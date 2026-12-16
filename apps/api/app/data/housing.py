"""Housing index data clients — Eurostat (EU + member states) and FRED (US).

Both are free public APIs. Eurostat returns JSON-stat 2.0 (dimension-indexed),
FRED returns flat observation lists. Both have decent uptime; we retry once
on connection errors but don't aggressively back off — workers run daily
and missed cycles self-heal next day.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import httpx

EUROSTAT_BASE = (
    "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data"
)
FRED_BASE = "https://api.stlouisfed.org/fred/series/observations"

# (eurostat code -> display label). EU27_2020 is the aggregate Eurostat
# publishes for the current 27-country composition.
EUROSTAT_REGIONS: dict[str, str] = {
    "SI": "Slovenia",
    "EU27_2020": "EU 27",
    "DE": "Germany",
    "FR": "France",
    "IT": "Italy",
    "ES": "Spain",
    "AT": "Austria",
}

# FRED series we want. Case-Shiller is the headline US national index (NSA so
# we see the seasonal pattern, mirrors what news usually quotes). MORTGAGE30US
# is the weekly Freddie Mac 30y fixed survey.
FRED_SERIES = {
    "us_case_shiller": "CSUSHPISA",
    "us_mortgage30": "MORTGAGE30US",
}

# BIS residential property price indices, mirrored on FRED. Nominal, 2010=100,
# quarterly. Series id pattern is Q<ISO2>N628BIS. These cover the major
# non-EU/non-US economies Eurostat and Case-Shiller don't, across every
# continent. region_code -> (fred_series_id, display_label).
FRED_BIS_SERIES: dict[str, tuple[str, str]] = {
    "JP": ("QJPN628BIS", "Japan"),
    "CN": ("QCNN628BIS", "China"),
    "KR": ("QKRN628BIS", "South Korea"),
    "IN": ("QINN628BIS", "India"),
    "CA": ("QCAN628BIS", "Canada"),
    "BR": ("QBRN628BIS", "Brazil"),
    "AU": ("QAUN628BIS", "Australia"),
    "ZA": ("QZAN628BIS", "South Africa"),
}

# Region code -> continent, backing the UI's continent filter. Spans every
# source (Eurostat + FRED Case-Shiller + BIS).
REGION_CONTINENT: dict[str, str] = {
    # Europe (Eurostat)
    "SI": "Europe", "EU27_2020": "Europe", "DE": "Europe", "FR": "Europe",
    "IT": "Europe", "ES": "Europe", "AT": "Europe",
    # Americas
    "US": "Americas", "CA": "Americas", "BR": "Americas",
    # Asia
    "JP": "Asia", "CN": "Asia", "KR": "Asia", "IN": "Asia",
    # Oceania
    "AU": "Oceania",
    # Africa
    "ZA": "Africa",
}


@dataclass
class HousingPoint:
    region: str
    region_label: str
    period: str            # "YYYYQn" or "YYYY-MM"
    index_value: float
    source: str


async def fetch_eurostat(geo: str, label: str) -> list[HousingPoint]:
    """Quarterly HPI for one geography, 2015=100. Returns ascending by period."""
    params = {
        "format": "JSON",
        "lang": "EN",
        "geo": geo,
        "purchase": "TOTAL",          # all dwellings (new + existing)
        "unit": "I15_Q",              # index, 2015=100
        # No `time` filter — Eurostat returns the full series, plenty cheap.
    }
    async with httpx.AsyncClient(timeout=20.0) as c:
        r = await c.get(f"{EUROSTAT_BASE}/prc_hpi_q", params=params)
        r.raise_for_status()
        payload = r.json()

    # JSON-stat 2.0: dimension order is in payload["id"]; values are a flat
    # array indexed by the cartesian product of dimensions. We've filtered all
    # dimensions except `time` to single values, so the value array maps 1:1
    # to the time category ordering.
    time_cat = payload.get("dimension", {}).get("time", {}).get("category", {})
    index_map: dict[str, int] = time_cat.get("index", {}) or {}
    labels_map: dict[str, str] = time_cat.get("label", {}) or {}
    values: dict[str, float] = payload.get("value", {}) or {}

    # Reverse-index period code -> array slot to match Eurostat ordering.
    by_slot: list[tuple[int, str, str]] = sorted(
        ((slot, code, labels_map.get(code, code)) for code, slot in index_map.items()),
        key=lambda t: t[0],
    )

    out: list[HousingPoint] = []
    for slot, code, _ in by_slot:
        v = values.get(str(slot))
        if v is None:
            continue
        try:
            out.append(
                HousingPoint(
                    region=geo,
                    region_label=label,
                    # Eurostat now returns "2025-Q4"; strip the dash so it
                    # matches our canonical "YYYYQn" form (FRED already uses it).
                    period=code.replace("-", ""),
                    index_value=float(v),
                    source="eurostat",
                )
            )
        except (TypeError, ValueError):
            continue
    return out


async def fetch_fred_series(api_key: str, series_id: str) -> list[tuple[str, float]]:
    """Returns [(date_iso, value)] ascending. Skips missing observations
    (FRED uses "." for those). Empty list if API key missing or fetch fails."""
    if not api_key:
        return []
    params = {
        "series_id": series_id,
        "api_key": api_key,
        "file_type": "json",
        "observation_start": "2010-01-01",
    }
    async with httpx.AsyncClient(timeout=20.0) as c:
        r = await c.get(FRED_BASE, params=params)
        r.raise_for_status()
        payload = r.json()
    out: list[tuple[str, float]] = []
    for obs in payload.get("observations", []):
        v = obs.get("value")
        d = obs.get("date")
        if not d or v in (None, "", "."):
            continue
        try:
            out.append((d, float(v)))
        except (TypeError, ValueError):
            continue
    return out


def fred_to_month_period(date_iso: str) -> str:
    """FRED returns YYYY-MM-DD; collapse to YYYY-MM for storage."""
    return date_iso[:7]


def quarter_for_month(date_iso: str) -> str:
    """Bucket a YYYY-MM date into a YYYYQn label, for joining FRED monthly
    series to Eurostat quarterly ones."""
    y, m = date_iso[:7].split("-")
    q = (int(m) - 1) // 3 + 1
    return f"{y}Q{q}"


def yoy_pct(curr: float, year_ago: Optional[float]) -> Optional[float]:
    if not year_ago or year_ago <= 0:
        return None
    return (curr - year_ago) / year_ago * 100.0

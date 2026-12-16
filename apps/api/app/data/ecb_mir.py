"""ECB MFI Interest Rates (MIR) client — Slovenian housing-loan rates.

The European Central Bank publishes monthly bank lending rate statistics
through its public Stats API. The dataflow MIR (MFI Interest Rate
Statistics) contains housing-loan rates for every euro-area country,
broken down by maturity. Free, no auth, JSON-stat 2.0 format.

We pull two series for SI:
- Total (all maturities)         — headline rate, what news headlines quote
- Over 10 years (long-term fixed) — what 30y mortgages track

See https://data.ecb.europa.eu/help/api/data for the API reference.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

import httpx

# Public-facing verification URL — points to the ECB SDW page for SI MIR
# housing loans so the user can compare against the same source.
SOURCE_URL = (
    "https://data.ecb.europa.eu/data/datasets/MIR/MIR.M.SI.B.A2C.A.R.A.2250.EUR.N"
)
SOURCE_LABEL = "ECB Stats — SI housing-loan rates (MIR)"

# Base service URL and a series key with one dimension (maturity) left as a
# wildcard so a single request gets all maturity bands at once.
_BASE = "https://data-api.ecb.europa.eu/service/data/MIR"

# Series-key template. The "{maturity}" slot accepts ECB MIR maturity codes:
# A=Total, F=Up to 1y, I=Over 1y-5y, O=Over 5y-10y, P=Over 10y.
# Other dimensions: M=monthly, SI=Slovenia, B=MFI sector,
# A2C=lending for house purchase, R=annual agreed rate, A=all amounts,
# 2250=households, EUR=currency, N=new business.
_KEY = "M.SI.B.A2C.{maturity}.R.A.2250.EUR.N"

# Maturity bands we surface. Total is the headline number; "over 10 years"
# is what fixed-rate 20-30y mortgages track in practice.
MATURITIES: dict[str, str] = {
    "A": "total",
    "P": "fixed_over_10y",
}


@dataclass
class MirPoint:
    period: str         # "YYYY-MM"
    rate_pct: float     # e.g. 2.88
    maturity_code: str  # one of MATURITIES keys
    maturity_label: str # one of MATURITIES values


async def fetch_si_housing_rates(
    months: int = 120,
) -> list[MirPoint]:
    """Returns one record per (month, maturity) for the last `months` months.
    Empty list on any fetch failure — caller treats this as 'no rates'."""
    out: list[MirPoint] = []
    async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as c:
        for code, label in MATURITIES.items():
            url = f"{_BASE}/{_KEY.format(maturity=code)}"
            try:
                r = await c.get(
                    url,
                    params={"format": "jsondata", "lastNObservations": months},
                )
                r.raise_for_status()
                payload = r.json()
            except Exception as e:
                print(f"[ecb_mir] {code} fetch failed: {e}", flush=True)
                continue
            out.extend(_parse_jsondata(payload, code, label))
    return out


def _parse_jsondata(payload: dict, code: str, label: str) -> list[MirPoint]:
    """ECB jsondata uses position-indexed series + observation arrays. We
    need to walk: dataSets[0].series -> observations, and structure ->
    observation[0].values -> time period labels."""
    try:
        dataset = (payload.get("dataSets") or [])[0]
        series = (dataset.get("series") or {})
        # Time dimension values, indexed by observation slot.
        obs_dims = payload.get("structure", {}).get("dimensions", {}).get(
            "observation", []
        )
        time_values: list[dict] = []
        for od in obs_dims:
            if od.get("id") == "TIME_PERIOD":
                time_values = od.get("values") or []
                break
    except (IndexError, KeyError, AttributeError):
        return []

    if not series or not time_values:
        return []

    out: list[MirPoint] = []
    # Slovenia returns exactly one series per query (one maturity), so
    # take the first/only series found.
    for _, sd in series.items():
        observations = sd.get("observations") or {}
        for slot_str, vals in observations.items():
            try:
                slot = int(slot_str)
                rate = vals[0]
            except (ValueError, IndexError, TypeError):
                continue
            if rate is None or not isinstance(rate, (int, float)):
                continue
            if slot >= len(time_values):
                continue
            period = time_values[slot].get("id", "")  # "YYYY-MM"
            if not period:
                continue
            out.append(
                MirPoint(
                    period=period,
                    rate_pct=float(rate),
                    maturity_code=code,
                    maturity_label=label,
                )
            )
        break  # single series per request
    out.sort(key=lambda p: p.period)
    return out

"""Slovenian real-estate endpoints — backing the /nepremicnine page.

Endpoints:
- /realestate/si/regions               : latest year per region + real YoY/5y
                                          computed from historical years
- /realestate/si/series                : annual EUR/m2 timeseries per region
- /realestate/si/mortgage              : ECB MIR housing-loan rate timeseries
- /realestate/si/ljubljana-districts   : GURS LAO breakdown inside Ljubljana

All values are sourced from GURS multi-year annual reports (2017+) or ECB MIR.
No synthesis — anything served here is verifiable against its source URL.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Query
from sqlmodel import Session, select

from ..data.ecb_mir import (
    SOURCE_LABEL as MIR_SOURCE_LABEL,
    SOURCE_URL as MIR_SOURCE_URL,
)
from ..data.realestate_si import REGIONS, SOURCE_LABEL, SOURCE_URL
from ..db import engine
from ..models import LjubljanaDistrict, MortgageRate, RealEstateStat

router = APIRouter(prefix="/realestate", tags=["realestate"])


def _yoy(curr: float, prev: Optional[float]) -> Optional[float]:
    if prev is None or prev <= 0:
        return None
    return (curr - prev) / prev * 100.0


@router.get("/si/regions")
def si_regions(property_type: str = Query("apartment")):
    """Latest GURS EUR/m2 per region + real YoY (vs previous year) and 5y
    (vs 5 years ago) computed from the multi-year history we store. Empty
    list if the worker has not yet populated the table."""
    if property_type not in ("apartment", "house"):
        property_type = "apartment"

    with Session(engine) as s:
        rows = list(
            s.exec(
                select(RealEstateStat).where(
                    RealEstateStat.property_type == property_type
                )
            ).all()
        )

    # Group by region, sort each region's rows ascending by year.
    by_region: dict[str, list[RealEstateStat]] = {}
    for r in rows:
        by_region.setdefault(r.region_code, []).append(r)
    for code in by_region:
        by_region[code].sort(key=lambda r: r.period)

    items: list[dict] = []
    latest_period: Optional[str] = None
    for code, label in REGIONS.items():
        series = by_region.get(code, [])
        if not series:
            continue
        latest = series[-1]
        latest_period = latest_period or latest.period

        # YoY = latest vs the row exactly one year earlier in the period
        # label. We can't trust [-2] because of the 2018 gap; we look it up.
        prev_year = str(int(latest.period) - 1)
        prev_row = next((r for r in series if r.period == prev_year), None)

        # 5y = latest vs 5 years before its period (e.g. 2025 vs 2020).
        five_y_ago = str(int(latest.period) - 5)
        five_y_row = next((r for r in series if r.period == five_y_ago), None)

        items.append(
            {
                "region_code": code,
                "region_label": label,
                "latest_period": latest.period,
                "median_eur_per_m2": latest.median_eur_per_m2,
                "sample": latest.deals_count,
                "source": latest.source,
                "yoy_pct": _yoy(latest.median_eur_per_m2,
                                prev_row.median_eur_per_m2 if prev_row else None),
                "five_y_pct": _yoy(latest.median_eur_per_m2,
                                   five_y_row.median_eur_per_m2 if five_y_row else None),
            }
        )

    national_mean = (
        sum(it["median_eur_per_m2"] for it in items) / len(items)
        if items
        else None
    )
    most_expensive = (
        max(items, key=lambda it: it["median_eur_per_m2"])
        if items
        else None
    )
    # National YoY = simple mean of per-region YoYs (only counts those that
    # had a prev_year row). Honest aggregate, not deal-weighted.
    yoy_vals = [it["yoy_pct"] for it in items if it["yoy_pct"] is not None]
    national_yoy = sum(yoy_vals) / len(yoy_vals) if yoy_vals else None

    # How many years of history we have, summarised so the UI can label the
    # chart axes correctly without re-deriving it.
    all_periods = sorted({r.period for r in rows})

    return {
        "property_type": property_type,
        "items": items,
        "national": {
            "mean_eur_per_m2": national_mean,
            "yoy_pct": national_yoy,
            "most_expensive_label": (
                most_expensive["region_label"] if most_expensive else None
            ),
            "most_expensive_eur_per_m2": (
                most_expensive["median_eur_per_m2"] if most_expensive else None
            ),
        },
        "anchor_period": latest_period,
        "history_years": all_periods,
        "source_url": SOURCE_URL,
        "source_label": SOURCE_LABEL,
        "as_of": datetime.utcnow().isoformat(),
    }


@router.get("/si/series")
def si_series(property_type: str = Query("apartment")):
    """Real annual EUR/m2 timeseries per region. One point per year that
    GURS published a parseable annual report for."""
    if property_type not in ("apartment", "house"):
        property_type = "apartment"

    with Session(engine) as s:
        rows = list(
            s.exec(
                select(RealEstateStat).where(
                    RealEstateStat.property_type == property_type
                )
            ).all()
        )

    by_region: dict[str, list[RealEstateStat]] = {}
    for r in rows:
        by_region.setdefault(r.region_code, []).append(r)
    for code in by_region:
        by_region[code].sort(key=lambda r: r.period)

    series_out: list[dict] = []
    for code, label in REGIONS.items():
        group = by_region.get(code)
        if not group:
            continue
        series_out.append(
            {
                "region_code": code,
                "region_label": label,
                "series": [
                    {
                        "period": r.period,
                        "median_eur_per_m2": r.median_eur_per_m2,
                        "sample": r.deals_count,
                        "source": r.source,
                    }
                    for r in group
                ],
            }
        )

    return {
        "property_type": property_type,
        "items": series_out,
        "source_url": SOURCE_URL,
        "source_label": SOURCE_LABEL,
        "as_of": datetime.utcnow().isoformat(),
    }


@router.get("/si/mortgage")
def si_mortgage():
    """SI housing-loan rates from ECB MIR — monthly timeseries for the two
    maturity bands we surface in the UI (total + over 10y fixed)."""
    with Session(engine) as s:
        rows = list(s.exec(select(MortgageRate)).all())

    by_maturity: dict[str, list[MortgageRate]] = {}
    for r in rows:
        by_maturity.setdefault(r.maturity, []).append(r)

    series: list[dict] = []
    latest_total: Optional[float] = None
    latest_fixed: Optional[float] = None
    for maturity, group in by_maturity.items():
        group.sort(key=lambda r: r.period)
        if not group:
            continue
        if maturity == "total":
            latest_total = group[-1].rate_pct
        elif maturity == "fixed_over_10y":
            latest_fixed = group[-1].rate_pct
        series.append(
            {
                "maturity": maturity,
                "label": (
                    "Vse ročnosti" if maturity == "total"
                    else "Fiksna nad 10 let"
                ),
                "series": [
                    {"period": r.period, "rate_pct": r.rate_pct}
                    for r in group
                ],
            }
        )

    return {
        "items": series,
        "latest_total_pct": latest_total,
        "latest_fixed_over_10y_pct": latest_fixed,
        "source_url": MIR_SOURCE_URL,
        "source_label": MIR_SOURCE_LABEL,
        "as_of": datetime.utcnow().isoformat(),
    }


@router.get("/si/ljubljana-districts")
def si_ljubljana_districts(property_type: str = Query("apartment")):
    """Ljubljana drill-down — GURS LAO breakdowns inside TAO LJUBLJANA.
    Apartments use EUR/m2 medians, houses use full transaction medians.
    Only the latest year is kept (LAO boundaries shift across reports)."""
    if property_type not in ("apartment", "house"):
        property_type = "apartment"

    with Session(engine) as s:
        rows = list(
            s.exec(
                select(LjubljanaDistrict).where(
                    LjubljanaDistrict.property_type == property_type
                )
            ).all()
        )

    rows.sort(key=lambda r: (r.median_eur_per_m2 or 0.0), reverse=True)

    items = [
        {
            "lao_name": r.lao_name,
            "period": r.period,
            "sample": r.sample,
            "median_eur_per_m2": r.median_eur_per_m2,
            "median_price_eur": r.median_price_eur,
            "area_m2": r.area_m2,
        }
        for r in rows
    ]
    return {
        "property_type": property_type,
        "items": items,
        "source_url": SOURCE_URL,
        "source_label": SOURCE_LABEL,
        "as_of": datetime.utcnow().isoformat(),
    }

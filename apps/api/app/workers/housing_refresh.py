"""Housing index refresh worker.

Pulls quarterly HPI for SI + EU + selected member states from Eurostat, plus
US Case-Shiller and 30y mortgage from FRED. Runs once per day at startup —
this data updates monthly/quarterly at best, no need to hammer.
"""

from __future__ import annotations

import asyncio
from datetime import datetime

from sqlmodel import Session, select

from ..config import settings
from ..data.housing import (
    EUROSTAT_REGIONS,
    FRED_BIS_SERIES,
    FRED_SERIES,
    fetch_eurostat,
    fetch_fred_series,
    fred_to_month_period,
    quarter_for_month,
)
from ..db import engine
from ..models import HousingIndex

REFRESH_SECONDS = 60 * 60 * 24  # daily


async def housing_refresh_loop() -> None:
    while True:
        try:
            await _tick()
        except Exception as e:
            print(f"[housing_refresh] error: {e}", flush=True)
        await asyncio.sleep(REFRESH_SECONDS)


async def _tick() -> None:
    print("[housing_refresh] tick start", flush=True)
    await _refresh_eurostat()
    await _refresh_fred()
    await _refresh_bis()
    print("[housing_refresh] tick done", flush=True)


async def _refresh_eurostat() -> None:
    """One call per region. Eurostat's free tier is plenty generous."""
    for geo, label in EUROSTAT_REGIONS.items():
        try:
            points = await fetch_eurostat(geo, label)
        except Exception as e:
            print(f"[housing_refresh] eurostat {geo} failed: {e}", flush=True)
            continue
        if not points:
            continue
        now = datetime.utcnow()
        with Session(engine) as s:
            # Wipe-and-rewrite per region — simpler than upsert with composite
            # key, and the series is small (~80 quarters max).
            existing = list(
                s.exec(
                    select(HousingIndex).where(
                        (HousingIndex.region == geo)
                        & (HousingIndex.source == "eurostat")
                    )
                ).all()
            )
            for row in existing:
                s.delete(row)
            for p in points:
                s.add(
                    HousingIndex(
                        region=p.region,
                        region_label=p.region_label,
                        period=p.period,
                        index_value=p.index_value,
                        source="eurostat",
                        updated_at=now,
                    )
                )
            s.commit()
        print(
            f"[housing_refresh] eurostat {geo}: {len(points)} points",
            flush=True,
        )


async def _refresh_fred() -> None:
    """US Case-Shiller (monthly) + 30y mortgage (weekly, averaged to month).
    Join mortgage rate onto the same row as the index value by YYYY-MM."""
    key = settings.fred_api_key
    if not key:
        print("[housing_refresh] FRED_API_KEY unset, skipping US", flush=True)
        return
    try:
        cs_raw = await fetch_fred_series(key, FRED_SERIES["us_case_shiller"])
        mort_raw = await fetch_fred_series(key, FRED_SERIES["us_mortgage30"])
    except Exception as e:
        print(f"[housing_refresh] FRED fetch failed: {e}", flush=True)
        return

    if not cs_raw:
        return

    # Average mortgage observations within each calendar month (FRED returns
    # weekly bars; one rate per month is what we plot against monthly index).
    monthly_mort: dict[str, list[float]] = {}
    for d, v in mort_raw:
        m = fred_to_month_period(d)
        monthly_mort.setdefault(m, []).append(v)
    avg_mort: dict[str, float] = {
        m: sum(vs) / len(vs) for m, vs in monthly_mort.items() if vs
    }

    now = datetime.utcnow()
    with Session(engine) as s:
        existing = list(
            s.exec(
                select(HousingIndex).where(
                    (HousingIndex.region == "US") & (HousingIndex.source == "fred")
                )
            ).all()
        )
        for row in existing:
            s.delete(row)
        for d, v in cs_raw:
            period = quarter_for_month(d)
            month = fred_to_month_period(d)
            s.add(
                HousingIndex(
                    region="US",
                    region_label="United States",
                    period=period,
                    index_value=v,
                    mortgage_rate_pct=avg_mort.get(month),
                    source="fred",
                    updated_at=now,
                )
            )
        s.commit()
    print(
        f"[housing_refresh] FRED US: {len(cs_raw)} points "
        f"({len(avg_mort)} mortgage months)",
        flush=True,
    )


async def _refresh_bis() -> None:
    """BIS residential property prices (via FRED) for the major non-EU/non-US
    economies — one quarterly series per region. Same wipe-and-rewrite per
    region as Eurostat. Needs the FRED key (BIS is mirrored on FRED)."""
    key = settings.fred_api_key
    if not key:
        print("[housing_refresh] FRED_API_KEY unset, skipping BIS", flush=True)
        return
    for region, (series_id, label) in FRED_BIS_SERIES.items():
        try:
            raw = await fetch_fred_series(key, series_id)
        except Exception as e:
            print(f"[housing_refresh] BIS {region} failed: {e}", flush=True)
            continue
        if not raw:
            continue
        now = datetime.utcnow()
        with Session(engine) as s:
            existing = list(
                s.exec(
                    select(HousingIndex).where(
                        (HousingIndex.region == region)
                        & (HousingIndex.source == "bis")
                    )
                ).all()
            )
            for row in existing:
                s.delete(row)
            for d, v in raw:
                s.add(
                    HousingIndex(
                        region=region,
                        region_label=label,
                        period=quarter_for_month(d),   # BIS dates are quarter-start
                        index_value=v,
                        source="bis",
                        updated_at=now,
                    )
                )
            s.commit()
        print(f"[housing_refresh] BIS {region}: {len(raw)} points", flush=True)

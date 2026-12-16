"""Slovenian real-estate refresh worker.

Daily: download every available GURS annual ETN report from HISTORY_START_YEAR
through current_year, parse them all, and rewrite the database with the full
multi-year history.

Each (region, property_type, year) is a row in RealEstateStat. This gives the
UI real per-region YoY / 5y / multi-year trends — no more synthetic
back-projection. Ljubljana LAO breakdown only keeps the latest year (the LAO
geography itself shifts year to year, and historical comparison at LAO level
is noisy).
"""

from __future__ import annotations

import asyncio
from datetime import datetime

from sqlmodel import Session, select

from ..data import gurs_etn
from ..data.realestate_si import REGIONS
from ..db import engine
from ..models import LjubljanaDistrict, RealEstateStat

REFRESH_SECONDS = 60 * 60 * 24  # daily — GURS publishes annually

# We try as far back as 2017; 2018 was never published as a standalone annual.
# fetch_history silently skips missing years, so the start_year is just a
# lower bound, not a hard requirement.
HISTORY_START_YEAR = 2017


async def realestate_refresh_loop() -> None:
    while True:
        try:
            await _tick()
        except Exception as e:
            print(f"[realestate_refresh] error: {e}", flush=True)
        await asyncio.sleep(REFRESH_SECONDS)


async def _tick() -> None:
    print("[realestate_refresh] tick start", flush=True)
    current_year = datetime.utcnow().year
    history = await gurs_etn.fetch_history(HISTORY_START_YEAR, current_year)

    if not history:
        print(
            "[realestate_refresh] no GURS data available across lookback — "
            "leaving DB untouched",
            flush=True,
        )
        return

    years = sorted(history.keys())
    latest_year = years[-1]
    now = datetime.utcnow()

    with Session(engine) as s:
        # Wipe-and-rewrite RealEstateStat with the full multi-year history.
        # Each year becomes one period= row per (region, property_type).
        for r in s.exec(select(RealEstateStat)).all():
            s.delete(r)
        written = 0
        for year in years:
            anchors, _ = history[year]
            period_label = str(year)
            source_label = f"gurs_etn_{year}"
            for region_code, kinds in anchors.items():
                if region_code not in REGIONS:
                    continue
                label = REGIONS[region_code]
                for kind, data in kinds.items():
                    s.add(
                        RealEstateStat(
                            region_code=region_code,
                            region_label=label,
                            period=period_label,
                            property_type=kind,
                            median_eur_per_m2=float(data["median_eur_per_m2"]),
                            deals_count=int(data.get("sample") or 0) or None,
                            median_price_eur=None,
                            source=source_label,
                            updated_at=now,
                        )
                    )
                    written += 1

        # Ljubljana LAOs — only the latest year. LAO boundaries shift between
        # reports and the historical comparison is noisy.
        latest_lao_rows = history[latest_year][1]
        for r in s.exec(select(LjubljanaDistrict)).all():
            s.delete(r)
        for lao in latest_lao_rows:
            per_m2 = (
                lao.median if lao.kind == "apartment"
                else round(lao.median / max(lao.area_m2, 1), 0)
            )
            s.add(
                LjubljanaDistrict(
                    period=str(latest_year),
                    lao_name=lao.lao,
                    property_type=lao.kind,
                    sample=lao.sample,
                    median_eur_per_m2=per_m2,
                    median_price_eur=lao.median if lao.kind == "house" else None,
                    area_m2=lao.area_m2,
                    updated_at=now,
                )
            )
        s.commit()

    print(
        f"[realestate_refresh] wrote {written} RealEstateStat rows across "
        f"{len(years)} years ({years[0]}–{latest_year}) + "
        f"{len(latest_lao_rows)} Ljubljana LAOs",
        flush=True,
    )

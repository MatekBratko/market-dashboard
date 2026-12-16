"""ECB MIR mortgage-rate refresh worker.

Pulls SI housing-loan interest rates from ECB Stats (data-api.ecb.europa.eu)
once per day. Two series: headline "total" rate and the "over 10 years
fixed" series that long-term mortgages track. Wipe-and-rewrite per
maturity — ECB sometimes revises older months when new data lands.
"""

from __future__ import annotations

import asyncio
from datetime import datetime

from sqlmodel import Session, select

from ..data.ecb_mir import fetch_si_housing_rates
from ..db import engine
from ..models import MortgageRate

REFRESH_SECONDS = 60 * 60 * 24  # daily


async def mortgage_refresh_loop() -> None:
    while True:
        try:
            await _tick()
        except Exception as e:
            print(f"[mortgage_refresh] error: {e}", flush=True)
        await asyncio.sleep(REFRESH_SECONDS)


async def _tick() -> None:
    points = await fetch_si_housing_rates(months=120)
    if not points:
        print("[mortgage_refresh] no data fetched — skipping write", flush=True)
        return
    now = datetime.utcnow()
    with Session(engine) as s:
        # Wipe rows for the maturities we just refetched so we never carry
        # a stale value when ECB revises history.
        maturities = {p.maturity_label for p in points}
        for r in s.exec(
            select(MortgageRate).where(MortgageRate.maturity.in_(maturities))
        ).all():
            s.delete(r)
        for p in points:
            s.add(
                MortgageRate(
                    period=p.period,
                    maturity=p.maturity_label,
                    rate_pct=p.rate_pct,
                    source="ecb_mir",
                    updated_at=now,
                )
            )
        s.commit()
    print(
        f"[mortgage_refresh] wrote {len(points)} rows across {len(maturities)} maturities",
        flush=True,
    )

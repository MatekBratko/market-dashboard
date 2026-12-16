"""Periodic refresh of the CommoditySnapshot table.

Reuses the yfinance pipeline from the stocks worker — daily 3mo batch for
prev_close + 1d/3d/1w/1m, 7d 60m batch for 1h/4h. Identical mechanics, just a
different table and a different (much smaller) universe seeded from
data/commodities_seed.py.
"""

from __future__ import annotations

import asyncio
import math
from datetime import datetime
from typing import Optional

import yfinance as yf
from sqlmodel import Session, select

from ..data.commodities_seed import COMMODITIES
from ..db import engine
from ..models import CommoditySnapshot

REFRESH_SECONDS = 60 * 60  # 1h, matches the stocks discover cadence
PRICE_BATCH = 50           # commodities universe is ~50 — fits one batch


def _seed() -> None:
    """Idempotent: inserts new entries, refreshes name/type/instrument/description
    from the seed list (so editing commodities_seed.py and restarting is enough
    to push updates)."""
    with Session(engine) as s:
        for c in COMMODITIES:
            row = s.get(CommoditySnapshot, c["symbol"])
            if row is None:
                row = CommoditySnapshot(symbol=c["symbol"])
            row.name = c["name"]
            row.type = c["type"]
            row.instrument = c["instrument"]
            row.description = c["description"]
            row.currency = c.get("currency", "USD")
            s.add(row)
        s.commit()


def _safe_pct(now: float, then: float) -> Optional[float]:
    if not math.isfinite(now) or not math.isfinite(then) or then == 0:
        return None
    return (now - then) / then * 100.0


def _refresh_daily() -> None:
    with Session(engine) as s:
        symbols = list(s.exec(select(CommoditySnapshot.symbol)).all())
    if not symbols:
        return
    now = datetime.utcnow()
    for i in range(0, len(symbols), PRICE_BATCH):
        chunk = symbols[i : i + PRICE_BATCH]
        try:
            data = yf.download(
                tickers=" ".join(chunk),
                period="3mo",
                interval="1d",
                group_by="ticker",
                progress=False,
                threads=True,
                auto_adjust=False,
            )
        except Exception as e:
            print(f"[commodities_refresh] daily batch failed: {e}", flush=True)
            continue
        with Session(engine) as s:
            for sym in chunk:
                try:
                    df = data[sym] if len(chunk) > 1 else data
                    closes = df["Close"].dropna()
                    if len(closes) < 2:
                        continue
                    last = float(closes.iloc[-1])
                    prev = float(closes.iloc[-2])
                    vol_series = df["Volume"].dropna() if "Volume" in df else None
                    volume = (
                        float(vol_series.iloc[-1])
                        if vol_series is not None and len(vol_series)
                        else 0.0
                    )
                except Exception:
                    continue
                row = s.get(CommoditySnapshot, sym)
                if row is None:
                    continue
                row.price = last
                row.prev_close = prev
                row.change_pct = _safe_pct(last, prev)
                row.change_3d = (
                    _safe_pct(last, float(closes.iloc[-4])) if len(closes) >= 4 else None
                )
                row.change_1w = (
                    _safe_pct(last, float(closes.iloc[-6])) if len(closes) >= 6 else None
                )
                row.change_1m = (
                    _safe_pct(last, float(closes.iloc[-23])) if len(closes) >= 23 else None
                )
                row.volume = volume
                row.price_updated_at = now
                s.add(row)
            s.commit()


def _refresh_intraday() -> None:
    """1h / 4h changes via 60m candles over the last 7 days."""
    with Session(engine) as s:
        symbols = list(s.exec(select(CommoditySnapshot.symbol)).all())
    if not symbols:
        return
    now = datetime.utcnow()
    for i in range(0, len(symbols), PRICE_BATCH):
        chunk = symbols[i : i + PRICE_BATCH]
        try:
            data = yf.download(
                tickers=" ".join(chunk),
                period="7d",
                interval="60m",
                group_by="ticker",
                progress=False,
                threads=True,
                auto_adjust=False,
            )
        except Exception as e:
            print(f"[commodities_refresh] intraday batch failed: {e}", flush=True)
            continue
        with Session(engine) as s:
            for sym in chunk:
                try:
                    df = data[sym] if len(chunk) > 1 else data
                    closes = df["Close"].dropna()
                    if len(closes) < 2:
                        continue
                    last = float(closes.iloc[-1])
                    one_h_ago = float(closes.iloc[-2])
                    four_h_ago = (
                        float(closes.iloc[-5]) if len(closes) >= 5 else None
                    )
                except Exception:
                    continue
                row = s.get(CommoditySnapshot, sym)
                if row is None:
                    continue
                row.change_1h = _safe_pct(last, one_h_ago)
                row.change_4h = (
                    _safe_pct(last, four_h_ago) if four_h_ago is not None else None
                )
                row.intraday_updated_at = now
                s.add(row)
            s.commit()


async def _tick():
    print("[commodities_refresh] tick start", flush=True)
    await asyncio.to_thread(_seed)
    await asyncio.to_thread(_refresh_daily)
    await asyncio.to_thread(_refresh_intraday)
    print("[commodities_refresh] tick done", flush=True)


async def commodities_refresh_loop():
    while True:
        try:
            await _tick()
        except Exception as e:
            print(f"[commodities_refresh] error: {e}", flush=True)
        await asyncio.sleep(REFRESH_SECONDS)

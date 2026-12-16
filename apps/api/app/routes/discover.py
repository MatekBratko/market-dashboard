import asyncio
from datetime import datetime

import yfinance as yf
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from ..data import discover
from ..db import engine
from ..models import StockSnapshot
from ..workers.discover_refresh import _FX_CACHE, _fx_to_usd

router = APIRouter(prefix="/discover", tags=["discover"])


class AddItem(BaseModel):
    symbol: str


@router.get("/meta")
def meta():
    try:
        return discover.get_meta()
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("")
def snapshot():
    try:
        return {"asset_type": "stock", **discover.get_snapshot()}
    except Exception as e:
        raise HTTPException(500, str(e))


@router.get("/fx")
def fx_rates():
    """FX rates needed for the USD/EUR display toggle in the UI.
    `rates[XXX]` = USD per 1 unit of XXX. Empty until the worker primes
    the cache (~30s after startup)."""
    return {"base": "USD", "rates": {**_FX_CACHE, "USD": 1.0}}


@router.get("/earnings")
def earnings_map():
    """Map of {symbol: ISO date} for stocks with a known upcoming earnings
    report. Used by the watchlist badge to flag holdings reporting soon."""
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    with Session(engine) as s:
        rows = s.exec(
            select(StockSnapshot.symbol, StockSnapshot.next_earnings_date).where(
                StockSnapshot.next_earnings_date != None  # noqa: E711
            )
        ).all()
    return {sym: dt.isoformat() for sym, dt in rows if dt and dt >= today}


def _hydrate_sync(symbol: str) -> None:
    """Fetch daily prices + info for a single newly-added ticker so it shows up
    in the snapshot immediately (without waiting for the next worker tick)."""
    sym = symbol.upper()
    try:
        hist = yf.Ticker(sym).history(period="3mo", interval="1d")
    except Exception as e:
        print(f"[discover.add] {sym} history failed: {e}", flush=True)
        return
    try:
        info = yf.Ticker(sym).info or {}
    except Exception:
        info = {}
    if hist is None or hist.empty:
        return
    closes = hist["Close"].dropna()
    if len(closes) < 2:
        return
    last = float(closes.iloc[-1])
    prev = float(closes.iloc[-2])
    pct = lambda then: ((last - then) / then * 100.0) if then else None
    vol_series = hist["Volume"].dropna() if "Volume" in hist else None
    volume = float(vol_series.iloc[-1]) if vol_series is not None and len(vol_series) else 0.0
    now = datetime.utcnow()
    with Session(engine) as s:
        row = s.get(StockSnapshot, sym)
        if row is None:
            row = StockSnapshot(symbol=sym, index_source="manual")
        row.name = info.get("shortName") or info.get("longName") or row.name
        row.sector = info.get("sector") or row.sector
        row.industry = info.get("industry") or row.industry
        row.country = info.get("country") or row.country
        row.currency = info.get("currency") or row.currency
        mc = info.get("marketCap")
        if isinstance(mc, (int, float)) and mc > 0:
            fc = info.get("financialCurrency") or info.get("currency") or ""
            row.market_cap = float(mc) * _fx_to_usd(fc)
        row.price = last
        row.prev_close = prev
        row.change_pct = pct(prev)
        row.change_3d = pct(float(closes.iloc[-4])) if len(closes) >= 4 else None
        row.change_1w = pct(float(closes.iloc[-6])) if len(closes) >= 6 else None
        row.change_1m = pct(float(closes.iloc[-23])) if len(closes) >= 23 else None
        row.volume = volume
        row.price_updated_at = now
        row.info_updated_at = now
        s.add(row)
        s.commit()


@router.post("/items")
async def add_item(body: AddItem):
    sym = body.symbol.strip().upper()
    if not sym:
        raise HTTPException(400, "symbol required")
    try:
        # Create row immediately (so concurrent reads see it), then hydrate
        # data in a worker thread to avoid blocking the event loop.
        discover.upsert_manual(sym)
        await asyncio.to_thread(_hydrate_sync, sym)
        return {"ok": True, "symbol": sym}
    except Exception as e:
        raise HTTPException(500, str(e))


@router.delete("/items/{symbol}")
def delete_item(symbol: str):
    sym = symbol.strip().upper()
    if not sym:
        raise HTTPException(400, "symbol required")
    with Session(engine) as s:
        row = s.get(StockSnapshot, sym)
        if not row:
            raise HTTPException(404, "not found")
        s.delete(row)
        s.commit()
    return {"ok": True}

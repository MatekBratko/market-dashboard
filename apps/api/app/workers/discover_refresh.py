"""Periodic refresh of the StockSnapshot table.

Strategy:
- One refresh cycle per `REFRESH_SECONDS` (default 1h).
- Per cycle:
    1) Ensure universe is seeded (first run only) from multiple Wikipedia indices.
    2) Refresh daily prices for the whole universe (1d candles, 3mo lookback).
       That gives us prev_close + 3d / 1w / 1m percent change.
    3) Refresh intraday prices (60m candles, 7d lookback).
       That gives us 1h + 4h percent change.
    4) Refresh per-ticker `Ticker.info` for the N stalest tickers (sector,
       market cap, country). Capped per cycle because `.info` is slow.
"""

from __future__ import annotations

import asyncio
import math
from datetime import datetime, timedelta
from typing import Optional

import yfinance as yf
from sqlmodel import Session, select

from ..data.indices import fetch_all as fetch_all_indices
from ..db import engine
from ..models import StockSnapshot

REFRESH_SECONDS = 60 * 60      # 1 hour
INFO_PER_CYCLE = 75            # max per-ticker info calls per refresh
INFO_TTL_DAYS = 14
EARNINGS_PER_CYCLE = 100       # max per-ticker calendar calls per refresh
EARNINGS_TTL_DAYS = 2          # re-check estimated dates every 2 days
PRICE_BATCH = 100
INTRADAY_BATCH = 80
FX_TTL_HOURS = 12

# Currencies we ever store on stock rows. Yahoo FX symbol is e.g. JPYUSD=X
# meaning "1 JPY in USD" -- multiply local-currency marketCap by this to get USD.
_FX_CURRENCIES = [
    "JPY", "INR", "GBP", "EUR", "CAD", "AUD", "HKD", "CNY", "KRW", "TWD",
    "SGD", "CHF", "SEK", "NOK", "DKK", "BRL", "MXN", "ZAR", "ILS", "PLN",
    "TRY", "THB", "IDR", "MYR", "PHP", "NZD",
]
_FX_CACHE: dict[str, float] = {}
_FX_FETCHED_AT: Optional[datetime] = None


def _refresh_fx_cache() -> None:
    """Batch-pull all FX rates we need for marketcap normalization."""
    global _FX_FETCHED_AT
    pairs = [f"{c}USD=X" for c in _FX_CURRENCIES]
    try:
        data = yf.download(
            tickers=" ".join(pairs),
            period="5d",
            interval="1d",
            group_by="ticker",
            progress=False,
            threads=True,
        )
    except Exception as e:
        print(f"[discover_refresh] FX batch failed: {e}", flush=True)
        return
    updated = 0
    for cur in _FX_CURRENCIES:
        pair = f"{cur}USD=X"
        try:
            df = data[pair] if len(pairs) > 1 else data
            closes = df["Close"].dropna()
            if len(closes) > 0:
                rate = float(closes.iloc[-1])
                if rate > 0:
                    _FX_CACHE[cur] = rate
                    updated += 1
        except Exception:
            continue
    _FX_FETCHED_AT = datetime.utcnow()
    print(f"[discover_refresh] FX cache refreshed: {updated} pairs", flush=True)


def _fx_to_usd(currency: str) -> float:
    """USD per 1 unit of `currency`. Identity for USD/unknown. Lazy-refreshes
    the cache on TTL expiry."""
    cur = (currency or "").upper()
    if not cur or cur == "USD":
        return 1.0
    now = datetime.utcnow()
    if _FX_FETCHED_AT is None or now - _FX_FETCHED_AT > timedelta(hours=FX_TTL_HOURS):
        _refresh_fx_cache()
    return _FX_CACHE.get(cur, 1.0)


async def discover_refresh_loop():
    while True:
        try:
            await _tick()
        except Exception as e:
            print(f"[discover_refresh] error: {e}", flush=True)
        await asyncio.sleep(REFRESH_SECONDS)


async def _tick():
    print("[discover_refresh] tick start", flush=True)
    # FX cache must be warm before marketcap normalization in info chunk.
    await asyncio.to_thread(_refresh_fx_cache)
    await asyncio.to_thread(_ensure_universe_seeded)
    await asyncio.to_thread(_refresh_daily)
    await asyncio.to_thread(_refresh_intraday)
    await asyncio.to_thread(_refresh_info_chunk)
    await asyncio.to_thread(_refresh_earnings_chunk)
    print("[discover_refresh] tick done", flush=True)


def _merge_sources(existing: str, new: str) -> str:
    """Comma-separated set merge for the index_source column. A stock can
    belong to multiple indices (e.g. AAPL is in S&P 500 AND VWCE Top 100)."""
    cur = {s.strip() for s in (existing or "").split(",") if s.strip()}
    if new:
        cur.add(new)
    return ", ".join(sorted(cur))


def _ensure_universe_seeded() -> None:
    """Incremental seed: adds new tickers from configured indices, and for
    existing tickers appends additional index memberships to index_source.
    Safe to run every cycle."""
    rows = fetch_all_indices()
    if not rows:
        print("[discover_refresh] no constituents to seed", flush=True)
        return
    added = 0
    updated = 0
    with Session(engine) as s:
        for r in rows:
            row = s.get(StockSnapshot, r["symbol"])
            new_src = r.get("index_source", "")
            if row is None:
                s.add(
                    StockSnapshot(
                        symbol=r["symbol"],
                        name=r.get("name", ""),
                        sector=r.get("sector", ""),
                        country=r.get("country", ""),
                        currency=r.get("currency", ""),
                        index_source=new_src,
                    )
                )
                added += 1
            elif new_src and new_src not in (row.index_source or "").split(", "):
                row.index_source = _merge_sources(row.index_source or "", new_src)
                s.add(row)
                updated += 1
        s.commit()
    print(
        f"[discover_refresh] seeded {added} new tickers, "
        f"updated {updated} multi-index memberships",
        flush=True,
    )


def _safe_pct(now: float, then: float) -> Optional[float]:
    if not math.isfinite(now) or not math.isfinite(then) or then == 0:
        return None
    return (now - then) / then * 100.0


def _refresh_daily() -> None:
    with Session(engine) as s:
        symbols = list(s.exec(select(StockSnapshot.symbol)).all())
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
            print(f"[discover_refresh] daily batch failed: {e}", flush=True)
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

                row = s.get(StockSnapshot, sym)
                if row is None:
                    continue
                row.price = last
                row.prev_close = prev
                row.change_pct = _safe_pct(last, prev)
                # 3d / 1w / 1m: index from the end. closes is the trailing dailies.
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
    """1h / 4h change %, using 60m candles over the last 7 days."""
    with Session(engine) as s:
        symbols = list(s.exec(select(StockSnapshot.symbol)).all())
    if not symbols:
        return
    now = datetime.utcnow()
    for i in range(0, len(symbols), INTRADAY_BATCH):
        chunk = symbols[i : i + INTRADAY_BATCH]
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
            print(f"[discover_refresh] intraday batch failed: {e}", flush=True)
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
                row = s.get(StockSnapshot, sym)
                if row is None:
                    continue
                row.change_1h = _safe_pct(last, one_h_ago)
                row.change_4h = (
                    _safe_pct(last, four_h_ago) if four_h_ago is not None else None
                )
                row.intraday_updated_at = now
                s.add(row)
            s.commit()


def _refresh_info_chunk() -> None:
    cutoff = datetime.utcnow() - timedelta(days=INFO_TTL_DAYS)
    with Session(engine) as s:
        rows = s.exec(
            select(StockSnapshot)
            .where(
                (StockSnapshot.info_updated_at == None)  # noqa: E711
                | (StockSnapshot.info_updated_at < cutoff)
            )
            # Newly-seeded tickers (NULL info_updated_at) jump the queue —
            # otherwise they sit at the back of insertion-order forever and
            # never get a market_cap. After NULLs, oldest-refreshed first.
            .order_by(StockSnapshot.info_updated_at.is_(None).desc(), StockSnapshot.info_updated_at.asc())
            .limit(INFO_PER_CYCLE)
        ).all()
        if not rows:
            return
        for r in rows:
            try:
                info = yf.Ticker(r.symbol).info or {}
            except Exception as e:
                print(f"[discover_refresh] info {r.symbol} failed: {e}", flush=True)
                continue
            r.name = info.get("shortName") or info.get("longName") or r.name
            r.sector = info.get("sector") or r.sector
            r.industry = info.get("industry") or r.industry
            r.country = info.get("country") or r.country
            r.currency = info.get("currency") or r.currency
            mc = info.get("marketCap")
            if isinstance(mc, (int, float)) and mc > 0:
                # marketCap is in `financialCurrency` (e.g. JPY for Toyota).
                # Normalize to USD so cross-country comparisons are honest.
                fc = info.get("financialCurrency") or info.get("currency") or ""
                rate = _fx_to_usd(fc)
                r.market_cap = float(mc) * rate
            r.info_updated_at = datetime.utcnow()
            s.add(r)
        s.commit()
    print(f"[discover_refresh] refreshed info for {len(rows)} tickers", flush=True)


def _extract_next_earnings(ticker: "yf.Ticker") -> Optional[datetime]:
    """Pull the soonest upcoming earnings date from yfinance.

    Tries `.calendar` first (cheap, returns next window), falls back to
    `.earnings_dates` (broader, includes estimated rows). Returns the
    earliest date >= today; None if nothing usable was found.
    """
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    candidates: list[datetime] = []
    try:
        cal = ticker.calendar
        if isinstance(cal, dict):
            raw = cal.get("Earnings Date")
            if isinstance(raw, list):
                for d in raw:
                    try:
                        dt = d.to_pydatetime() if hasattr(d, "to_pydatetime") else d
                        if isinstance(dt, datetime) and dt >= today:
                            candidates.append(dt.replace(tzinfo=None))
                    except Exception:
                        continue
    except Exception:
        pass
    if not candidates:
        try:
            df = ticker.earnings_dates
            if df is not None and not df.empty:
                for idx in df.index:
                    try:
                        dt = idx.to_pydatetime() if hasattr(idx, "to_pydatetime") else idx
                        if isinstance(dt, datetime):
                            dt = dt.replace(tzinfo=None)
                            if dt >= today:
                                candidates.append(dt)
                    except Exception:
                        continue
        except Exception:
            pass
    return min(candidates) if candidates else None


def _refresh_earnings_chunk() -> None:
    """Refresh next-earnings dates for the N stalest tickers. Capped per
    cycle because each call is a separate HTTP round-trip to Yahoo."""
    cutoff = datetime.utcnow() - timedelta(days=EARNINGS_TTL_DAYS)
    with Session(engine) as s:
        rows = s.exec(
            select(StockSnapshot)
            .where(
                (StockSnapshot.earnings_updated_at == None)  # noqa: E711
                | (StockSnapshot.earnings_updated_at < cutoff)
            )
            .order_by(
                StockSnapshot.earnings_updated_at.is_(None).desc(),
                StockSnapshot.earnings_updated_at.asc(),
            )
            .limit(EARNINGS_PER_CYCLE)
        ).all()
        if not rows:
            return
        for r in rows:
            try:
                t = yf.Ticker(r.symbol)
                r.next_earnings_date = _extract_next_earnings(t)
            except Exception as e:
                print(
                    f"[discover_refresh] earnings {r.symbol} failed: {e}",
                    flush=True,
                )
                r.next_earnings_date = None
            r.earnings_updated_at = datetime.utcnow()
            s.add(r)
        s.commit()
    print(
        f"[discover_refresh] refreshed earnings for {len(rows)} tickers",
        flush=True,
    )

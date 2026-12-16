"""Read-side helpers for the StockSnapshot table."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Session, select

from ..db import engine
from ..models import StockSnapshot
from .countries import CONTINENT_ORDER, canonical, continent_for


def _cap_bucket(market_cap: Optional[float]) -> str:
    if market_cap is None or market_cap <= 0:
        return "unknown"
    if market_cap >= 200_000_000_000:
        return "mega"
    if market_cap >= 10_000_000_000:
        return "large"
    if market_cap >= 2_000_000_000:
        return "mid"
    return "small"


def _row_to_dict(r: StockSnapshot) -> dict:
    country = canonical(r.country or "")
    return {
        "symbol": r.symbol,
        "name": r.name,
        "sector": r.sector or "Unknown",
        "industry": r.industry or "",
        "country": country,
        "continent": continent_for(country) if country else "",
        "currency": r.currency or "",
        "index_source": r.index_source or "",
        "market_cap": r.market_cap,
        "cap_bucket": _cap_bucket(r.market_cap),
        "price": r.price,
        "prev_close": r.prev_close,
        "change_pct": r.change_pct,
        "change_1h": r.change_1h,
        "change_4h": r.change_4h,
        "change_3d": r.change_3d,
        "change_1w": r.change_1w,
        "change_1m": r.change_1m,
        "volume": r.volume,
        "next_earnings_date": r.next_earnings_date.isoformat() if r.next_earnings_date else None,
        "price_updated_at": r.price_updated_at.isoformat() if r.price_updated_at else None,
        "info_updated_at": r.info_updated_at.isoformat() if r.info_updated_at else None,
        "intraday_updated_at": r.intraday_updated_at.isoformat() if r.intraday_updated_at else None,
    }


def get_snapshot() -> dict:
    with Session(engine) as s:
        rows = s.exec(
            select(StockSnapshot).where(StockSnapshot.price != None)  # noqa: E711
        ).all()
    items = [_row_to_dict(r) for r in rows]
    last_update: Optional[datetime] = max(
        (r.price_updated_at for r in rows if r.price_updated_at is not None),
        default=None,
    )
    return {
        "items": items,
        "last_update": last_update.isoformat() if last_update else None,
        "count": len(items),
    }


def get_meta() -> dict:
    with Session(engine) as s:
        rows = s.exec(select(StockSnapshot)).all()
    sectors = sorted({r.sector for r in rows if r.sector})
    # index_source can be comma-separated (a stock may belong to S&P 500 AND
    # VWCE Top 100, for example). Split before deduping.
    index_set: set[str] = set()
    for r in rows:
        if r.index_source:
            for part in r.index_source.split(","):
                p = part.strip()
                if p:
                    index_set.add(p)
    indices = sorted(index_set)
    # Normalize raw country values to a single canonical English name, then
    # group by continent for a tidy dropdown.
    normalized: set[str] = set()
    for r in rows:
        c = canonical(r.country or "")
        if c:
            normalized.add(c)
    by_continent: dict[str, list[str]] = {}
    for c in normalized:
        by_continent.setdefault(continent_for(c), []).append(c)
    countries_grouped = [
        {"continent": cont, "countries": sorted(by_continent[cont])}
        for cont in CONTINENT_ORDER
        if cont in by_continent
    ]
    return {
        "sectors": sectors,
        "countries": sorted(normalized),
        "countries_grouped": countries_grouped,
        "indices": indices,
        "cap_buckets": ["mega", "large", "mid", "small", "unknown"],
    }


def upsert_manual(symbol: str) -> StockSnapshot:
    """Insert a placeholder row for a ticker added manually via search.

    Returns the row (created or existing). The next worker tick will populate
    price + info; until then the row exists in the DB so `get_snapshot()`
    won't drop it once it gets its first price.
    """
    sym = symbol.strip().upper()
    if not sym:
        raise ValueError("empty symbol")
    with Session(engine) as s:
        existing = s.get(StockSnapshot, sym)
        if existing:
            return existing
        row = StockSnapshot(symbol=sym, name="", sector="", index_source="manual")
        s.add(row)
        s.commit()
        s.refresh(row)
        return row

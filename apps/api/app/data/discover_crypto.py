"""Read-side helpers for the CryptoSnapshot table. Mirrors data/discover.py."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Session, select

from ..db import engine
from ..models import CryptoSnapshot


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


def _row_to_dict(r: CryptoSnapshot) -> dict:
    return {
        "coingecko_id": r.coingecko_id,
        "symbol": r.symbol,
        "name": r.name,
        "image_url": r.image_url,
        "categories": [c.strip() for c in (r.categories or "").split(",") if c.strip()],
        "market_cap": r.market_cap,
        "market_cap_rank": r.market_cap_rank,
        "cap_bucket": _cap_bucket(r.market_cap),
        "price": r.price,
        "change_1h": r.change_1h,
        "change_pct": r.change_pct,    # 24h
        "change_1w": r.change_1w,
        "change_1m": r.change_1m,
        "change_1y": r.change_1y,
        "volume": r.volume,
        "circulating_supply": r.circulating_supply,
        "price_updated_at": r.price_updated_at.isoformat() if r.price_updated_at else None,
        "categories_updated_at": r.categories_updated_at.isoformat() if r.categories_updated_at else None,
    }


def get_snapshot() -> dict:
    with Session(engine) as s:
        rows = s.exec(
            select(CryptoSnapshot).where(CryptoSnapshot.price != None)  # noqa: E711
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
        rows = s.exec(select(CryptoSnapshot)).all()
    cat_set: set[str] = set()
    for r in rows:
        if r.categories:
            for c in r.categories.split(","):
                cc = c.strip()
                if cc:
                    cat_set.add(cc)
    return {
        "categories": sorted(cat_set),
        "cap_buckets": ["mega", "large", "mid", "small", "unknown"],
    }

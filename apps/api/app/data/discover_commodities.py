"""Read-side helpers for the CommoditySnapshot table."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Session, select

from ..db import engine
from ..models import CommoditySnapshot


TYPE_ORDER = ["Metals", "Energy", "Grains", "Softs", "Livestock", "Dairy", "Diversified"]
INSTRUMENT_ORDER = ["Futures", "ETF", "Mining"]


def _row_to_dict(r: CommoditySnapshot) -> dict:
    return {
        "symbol": r.symbol,
        "name": r.name,
        "type": r.type,
        "instrument": r.instrument,
        "description": r.description,
        "currency": r.currency or "USD",
        "price": r.price,
        "prev_close": r.prev_close,
        "change_pct": r.change_pct,
        "change_1h": r.change_1h,
        "change_4h": r.change_4h,
        "change_3d": r.change_3d,
        "change_1w": r.change_1w,
        "change_1m": r.change_1m,
        "volume": r.volume,
        "price_updated_at": r.price_updated_at.isoformat() if r.price_updated_at else None,
        "intraday_updated_at": r.intraday_updated_at.isoformat() if r.intraday_updated_at else None,
    }


def get_snapshot() -> dict:
    with Session(engine) as s:
        rows = s.exec(
            select(CommoditySnapshot).where(CommoditySnapshot.price != None)  # noqa: E711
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
        rows = s.exec(select(CommoditySnapshot)).all()
    types_present = {r.type for r in rows if r.type}
    instruments_present = {r.instrument for r in rows if r.instrument}
    # Preserve a curated order rather than sorting alphabetically.
    types = [t for t in TYPE_ORDER if t in types_present] + sorted(
        types_present - set(TYPE_ORDER)
    )
    instruments = [i for i in INSTRUMENT_ORDER if i in instruments_present] + sorted(
        instruments_present - set(INSTRUMENT_ORDER)
    )
    return {
        "types": types,
        "instruments": instruments,
    }

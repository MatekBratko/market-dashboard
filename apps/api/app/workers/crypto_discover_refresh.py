"""Periodic refresh of the CryptoSnapshot table.

Two ticks share one loop:

- Every PRICE_REFRESH_SECONDS (1h): pull top 1000 coins via CoinGecko's
  /coins/markets endpoint (4 paginated calls). Upserts price, market_cap,
  percent-change buckets, volume.

- Every CATEGORIES_REFRESH_SECONDS (24h): reverse-lookup categories — fetch
  member lists for the top ~50 categories and rebuild each coin's
  `categories` CSV. This is the only way to get coin→categories without a
  per-coin /coins/{id} call.
"""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Optional

from sqlmodel import Session, select

from ..data import coingecko
from ..db import engine
from ..models import CryptoSnapshot

PRICE_REFRESH_SECONDS = 60 * 60          # 1h
CATEGORIES_REFRESH_SECONDS = 24 * 60 * 60  # 24h


def _f(v) -> Optional[float]:
    if v is None:
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _upsert_markets(rows: list[dict]) -> int:
    now = datetime.utcnow()
    n = 0
    with Session(engine) as s:
        for r in rows:
            cid = r.get("id")
            if not cid:
                continue
            row = s.get(CryptoSnapshot, cid)
            if row is None:
                row = CryptoSnapshot(coingecko_id=cid)
            row.symbol = (r.get("symbol") or "").upper() or row.symbol
            row.name = r.get("name") or row.name
            row.image_url = r.get("image") or row.image_url
            row.market_cap = _f(r.get("market_cap"))
            mcr = r.get("market_cap_rank")
            row.market_cap_rank = int(mcr) if isinstance(mcr, (int, float)) else None
            row.price = _f(r.get("current_price"))
            row.change_1h = _f(r.get("price_change_percentage_1h_in_currency"))
            row.change_pct = _f(r.get("price_change_percentage_24h_in_currency"))
            row.change_1w = _f(r.get("price_change_percentage_7d_in_currency"))
            row.change_1m = _f(r.get("price_change_percentage_30d_in_currency"))
            row.change_1y = _f(r.get("price_change_percentage_1y_in_currency"))
            row.volume = _f(r.get("total_volume"))
            row.circulating_supply = _f(r.get("circulating_supply"))
            row.price_updated_at = now
            s.add(row)
            n += 1
        s.commit()
    return n


def _apply_categories(inverse: dict[str, list[str]]) -> int:
    """For every coin already in the snapshot, set categories CSV from the
    inverse map. Coins not present in any of the top categories get an
    empty string (they keep showing up, just without a category tag)."""
    now = datetime.utcnow()
    n = 0
    with Session(engine) as s:
        rows = s.exec(select(CryptoSnapshot)).all()
        for row in rows:
            cats = inverse.get(row.coingecko_id, [])
            row.categories = ", ".join(sorted(set(cats)))
            row.categories_updated_at = now
            s.add(row)
            n += 1
        s.commit()
    return n


async def _price_tick() -> None:
    try:
        rows = await coingecko.fetch_top_coins()
    except Exception as e:
        print(f"[crypto_discover] price tick: fetch failed: {e}", flush=True)
        return
    n = await asyncio.to_thread(_upsert_markets, rows)
    print(f"[crypto_discover] price tick: upserted {n} coins", flush=True)


async def _categories_tick() -> None:
    try:
        inverse = await coingecko.fetch_categories_map()
    except Exception as e:
        print(f"[crypto_discover] categories tick: fetch failed: {e}", flush=True)
        return
    n = await asyncio.to_thread(_apply_categories, inverse)
    print(
        f"[crypto_discover] categories tick: applied to {n} coins "
        f"({len(inverse)} coins matched at least one category)",
        flush=True,
    )


async def crypto_discover_refresh_loop():
    # Run both ticks immediately on startup so the table is hydrated on
    # first boot, then settle into their respective cadences.
    await _price_tick()
    await _categories_tick()

    next_price = asyncio.get_event_loop().time() + PRICE_REFRESH_SECONDS
    next_categories = asyncio.get_event_loop().time() + CATEGORIES_REFRESH_SECONDS

    while True:
        now = asyncio.get_event_loop().time()
        sleep_for = max(1.0, min(next_price, next_categories) - now)
        await asyncio.sleep(sleep_for)
        now = asyncio.get_event_loop().time()
        if now >= next_price:
            try:
                await _price_tick()
            except Exception as e:
                print(f"[crypto_discover] price tick error: {e}", flush=True)
            next_price = now + PRICE_REFRESH_SECONDS
        if now >= next_categories:
            try:
                await _categories_tick()
            except Exception as e:
                print(f"[crypto_discover] categories tick error: {e}", flush=True)
            next_categories = now + CATEGORIES_REFRESH_SECONDS

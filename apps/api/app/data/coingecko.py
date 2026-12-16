"""CoinGecko Public API client.

We use the free tier without an API key. Rate limit is roughly 5-15 req/min;
we stay well under that (worst case ~50 calls per daily tick, spread over
seconds).
"""

from __future__ import annotations

import asyncio
from typing import Optional

import httpx

BASE = "https://api.coingecko.com/api/v3"
USER_AGENT = "market-dashboard/1.0"
TIMEOUT = httpx.Timeout(20.0, connect=10.0)

# Number of pages of /coins/markets we hydrate per hourly tick. CG max per_page
# is 250, so 4 pages = top 1000.
MARKETS_PAGES = 4
MARKETS_PER_PAGE = 250

# How many of the top categories we fetch member lists for in the daily
# tick. CG has ~200 categories total; the top 50 by market cap cover the
# vast majority of top-1000 coins.
TOP_CATEGORIES = 50

# vs_currency for /coins/markets.
VS_CURRENCY = "usd"


def _headers() -> dict:
    return {"accept": "application/json", "user-agent": USER_AGENT}


async def _get(client: httpx.AsyncClient, path: str, params: Optional[dict] = None) -> list | dict:
    # 429 backoff. CG sometimes serves a Retry-After header; respect it.
    delay = 2.0
    for attempt in range(5):
        r = await client.get(f"{BASE}{path}", params=params, headers=_headers())
        if r.status_code == 429:
            retry_after = float(r.headers.get("retry-after", delay))
            await asyncio.sleep(retry_after)
            delay = min(delay * 2, 30.0)
            continue
        r.raise_for_status()
        return r.json()
    raise RuntimeError(f"CoinGecko {path}: rate-limit retries exhausted")


async def fetch_markets_page(client: httpx.AsyncClient, page: int) -> list[dict]:
    """One page of /coins/markets, with all percent-change windows we use."""
    data = await _get(
        client,
        "/coins/markets",
        params={
            "vs_currency": VS_CURRENCY,
            "order": "market_cap_desc",
            "per_page": MARKETS_PER_PAGE,
            "page": page,
            "sparkline": "false",
            "price_change_percentage": "1h,24h,7d,30d,1y",
        },
    )
    assert isinstance(data, list)
    return data


async def fetch_top_coins() -> list[dict]:
    """Return top MARKETS_PAGES * MARKETS_PER_PAGE coins (default 1000)."""
    out: list[dict] = []
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        for page in range(1, MARKETS_PAGES + 1):
            chunk = await fetch_markets_page(client, page)
            out.extend(chunk)
            # tiny breath between calls to be polite to free tier.
            await asyncio.sleep(1.5)
    return out


async def fetch_categories_ranked(client: httpx.AsyncClient, top_n: int = TOP_CATEGORIES) -> list[dict]:
    """List of categories ranked by market cap, top_n returned."""
    data = await _get(client, "/coins/categories", params={"order": "market_cap_desc"})
    assert isinstance(data, list)
    return data[:top_n]


async def fetch_category_members(client: httpx.AsyncClient, category_id: str) -> list[str]:
    """Return the coingecko_id list of coins in a given category (top 250)."""
    data = await _get(
        client,
        "/coins/markets",
        params={
            "vs_currency": VS_CURRENCY,
            "category": category_id,
            "order": "market_cap_desc",
            "per_page": 250,
            "page": 1,
            "sparkline": "false",
        },
    )
    assert isinstance(data, list)
    return [c["id"] for c in data if isinstance(c, dict) and c.get("id")]


async def fetch_categories_map() -> dict[str, list[str]]:
    """Build {coingecko_id: [category_name, ...]} by reverse lookup over the
    top categories. Names are the human-readable labels (e.g. "DeFi"),
    not the slugs."""
    inverse: dict[str, list[str]] = {}
    async with httpx.AsyncClient(timeout=TIMEOUT) as client:
        cats = await fetch_categories_ranked(client)
        await asyncio.sleep(1.0)
        for cat in cats:
            cat_id = cat.get("id")
            cat_name = cat.get("name") or cat_id
            if not cat_id:
                continue
            try:
                members = await fetch_category_members(client, cat_id)
            except Exception as e:
                print(f"[coingecko] category {cat_id} failed: {e}", flush=True)
                continue
            for coin_id in members:
                inverse.setdefault(coin_id, []).append(cat_name)
            await asyncio.sleep(1.5)
    return inverse

"""Fundamentals endpoint — P/E, P/B, yield, growth, margin, etc.

Backs the per-chart-pane fundamentals sidebar. Data is yfinance's `Ticker.info`
which is slow (1-2s per symbol) and frequently rate-limited, so we cache for
24h per symbol. Crypto symbols are explicitly rejected (no fundamentals for
spot coins).
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Optional

import yfinance as yf
from fastapi import APIRouter, HTTPException, Query

router = APIRouter(prefix="/fundamentals", tags=["fundamentals"])

_CACHE: dict[str, tuple[datetime, dict]] = {}
_TTL = timedelta(hours=24)


def _num(v) -> Optional[float]:
    """Best-effort float coercion; rejects NaN / inf / non-numeric strings."""
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float("inf"), float("-inf")):
        return None
    return f


def _norm_yield(v) -> Optional[float]:
    """yfinance flips between 0.005 (=0.5%) and 0.5 (=0.5%) depending on version.
    Heuristic: values <1 are fractions, otherwise already percent."""
    f = _num(v)
    if f is None:
        return None
    return f * 100.0 if abs(f) < 1.0 else f


def _build_payload(info: dict) -> dict:
    return {
        "name": info.get("shortName") or info.get("longName") or "",
        "sector": info.get("sector") or "",
        "industry": info.get("industry") or "",
        "country": info.get("country") or "",
        "currency": info.get("currency") or "",
        "market_cap": _num(info.get("marketCap")),
        "enterprise_value": _num(info.get("enterpriseValue")),
        "pe_trailing": _num(info.get("trailingPE")),
        "pe_forward": _num(info.get("forwardPE")),
        "peg": _num(info.get("pegRatio")),
        "pb": _num(info.get("priceToBook")),
        "ps": _num(info.get("priceToSalesTrailing12Months")),
        "ev_ebitda": _num(info.get("enterpriseToEbitda")),
        "dividend_yield_pct": _norm_yield(info.get("dividendYield")),
        "dividend_rate": _num(info.get("dividendRate")),
        "payout_ratio": _num(info.get("payoutRatio")),
        "beta": _num(info.get("beta")),
        "roe_pct": _norm_yield(info.get("returnOnEquity")),
        "roa_pct": _norm_yield(info.get("returnOnAssets")),
        "profit_margin_pct": _norm_yield(info.get("profitMargins")),
        "operating_margin_pct": _norm_yield(info.get("operatingMargins")),
        "gross_margin_pct": _norm_yield(info.get("grossMargins")),
        "revenue_growth_pct": _norm_yield(info.get("revenueGrowth")),
        "earnings_growth_pct": _norm_yield(info.get("earningsGrowth")),
        "debt_to_equity": _num(info.get("debtToEquity")),
        "current_ratio": _num(info.get("currentRatio")),
        "quick_ratio": _num(info.get("quickRatio")),
        "free_cashflow": _num(info.get("freeCashflow")),
        "operating_cashflow": _num(info.get("operatingCashflow")),
        "fifty_two_week_low": _num(info.get("fiftyTwoWeekLow")),
        "fifty_two_week_high": _num(info.get("fiftyTwoWeekHigh")),
        "analyst_target_mean": _num(info.get("targetMeanPrice")),
        "analyst_recommendation": info.get("recommendationKey") or "",
        "analyst_count": _num(info.get("numberOfAnalystOpinions")),
        "shares_outstanding": _num(info.get("sharesOutstanding")),
    }


def _fetch_sync(symbol: str) -> dict:
    info = yf.Ticker(symbol).info or {}
    return _build_payload(info)


@router.get("/{symbol}")
async def fundamentals(symbol: str, asset_type: str = Query("stock")):
    if asset_type not in ("stock", "etf"):
        raise HTTPException(400, "fundamentals only for stock|etf")
    sym = symbol.strip().upper()
    if not sym:
        raise HTTPException(400, "symbol required")

    cached = _CACHE.get(sym)
    now = datetime.now(timezone.utc)
    if cached and now - cached[0] < _TTL:
        return {"symbol": sym, "as_of": cached[0].isoformat(), **cached[1]}

    try:
        payload = await asyncio.to_thread(_fetch_sync, sym)
    except Exception as e:
        raise HTTPException(500, f"yfinance info failed: {e}")

    _CACHE[sym] = (now, payload)
    return {"symbol": sym, "as_of": now.isoformat(), **payload}

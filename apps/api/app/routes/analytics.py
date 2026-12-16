"""Analytics page endpoints — top-down market view.

Each endpoint backs a Tier-1 widget on the /analytics page:
- /analytics/asset-classes — multi-timeframe % change for major proxies
- /analytics/index-ribbon  — daily closes for index overlay chart
- /analytics/sectors       — per-sector avg % change rollup
- /analytics/watchlist-pulse — personalized stats over user watchlists
"""

from __future__ import annotations

import time
from datetime import datetime, timedelta
from typing import Optional

import httpx
import pandas as pd
import yfinance as yf
from fastapi import APIRouter, HTTPException, Query
from sqlmodel import Session, select

from ..data import crypto, mexc, stocks
from ..data.housing import REGION_CONTINENT
from ..db import engine
from ..models import Alert, CryptoSnapshot, HousingIndex, StockSnapshot, WatchlistItem

router = APIRouter(prefix="/analytics", tags=["analytics"])

# Per-process cache for yfinance-backed endpoints to dodge rate limits and
# keep the page snappy. 5min is fine for daily-bar data.
_CACHE: dict[str, tuple[float, object]] = {}
_CACHE_TTL = 300  # seconds


def _cache_get(key: str):
    entry = _CACHE.get(key)
    if entry is None:
        return None
    ts, val = entry
    if time.time() - ts > _CACHE_TTL:
        return None
    return val


def _cache_set(key: str, val) -> None:
    _CACHE[key] = (time.time(), val)


def _pct(now: float, then: float) -> Optional[float]:
    if not then or not now:
        return None
    return (now - then) / then * 100.0


# --- Asset class returns --------------------------------------------------

ASSET_CLASSES = [
    {"label": "Stocks US",   "name": "S&P 500",            "symbol": "^GSPC",
     "description": "500 largest US public companies. Broadest measure of US large-cap equity; the global risk barometer."},
    {"label": "Stocks EU",   "name": "Euro Stoxx 50",      "symbol": "^STOXX50E",
     "description": "50 mega-cap eurozone stocks. Proxy for European equity risk; tracks ECB policy + EUR strength."},
    {"label": "Tech",        "name": "Nasdaq Composite",   "symbol": "^IXIC",
     "description": "Nasdaq-listed stocks, heavily tech-weighted. Most rate-sensitive equity proxy — leads on growth/duration trades."},
    {"label": "Crypto",      "name": "Bitcoin",            "symbol": "BTC-USD",
     "description": "BTC/USD spot. Crypto-market bellwether; in recent years often trades as a high-beta risk asset alongside tech."},
    {"label": "Gold",        "name": "Gold Futures",       "symbol": "GC=F",
     "description": "COMEX gold futures (per troy oz). Inflation hedge + real-rate proxy — strong when real yields fall or USD weakens."},
    {"label": "Oil",         "name": "WTI Crude",          "symbol": "CL=F",
     "description": "WTI crude oil futures (per barrel). Growth + geopolitics gauge; major inflation input via energy CPI."},
    {"label": "Bonds (20y)", "name": "iShares 20+ Treas.", "symbol": "TLT",
     "description": "ETF tracking 20+ year US Treasuries. Inverse to long-end yields — proxy for Fed expectations and duration risk."},
    {"label": "USD",         "name": "US Dollar Index",    "symbol": "DX-Y.NYB",
     "description": "USD against a basket of 6 major currencies. Strong USD usually pressures EMs, commodities, and risk assets."},
]


@router.get("/asset-classes")
def asset_classes():
    cached = _cache_get("asset-classes")
    if cached:
        return cached

    symbols = [a["symbol"] for a in ASSET_CLASSES]
    try:
        data = yf.download(
            tickers=" ".join(symbols),
            period="1y",
            interval="1d",
            group_by="ticker",
            progress=False,
            threads=True,
            auto_adjust=False,
        )
    except Exception as e:
        raise HTTPException(500, f"yfinance batch failed: {e}")

    out = []
    for ac in ASSET_CLASSES:
        try:
            df = data[ac["symbol"]] if len(symbols) > 1 else data
            closes = df["Close"].dropna()
            if len(closes) < 2:
                continue
            last = float(closes.iloc[-1])
            # Calendar-day approximations on daily bars.
            this_year = closes.index[-1].year
            ytd_closes = closes[closes.index.year == this_year]
            out.append({
                "label": ac["label"],
                "name": ac["name"],
                "symbol": ac["symbol"],
                "description": ac.get("description", ""),
                "price": last,
                "change_1d": _pct(last, float(closes.iloc[-2])),
                "change_1w": _pct(last, float(closes.iloc[-6])) if len(closes) >= 6 else None,
                "change_1m": _pct(last, float(closes.iloc[-23])) if len(closes) >= 23 else None,
                "change_ytd": _pct(last, float(ytd_closes.iloc[0])) if len(ytd_closes) > 0 else None,
            })
        except Exception:
            continue

    res = {"items": out, "as_of": datetime.utcnow().isoformat()}
    _cache_set("asset-classes", res)
    return res


# --- Index ribbon ---------------------------------------------------------

INDEX_RIBBON = [
    {"label": "S&P 500", "symbol": "^GSPC",   "color": "#60a5fa", "default": True},
    {"label": "Nasdaq",  "symbol": "^IXIC",   "color": "#a78bfa", "default": True},
    {"label": "DAX",     "symbol": "^GDAXI",  "color": "#f59e0b", "default": True},
    {"label": "Nikkei",  "symbol": "^N225",   "color": "#fb7185", "default": True},
    {"label": "BTC",     "symbol": "BTC-USD", "color": "#fbbf24", "default": True},
    {"label": "VWCE",    "symbol": "VWCE.DE", "color": "#34d399", "default": True},
    {"label": "FTSE",    "symbol": "^FTSE",   "color": "#22d3ee", "default": False},
    {"label": "Hang Seng","symbol": "^HSI",   "color": "#f472b6", "default": False},
    {"label": "ETH",     "symbol": "ETH-USD", "color": "#818cf8", "default": False},
    {"label": "Gold",    "symbol": "GC=F",    "color": "#fde68a", "default": False},
]

_VALID_PERIODS = {"3mo", "6mo", "1y"}


@router.get("/index-ribbon")
def index_ribbon(period: str = Query("3mo")):
    if period not in _VALID_PERIODS:
        period = "3mo"
    cache_key = f"index-ribbon:{period}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    symbols = [i["symbol"] for i in INDEX_RIBBON]
    try:
        data = yf.download(
            tickers=" ".join(symbols),
            period=period,
            interval="1d",
            group_by="ticker",
            progress=False,
            threads=True,
            auto_adjust=False,
        )
    except Exception as e:
        raise HTTPException(500, f"yfinance batch failed: {e}")

    out = []
    for idx in INDEX_RIBBON:
        try:
            df = data[idx["symbol"]] if len(symbols) > 1 else data
            closes = df["Close"].dropna()
            if len(closes) < 2:
                continue
            series = [
                {"t": int(d.timestamp()), "c": float(v)}
                for d, v in closes.items()
            ]
            out.append({
                "label": idx["label"],
                "symbol": idx["symbol"],
                "color": idx["color"],
                "default": idx.get("default", True),
                "series": series,
            })
        except Exception:
            continue

    res = {"items": out, "period": period, "as_of": datetime.utcnow().isoformat()}
    _cache_set(cache_key, res)
    return res


# --- Comparison ribbon ----------------------------------------------------

# Generous bar counts — crypto trades 7d/wk, stocks ~5d/wk, so we over-fetch
# and let the frontend trim each series to the selected calendar window.
_COMPARE_LIMIT = {"3mo": 100, "6mo": 190, "1y": 380}


@router.get("/compare-ribbon")
async def compare_ribbon(
    s: list[str] = Query(default=[]),
    period: str = Query("3mo"),
):
    """Daily-close series for an arbitrary mix of user-picked symbols, backing
    the comparison ribbon widget. Each `s` entry is `SYMBOL:asset_type:exchange`
    (exchange optional, defaults to binance). Bad tickers are skipped, not fatal
    — the response carries a `failed` list so the UI can flag them."""
    if period not in _VALID_PERIODS:
        period = "3mo"
    limit = _COMPARE_LIMIT[period]

    cache_key = f"compare-ribbon:{period}:{','.join(sorted(s))}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    out: list[dict] = []
    failed: list[str] = []
    for entry in s:
        parts = entry.split(":")
        symbol = parts[0].strip()
        if not symbol:
            continue
        asset_type = parts[1] if len(parts) > 1 else "stock"
        exchange = parts[2] if len(parts) > 2 else "binance"
        try:
            if asset_type == "crypto":
                if exchange == "mexc":
                    candles = await mexc.fetch_klines(symbol, "1d", limit)
                else:
                    candles = await crypto.fetch_klines(symbol, "1d", limit)
            else:
                candles = await stocks.fetch_candles(symbol, "1d", limit)
            series = [
                {"t": c["time"], "c": c["close"]}
                for c in candles
                if c.get("close")
            ]
            if len(series) >= 2:
                out.append(
                    {
                        "symbol": symbol,
                        "asset_type": asset_type,
                        "exchange": exchange,
                        "series": series,
                    }
                )
            else:
                failed.append(symbol)
        except Exception:
            failed.append(symbol)

    res = {
        "items": out,
        "failed": failed,
        "period": period,
        "as_of": datetime.utcnow().isoformat(),
    }
    _cache_set(cache_key, res)
    return res


# --- Sector rollup --------------------------------------------------------

@router.get("/sectors")
def sectors():
    """Per-sector aggregates over the entire StockSnapshot universe.
    Sorted by today's avg % change, descending."""
    with Session(engine) as s:
        rows = s.exec(select(StockSnapshot)).all()
    by_sector: dict[str, list[StockSnapshot]] = {}
    for r in rows:
        if not r.sector or r.change_pct is None:
            continue
        by_sector.setdefault(r.sector, []).append(r)

    def _avg(group, field: str) -> Optional[float]:
        vals = [getattr(r, field) for r in group if getattr(r, field) is not None]
        return sum(vals) / len(vals) if vals else None

    out = []
    for sector, group in by_sector.items():
        out.append({
            "sector": sector,
            "count": len(group),
            "avg_1h":  _avg(group, "change_1h"),
            "avg_4h":  _avg(group, "change_4h"),
            "avg_1d":  _avg(group, "change_pct"),
            "avg_1w":  _avg(group, "change_1w"),
            "avg_1m":  _avg(group, "change_1m"),
            "total_market_cap": sum((r.market_cap or 0) for r in group),
        })
    out.sort(key=lambda x: (x.get("avg_1d") or 0), reverse=True)
    return {"items": out}


# --- Watchlist pulse ------------------------------------------------------

@router.get("/watchlist-pulse")
def watchlist_pulse():
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    week_ahead = today + timedelta(days=7)

    with Session(engine) as s:
        items = list(s.exec(select(WatchlistItem)).all())
        alerts = list(s.exec(select(Alert)).all())
        stock_snaps = {r.symbol: r for r in s.exec(select(StockSnapshot)).all()}
        crypto_snaps = {r.symbol: r for r in s.exec(select(CryptoSnapshot)).all()}

    enriched: list[dict] = []
    for it in items:
        change = price = None
        snap = None
        if it.asset_type == "stock":
            snap = stock_snaps.get(it.symbol)
        elif it.asset_type == "crypto":
            snap = crypto_snaps.get(it.symbol)
        if snap is not None:
            change = getattr(snap, "change_pct", None)
            price = getattr(snap, "price", None)
        enriched.append({
            "symbol": it.symbol,
            "asset_type": it.asset_type,
            "change_1d": change,
            "price": price,
        })

    valid = [e for e in enriched if e["change_1d"] is not None]
    green = sum(1 for e in valid if e["change_1d"] > 0)
    red = sum(1 for e in valid if e["change_1d"] < 0)
    flat = len(valid) - green - red
    biggest_gainer = max(valid, key=lambda e: e["change_1d"]) if valid else None
    biggest_loser = min(valid, key=lambda e: e["change_1d"]) if valid else None

    # Earnings in next 7 days for stock items
    earnings_list = []
    for it in items:
        if it.asset_type != "stock":
            continue
        snap = stock_snaps.get(it.symbol)
        if snap and snap.next_earnings_date and today <= snap.next_earnings_date <= week_ahead:
            earnings_list.append({
                "symbol": it.symbol,
                "date": snap.next_earnings_date.isoformat(),
            })
    earnings_list.sort(key=lambda e: e["date"])

    alerts_today = sum(
        1 for a in alerts if a.last_fired_at and a.last_fired_at >= today
    )
    active_alerts = sum(1 for a in alerts if a.active)

    return {
        "total_items": len(items),
        "with_data": len(valid),
        "green": green,
        "red": red,
        "flat": flat,
        "biggest_gainer": biggest_gainer,
        "biggest_loser": biggest_loser,
        "earnings_count": len(earnings_list),
        "earnings_list": earnings_list[:5],
        "alerts_today": alerts_today,
        "active_alerts": active_alerts,
    }


# --- VIX (stocks fear gauge) ---------------------------------------------

@router.get("/vix")
def vix():
    """Current VIX with 1y range context for the gauge widget."""
    cached = _cache_get("vix")
    if cached:
        return cached
    try:
        hist = yf.Ticker("^VIX").history(period="1y", interval="1d")
    except Exception as e:
        raise HTTPException(500, f"VIX fetch failed: {e}")
    closes = hist["Close"].dropna() if not hist.empty else None
    if closes is None or len(closes) < 2:
        raise HTTPException(500, "VIX: no data")
    current = float(closes.iloc[-1])
    prev = float(closes.iloc[-2])
    year_low = float(closes.min())
    year_high = float(closes.max())
    median = float(closes.median())
    # Build a small sparkline
    spark = [{"t": int(d.timestamp()), "c": float(v)} for d, v in closes.items()]
    res = {
        "current": current,
        "change_1d": _pct(current, prev),
        "year_low": year_low,
        "year_high": year_high,
        "median": median,
        "spark": spark,
        "as_of": datetime.utcnow().isoformat(),
    }
    _cache_set("vix", res)
    return res


# --- Crypto Fear & Greed (alternative.me) --------------------------------

@router.get("/crypto-fng")
def crypto_fng():
    """Crypto Fear & Greed Index from alternative.me (free, no key)."""
    cached = _cache_get("crypto-fng")
    if cached:
        return cached
    try:
        r = httpx.get(
            "https://api.alternative.me/fng/",
            params={"limit": 30, "format": "json"},
            timeout=8.0,
        )
        r.raise_for_status()
        payload = r.json()
    except Exception as e:
        raise HTTPException(500, f"crypto F&G fetch failed: {e}")
    rows = payload.get("data") or []
    if not rows:
        raise HTTPException(500, "crypto F&G: empty payload")
    # API returns newest first.
    latest = rows[0]
    history = [
        {"t": int(row["timestamp"]), "v": int(row["value"])} for row in rows
    ]
    history.reverse()
    res = {
        "value": int(latest["value"]),
        "classification": latest.get("value_classification", ""),
        "history": history,
        "as_of": datetime.utcnow().isoformat(),
    }
    _cache_set("crypto-fng", res)
    return res


# --- Cross-asset correlation matrix --------------------------------------

CORRELATION_ASSETS = [
    {"label": "S&P 500", "symbol": "^GSPC"},
    {"label": "Nasdaq",  "symbol": "^IXIC"},
    {"label": "BTC",     "symbol": "BTC-USD"},
    {"label": "ETH",     "symbol": "ETH-USD"},
    {"label": "Gold",    "symbol": "GC=F"},
    {"label": "Oil",     "symbol": "CL=F"},
    {"label": "Bonds",   "symbol": "TLT"},
    {"label": "USD",     "symbol": "DX-Y.NYB"},
    {"label": "VIX",     "symbol": "^VIX"},
]


@router.get("/correlations")
def correlations(window_days: int = Query(30, ge=10, le=180)):
    """Pearson correlation matrix on daily returns over the last `window_days`."""
    cache_key = f"correlations:{window_days}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    symbols = [a["symbol"] for a in CORRELATION_ASSETS]
    # Pad lookback: weekends + holidays drop bars, so request 2× the window.
    period = "1y" if window_days > 90 else "6mo" if window_days > 45 else "3mo"
    try:
        data = yf.download(
            tickers=" ".join(symbols),
            period=period,
            interval="1d",
            group_by="ticker",
            progress=False,
            threads=True,
            auto_adjust=False,
        )
    except Exception as e:
        raise HTTPException(500, f"yfinance batch failed: {e}")

    series_map: dict[str, pd.Series] = {}
    for a in CORRELATION_ASSETS:
        try:
            df = data[a["symbol"]] if len(symbols) > 1 else data
            closes = df["Close"].dropna()
            if len(closes) >= window_days + 1:
                series_map[a["label"]] = closes
        except Exception:
            continue

    if len(series_map) < 2:
        raise HTTPException(500, "correlations: not enough data")

    df = pd.DataFrame(series_map).dropna()
    returns = df.pct_change().dropna().tail(window_days)
    corr = returns.corr()
    labels = list(corr.columns)
    matrix = [[round(float(corr.iat[i, j]), 3) for j in range(len(labels))]
              for i in range(len(labels))]
    res = {
        "labels": labels,
        "matrix": matrix,
        "window_days": window_days,
        "rows": int(len(returns)),
        "as_of": datetime.utcnow().isoformat(),
    }
    _cache_set(cache_key, res)
    return res


# --- Economic calendar (curated) -----------------------------------------

# Hand-curated upcoming macro events. Maintainable as code; the schedule
# for FOMC/ECB/CPI/NFP is published well in advance. Keep this list rolling
# 6 months forward — past events are auto-filtered at read time.
ECONOMIC_EVENTS = [
    # Pulled from official 2026 schedules; verify against fed.gov / ecb.europa.eu
    {"date": "2026-05-14", "event": "US CPI (Apr)",         "region": "US", "importance": "high"},
    {"date": "2026-05-15", "event": "US PPI (Apr)",         "region": "US", "importance": "medium"},
    {"date": "2026-05-22", "event": "S&P Flash PMIs",       "region": "US", "importance": "medium"},
    {"date": "2026-05-30", "event": "US PCE (Apr)",         "region": "US", "importance": "high"},
    {"date": "2026-06-05", "event": "US NFP (May)",         "region": "US", "importance": "high"},
    {"date": "2026-06-04", "event": "ECB rate decision",    "region": "EU", "importance": "high"},
    {"date": "2026-06-11", "event": "US CPI (May)",         "region": "US", "importance": "high"},
    {"date": "2026-06-18", "event": "Fed FOMC + SEP",       "region": "US", "importance": "critical"},
    {"date": "2026-06-26", "event": "US PCE (May)",         "region": "US", "importance": "high"},
    {"date": "2026-07-03", "event": "US NFP (Jun)",         "region": "US", "importance": "high"},
    {"date": "2026-07-15", "event": "US CPI (Jun)",         "region": "US", "importance": "high"},
    {"date": "2026-07-23", "event": "ECB rate decision",    "region": "EU", "importance": "high"},
    {"date": "2026-07-29", "event": "Fed FOMC",             "region": "US", "importance": "critical"},
    {"date": "2026-07-31", "event": "BoJ rate decision",    "region": "JP", "importance": "high"},
    {"date": "2026-08-01", "event": "US NFP (Jul)",         "region": "US", "importance": "high"},
    {"date": "2026-08-13", "event": "US CPI (Jul)",         "region": "US", "importance": "high"},
    {"date": "2026-08-29", "event": "US PCE (Jul)",         "region": "US", "importance": "high"},
    {"date": "2026-09-04", "event": "US NFP (Aug)",         "region": "US", "importance": "high"},
    {"date": "2026-09-10", "event": "ECB rate decision",    "region": "EU", "importance": "high"},
    {"date": "2026-09-11", "event": "US CPI (Aug)",         "region": "US", "importance": "high"},
    {"date": "2026-09-16", "event": "Fed FOMC + SEP",       "region": "US", "importance": "critical"},
    {"date": "2026-10-02", "event": "US NFP (Sep)",         "region": "US", "importance": "high"},
    {"date": "2026-10-15", "event": "US CPI (Sep)",         "region": "US", "importance": "high"},
    {"date": "2026-10-22", "event": "ECB rate decision",    "region": "EU", "importance": "high"},
    {"date": "2026-10-28", "event": "Fed FOMC",             "region": "US", "importance": "critical"},
    {"date": "2026-11-06", "event": "US NFP (Oct)",         "region": "US", "importance": "high"},
    {"date": "2026-11-12", "event": "US CPI (Oct)",         "region": "US", "importance": "high"},
]


# --- Housing index ---------------------------------------------------------

def _period_to_sort(p: str) -> tuple[int, int]:
    """Order periods chronologically. Handles YYYYQn, YYYY-Qn and YYYY-MM.
    Never raises — a malformed period sorts to the front rather than 500ing
    the whole endpoint."""
    try:
        if "Q" in p:
            y, q = p.split("Q")
            return (int(y.rstrip("-")), int(q) * 3)
        if "-" in p:
            y, m = p.split("-")
            return (int(y), int(m))
    except (ValueError, IndexError):
        return (0, 0)
    return (0, 0)


@router.get("/housing")
def housing():
    """Quarterly HPI series per region + latest YoY + latest mortgage rate.
    Pairs Eurostat (EU + members) with FRED (US Case-Shiller + 30y mortgage)."""
    with Session(engine) as s:
        rows = s.exec(select(HousingIndex)).all()

    by_region: dict[str, list[HousingIndex]] = {}
    labels: dict[str, str] = {}
    for r in rows:
        by_region.setdefault(r.region, []).append(r)
        labels[r.region] = r.region_label or r.region

    items: list[dict] = []
    for region, series in by_region.items():
        series.sort(key=lambda r: _period_to_sort(r.period))
        if len(series) < 2:
            continue
        latest = series[-1]
        # Find ~1y-ago bar (4 quarters back for quarterly, 12 months for monthly).
        lookback_n = 4 if "Q" in latest.period else 12
        year_ago = (
            series[-1 - lookback_n].index_value
            if len(series) > lookback_n
            else None
        )
        yoy_pct: Optional[float] = (
            (latest.index_value - year_ago) / year_ago * 100.0
            if year_ago
            else None
        )
        # Latest mortgage rate available — only the US rows carry one.
        mort = next(
            (r.mortgage_rate_pct for r in reversed(series) if r.mortgage_rate_pct is not None),
            None,
        )
        items.append(
            {
                "region": region,
                "label": labels[region],
                "continent": REGION_CONTINENT.get(region, "Other"),
                "source": latest.source,
                "latest_period": latest.period,
                "latest_value": latest.index_value,
                "yoy_pct": yoy_pct,
                "latest_mortgage_pct": mort,
                "series": [
                    {
                        "period": r.period,
                        "value": r.index_value,
                        "mortgage_pct": r.mortgage_rate_pct,
                    }
                    for r in series[-80:]   # up to ~20y; frontend windows it
                ],
            }
        )

    items.sort(key=lambda it: 0 if it["region"] == "SI" else 1)
    return {"items": items, "as_of": datetime.utcnow().isoformat()}


@router.get("/economic-calendar")
def economic_calendar(days_ahead: int = Query(30, ge=7, le=180)):
    """Hand-curated macro events between today and today+days_ahead."""
    today = datetime.utcnow().date()
    horizon = today + timedelta(days=days_ahead)
    upcoming = []
    for ev in ECONOMIC_EVENTS:
        try:
            d = datetime.strptime(ev["date"], "%Y-%m-%d").date()
        except ValueError:
            continue
        if today <= d <= horizon:
            days_until = (d - today).days
            upcoming.append({**ev, "days_until": days_until})
    upcoming.sort(key=lambda e: e["date"])
    return {"items": upcoming, "horizon_days": days_ahead, "as_of": today.isoformat()}

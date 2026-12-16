import asyncio

import httpx
import yfinance as yf

INTERVAL_MAP = {
    "1m": "1m",
    "5m": "5m",
    "15m": "15m",
    "1h": "60m",
    "1d": "1d",
    "1w": "1wk",
}

PERIOD_FOR_INTERVAL = {
    "1m": "5d",
    "5m": "30d",
    "15m": "60d",
    "60m": "60d",
    "1d": "2y",
    "1wk": "5y",
}


def _candles_from_df(hist, limit):
    if hist.empty:
        return []
    rows = hist.tail(limit)
    return [
        {
            "time": int(idx.timestamp()),
            "open": float(row["Open"]),
            "high": float(row["High"]),
            "low": float(row["Low"]),
            "close": float(row["Close"]),
            "volume": float(row["Volume"]),
        }
        for idx, row in rows.iterrows()
    ]


async def fetch_candles(symbol: str, interval: str, limit: int = 500):
    if interval == "4h":
        # yfinance has no native 4h — resample 1h
        def _fetch_resample():
            hist = yf.Ticker(symbol).history(period="730d", interval="60m")
            if hist.empty:
                return hist
            return (
                hist.resample("4h")
                .agg(
                    {
                        "Open": "first",
                        "High": "max",
                        "Low": "min",
                        "Close": "last",
                        "Volume": "sum",
                    }
                )
                .dropna()
            )

        hist = await asyncio.to_thread(_fetch_resample)
        return _candles_from_df(hist, limit)

    yf_interval = INTERVAL_MAP.get(interval, "1d")
    period = PERIOD_FOR_INTERVAL.get(yf_interval, "60d")

    def _fetch():
        return yf.Ticker(symbol).history(period=period, interval=yf_interval)

    hist = await asyncio.to_thread(_fetch)
    return _candles_from_df(hist, limit)


async def fetch_last_prices(symbols: list[str]) -> dict[str, float]:
    if not symbols:
        return {}

    def _fetch():
        data = yf.download(
            tickers=" ".join(symbols),
            period="1d",
            interval="15m",
            group_by="ticker",
            progress=False,
            threads=True,
        )
        out: dict[str, float] = {}
        for s in symbols:
            try:
                if len(symbols) == 1:
                    closes = data["Close"].dropna()
                else:
                    closes = data[s]["Close"].dropna()
                if len(closes) > 0:
                    out[s] = float(closes.iloc[-1])
            except Exception:
                pass
        return out

    return await asyncio.to_thread(_fetch)


async def search(q: str, limit: int = 10) -> list[dict]:
    """Yahoo Finance ticker search."""
    if not q.strip():
        return []
    url = "https://query2.finance.yahoo.com/v1/finance/search"
    params = {"q": q, "quotesCount": limit, "newsCount": 0}
    headers = {"User-Agent": "Mozilla/5.0"}
    async with httpx.AsyncClient(timeout=8.0, headers=headers) as client:
        r = await client.get(url, params=params)
        if r.status_code != 200:
            return []
        data = r.json()
    out = []
    for q_ in data.get("quotes", []):
        sym = q_.get("symbol")
        if not sym:
            continue
        out.append(
            {
                "symbol": sym,
                "name": q_.get("shortname") or q_.get("longname") or "",
                "exchange": q_.get("exchDisp") or q_.get("exchange") or "",
                "type": q_.get("quoteType") or "",
            }
        )
    return out

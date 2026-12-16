import time

import httpx

MEXC_REST = "https://api.mexc.com/api/v3"
MEXC_WS = "wss://wbs-api.mexc.com/ws"

INTERVAL_MAP = {
    "1m": "Min1",
    "5m": "Min5",
    "15m": "Min15",
    "1h": "Min60",
    "4h": "Hour4",
    "1d": "Day1",
    "1w": "Week1",
}

# REST klines uses Binance-style interval codes, while WS uses the MEXC enum above.
REST_INTERVAL_MAP = {
    "1m": "1m",
    "5m": "5m",
    "15m": "15m",
    "1h": "60m",
    "4h": "4h",
    "1d": "1d",
    "1w": "1W",
}

_symbols_cache: list[dict] = []
_symbols_cache_at: float = 0.0
_SYMBOLS_TTL = 6 * 3600


async def fetch_klines(symbol: str, interval: str, limit: int = 500):
    iv = REST_INTERVAL_MAP.get(interval, "60m")
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(
            f"{MEXC_REST}/klines",
            params={"symbol": symbol.upper(), "interval": iv, "limit": limit},
        )
        r.raise_for_status()
        data = r.json()
    return [
        {
            "time": int(k[0]) // 1000,
            "open": float(k[1]),
            "high": float(k[2]),
            "low": float(k[3]),
            "close": float(k[4]),
            "volume": float(k[5]),
        }
        for k in data
    ]


async def _refresh_symbols():
    global _symbols_cache, _symbols_cache_at
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{MEXC_REST}/exchangeInfo")
        r.raise_for_status()
        info = r.json()
    out = []
    for s in info.get("symbols", []):
        status = str(s.get("status", ""))
        # MEXC uses "1"/"ENABLED" for active, "2"/"DISABLED" otherwise.
        if status not in ("1", "ENABLED"):
            continue
        out.append(
            {
                "symbol": s["symbol"],
                "base": s.get("baseAsset", ""),
                "quote": s.get("quoteAsset", ""),
            }
        )
    _symbols_cache = out
    _symbols_cache_at = time.time()


async def search(q: str, limit: int = 10) -> list[dict]:
    if time.time() - _symbols_cache_at > _SYMBOLS_TTL or not _symbols_cache:
        try:
            await _refresh_symbols()
        except Exception as e:
            print(f"[mexc.search] refresh failed: {e}", flush=True)
            return []
    needle = q.upper().strip()
    if not needle:
        return []
    results = []
    for s in _symbols_cache:
        if needle in s["symbol"] or needle in s["base"]:
            results.append(
                {
                    "symbol": s["symbol"],
                    "name": f"{s['base']}/{s['quote']}",
                    "exchange": "MEXC",
                    "type": "crypto",
                }
            )
            if len(results) >= limit:
                break
    return results

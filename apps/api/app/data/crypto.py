import time

import httpx

BINANCE_REST = "https://api.binance.com/api/v3"
BINANCE_WS = "wss://stream.binance.com:9443/stream"

INTERVAL_MAP = {
    "1m": "1m",
    "5m": "5m",
    "15m": "15m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "1w",
}

# In-memory cache of Binance trading symbols
_symbols_cache: list[dict] = []
_symbols_cache_at: float = 0.0
_SYMBOLS_TTL = 6 * 3600  # 6h


async def fetch_klines(symbol: str, interval: str, limit: int = 500):
    iv = INTERVAL_MAP.get(interval, "1h")
    async with httpx.AsyncClient(timeout=10.0) as client:
        r = await client.get(
            f"{BINANCE_REST}/klines",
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
        r = await client.get(f"{BINANCE_REST}/exchangeInfo")
        r.raise_for_status()
        info = r.json()
    out = []
    for s in info.get("symbols", []):
        if s.get("status") != "TRADING":
            continue
        out.append(
            {
                "symbol": s["symbol"],
                "base": s["baseAsset"],
                "quote": s["quoteAsset"],
            }
        )
    _symbols_cache = out
    _symbols_cache_at = time.time()


async def search(q: str, limit: int = 10) -> list[dict]:
    if time.time() - _symbols_cache_at > _SYMBOLS_TTL or not _symbols_cache:
        try:
            await _refresh_symbols()
        except Exception as e:
            print(f"[crypto.search] refresh failed: {e}")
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
                    "exchange": "Binance",
                    "type": "crypto",
                }
            )
            if len(results) >= limit:
                break
    return results

from fastapi import APIRouter, HTTPException, Query

from ..data import crypto, mexc, stocks

router = APIRouter()


@router.get("/candles")
async def get_candles(
    symbol: str,
    asset_type: str = Query(..., pattern="^(crypto|stock)$"),
    tf: str = "1h",
    limit: int = 500,
    exchange: str = "binance",
):
    try:
        if asset_type == "crypto":
            if exchange.lower() == "mexc":
                return await mexc.fetch_klines(symbol, tf, limit)
            return await crypto.fetch_klines(symbol, tf, limit)
        return await stocks.fetch_candles(symbol, tf, limit)
    except Exception as e:
        raise HTTPException(500, str(e))

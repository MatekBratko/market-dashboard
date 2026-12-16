import asyncio

from fastapi import APIRouter, HTTPException, Query

from ..data import crypto, mexc, stocks

router = APIRouter()


@router.get("/search")
async def search(
    q: str,
    asset_type: str = Query(..., pattern="^(crypto|stock)$"),
    limit: int = 10,
):
    try:
        if asset_type == "crypto":
            binance_results, mexc_results = await asyncio.gather(
                crypto.search(q, limit),
                mexc.search(q, limit),
                return_exceptions=True,
            )
            b = binance_results if isinstance(binance_results, list) else []
            m = mexc_results if isinstance(mexc_results, list) else []
            # Interleave so a user sees Binance first but MEXC-only pairs still surface near the top.
            seen: set[tuple[str, str]] = set()
            merged: list[dict] = []
            for src in (b, m):
                for r in src:
                    key = (r["exchange"].lower(), r["symbol"].upper())
                    if key in seen:
                        continue
                    seen.add(key)
                    merged.append(r)
            return merged[: max(limit, len(b) + len(m))]
        return await stocks.search(q, limit)
    except Exception as e:
        raise HTTPException(500, str(e))

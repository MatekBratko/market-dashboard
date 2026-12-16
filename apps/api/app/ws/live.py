import json

import websockets
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

router = APIRouter()

BINANCE_WS = "wss://stream.binance.com:9443/stream"


@router.websocket("/ws/live")
async def live_ws(
    ws: WebSocket,
    symbols: str = Query(...),
    interval: str = "1m",
    exchange: str = "binance",
):
    """Proxy Binance kline stream(s) to the browser. Crypto only.

    MEXC live streaming is not yet wired up here; the frontend skips the WS
    connection for MEXC items, so charts on MEXC pairs show REST data only.
    """
    await ws.accept()
    if exchange.lower() != "binance":
        await ws.close(code=1003, reason="exchange not supported for live stream")
        return
    streams = "/".join(
        f"{s.strip().lower()}@kline_{interval}" for s in symbols.split(",") if s.strip()
    )
    if not streams:
        await ws.close()
        return
    url = f"{BINANCE_WS}?streams={streams}"

    try:
        async with websockets.connect(url) as upstream:
            async for msg in upstream:
                data = json.loads(msg)
                payload = data.get("data", {})
                k = payload.get("k", {})
                if not k:
                    continue
                await ws.send_json(
                    {
                        "symbol": payload.get("s"),
                        "time": int(k["t"]) // 1000,
                        "open": float(k["o"]),
                        "high": float(k["h"]),
                        "low": float(k["l"]),
                        "close": float(k["c"]),
                        "volume": float(k["v"]),
                        "closed": bool(k["x"]),
                    }
                )
    except WebSocketDisconnect:
        pass
    except Exception as e:
        print(f"[ws/live] {e}")
        try:
            await ws.close()
        except Exception:
            pass

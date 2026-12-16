import asyncio
import json
from datetime import datetime, timedelta

import websockets
from sqlmodel import Session, select

from ..bot.telegram import send_message
from ..db import engine
from ..models import Alert

BINANCE_WS = "wss://stream.binance.com:9443/stream"
RE_ARM_MINUTES = 5
RECONCILE_SECONDS = 30  # re-read alert symbol set this often


async def crypto_alert_loop():
    while True:
        try:
            await _connect_and_watch()
        except Exception as e:
            print(f"[crypto_alerts] error: {e}")
            await asyncio.sleep(5)


async def _connect_and_watch():
    while True:
        symbols = _active_crypto_symbols()
        if not symbols:
            await asyncio.sleep(15)
            continue
        streams = "/".join(f"{s.lower()}@trade" for s in symbols)
        url = f"{BINANCE_WS}?streams={streams}"
        try:
            async with websockets.connect(url, ping_interval=20) as ws:
                deadline = asyncio.get_event_loop().time() + RECONCILE_SECONDS
                while True:
                    try:
                        msg = await asyncio.wait_for(ws.recv(), timeout=2.0)
                    except asyncio.TimeoutError:
                        if asyncio.get_event_loop().time() > deadline:
                            break
                        continue
                    data = json.loads(msg)
                    payload = data.get("data", {})
                    sym = payload.get("s")
                    p = payload.get("p")
                    if sym and p:
                        await _check(sym, float(p))
                    if asyncio.get_event_loop().time() > deadline:
                        break
        except Exception as e:
            print(f"[crypto_alerts] ws error: {e}")
            await asyncio.sleep(3)


def _active_crypto_symbols() -> list[str]:
    with Session(engine) as s:
        rows = s.exec(
            select(Alert).where(
                Alert.asset_type == "crypto",
                Alert.exchange == "binance",
                Alert.active == True,  # noqa: E712
            )
        ).all()
    return list({a.symbol for a in rows})


async def _check(symbol: str, price: float):
    with Session(engine) as s:
        alerts = s.exec(
            select(Alert).where(
                Alert.symbol == symbol,
                Alert.asset_type == "crypto",
                Alert.exchange == "binance",
                Alert.active == True,  # noqa: E712
            )
        ).all()
        now = datetime.utcnow()
        for a in alerts:
            if (
                a.last_fired_at
                and now - a.last_fired_at < timedelta(minutes=RE_ARM_MINUTES)
            ):
                continue
            triggered = (a.condition == "above" and price >= a.price) or (
                a.condition == "below" and price <= a.price
            )
            if not triggered:
                continue
            await send_message(
                f"🚨 {a.symbol} {a.condition} {a.price}\nPrice: {price}"
            )
            a.last_fired_at = now
            s.add(a)
        s.commit()

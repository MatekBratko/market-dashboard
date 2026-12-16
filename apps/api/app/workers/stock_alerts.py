import asyncio
from datetime import datetime, timedelta

from sqlmodel import Session, select

from ..bot.telegram import send_message
from ..data.stocks import fetch_last_prices
from ..db import engine
from ..models import Alert

POLL_SECONDS = 300
RE_ARM_MINUTES = 30


async def stock_alert_loop():
    while True:
        try:
            await _tick()
        except Exception as e:
            print(f"[stock_alerts] error: {e}")
        await asyncio.sleep(POLL_SECONDS)


async def _tick():
    with Session(engine) as s:
        alerts = s.exec(
            select(Alert).where(Alert.asset_type == "stock", Alert.active == True)  # noqa: E712
        ).all()
    if not alerts:
        return
    symbols = list({a.symbol for a in alerts})
    prices = await fetch_last_prices(symbols)
    now = datetime.utcnow()

    with Session(engine) as s:
        active = s.exec(
            select(Alert).where(Alert.asset_type == "stock", Alert.active == True)  # noqa: E712
        ).all()
        for a in active:
            price = prices.get(a.symbol)
            if price is None:
                continue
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
                f"🚨 {a.symbol} (stock) {a.condition} {a.price}\n"
                f"Price: {price:.2f} (15-min delayed)"
            )
            a.last_fired_at = now
            s.add(a)
        s.commit()

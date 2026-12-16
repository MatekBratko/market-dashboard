import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .bot.telegram import telegram_loop
from .config import settings
from .db import init_db
from .routes import (
    alerts,
    analytics,
    candles,
    discover,
    discover_commodities,
    discover_crypto,
    fundamentals,
    realestate,
    search,
    watchlists,
)
from .workers.commodities_refresh import commodities_refresh_loop
from .workers.crypto_alerts import crypto_alert_loop
from .workers.crypto_discover_refresh import crypto_discover_refresh_loop
from .workers.discover_refresh import discover_refresh_loop
from .workers.housing_refresh import housing_refresh_loop
from .workers.mortgage_refresh import mortgage_refresh_loop
from .workers.realestate_refresh import realestate_refresh_loop
from .workers.stock_alerts import stock_alert_loop
from .ws import live


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    tasks = [
        asyncio.create_task(crypto_alert_loop()),
        asyncio.create_task(stock_alert_loop()),
        asyncio.create_task(discover_refresh_loop()),
        asyncio.create_task(crypto_discover_refresh_loop()),
        asyncio.create_task(commodities_refresh_loop()),
        asyncio.create_task(housing_refresh_loop()),
        asyncio.create_task(realestate_refresh_loop()),
        asyncio.create_task(mortgage_refresh_loop()),
        asyncio.create_task(telegram_loop()),
    ]
    try:
        yield
    finally:
        for t in tasks:
            t.cancel()
        for t in tasks:
            try:
                await t
            except (asyncio.CancelledError, Exception):
                pass


app = FastAPI(title="Stock Dash API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=".*",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(candles.router)
app.include_router(watchlists.router)
app.include_router(alerts.router)
app.include_router(search.router)
app.include_router(discover.router)
app.include_router(discover_crypto.router)
app.include_router(discover_commodities.router)
app.include_router(analytics.router)
app.include_router(fundamentals.router)
app.include_router(realestate.router)
app.include_router(live.router)


@app.get("/")
def root():
    return {"ok": True, "service": "stock-dash-api"}

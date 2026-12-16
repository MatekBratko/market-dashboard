from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class Watchlist(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    sort_order: int = 0
    created_at: datetime = Field(default_factory=datetime.utcnow)


class WatchlistItem(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    watchlist_id: int = Field(foreign_key="watchlist.id", index=True)
    symbol: str
    asset_type: str  # "crypto" | "stock"
    exchange: str = "binance"  # "binance" | "mexc" (stocks always "binance" placeholder)
    sort_order: int = 0


class Alert(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    symbol: str
    asset_type: str
    exchange: str = "binance"
    condition: str  # "above" | "below"
    price: float
    active: bool = True
    muted_until: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    last_fired_at: Optional[datetime] = None


class StockSnapshot(SQLModel, table=True):
    symbol: str = Field(primary_key=True)
    name: str = ""
    sector: str = ""
    industry: str = ""
    country: str = ""
    currency: str = ""
    index_source: str = ""  # which seed index added it: "S&P 500" | "DAX" | "FTSE 100" | ...
    market_cap: Optional[float] = None
    price: Optional[float] = None
    prev_close: Optional[float] = None
    change_pct: Optional[float] = None  # 1d change, legacy name kept
    change_1h: Optional[float] = None
    change_4h: Optional[float] = None
    change_3d: Optional[float] = None
    change_1w: Optional[float] = None
    change_1m: Optional[float] = None
    volume: Optional[float] = None
    next_earnings_date: Optional[datetime] = None
    info_updated_at: Optional[datetime] = None
    price_updated_at: Optional[datetime] = None
    intraday_updated_at: Optional[datetime] = None
    earnings_updated_at: Optional[datetime] = None


class CommoditySnapshot(SQLModel, table=True):
    # Symbol is the Yahoo ticker — `GC=F` (futures), `GLD` (ETF), `GDX` (mining).
    symbol: str = Field(primary_key=True)
    name: str = ""                          # friendly, e.g. "Gold", "WTI Crude Oil"
    type: str = ""                          # Metals | Energy | Grains | Softs | Livestock | Dairy | Diversified
    instrument: str = ""                    # Futures | ETF | Mining
    description: str = ""                   # hover tooltip — "Physically-backed", "Contango drag", etc.
    currency: str = "USD"
    price: Optional[float] = None
    prev_close: Optional[float] = None
    change_pct: Optional[float] = None      # 1d, mirrors stock field name
    change_1h: Optional[float] = None
    change_4h: Optional[float] = None
    change_3d: Optional[float] = None
    change_1w: Optional[float] = None
    change_1m: Optional[float] = None
    volume: Optional[float] = None
    price_updated_at: Optional[datetime] = None
    intraday_updated_at: Optional[datetime] = None


class HousingIndex(SQLModel, table=True):
    # One row per (region, period). Period is "YYYYQn" for quarterly series
    # (Eurostat) or "YYYY-MM" for monthly (FRED Case-Shiller). Mortgage rate
    # lives on the same row when available so the chart can overlay it.
    id: Optional[int] = Field(default=None, primary_key=True)
    region: str = Field(index=True)                # "SI", "EU27_2020", "US", "DE", ...
    region_label: str = ""                         # display label, e.g. "Slovenia"
    period: str = Field(index=True)                # "2024Q4" or "2024-12"
    index_value: float                             # raw index value (2015=100 for Eurostat)
    mortgage_rate_pct: Optional[float] = None
    source: str = ""                               # "eurostat" | "fred"
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class RealEstateStat(SQLModel, table=True):
    # Slovenian real-estate stats aggregated to NUTS-3 statistical region
    # (12 regions: Osrednjeslovenska, Podravska, ...). One row per
    # (region_code, period, property_type). Period is "YYYYQn" — GURS
    # publishes the ETN summary semi-annually; we interpolate or carry
    # forward to quarterly so the timeseries chart stays smooth.
    id: Optional[int] = Field(default=None, primary_key=True)
    region_code: str = Field(index=True)            # "SI041", "SI031", ...
    region_label: str = ""                           # "Osrednjeslovenska"
    period: str = Field(index=True)                  # "2024Q3"
    property_type: str = Field(index=True)           # "apartment" | "house"
    median_eur_per_m2: float
    deals_count: Optional[int] = None
    median_price_eur: Optional[float] = None         # whole transaction, not per m²
    source: str = ""                                 # "gurs_etn" | "seed"
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class MortgageRate(SQLModel, table=True):
    # Monthly mortgage / housing-loan interest rate for Slovenia, sourced from
    # ECB MIR (MFI Interest Rate Statistics). One row per (period, maturity).
    # Maturity is "total" (all maturities) or "fixed_over_10y" — the two
    # series the UI uses; ECB publishes finer breakdowns but they're noisy
    # at the SI sample size.
    id: Optional[int] = Field(default=None, primary_key=True)
    period: str = Field(index=True)         # "YYYY-MM"
    maturity: str = Field(index=True)       # "total" | "fixed_over_10y"
    rate_pct: float
    source: str = "ecb_mir"
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class LjubljanaDistrict(SQLModel, table=True):
    # Per-Ljubljana-LAO real-estate snapshot. Mirrors RealEstateStat but at
    # the sub-Ljubljana level GURS reports in Preglednica 14 (apartments)
    # and Preglednica 15 (houses) of the annual ETN report. LAO is GURS's
    # "Lokalno analitično območje" — close to (but not identical to)
    # Ljubljana's official četrtne skupnosti (ČS) administrative units.
    id: Optional[int] = Field(default=None, primary_key=True)
    period: str = Field(index=True)         # e.g. "2024" (annual)
    lao_name: str = Field(index=True)       # e.g. "LJUBLJANA CENTER"
    property_type: str = Field(index=True)  # "apartment" | "house"
    sample: int
    median_eur_per_m2: Optional[float] = None   # for apartments
    median_price_eur: Optional[float] = None    # full price (houses)
    area_m2: int = 0                            # median usable area
    source: str = "gurs_etn"
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class CryptoSnapshot(SQLModel, table=True):
    # CoinGecko id is the canonical key (e.g. "bitcoin"); ticker symbol
    # ("BTC") collides across coins (multiple "USDT" listings, etc).
    coingecko_id: str = Field(primary_key=True)
    symbol: str = ""           # display ticker, e.g. "BTC"
    name: str = ""             # "Bitcoin"
    chain: str = ""            # primary native chain when known ("ethereum", "solana"...); blank for L1s
    categories: str = ""       # CSV, e.g. "DeFi, Ethereum Ecosystem". Populated by daily reverse-lookup tick.
    image_url: str = ""
    market_cap: Optional[float] = None
    market_cap_rank: Optional[int] = None
    price: Optional[float] = None        # in vs_currency=usd
    change_1h: Optional[float] = None    # price_change_percentage_1h_in_currency
    change_pct: Optional[float] = None   # 24h, same field name as stocks for UI symmetry
    change_1w: Optional[float] = None    # 7d
    change_1m: Optional[float] = None    # 30d
    change_1y: Optional[float] = None    # 365d
    volume: Optional[float] = None       # total_volume (24h)
    circulating_supply: Optional[float] = None
    price_updated_at: Optional[datetime] = None
    categories_updated_at: Optional[datetime] = None

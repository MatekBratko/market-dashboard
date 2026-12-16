"""Curated universe of US stocks with sector + market-cap bucket tags.

Kept hardcoded so the Discover page does not need slow per-ticker `yf.info` lookups.
Market cap buckets are approximate snapshots — refresh occasionally:
  mega:  > $200B
  large: $10B – $200B
  mid:   $2B – $10B
  small: < $2B
"""

from typing import TypedDict


class UniverseEntry(TypedDict):
    symbol: str
    name: str
    sector: str
    cap_bucket: str  # mega | large | mid | small


UNIVERSE: list[UniverseEntry] = [
    # Technology
    {"symbol": "AAPL", "name": "Apple", "sector": "Technology", "cap_bucket": "mega"},
    {"symbol": "MSFT", "name": "Microsoft", "sector": "Technology", "cap_bucket": "mega"},
    {"symbol": "NVDA", "name": "NVIDIA", "sector": "Technology", "cap_bucket": "mega"},
    {"symbol": "AVGO", "name": "Broadcom", "sector": "Technology", "cap_bucket": "mega"},
    {"symbol": "ORCL", "name": "Oracle", "sector": "Technology", "cap_bucket": "mega"},
    {"symbol": "ADBE", "name": "Adobe", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "CRM", "name": "Salesforce", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "AMD", "name": "AMD", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "INTC", "name": "Intel", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "CSCO", "name": "Cisco", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "QCOM", "name": "Qualcomm", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "TXN", "name": "Texas Instruments", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "PLTR", "name": "Palantir", "sector": "Technology", "cap_bucket": "large"},
    {"symbol": "SNOW", "name": "Snowflake", "sector": "Technology", "cap_bucket": "large"},

    # Communication Services
    {"symbol": "GOOGL", "name": "Alphabet", "sector": "Communication Services", "cap_bucket": "mega"},
    {"symbol": "META", "name": "Meta Platforms", "sector": "Communication Services", "cap_bucket": "mega"},
    {"symbol": "NFLX", "name": "Netflix", "sector": "Communication Services", "cap_bucket": "large"},
    {"symbol": "DIS", "name": "Walt Disney", "sector": "Communication Services", "cap_bucket": "large"},
    {"symbol": "TMUS", "name": "T-Mobile", "sector": "Communication Services", "cap_bucket": "large"},
    {"symbol": "VZ", "name": "Verizon", "sector": "Communication Services", "cap_bucket": "large"},
    {"symbol": "CMCSA", "name": "Comcast", "sector": "Communication Services", "cap_bucket": "large"},

    # Consumer Discretionary
    {"symbol": "AMZN", "name": "Amazon", "sector": "Consumer Discretionary", "cap_bucket": "mega"},
    {"symbol": "TSLA", "name": "Tesla", "sector": "Consumer Discretionary", "cap_bucket": "mega"},
    {"symbol": "HD", "name": "Home Depot", "sector": "Consumer Discretionary", "cap_bucket": "large"},
    {"symbol": "MCD", "name": "McDonald's", "sector": "Consumer Discretionary", "cap_bucket": "large"},
    {"symbol": "NKE", "name": "Nike", "sector": "Consumer Discretionary", "cap_bucket": "large"},
    {"symbol": "SBUX", "name": "Starbucks", "sector": "Consumer Discretionary", "cap_bucket": "large"},
    {"symbol": "BKNG", "name": "Booking Holdings", "sector": "Consumer Discretionary", "cap_bucket": "large"},
    {"symbol": "LOW", "name": "Lowe's", "sector": "Consumer Discretionary", "cap_bucket": "large"},
    {"symbol": "TGT", "name": "Target", "sector": "Consumer Discretionary", "cap_bucket": "large"},

    # Consumer Staples
    {"symbol": "WMT", "name": "Walmart", "sector": "Consumer Staples", "cap_bucket": "mega"},
    {"symbol": "PG", "name": "Procter & Gamble", "sector": "Consumer Staples", "cap_bucket": "mega"},
    {"symbol": "COST", "name": "Costco", "sector": "Consumer Staples", "cap_bucket": "mega"},
    {"symbol": "KO", "name": "Coca-Cola", "sector": "Consumer Staples", "cap_bucket": "large"},
    {"symbol": "PEP", "name": "PepsiCo", "sector": "Consumer Staples", "cap_bucket": "large"},
    {"symbol": "MDLZ", "name": "Mondelez", "sector": "Consumer Staples", "cap_bucket": "large"},

    # Financials
    {"symbol": "BRK-B", "name": "Berkshire Hathaway", "sector": "Financials", "cap_bucket": "mega"},
    {"symbol": "JPM", "name": "JPMorgan Chase", "sector": "Financials", "cap_bucket": "mega"},
    {"symbol": "V", "name": "Visa", "sector": "Financials", "cap_bucket": "mega"},
    {"symbol": "MA", "name": "Mastercard", "sector": "Financials", "cap_bucket": "mega"},
    {"symbol": "BAC", "name": "Bank of America", "sector": "Financials", "cap_bucket": "large"},
    {"symbol": "WFC", "name": "Wells Fargo", "sector": "Financials", "cap_bucket": "large"},
    {"symbol": "GS", "name": "Goldman Sachs", "sector": "Financials", "cap_bucket": "large"},
    {"symbol": "MS", "name": "Morgan Stanley", "sector": "Financials", "cap_bucket": "large"},
    {"symbol": "AXP", "name": "American Express", "sector": "Financials", "cap_bucket": "large"},
    {"symbol": "BLK", "name": "BlackRock", "sector": "Financials", "cap_bucket": "large"},

    # Healthcare
    {"symbol": "LLY", "name": "Eli Lilly", "sector": "Healthcare", "cap_bucket": "mega"},
    {"symbol": "UNH", "name": "UnitedHealth", "sector": "Healthcare", "cap_bucket": "mega"},
    {"symbol": "JNJ", "name": "Johnson & Johnson", "sector": "Healthcare", "cap_bucket": "mega"},
    {"symbol": "ABBV", "name": "AbbVie", "sector": "Healthcare", "cap_bucket": "mega"},
    {"symbol": "MRK", "name": "Merck", "sector": "Healthcare", "cap_bucket": "large"},
    {"symbol": "PFE", "name": "Pfizer", "sector": "Healthcare", "cap_bucket": "large"},
    {"symbol": "TMO", "name": "Thermo Fisher", "sector": "Healthcare", "cap_bucket": "large"},
    {"symbol": "ABT", "name": "Abbott Labs", "sector": "Healthcare", "cap_bucket": "large"},
    {"symbol": "DHR", "name": "Danaher", "sector": "Healthcare", "cap_bucket": "large"},

    # Industrials
    {"symbol": "BA", "name": "Boeing", "sector": "Industrials", "cap_bucket": "large"},
    {"symbol": "CAT", "name": "Caterpillar", "sector": "Industrials", "cap_bucket": "large"},
    {"symbol": "GE", "name": "General Electric", "sector": "Industrials", "cap_bucket": "large"},
    {"symbol": "UPS", "name": "UPS", "sector": "Industrials", "cap_bucket": "large"},
    {"symbol": "HON", "name": "Honeywell", "sector": "Industrials", "cap_bucket": "large"},
    {"symbol": "RTX", "name": "RTX", "sector": "Industrials", "cap_bucket": "large"},
    {"symbol": "LMT", "name": "Lockheed Martin", "sector": "Industrials", "cap_bucket": "large"},
    {"symbol": "DE", "name": "Deere", "sector": "Industrials", "cap_bucket": "large"},

    # Energy
    {"symbol": "XOM", "name": "ExxonMobil", "sector": "Energy", "cap_bucket": "mega"},
    {"symbol": "CVX", "name": "Chevron", "sector": "Energy", "cap_bucket": "large"},
    {"symbol": "COP", "name": "ConocoPhillips", "sector": "Energy", "cap_bucket": "large"},
    {"symbol": "SLB", "name": "Schlumberger", "sector": "Energy", "cap_bucket": "large"},
    {"symbol": "OXY", "name": "Occidental Petroleum", "sector": "Energy", "cap_bucket": "large"},

    # Real Estate
    {"symbol": "PLD", "name": "Prologis", "sector": "Real Estate", "cap_bucket": "large"},
    {"symbol": "AMT", "name": "American Tower", "sector": "Real Estate", "cap_bucket": "large"},
    {"symbol": "EQIX", "name": "Equinix", "sector": "Real Estate", "cap_bucket": "large"},

    # Utilities
    {"symbol": "NEE", "name": "NextEra Energy", "sector": "Utilities", "cap_bucket": "large"},
    {"symbol": "DUK", "name": "Duke Energy", "sector": "Utilities", "cap_bucket": "large"},
    {"symbol": "SO", "name": "Southern Co.", "sector": "Utilities", "cap_bucket": "large"},

    # Materials
    {"symbol": "LIN", "name": "Linde", "sector": "Materials", "cap_bucket": "large"},
    {"symbol": "FCX", "name": "Freeport-McMoRan", "sector": "Materials", "cap_bucket": "large"},
    {"symbol": "NEM", "name": "Newmont", "sector": "Materials", "cap_bucket": "large"},

    # ETFs (broad-market context)
    {"symbol": "SPY", "name": "S&P 500 ETF", "sector": "ETF", "cap_bucket": "mega"},
    {"symbol": "QQQ", "name": "Nasdaq-100 ETF", "sector": "ETF", "cap_bucket": "mega"},
    {"symbol": "IWM", "name": "Russell 2000 ETF", "sector": "ETF", "cap_bucket": "large"},
    {"symbol": "DIA", "name": "Dow Jones ETF", "sector": "ETF", "cap_bucket": "large"},
]


SECTORS = sorted({u["sector"] for u in UNIVERSE})
CAP_BUCKETS = ["mega", "large", "mid", "small"]


def by_symbol() -> dict[str, UniverseEntry]:
    return {u["symbol"]: u for u in UNIVERSE}

"""Bootstrap of the S&P 500 constituent list.

Tries Wikipedia first (auto-updates as the index changes); falls back to the
curated UNIVERSE in `discover_universe.py` if Wikipedia is unreachable or its
table format changes.
"""

from __future__ import annotations

from .discover_universe import UNIVERSE

WIKI_URL = "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies"


def _from_wikipedia() -> list[dict]:
    """Scrape the constituent table. Returns [] if anything fails."""
    try:
        import pandas as pd  # noqa: WPS433  pandas is already a yfinance dep
    except ImportError:
        return []
    try:
        tables = pd.read_html(WIKI_URL)
    except Exception as e:
        print(f"[sp500] wikipedia fetch failed: {e}")
        return []
    if not tables:
        return []

    # First table holds the constituents. Column names are stable enough.
    df = tables[0]
    needed = {"Symbol", "Security", "GICS Sector"}
    if not needed.issubset(df.columns):
        # Fallback heuristic: take first three columns
        if df.shape[1] < 3:
            return []
        df = df.iloc[:, :3]
        df.columns = ["Symbol", "Security", "GICS Sector"]

    out: list[dict] = []
    for _, row in df.iterrows():
        sym = str(row["Symbol"]).strip().upper()
        # Wikipedia uses dot-class shares (BRK.B); yfinance expects dash (BRK-B)
        sym = sym.replace(".", "-")
        if not sym or sym == "NAN":
            continue
        out.append(
            {
                "symbol": sym,
                "name": str(row["Security"]).strip(),
                "sector": str(row["GICS Sector"]).strip(),
            }
        )
    return out


def _from_fallback() -> list[dict]:
    return [
        {"symbol": u["symbol"], "name": u["name"], "sector": u["sector"]}
        for u in UNIVERSE
    ]


def fetch_constituents() -> list[dict]:
    rows = _from_wikipedia()
    if rows:
        print(f"[sp500] loaded {len(rows)} tickers from Wikipedia")
        return rows
    fallback = _from_fallback()
    print(f"[sp500] using fallback list ({len(fallback)} tickers)")
    return fallback

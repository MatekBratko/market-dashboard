"""Multi-index seeding for the Discover universe.

Pulls constituent lists from Wikipedia for major global indices.
Each ticker is normalized to the symbol form yfinance expects.

Sources are deliberately broad so country filtering works out of the box.
Add a new index by extending INDEX_SOURCES.
"""

from __future__ import annotations

from typing import Callable, Optional

INDEX_SOURCES: list[dict] = [
    {
        "name": "S&P 500",
        "country": "US",
        "currency": "USD",
        "url": "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies",
        "table_idx": 0,
        "symbol_col_candidates": ["Symbol", "Ticker", "Ticker symbol"],
        "name_col_candidates": ["Security", "Company"],
        "sector_col_candidates": ["GICS Sector", "Sector"],
        "suffix": "",
        "dot_to_dash": True,
    },
    {
        "name": "DAX",
        "country": "DE",
        "currency": "EUR",
        "url": "https://en.wikipedia.org/wiki/DAX",
        "table_idx": 4,
        "symbol_col_candidates": ["Ticker", "Symbol"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["Prime Standard Sector", "Sector", "GICS Sector"],
        "suffix": ".DE",
        "dot_to_dash": False,
    },
    {
        "name": "FTSE 100",
        "country": "GB",
        "currency": "GBP",
        "url": "https://en.wikipedia.org/wiki/FTSE_100_Index",
        "table_idx": 4,
        "symbol_col_candidates": ["EPIC", "Ticker", "Symbol"],
        "name_col_candidates": ["Company"],
        "sector_col_candidates": ["FTSE Industry Classification Benchmark sector", "Sector"],
        "suffix": ".L",
        "dot_to_dash": False,
    },
    {
        "name": "CAC 40",
        "country": "FR",
        "currency": "EUR",
        "url": "https://en.wikipedia.org/wiki/CAC_40",
        "table_idx": 4,
        "symbol_col_candidates": ["Ticker", "Symbol"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["GICS Sector", "Sector"],
        "suffix": ".PA",
        "dot_to_dash": False,
    },
    {
        "name": "AEX",
        "country": "NL",
        "currency": "EUR",
        "url": "https://en.wikipedia.org/wiki/AEX_index",
        "table_idx": 2,
        "symbol_col_candidates": ["Ticker symbol", "Ticker", "Symbol"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["ICB Industry", "Industry", "Sector"],
        "suffix": ".AS",
        "dot_to_dash": False,
    },
    {
        "name": "SMI",
        "country": "CH",
        "currency": "CHF",
        "url": "https://en.wikipedia.org/wiki/Swiss_Market_Index",
        "table_idx": 2,
        "symbol_col_candidates": ["Ticker", "Symbol"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["Sector", "ICB Sector"],
        "suffix": ".SW",
        "dot_to_dash": False,
    },
    {
        "name": "IBEX 35",
        "country": "ES",
        "currency": "EUR",
        "url": "https://en.wikipedia.org/wiki/IBEX_35",
        "table_idx": 2,
        "symbol_col_candidates": ["Ticker", "Symbol"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["ICB Industry", "Sector"],
        "suffix": ".MC",
        "dot_to_dash": False,
    },
    {
        "name": "Hang Seng",
        "country": "HK",
        "currency": "HKD",
        "url": "https://en.wikipedia.org/wiki/Hang_Seng_Index",
        "table_idx": 2,
        "symbol_col_candidates": ["Ticker", "Symbol", "Stock code"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["Industry", "Sector"],
        "suffix": ".HK",
        "dot_to_dash": False,
        "pad_to": 4,
    },
    {
        "name": "S&P/TSX 60",
        "country": "CA",
        "currency": "CAD",
        "url": "https://en.wikipedia.org/wiki/S%26P/TSX_60",
        "table_idx": 0,
        "symbol_col_candidates": ["Symbol", "Ticker"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["GICS Sector", "Sector"],
        "suffix": ".TO",
        "dot_to_dash": False,
    },
    {
        "name": "FTSE MIB",
        "country": "IT",
        "currency": "EUR",
        "url": "https://en.wikipedia.org/wiki/FTSE_MIB",
        "table_idx": 1,
        "symbol_col_candidates": ["Ticker", "Symbol"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["ICB Sector", "Sector"],
        "suffix": ".MI",
        "dot_to_dash": False,
    },
    {
        "name": "ASX 200",
        "country": "AU",
        "currency": "AUD",
        "url": "https://en.wikipedia.org/wiki/S%26P/ASX_200",
        "table_idx": 2,
        "symbol_col_candidates": ["Code", "Ticker", "Symbol"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["Sector", "GICS Sector"],
        "suffix": ".AX",
        "dot_to_dash": False,
    },
    {
        "name": "KOSPI 50",
        "country": "KR",
        "currency": "KRW",
        "url": "https://en.wikipedia.org/wiki/KOSPI",
        "table_idx": 2,
        "symbol_col_candidates": ["Ticker", "Symbol", "Code"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["Sector"],
        "suffix": ".KS",
        "dot_to_dash": False,
        "pad_to": 6,
    },
    {
        "name": "TA-35",
        "country": "IL",
        "currency": "ILS",
        "url": "https://en.wikipedia.org/wiki/TA-35_Index",
        "table_idx": 1,
        "symbol_col_candidates": ["Symbol", "Ticker"],
        "name_col_candidates": ["Corporation", "Company", "Name"],
        "sector_col_candidates": ["Industry", "Sector"],
        "suffix": ".TA",
        "dot_to_dash": False,
    },
    {
        "name": "NIFTY 50",
        "country": "IN",
        "currency": "INR",
        "url": "https://en.wikipedia.org/wiki/NIFTY_50",
        "table_idx": 1,
        "symbol_col_candidates": ["Symbol", "Ticker"],
        "name_col_candidates": ["Company", "Name"],
        "sector_col_candidates": ["Sector"],
        "suffix": ".NS",
        "dot_to_dash": False,
    },
]


def _read_tables(url: str):
    """Fetch the HTML through httpx with a browser UA (Wikipedia blocks
    pandas's default User-Agent), then let pandas parse the tables."""
    try:
        import pandas as pd
    except ImportError:
        return None
    try:
        import httpx
        from io import StringIO
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/123.0.0.0 Safari/537.36"
            ),
            "Accept-Language": "en-US,en;q=0.9",
        }
        with httpx.Client(timeout=20.0, headers=headers, follow_redirects=True) as c:
            r = c.get(url)
            r.raise_for_status()
            html = r.text
        return pd.read_html(StringIO(html))
    except Exception as e:
        print(f"[indices] read_html failed for {url}: {e}", flush=True)
        return None


def _first_matching(cols: list, candidates: list[str]):
    """Find a matching column. Returns the actual column key (string or
    tuple, for MultiIndex) so the caller can index df[col]."""
    # Exact match
    for c in candidates:
        if c in cols:
            return c
    # Lowercased / stripped match
    norm = {str(c).strip().lower(): c for c in cols}
    for c in candidates:
        key = c.strip().lower()
        if key in norm:
            return norm[key]
    # Substring match (e.g. "Company" matches "Company name")
    for cand in candidates:
        key = cand.strip().lower()
        for raw in cols:
            label = str(raw).strip().lower()
            if key in label:
                return raw
    return None


def _table_with_columns(tables, want_cols: list[list[str]]):
    """Pick the first table that contains a match for every column-candidate list."""
    for df in tables:
        cols = list(df.columns)
        if all(_first_matching(cols, cands) for cands in want_cols):
            return df
    return None


# Known yfinance exchange suffixes — used to distinguish "AIR.PA" (Paris-listed)
# from "BT.A" (BT Group class A, exchange is determined separately).
KNOWN_EXCHANGE_SUFFIXES = {
    "PA", "DE", "L", "T", "AS", "MI", "HK", "AX", "TO", "V",
    "NS", "BO", "SI", "SW", "BR", "MC", "ST", "OL", "HE", "VI",
    "IS", "KS", "KQ", "BK", "MX", "TA", "AT", "SA", "NZ", "JK",
    "KL", "JO", "TW", "TWO", "F", "BE", "HM", "MU", "SG", "DU",
}


_EXCHANGE_PREFIX = (
    "SEHK:", "TYO:", "LON:", "FRA:", "PAR:", "AMS:", "SWX:", "MAD:",
    "TSE:", "KRX:", "NSE:", "BSE:", "TASE:", "ASX:",
)


def _normalize_symbol(
    raw: str, suffix: str, dot_to_dash: bool, pad_to: int = 0
) -> str:
    s = str(raw).strip().upper()
    # Some wiki tables prefix the symbol with the exchange code ("SEHK: 700").
    # Strip that — including the non-breaking space that often follows.
    s = s.replace("\xa0", " ")
    for p in _EXCHANGE_PREFIX:
        if s.startswith(p):
            s = s[len(p):].strip()
            break
    # If the symbol already carries our suffix, strip it before re-normalizing
    # — otherwise zero-padding or class-share conversion will mis-fire.
    if suffix and s.endswith(suffix):
        s = s[: -len(suffix)]
    if not s or s == "NAN":
        return ""
    if dot_to_dash:
        s = s.replace(".", "-")
    if pad_to and s.isdigit():
        s = s.zfill(pad_to)
    if suffix:
        if "." in s:
            tail = s.rsplit(".", 1)[1]
            if tail in KNOWN_EXCHANGE_SUFFIXES:
                return s
            s = s.replace(".", "-")
        s = f"{s}{suffix}"
    return s


def _flatten_columns(df):
    """If a DataFrame has a MultiIndex column, collapse it to the last level
    (Wikipedia sometimes wraps real column names in a 'Components' header)."""
    try:
        import pandas as pd
    except ImportError:
        return df
    if isinstance(df.columns, pd.MultiIndex):
        df = df.copy()
        df.columns = [c[-1] if isinstance(c, tuple) else c for c in df.columns]
    return df


def fetch_index(src: dict) -> list[dict]:
    tables = _read_tables(src["url"])
    if not tables:
        return []
    tables = [_flatten_columns(t) for t in tables]
    want = [src["symbol_col_candidates"], src["name_col_candidates"]]
    df = _table_with_columns(tables, want)
    if df is None:
        # As a last resort try the configured index, but tolerate it missing.
        try:
            df = tables[src["table_idx"]]
        except IndexError:
            return []
    sym_col = _first_matching(list(df.columns), src["symbol_col_candidates"])
    name_col = _first_matching(list(df.columns), src["name_col_candidates"])
    sector_col = _first_matching(list(df.columns), src["sector_col_candidates"])
    if not sym_col or not name_col:
        return []
    out: list[dict] = []
    suffix = src.get("suffix", "")
    dot_to_dash = src.get("dot_to_dash", False)
    pad_to = src.get("pad_to", 0)
    for _, row in df.iterrows():
        sym = _normalize_symbol(row[sym_col], suffix, dot_to_dash, pad_to)
        if not sym:
            continue
        out.append(
            {
                "symbol": sym,
                "name": str(row[name_col]).strip() if name_col else "",
                "sector": str(row[sector_col]).strip() if sector_col else "",
                "country": src["country"],
                "currency": src["currency"],
                "index_source": src["name"],
            }
        )
    return out


def _static_nikkei() -> list[dict]:
    from .indices_static import NIKKEI_TOP
    return [
        {**r, "country": "JP", "currency": "JPY", "index_source": "Nikkei 225"}
        for r in NIKKEI_TOP
    ]


def _static_global_notable() -> list[dict]:
    from .indices_static import GLOBAL_NOTABLE
    out: list[dict] = []
    for r in GLOBAL_NOTABLE:
        out.append(
            {
                "symbol": r["symbol"],
                "name": r.get("name", ""),
                "sector": r.get("sector", ""),
                "country": r.get("country", ""),
                "currency": "",
                "index_source": "Global notable",
            }
        )
    return out


def _static_etfs() -> list[dict]:
    from .indices_static import ETFS
    return [
        {
            "symbol": r["symbol"],
            "name": r["name"],
            "sector": r.get("sector", "ETF"),
            "country": r.get("country", ""),
            "currency": r.get("currency", ""),
            "index_source": "ETFs",
        }
        for r in ETFS
    ]


def _static_slovenia() -> list[dict]:
    from .indices_static import SLOVENIA
    return [
        {
            "symbol": r["symbol"],
            "name": r["name"],
            "sector": r.get("sector", ""),
            "country": "SI",
            "currency": "EUR",
            "index_source": "SBITOP",
        }
        for r in SLOVENIA
    ]


def _static_vwce() -> list[dict]:
    from .indices_static import VWCE_TOP_100
    return [
        {
            "symbol": r["symbol"],
            "name": r["name"],
            "sector": r.get("sector", ""),
            "country": r.get("country", ""),
            "currency": "",
            "index_source": "VWCE Top 100",
        }
        for r in VWCE_TOP_100
    ]


def fetch_all() -> list[dict]:
    """Aggregate constituents across all configured indices.

    Rows are NOT deduped by symbol — the seed worker handles multi-index
    membership, so a stock present in both S&P 500 and VWCE Top 100 ends up
    with `index_source = "S&P 500, VWCE Top 100"` rather than being silently
    dropped when the second list re-encounters it.
    """
    out: list[dict] = []
    seen_in_source: dict[str, set[str]] = {}

    def _push(label: str, rows: list[dict]) -> None:
        added = 0
        bucket = seen_in_source.setdefault(label, set())
        for r in rows:
            if r["symbol"] in bucket:
                continue
            bucket.add(r["symbol"])
            out.append(r)
            added += 1
        print(f"[indices] {label}: +{added} (raw={len(rows)})", flush=True)

    for src in INDEX_SOURCES:
        _push(src["name"], fetch_index(src))

    # Hardcoded supplements: Nikkei top 70 (EN wiki has no constituents table)
    # plus a curated list of global heavyweights (TSMC, Samsung, BABA, etc.).
    _push("Nikkei 225 (static)", _static_nikkei())
    _push("Global notable (static)", _static_global_notable())
    _push("ETFs (static)", _static_etfs())
    _push("Slovenia (static)", _static_slovenia())
    _push("VWCE Top 100 (static)", _static_vwce())

    return out

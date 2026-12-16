"""One-shot: convert all `market_cap` values from each stock's local
currency to USD using current FX rates.

Run from apps/api with the venv active:
    .venv/Scripts/python.exe scripts/normalize_marketcaps.py            # dry-run
    .venv/Scripts/python.exe scripts/normalize_marketcaps.py --apply    # write

Safe to run repeatedly only if you also clear/track which rows have already
been normalized. By default this script considers every row in-place, so
running --apply twice would double-convert. Use the included audit table
to track or just take the dry-run output seriously before applying.
"""

from __future__ import annotations

import sys
from datetime import datetime

import yfinance as yf
from sqlmodel import Session, select

from app.db import engine
from app.models import StockSnapshot

CURRENCIES = [
    "JPY", "INR", "GBP", "EUR", "CAD", "AUD", "HKD", "CNY", "KRW", "TWD",
    "SGD", "CHF", "SEK", "NOK", "DKK", "BRL", "MXN", "ZAR", "ILS", "PLN",
    "TRY", "THB", "IDR", "MYR", "PHP", "NZD",
]


def fetch_fx() -> dict[str, float]:
    pairs = [f"{c}USD=X" for c in CURRENCIES]
    data = yf.download(
        tickers=" ".join(pairs),
        period="5d",
        interval="1d",
        group_by="ticker",
        progress=False,
        threads=True,
    )
    rates: dict[str, float] = {"USD": 1.0}
    for cur in CURRENCIES:
        try:
            df = data[f"{cur}USD=X"]
            closes = df["Close"].dropna()
            if len(closes) > 0:
                rates[cur] = float(closes.iloc[-1])
        except Exception:
            pass
    return rates


def main() -> None:
    apply = "--apply" in sys.argv
    print(f"[normalize] {'APPLY' if apply else 'DRY-RUN'} mode")
    print("[normalize] fetching FX rates...")
    rates = fetch_fx()
    print(f"[normalize] got {len(rates)} rates: " +
          ", ".join(f"{k}={v:.5g}" for k, v in sorted(rates.items())))
    print()

    skipped_usd = 0
    skipped_no_rate = 0
    converted = 0
    skipped_no_currency = 0
    with Session(engine) as s:
        rows = list(s.exec(select(StockSnapshot).where(StockSnapshot.market_cap != None)))  # noqa: E711
        for r in rows:
            cur = (r.currency or "").upper()
            if not cur:
                skipped_no_currency += 1
                continue
            if cur == "USD":
                skipped_usd += 1
                continue
            rate = rates.get(cur)
            if not rate:
                skipped_no_rate += 1
                print(f"  SKIP {r.symbol}: no FX rate for {cur}")
                continue
            old = r.market_cap
            new = old * rate
            print(
                f"  {r.symbol:12s} {cur:3s}  "
                f"{old:>20,.0f} -> ${new:>18,.0f}"
            )
            if apply:
                r.market_cap = new
                s.add(r)
            converted += 1
        if apply:
            s.commit()
            print("[normalize] committed.")

    print()
    print(f"Converted:           {converted}")
    print(f"Skipped (USD):       {skipped_usd}")
    print(f"Skipped (no rate):   {skipped_no_rate}")
    print(f"Skipped (no curr):   {skipped_no_currency}  (info not yet refreshed)")
    if not apply:
        print()
        print("Re-run with --apply to write these changes.")


if __name__ == "__main__":
    main()

# market-dashboard

A self-hosted market dashboard for stocks, crypto, commodities and the Slovenian
housing market.

- **Backend:** FastAPI + SQLModel (SQLite), background refresh workers, WebSocket live prices (`apps/api`)
- **Frontend:** Next.js (App Router) + Tailwind, hand-rolled SVG charts (`apps/web`)

## Features

- **Charts** – multi-pane candlestick layout (1/2/4 panes) with timeframes, watchlists and per-symbol alerts
- **Discover** – screeners for stocks, crypto and commodities with sector/market-cap filters
- **Analytics** – index ribbon, asset-class returns, sector roll-up, correlation matrix, sentiment gauges, economic calendar
- **Housing** – Slovenian NUTS-3 choropleth (GURS ETN transaction data), housing price index, ECB mortgage rates
- **Alerts** – price alerts for stocks and crypto, optional Telegram notifications
- CSV / print export of tables

## Running locally

Requirements: Python 3.11+, Node 18+.

```bash
# API (port 8000) – run from apps/api so the SQLite file lives there
cd apps/api
python -m venv .venv
.venv/Scripts/pip install -e .      # or: uv sync
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000
```

```bash
# Web (port 3000) – from the repository root
npm install
npm run dev:web
```

Open <http://localhost:3000>. API docs: <http://localhost:8000/docs>.

Copy `.env.example` to `.env` (and `apps/web/.env.local.example` to `apps/web/.env.local`).
All keys are optional: Telegram alerts and the FRED housing series are disabled when empty.

On first start the refresh workers (yfinance, GURS, mortgage rates) populate the
database; the API can be slow for the first ~30–60 s.

## License

MIT, see [LICENSE](LICENSE).

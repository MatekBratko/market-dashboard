"use client";

import { useEffect, useMemo, useState } from "react";

import { ExportButtons } from "@/components/ExportButtons";
import { Heatmap, type HeatmapItem } from "@/components/Heatmap";
import { SymbolSearch } from "@/components/SymbolSearch";
import { api } from "@/lib/api";
import {
  downloadCsv,
  exportStamp,
  printToPdf,
  type CsvColumn,
} from "@/lib/export";
import type { Watchlist } from "@/lib/types";

type Timeframe = "1h" | "4h" | "1d" | "3d" | "1w" | "1m";

const TIMEFRAMES: Timeframe[] = ["1h", "4h", "1d", "3d", "1w", "1m"];

// Index-source values that are actually ETF holdings (i.e. "stocks held by
// this ETF") rather than market indices. They belong in the ETF dropdown.
const ETF_HOLDINGS = new Set(["VWCE Top 100"]);

const TF_FIELD: Record<Timeframe, keyof DiscoverItem> = {
  "1h": "change_1h",
  "4h": "change_4h",
  "1d": "change_pct",
  "3d": "change_3d",
  "1w": "change_1w",
  "1m": "change_1m",
};

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return Math.round((t - startOfToday.getTime()) / 86400000);
}

function formatEarnings(iso: string | null): string {
  const d = daysUntil(iso);
  if (d === null) return "—";
  if (d < 0) return "—";
  if (d === 0) return "today";
  if (d === 1) return "1d";
  if (d < 14) return `${d}d`;
  const weeks = Math.round(d / 7);
  if (weeks < 8) return `${weeks}w`;
  const months = Math.round(d / 30);
  return `${months}mo`;
}

type DiscoverItem = {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  country: string;
  continent?: string;
  currency: string;
  index_source: string;
  market_cap: number | null;
  cap_bucket: "mega" | "large" | "mid" | "small" | "unknown";
  price: number | null;
  prev_close: number | null;
  change_pct: number | null;
  change_1h: number | null;
  change_4h: number | null;
  change_3d: number | null;
  change_1w: number | null;
  change_1m: number | null;
  volume: number | null;
  next_earnings_date: string | null;
  price_updated_at: string | null;
  info_updated_at: string | null;
  intraday_updated_at: string | null;
};

type DiscoverResponse = {
  asset_type: "stock";
  items: DiscoverItem[];
  last_update: string | null;
  count: number;
};

// Raw numbers rather than the formatted/converted table strings — a CSV is
// read by a spreadsheet, so native price + currency and USD market cap stay
// unambiguous regardless of the display-currency toggle.
const CSV_COLUMNS: CsvColumn<DiscoverItem>[] = [
  { header: "Symbol", value: (i) => i.symbol },
  { header: "Name", value: (i) => i.name },
  { header: "Sector", value: (i) => i.sector },
  { header: "Industry", value: (i) => i.industry },
  { header: "Country", value: (i) => i.country },
  { header: "Index source", value: (i) => i.index_source },
  { header: "Currency", value: (i) => i.currency },
  { header: "Price", value: (i) => i.price },
  { header: "Prev close", value: (i) => i.prev_close },
  { header: "Change 1h %", value: (i) => i.change_1h },
  { header: "Change 4h %", value: (i) => i.change_4h },
  { header: "Change 1d %", value: (i) => i.change_pct },
  { header: "Change 3d %", value: (i) => i.change_3d },
  { header: "Change 1w %", value: (i) => i.change_1w },
  { header: "Change 1m %", value: (i) => i.change_1m },
  { header: "Volume", value: (i) => i.volume },
  { header: "Market cap (USD)", value: (i) => i.market_cap },
  { header: "Cap bucket", value: (i) => i.cap_bucket },
  { header: "Next earnings", value: (i) => i.next_earnings_date ?? "" },
  { header: "Price updated at", value: (i) => i.price_updated_at ?? "" },
];

type CountryGroup = { continent: string; countries: string[] };

type DiscoverMeta = {
  sectors: string[];
  countries: string[];
  countries_grouped: CountryGroup[];
  indices: string[];
  cap_buckets: string[];
};

type SortKey = "change_tf" | "price" | "volume" | "symbol" | "market_cap" | "earnings";
type SortDir = "asc" | "desc";

const CAP_LABEL: Record<string, string> = {
  mega: "Mega ($200B+)",
  large: "Large ($10–200B)",
  mid: "Mid ($2–10B)",
  small: "Small (<$2B)",
  unknown: "Unknown",
};

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  CAD: "C$",
  AUD: "A$",
  HKD: "HK$",
  CNY: "¥",
};

type DisplayCurrency = "native" | "USD" | "EUR";

/** Convert `value` from `fromCcy` to `targetCcy` using rates where
 *  `rates[XXX]` = USD per 1 unit of XXX. Returns null if conversion isn't
 *  possible (missing rate). */
function convertCurrency(
  value: number,
  fromCcy: string,
  targetCcy: string,
  rates: Record<string, number>,
): number | null {
  const from = (fromCcy || "USD").toUpperCase();
  const to = targetCcy.toUpperCase();
  if (from === to) return value;
  const fromRate = rates[from];
  const toRate = rates[to];
  if (!fromRate || !toRate) return null;
  // value (FROM) * fromRate (USD/FROM) = USD; / toRate (USD/TO) = TO
  return (value * fromRate) / toRate;
}

function formatPrice(
  p: number | null,
  currency: string | undefined,
  displayCcy: DisplayCurrency,
  rates: Record<string, number>,
) {
  if (p === null) return "—";
  let displayed = p;
  let code = (currency || "").toUpperCase();
  if (displayCcy !== "native") {
    const converted = convertCurrency(p, code, displayCcy, rates);
    if (converted === null) return "—";
    displayed = converted;
    code = displayCcy;
  }
  let body: string;
  if (displayed >= 1000) body = displayed.toLocaleString(undefined, { maximumFractionDigits: 2 });
  else if (displayed >= 1) body = displayed.toFixed(2);
  else body = displayed.toPrecision(4);
  const sym = CURRENCY_SYMBOL[code];
  if (sym) return `${sym}${body}`;
  if (code) return `${body} ${code}`;
  return body;
}

function formatVolume(v: number | null) {
  if (v === null) return "—";
  if (v >= 1e9) return (v / 1e9).toFixed(2) + "B";
  if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(1) + "K";
  return v.toFixed(0);
}

function formatMarketCap(
  v: number | null,
  displayCcy: DisplayCurrency,
  rates: Record<string, number>,
) {
  if (v === null) return "—";
  // market_cap is always stored USD-normalized.
  let displayed = v;
  let sym = "$";
  if (displayCcy === "EUR") {
    const converted = convertCurrency(v, "USD", "EUR", rates);
    if (converted === null) return "—";
    displayed = converted;
    sym = "€";
  }
  if (displayed >= 1e12) return sym + (displayed / 1e12).toFixed(2) + "T";
  if (displayed >= 1e9) return sym + (displayed / 1e9).toFixed(2) + "B";
  if (displayed >= 1e6) return sym + (displayed / 1e6).toFixed(1) + "M";
  return sym + displayed.toFixed(0);
}

function timeAgo(iso: string | null) {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "never";
  // Exact local clock time, so "2h ago" also tells you *when* at a glance.
  const clock = new Date(t).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  const diff = Math.max(0, Date.now() - t);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return `just now (${clock})`;
  if (mins < 60) return `${mins}m ago (${clock})`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago (${clock})`;
  const days = Math.floor(hours / 24);
  // Older than a day — the date is more useful than the clock time.
  const stamp = new Date(t).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${days}d ago (${stamp})`;
}

export function StockDiscover() {
  const [meta, setMeta] = useState<DiscoverMeta | null>(null);
  const [items, setItems] = useState<DiscoverItem[]>([]);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [addedKeys, setAddedKeys] = useState<Set<string>>(new Set());

  const [tf, setTf] = useState<Timeframe>("1d");
  const [sectorFilter, setSectorFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [indexFilter, setIndexFilter] = useState<string>("all");
  const [etfFilter, setEtfFilter] = useState<string>("all");
  const [capFilter, setCapFilter] = useState<string>("all");
  const [minChange, setMinChange] = useState<string>("");
  const [maxChange, setMaxChange] = useState<string>("");
  const [earningsSoon, setEarningsSoon] = useState<boolean>(false);
  const [search, setSearch] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("change_tf");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [view, setView] = useState<"table" | "heatmap">("table");
  const [displayCcy, setDisplayCcy] = useState<DisplayCurrency>("native");
  const [fxRates, setFxRates] = useState<Record<string, number>>({});

  const load = async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const [m, snap, wls] = await Promise.all([
        api.discoverMeta<DiscoverMeta>(),
        api.discover<DiscoverResponse>(),
        api.listWatchlists<Watchlist[]>(),
      ]);
      setMeta(m);
      setItems(snap.items);
      setLastUpdate(snap.last_update);
      setWatchlists(wls);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
    api
      .fxRates<{ base: string; rates: Record<string, number> }>()
      .then((r) => setFxRates(r.rates ?? {}))
      .catch(() => setFxRates({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onDocClick = () => setOpenMenu(null);
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [openMenu]);

  const tfField = TF_FIELD[tf];

  const getChange = (it: DiscoverItem): number | null => {
    const v = it[tfField];
    return typeof v === "number" ? v : null;
  };

  const filtered = useMemo(() => {
    let out = items;
    if (sectorFilter !== "all") out = out.filter((i) => i.sector === sectorFilter);
    if (countryFilter !== "all") out = out.filter((i) => i.country === countryFilter);
    if (indexFilter !== "all")
      out = out.filter((i) =>
        (i.index_source || "")
          .split(",")
          .map((s) => s.trim())
          .includes(indexFilter),
      );
    if (etfFilter !== "all")
      out = out.filter((i) =>
        (i.index_source || "")
          .split(",")
          .map((s) => s.trim())
          .includes(etfFilter),
      );
    if (capFilter !== "all") out = out.filter((i) => i.cap_bucket === capFilter);
    const minC = parseFloat(minChange);
    const maxC = parseFloat(maxChange);
    if (Number.isFinite(minC))
      out = out.filter((i) => {
        const v = getChange(i);
        return v !== null && v >= minC;
      });
    if (Number.isFinite(maxC))
      out = out.filter((i) => {
        const v = getChange(i);
        return v !== null && v <= maxC;
      });
    if (earningsSoon)
      out = out.filter((i) => {
        const d = daysUntil(i.next_earnings_date);
        return d !== null && d >= 0 && d <= 7;
      });
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      out = out.filter(
        (i) =>
          i.symbol.toLowerCase().includes(q) ||
          i.name.toLowerCase().includes(q),
      );
    }
    const dir = sortDir === "asc" ? 1 : -1;
    out = [...out].sort((a, b) => {
      let av: string | number | null;
      let bv: string | number | null;
      if (sortKey === "change_tf") {
        av = getChange(a);
        bv = getChange(b);
      } else if (sortKey === "earnings") {
        av = daysUntil(a.next_earnings_date);
        bv = daysUntil(b.next_earnings_date);
      } else {
        av = a[sortKey as keyof DiscoverItem] as string | number | null;
        bv = b[sortKey as keyof DiscoverItem] as string | number | null;
      }
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === "string" && typeof bv === "string") {
        return av.localeCompare(bv) * dir;
      }
      return ((av as number) - (bv as number)) * dir;
    });
    return out;
  }, [
    items,
    sectorFilter,
    countryFilter,
    indexFilter,
    etfFilter,
    capFilter,
    minChange,
    maxChange,
    earningsSoon,
    search,
    sortKey,
    sortDir,
    tfField,
  ]);

  const heatmapItems = useMemo<HeatmapItem[]>(() => {
    return filtered
      .filter((it) => it.market_cap && it.market_cap > 0)
      .map((it) => {
        const change = getChange(it);
        return {
          key: it.symbol,
          label: it.symbol,
          sublabel: it.name,
          group: it.sector || "Other",
          value: it.market_cap!,
          change,
          href: `https://finance.yahoo.com/quote/${encodeURIComponent(it.symbol)}`,
          title: `${it.symbol} · ${it.name}\n${it.sector || "—"}\n${change === null ? "—" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}`,
        };
      });
  }, [filtered, tfField]);

  const topGainer = useMemo(() => {
    const valid = items
      .map((i) => ({ i, v: getChange(i) }))
      .filter((x) => x.v !== null);
    if (!valid.length) return null;
    return [...valid].sort((a, b) => (b.v ?? 0) - (a.v ?? 0))[0].i;
  }, [items, tfField]);

  const topLoser = useMemo(() => {
    const valid = items
      .map((i) => ({ i, v: getChange(i) }))
      .filter((x) => x.v !== null);
    if (!valid.length) return null;
    return [...valid].sort((a, b) => (a.v ?? 0) - (b.v ?? 0))[0].i;
  }, [items, tfField]);

  const setSort = (k: SortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "symbol" ? "asc" : "desc");
    }
  };

  const sortIndicator = (k: SortKey) =>
    sortKey === k ? (sortDir === "asc" ? "▲" : "▼") : "";

  const addToWatchlist = async (item: DiscoverItem, wid: number) => {
    try {
      await api.addItem(wid, item.symbol, "stock");
      setAddedKeys((s) => new Set(s).add(`${wid}:${item.symbol}`));
    } catch (e) {
      console.error(e);
    } finally {
      setOpenMenu(null);
    }
  };

  const handleAddTicker = async (symbol: string) => {
    setAdding(true);
    setError(null);
    try {
      await api.discoverAdd(symbol);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add ticker");
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveTicker = async (symbol: string) => {
    if (!confirm(`Remove ${symbol} from Discover?`)) return;
    try {
      await api.discoverDelete(symbol);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove ticker");
    }
  };

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-slate-800 px-6 py-4">
        <div className="flex items-end justify-between flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2 pb-2">
              <a
                href="https://finance.yahoo.com"
                target="_blank"
                rel="noopener noreferrer"
                title="Price, volume, sector and market-cap data come from Yahoo Finance via the yfinance library. Index constituents are scraped from Wikipedia."
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30 text-[10px] font-semibold uppercase tracking-wider hover:bg-violet-500/25 transition"
              >
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12c3 0 6-9 9-9s6 9 9 9-6 9-9 9-6-9-9-9z" />
                </svg>
                Yahoo Finance
              </a>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {items.length
                ? `${items.length} tickers • last refresh ${timeAgo(lastUpdate)} • refreshes every 1h`
                : loading
                ? "Loading..."
                : "No data yet — the discover worker hasn't completed its first refresh."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ExportButtons
              onCsv={() =>
                downloadCsv(
                  `discover_stocks_${exportStamp()}.csv`,
                  CSV_COLUMNS,
                  filtered,
                )
              }
              onPdf={() => printToPdf(`discover_stocks_${exportStamp()}`)}
              disabled={filtered.length === 0}
              csvTitle={`Download the ${filtered.length} filtered tickers as CSV`}
              pdfTitle="Print the current view — pick “Save as PDF” as the destination"
            />
            <div className="w-72 print-hide">
              <SymbolSearch
                assetType="stock"
                placeholder="Add ticker (any country)…"
                onPick={(symbol) => handleAddTicker(symbol)}
              />
            </div>
            <button
              onClick={() => load(true)}
              disabled={refreshing || loading || adding}
              className="print-hide inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-slate-700 hover:border-slate-500 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={refreshing || adding ? "animate-spin" : ""} aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
              {adding ? "Adding..." : refreshing ? "Reloading..." : "Reload"}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 mt-4">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-2">
            Change over:
          </span>
          {TIMEFRAMES.map((t) => (
            <button
              key={t}
              onClick={() => setTf(t)}
              className={`px-2.5 py-1 text-xs font-semibold rounded transition ${
                tf === t
                  ? "bg-blue-500/20 text-blue-300 ring-1 ring-blue-500/40"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
              }`}
            >
              {t}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <div className="inline-flex rounded-md bg-slate-900 p-0.5 ring-1 ring-slate-800">
              {(
                [
                  { value: "native", label: "Native" },
                  { value: "USD", label: "USD" },
                  { value: "EUR", label: "EUR" },
                ] as { value: DisplayCurrency; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setDisplayCcy(opt.value)}
                  title={
                    opt.value === "native"
                      ? "Show prices in each stock's native currency"
                      : `Convert all prices and market caps to ${opt.value}`
                  }
                  className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider rounded transition ${
                    displayCcy === opt.value
                      ? "bg-slate-800 text-slate-100"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="inline-flex rounded-md bg-slate-900 p-0.5 ring-1 ring-slate-800">
              {(["table", "heatmap"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider rounded transition ${
                    view === v
                      ? "bg-slate-800 text-slate-100"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex gap-3 mt-3">
            <div className="flex-1 rounded-md border border-slate-800 h-[56px]" />
            <div className="flex-1 rounded-md border border-slate-800 h-[56px]" />
          </div>
        ) : (
          (topGainer || topLoser) && (
            <div className="flex gap-3 mt-3">
              {topGainer && (
                <div className="flex-1 rounded-md border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-400/70">
                    Top gainer ({tf})
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-semibold">{topGainer.symbol}</span>
                    <span className="text-xs text-slate-400 truncate">{topGainer.name}</span>
                    <span className="ml-auto font-mono text-emerald-300">
                      +{(getChange(topGainer) ?? 0).toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}
              {topLoser && (
                <div className="flex-1 rounded-md border border-rose-500/20 bg-rose-500/5 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-rose-400/70">
                    Top loser ({tf})
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-semibold">{topLoser.symbol}</span>
                    <span className="text-xs text-slate-400 truncate">{topLoser.name}</span>
                    <span className="ml-auto font-mono text-rose-300">
                      {(getChange(topLoser) ?? 0).toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )
        )}
      </div>

      <div className="print-hide border-b border-slate-800 px-6 py-3 flex flex-wrap items-end gap-3 text-xs min-h-[64px]">
        {loading && items.length === 0 ? null : (
        <>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            Search
          </label>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Symbol or name"
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 w-44 focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            Country
          </label>
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.countries_grouped?.length
              ? meta.countries_grouped.map((g) => (
                  <optgroup key={g.continent} label={g.continent}>
                    {g.countries.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </optgroup>
                ))
              : meta?.countries.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            Index
          </label>
          <select
            value={indexFilter}
            onChange={(e) => setIndexFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.indices
              .filter((c) => !ETF_HOLDINGS.has(c))
              .map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            ETF holdings
          </label>
          <select
            value={etfFilter}
            onChange={(e) => setEtfFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.indices
              .filter((c) => ETF_HOLDINGS.has(c))
              .map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            Sector
          </label>
          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.sectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            Market cap
          </label>
          <select
            value={capFilter}
            onChange={(e) => setCapFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.cap_buckets.map((c) => (
              <option key={c} value={c}>
                {CAP_LABEL[c] ?? c}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            {tf} min %
          </label>
          <input
            type="number"
            step="any"
            value={minChange}
            onChange={(e) => setMinChange(e.target.value)}
            placeholder="-2"
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 w-24 font-mono focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            {tf} max %
          </label>
          <input
            type="number"
            step="any"
            value={maxChange}
            onChange={(e) => setMaxChange(e.target.value)}
            placeholder="5"
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 w-24 font-mono focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex gap-1 ml-auto">
          <button
            onClick={() => setEarningsSoon((v) => !v)}
            title="Show only stocks reporting earnings in the next 7 days"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded-md border transition ${
              earningsSoon
                ? "border-amber-500/60 bg-amber-500/15 text-amber-200"
                : "border-amber-500/30 text-amber-300 hover:bg-amber-500/10"
            }`}
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            Earnings ≤7d
          </button>
          <button
            onClick={() => {
              setSortKey("change_tf");
              setSortDir("desc");
            }}
            className="px-2.5 py-1.5 text-[11px] rounded-md border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10"
          >
            Top gainers
          </button>
          <button
            onClick={() => {
              setSortKey("change_tf");
              setSortDir("asc");
            }}
            className="px-2.5 py-1.5 text-[11px] rounded-md border border-rose-500/30 text-rose-300 hover:bg-rose-500/10"
          >
            Top losers
          </button>
          <button
            onClick={() => {
              setSectorFilter("all");
              setCountryFilter("all");
              setIndexFilter("all");
              setEtfFilter("all");
              setCapFilter("all");
              setMinChange("");
              setMaxChange("");
              setEarningsSoon(false);
              setSearch("");
              setSortKey("change_tf");
              setSortDir("desc");
            }}
            className="px-2.5 py-1.5 text-[11px] rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800"
          >
            Clear filters
          </button>
        </div>
        </>
        )}
      </div>

      <div
        className={
          "print-flow " +
          (view === "table" ? "flex-1 min-h-0 overflow-auto" : "flex-1 min-h-0")
        }
      >
        {error && (
          <div className="m-4 p-3 rounded-md border border-rose-500/30 bg-rose-500/5 text-sm text-rose-300">
            {error}
          </div>
        )}
        {!error && view === "heatmap" && (
          <Heatmap items={heatmapItems} groupBy />
        )}
        {view === "table" && indexFilter === "ETFs" && (
          <div className="mx-4 mt-3 px-5 py-4 rounded-md border border-violet-500/20 bg-violet-500/5 text-xs leading-relaxed text-violet-200">
            These are <strong>funds</strong>, not single companies. Their price
            moves with the basket they track (e.g. VWCE tracks FTSE All-World,
            SPY tracks S&amp;P 500).
          </div>
        )}
        {!error && view === "table" && (
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-950 border-b border-slate-800 z-10">
              <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500">
                <th className="px-3 py-2.5 text-right text-slate-600 w-12">#</th>
                <th
                  className="px-4 py-2.5 cursor-pointer hover:text-slate-300"
                  onClick={() => setSort("symbol")}
                >
                  Symbol {sortIndicator("symbol")}
                </th>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Country</th>
                <th className="px-4 py-2.5">Sector</th>
                <th
                  className="px-4 py-2.5 text-right cursor-pointer hover:text-slate-300"
                  onClick={() => setSort("market_cap")}
                >
                  Market cap {sortIndicator("market_cap")}
                </th>
                <th
                  className="px-4 py-2.5 text-right cursor-pointer hover:text-slate-300"
                  onClick={() => setSort("price")}
                >
                  Price {sortIndicator("price")}
                </th>
                <th
                  className="px-4 py-2.5 text-right cursor-pointer hover:text-slate-300"
                  onClick={() => setSort("change_tf")}
                >
                  {tf} change % {sortIndicator("change_tf")}
                </th>
                <th
                  className="px-4 py-2.5 text-right cursor-pointer hover:text-slate-300"
                  onClick={() => setSort("volume")}
                >
                  Volume {sortIndicator("volume")}
                </th>
                <th
                  className="px-4 py-2.5 text-right cursor-pointer hover:text-slate-300"
                  onClick={() => setSort("earnings")}
                  title="Days until next earnings report"
                >
                  Earnings {sortIndicator("earnings")}
                </th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                Array.from({ length: 40 }).map((_, idx) => (
                  <tr
                    key={`skeleton-${idx}`}
                    className="border-b border-slate-800/60"
                  >
                    <td colSpan={11} className="h-[46px]" />
                  </tr>
                ))
              ) : filtered.length === 0 && !loading ? (
                <tr>
                  <td colSpan={11} className="text-center py-12 text-slate-500">
                    No tickers match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((it, idx) => {
                  const cp = getChange(it);
                  const up = cp !== null && cp >= 0;
                  const isManual = (it.index_source || "")
                    .split(",")
                    .map((s) => s.trim())
                    .includes("manual");
                  return (
                    <tr
                      key={it.symbol}
                      className="border-b border-slate-800/60 hover:bg-slate-900/50"
                    >
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://finance.yahoo.com/quote/${encodeURIComponent(it.symbol)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Open ${it.symbol} on Yahoo Finance`}
                            className="text-blue-300 hover:text-blue-200 hover:underline"
                          >
                            {it.symbol}
                          </a>
                          {isManual && (
                            <span
                              className="px-1 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[9px] font-semibold uppercase tracking-wider"
                              title="Added manually"
                            >
                              ad-hoc
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300 max-w-[260px] truncate">
                        <a
                          href={`https://finance.yahoo.com/quote/${encodeURIComponent(it.symbol)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-slate-100 hover:underline"
                        >
                          {it.name}
                        </a>
                      </td>
                      <td className="px-4 py-2.5 text-slate-400 text-xs">
                        {it.country || "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          {it.sector || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-400">
                        {formatMarketCap(it.market_cap, displayCcy, fxRates)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {formatPrice(it.price, it.currency, displayCcy, fxRates)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold ${
                          cp === null
                            ? "text-slate-500"
                            : up
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }`}
                      >
                        {cp === null ? "—" : `${up ? "+" : ""}${cp.toFixed(2)}%`}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-400">
                        {formatVolume(it.volume)}
                      </td>
                      <td
                        className="px-4 py-2.5 text-right font-mono text-xs"
                        title={
                          it.next_earnings_date
                            ? new Date(it.next_earnings_date).toUTCString()
                            : "No upcoming earnings on record"
                        }
                      >
                        {(() => {
                          const d = daysUntil(it.next_earnings_date);
                          if (d === null || d < 0)
                            return <span className="text-slate-600">—</span>;
                          const cls =
                            d <= 7
                              ? "text-amber-300 font-semibold"
                              : d <= 30
                              ? "text-slate-300"
                              : "text-slate-500";
                          return (
                            <span className={cls}>
                              {formatEarnings(it.next_earnings_date)}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-2.5 text-right relative">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenu(openMenu === it.symbol ? null : it.symbol);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-blue-500/40 text-blue-300 hover:bg-blue-500/10"
                          >
                            + Watchlist
                          </button>
                          {isManual && (
                            <button
                              onClick={() => handleRemoveTicker(it.symbol)}
                              title="Remove from Discover"
                              aria-label="Remove from Discover"
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-700 text-slate-500 hover:border-rose-500/60 hover:text-rose-400 transition"
                            >
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M18 6 6 18M6 6l12 12" />
                              </svg>
                            </button>
                          )}
                        </div>
                        {openMenu === it.symbol && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-4 top-full mt-1 z-20 w-48 rounded-md border border-slate-700 bg-slate-900 shadow-xl text-left"
                          >
                            {watchlists.length === 0 ? (
                              <div className="px-3 py-2 text-xs text-slate-500">
                                No watchlists yet.
                              </div>
                            ) : (
                              watchlists.map((w) => {
                                const added = addedKeys.has(`${w.id}:${it.symbol}`);
                                const inList = w.items.some(
                                  (i) =>
                                    i.symbol === it.symbol && i.asset_type === "stock",
                                );
                                const done = added || inList;
                                return (
                                  <button
                                    key={w.id}
                                    onClick={() => !done && addToWatchlist(it, w.id)}
                                    disabled={done}
                                    className={`block w-full text-left px-3 py-2 text-xs border-b border-slate-800 last:border-b-0 transition ${
                                      done
                                        ? "text-emerald-400 cursor-default"
                                        : "text-slate-200 hover:bg-slate-800"
                                    }`}
                                  >
                                    {done ? "✓ " : ""}
                                    {w.name}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

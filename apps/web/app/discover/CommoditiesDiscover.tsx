"use client";

import { useEffect, useMemo, useState } from "react";

import { ExportButtons } from "@/components/ExportButtons";
import { api } from "@/lib/api";
import {
  downloadCsv,
  exportStamp,
  printToPdf,
  type CsvColumn,
} from "@/lib/export";

type Timeframe = "1h" | "4h" | "1d" | "3d" | "1w" | "1m";

const TIMEFRAMES: Timeframe[] = ["1h", "4h", "1d", "3d", "1w", "1m"];

const TF_FIELD: Record<Timeframe, keyof CommodityItem> = {
  "1h": "change_1h",
  "4h": "change_4h",
  "1d": "change_pct",
  "3d": "change_3d",
  "1w": "change_1w",
  "1m": "change_1m",
};

type CommodityItem = {
  symbol: string;
  name: string;
  type: string;
  instrument: string;
  description: string;
  currency: string;
  price: number | null;
  prev_close: number | null;
  change_pct: number | null;
  change_1h: number | null;
  change_4h: number | null;
  change_3d: number | null;
  change_1w: number | null;
  change_1m: number | null;
  volume: number | null;
  price_updated_at: string | null;
  intraday_updated_at: string | null;
};

// Raw numbers rather than the formatted table strings, so the CSV opens
// cleanly in a spreadsheet.
const CSV_COLUMNS: CsvColumn<CommodityItem>[] = [
  { header: "Symbol", value: (i) => i.symbol },
  { header: "Name", value: (i) => i.name },
  { header: "Type", value: (i) => i.type },
  { header: "Instrument", value: (i) => i.instrument },
  { header: "Description", value: (i) => i.description },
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
  { header: "Price updated at", value: (i) => i.price_updated_at ?? "" },
];

type CommodityResponse = {
  asset_type: "commodity";
  items: CommodityItem[];
  last_update: string | null;
  count: number;
};

type CommodityMeta = {
  types: string[];
  instruments: string[];
};

type SortKey = "change_tf" | "price" | "volume" | "symbol" | "name";
type SortDir = "asc" | "desc";

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
};

function formatPrice(p: number | null, currency?: string) {
  if (p === null) return "—";
  let body: string;
  if (p >= 1000) body = p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  else if (p >= 1) body = p.toFixed(2);
  else body = p.toPrecision(4);
  const code = (currency || "USD").toUpperCase();
  const sym = CURRENCY_SYMBOL[code];
  if (sym) return `${sym}${body}`;
  return `${body} ${code}`;
}

function formatVolume(v: number | null) {
  if (v === null) return "—";
  if (v >= 1e9) return (v / 1e9).toFixed(2) + "B";
  if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return (v / 1e3).toFixed(1) + "K";
  return v.toFixed(0);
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

const INSTRUMENT_STYLE: Record<string, string> = {
  Futures: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30",
  ETF: "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30",
  Mining: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30",
};

const INSTRUMENT_LABEL: Record<string, string> = {
  Futures: "FUT",
  ETF: "ETF",
  Mining: "MIN",
};

export function CommoditiesDiscover() {
  const [meta, setMeta] = useState<CommodityMeta | null>(null);
  const [items, setItems] = useState<CommodityItem[]>([]);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tf, setTf] = useState<Timeframe>("1d");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [instrumentFilter, setInstrumentFilter] = useState<string>("all");
  const [minChange, setMinChange] = useState<string>("");
  const [maxChange, setMaxChange] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("change_tf");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const load = async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const [m, snap] = await Promise.all([
        api.discoverCommoditiesMeta<CommodityMeta>(),
        api.discoverCommodities<CommodityResponse>(),
      ]);
      setMeta(m);
      setItems(snap.items);
      setLastUpdate(snap.last_update);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tfField = TF_FIELD[tf];

  const getChange = (it: CommodityItem): number | null => {
    const v = it[tfField];
    return typeof v === "number" ? v : null;
  };

  const filtered = useMemo(() => {
    let out = items;
    if (typeFilter !== "all") out = out.filter((i) => i.type === typeFilter);
    if (instrumentFilter !== "all")
      out = out.filter((i) => i.instrument === instrumentFilter);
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
      } else {
        av = a[sortKey as keyof CommodityItem] as string | number | null;
        bv = b[sortKey as keyof CommodityItem] as string | number | null;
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
    typeFilter,
    instrumentFilter,
    minChange,
    maxChange,
    search,
    sortKey,
    sortDir,
    tfField,
  ]);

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
                title="Price and volume from Yahoo Finance via yfinance. Names and descriptions are curated."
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
                ? `${items.length} commodities • last refresh ${timeAgo(lastUpdate)} • refreshes every 1h`
                : loading
                ? "Loading..."
                : "No data yet — the commodities worker hasn't completed its first refresh."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ExportButtons
              onCsv={() =>
                downloadCsv(
                  `discover_commodities_${exportStamp()}.csv`,
                  CSV_COLUMNS,
                  filtered,
                )
              }
              onPdf={() => printToPdf(`discover_commodities_${exportStamp()}`)}
              disabled={filtered.length === 0}
              csvTitle={`Download the ${filtered.length} filtered commodities as CSV`}
              pdfTitle="Print the current view — pick “Save as PDF” as the destination"
            />
            <button
              onClick={() => load(true)}
              disabled={refreshing || loading}
              className="print-hide inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-slate-700 hover:border-slate-500 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={refreshing ? "animate-spin" : ""} aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
              {refreshing ? "Reloading..." : "Reload"}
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
            Type
          </label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col">
          <label className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">
            Instrument
          </label>
          <select
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.instruments.map((i) => (
              <option key={i} value={i}>
                {i}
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
              setTypeFilter("all");
              setInstrumentFilter("all");
              setMinChange("");
              setMaxChange("");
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

      <div className="print-flow flex-1 min-h-0 overflow-auto">
        {error && (
          <div className="m-4 p-3 rounded-md border border-rose-500/30 bg-rose-500/5 text-sm text-rose-300">
            {error}
          </div>
        )}
        {!error && (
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
                <th
                  className="px-4 py-2.5 cursor-pointer hover:text-slate-300"
                  onClick={() => setSort("name")}
                >
                  Name {sortIndicator("name")}
                </th>
                <th className="px-4 py-2.5">Type</th>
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
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                Array.from({ length: 20 }).map((_, idx) => (
                  <tr
                    key={`skeleton-${idx}`}
                    className="border-b border-slate-800/60"
                  >
                    <td colSpan={7} className="h-[46px]" />
                  </tr>
                ))
              ) : filtered.length === 0 && !loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-slate-500">
                    No commodities match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((it, idx) => {
                  const cp = getChange(it);
                  const up = cp !== null && cp >= 0;
                  const instStyle =
                    INSTRUMENT_STYLE[it.instrument] ||
                    "bg-slate-700/50 text-slate-300";
                  const instLabel =
                    INSTRUMENT_LABEL[it.instrument] ||
                    it.instrument.slice(0, 3).toUpperCase();
                  return (
                    <tr
                      key={it.symbol}
                      title={it.description}
                      className="border-b border-slate-800/60 hover:bg-slate-900/50"
                    >
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${instStyle}`}
                            title={`${it.instrument} — ${it.description}`}
                          >
                            {instLabel}
                          </span>
                          <a
                            href={`https://finance.yahoo.com/quote/${encodeURIComponent(it.symbol)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Open ${it.symbol} on Yahoo Finance`}
                            className="text-blue-300 hover:text-blue-200 hover:underline"
                          >
                            {it.symbol}
                          </a>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300 max-w-[280px] truncate">
                        <span title={it.description}>{it.name}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                          {it.type || "—"}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {formatPrice(it.price, it.currency)}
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

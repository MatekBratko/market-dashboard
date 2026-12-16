"use client";

import { useEffect, useMemo, useState } from "react";

import { ExportButtons } from "@/components/ExportButtons";
import { Heatmap, type HeatmapItem } from "@/components/Heatmap";
import { api } from "@/lib/api";
import {
  downloadCsv,
  exportStamp,
  printToPdf,
  type CsvColumn,
} from "@/lib/export";

type Timeframe = "1h" | "24h" | "7d" | "30d" | "1y";

const TIMEFRAMES: Timeframe[] = ["1h", "24h", "7d", "30d", "1y"];

const TF_FIELD: Record<Timeframe, keyof CryptoItem> = {
  "1h": "change_1h",
  "24h": "change_pct",
  "7d": "change_1w",
  "30d": "change_1m",
  "1y": "change_1y",
};

type CryptoItem = {
  coingecko_id: string;
  symbol: string;
  name: string;
  image_url: string;
  categories: string[];
  market_cap: number | null;
  market_cap_rank: number | null;
  cap_bucket: "mega" | "large" | "mid" | "small" | "unknown";
  price: number | null;
  change_1h: number | null;
  change_pct: number | null;   // 24h
  change_1w: number | null;    // 7d
  change_1m: number | null;    // 30d
  change_1y: number | null;
  volume: number | null;
  circulating_supply: number | null;
  price_updated_at: string | null;
  categories_updated_at: string | null;
};

// Raw numbers rather than the formatted table strings — a CSV is read by a
// spreadsheet. Prices and caps come from CoinGecko already USD-normalized.
const CSV_COLUMNS: CsvColumn<CryptoItem>[] = [
  { header: "Rank", value: (i) => i.market_cap_rank },
  { header: "Symbol", value: (i) => i.symbol.toUpperCase() },
  { header: "Name", value: (i) => i.name },
  { header: "Categories", value: (i) => i.categories.join("; ") },
  { header: "Price (USD)", value: (i) => i.price },
  { header: "Change 1h %", value: (i) => i.change_1h },
  { header: "Change 24h %", value: (i) => i.change_pct },
  { header: "Change 7d %", value: (i) => i.change_1w },
  { header: "Change 30d %", value: (i) => i.change_1m },
  { header: "Change 1y %", value: (i) => i.change_1y },
  { header: "Volume (USD)", value: (i) => i.volume },
  { header: "Market cap (USD)", value: (i) => i.market_cap },
  { header: "Cap bucket", value: (i) => i.cap_bucket },
  { header: "Circulating supply", value: (i) => i.circulating_supply },
  { header: "Price updated at", value: (i) => i.price_updated_at ?? "" },
];

type CryptoResponse = {
  asset_type: "crypto";
  items: CryptoItem[];
  last_update: string | null;
  count: number;
};

type CryptoMeta = {
  categories: string[];
  cap_buckets: string[];
};

type SortKey = "change_tf" | "price" | "volume" | "symbol" | "market_cap";
type SortDir = "asc" | "desc";

const CAP_LABEL: Record<string, string> = {
  mega: "Mega ($200B+)",
  large: "Large ($10–200B)",
  mid: "Mid ($2–10B)",
  small: "Small (<$2B)",
  unknown: "Unknown",
};

function formatPrice(p: number | null) {
  if (p === null) return "—";
  if (p >= 1000) return "$" + p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (p >= 1) return "$" + p.toFixed(2);
  if (p >= 0.01) return "$" + p.toFixed(4);
  return "$" + p.toPrecision(4);
}

function formatVolume(v: number | null) {
  if (v === null) return "—";
  if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
  if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
  return "$" + v.toFixed(0);
}

function formatMarketCap(v: number | null) {
  if (v === null) return "—";
  if (v >= 1e12) return "$" + (v / 1e12).toFixed(2) + "T";
  if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
  if (v >= 1e6) return "$" + (v / 1e6).toFixed(1) + "M";
  return "$" + v.toFixed(0);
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

export function CryptoDiscover() {
  const [meta, setMeta] = useState<CryptoMeta | null>(null);
  const [items, setItems] = useState<CryptoItem[]>([]);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tf, setTf] = useState<Timeframe>("24h");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [capFilter, setCapFilter] = useState<string>("all");
  const [minChange, setMinChange] = useState<string>("");
  const [maxChange, setMaxChange] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [sortKey, setSortKey] = useState<SortKey>("market_cap");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [view, setView] = useState<"table" | "heatmap">("table");

  const load = async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const [m, snap] = await Promise.all([
        api.discoverCryptoMeta<CryptoMeta>(),
        api.discoverCrypto<CryptoResponse>(),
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

  const getChange = (it: CryptoItem): number | null => {
    const v = it[tfField];
    return typeof v === "number" ? v : null;
  };

  const filtered = useMemo(() => {
    let out = items;
    if (categoryFilter !== "all")
      out = out.filter((i) => i.categories.includes(categoryFilter));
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
        av = a[sortKey as keyof CryptoItem] as string | number | null;
        bv = b[sortKey as keyof CryptoItem] as string | number | null;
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
    categoryFilter,
    capFilter,
    minChange,
    maxChange,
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
          key: it.coingecko_id,
          label: it.symbol,
          sublabel: it.name,
          group: it.categories[0] || "Other",
          value: it.market_cap!,
          change,
          href: `https://www.coingecko.com/en/coins/${encodeURIComponent(it.coingecko_id)}`,
          title: `${it.symbol} · ${it.name}\n${it.categories.slice(0, 3).join(", ") || "—"}\n${change === null ? "—" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}`,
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

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-slate-800 px-6 py-4">
        <div className="flex items-end justify-between flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2 pb-2">
              <a
                href="https://www.coingecko.com"
                target="_blank"
                rel="noopener noreferrer"
                title="Price, market cap, volume and categories come from CoinGecko's public API. Top 1000 coins refreshed every 1h."
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30 text-[10px] font-semibold uppercase tracking-wider hover:bg-amber-500/25 transition"
              >
                <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                </svg>
                CoinGecko
              </a>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {items.length
                ? `${items.length} coins • last refresh ${timeAgo(lastUpdate)} • refreshes every 1h`
                : loading
                ? "Loading..."
                : "No data yet — the crypto worker hasn't completed its first refresh."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ExportButtons
              onCsv={() =>
                downloadCsv(
                  `discover_crypto_${exportStamp()}.csv`,
                  CSV_COLUMNS,
                  filtered,
                )
              }
              onPdf={() => printToPdf(`discover_crypto_${exportStamp()}`)}
              disabled={filtered.length === 0}
              csvTitle={`Download the ${filtered.length} filtered coins as CSV`}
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
          <div className="ml-auto inline-flex rounded-md bg-slate-900 p-0.5 ring-1 ring-slate-800">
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
            Category
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All</option>
            {meta?.categories.map((c) => (
              <option key={c} value={c}>
                {c}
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
            placeholder="-5"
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
            placeholder="15"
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
              setCategoryFilter("all");
              setCapFilter("all");
              setMinChange("");
              setMaxChange("");
              setSearch("");
              setSortKey("market_cap");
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
                <th className="px-4 py-2.5">Categories</th>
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
                  Volume (24h) {sortIndicator("volume")}
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                Array.from({ length: 40 }).map((_, idx) => (
                  <tr
                    key={`skeleton-${idx}`}
                    className="border-b border-slate-800/60"
                  >
                    <td colSpan={8} className="h-[46px]" />
                  </tr>
                ))
              ) : filtered.length === 0 && !loading ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-slate-500">
                    No coins match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map((it, idx) => {
                  const cp = getChange(it);
                  const up = cp !== null && cp >= 0;
                  return (
                    <tr
                      key={it.coingecko_id}
                      className="border-b border-slate-800/60 hover:bg-slate-900/50"
                    >
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {it.market_cap_rank ?? idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-semibold">
                        <div className="flex items-center gap-2">
                          {it.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={it.image_url}
                              alt=""
                              width={16}
                              height={16}
                              className="rounded-full"
                              loading="lazy"
                            />
                          )}
                          <a
                            href={`https://www.coingecko.com/en/coins/${encodeURIComponent(it.coingecko_id)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Open ${it.symbol} on CoinGecko`}
                            className="text-blue-300 hover:text-blue-200 hover:underline"
                          >
                            {it.symbol}
                          </a>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300 max-w-[260px] truncate">
                        <a
                          href={`https://www.coingecko.com/en/coins/${encodeURIComponent(it.coingecko_id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-slate-100 hover:underline"
                        >
                          {it.name}
                        </a>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {it.categories.length === 0 ? (
                            <span className="text-slate-600 text-xs">—</span>
                          ) : (
                            it.categories.slice(0, 6).map((c) => (
                              <span
                                key={c}
                                className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300"
                              >
                                {c}
                              </span>
                            ))
                          )}
                          {it.categories.length > 6 && (
                            <span
                              className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-500"
                              title={it.categories.slice(6).join(", ")}
                            >
                              +{it.categories.length - 6}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-400">
                        {formatMarketCap(it.market_cap)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {formatPrice(it.price)}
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

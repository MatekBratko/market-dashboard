"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";

import { SymbolSearch } from "@/components/SymbolSearch";
import { api } from "@/lib/api";
import type { AssetType } from "@/lib/types";

// A user-picked symbol. `exchange` only matters for crypto (binance|mexc);
// stocks carry the "binance" placeholder, same convention as watchlist items.
type Pick = {
  symbol: string;
  asset_type: AssetType;
  exchange: string;
};

type SeriesItem = {
  symbol: string;
  asset_type: string;
  exchange: string;
  series: { t: number; c: number }[];
};

type Resp = {
  items: SeriesItem[];
  failed: string[];
  period: string;
  as_of: string;
};

type Period = "3mo" | "6mo" | "1y";
const PERIODS: { value: Period; label: string }[] = [
  { value: "3mo", label: "3M" },
  { value: "6mo", label: "6M" },
  { value: "1y", label: "1Y" },
];

// Calendar-day window per period — used to trim each (over-fetched) series so
// every line is normalized from the same start date.
const PERIOD_DAYS: Record<Period, number> = {
  "3mo": 90,
  "6mo": 183,
  "1y": 365,
};

const PALETTE = [
  "#60a5fa", "#f59e0b", "#34d399", "#fb7185", "#a78bfa", "#22d3ee",
  "#fbbf24", "#f472b6", "#4ade80", "#818cf8", "#fb923c", "#2dd4bf",
];

const STORAGE_KEY = "analytics:compare-ribbon";

function entryKey(p: Pick): string {
  return `${p.symbol}:${p.asset_type}:${p.exchange}`;
}

export function ComparisonRibbon() {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const [picks, setPicks] = useState<Pick[]>([]);
  const [items, setItems] = useState<SeriesItem[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("3mo");
  const [atype, setAtype] = useState<AssetType>("crypto");

  // Stable color per pick, by position.
  const colorOf = useMemo(() => {
    const m = new Map<string, string>();
    picks.forEach((p, i) => m.set(entryKey(p), PALETTE[i % PALETTE.length]));
    return m;
  }, [picks]);

  // Load persisted picks on mount.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) setPicks(arr as Pick[]);
      }
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  const persist = (next: Pick[]) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota / private-mode errors */
    }
  };

  const addPick = (symbol: string, exchange: string) => {
    const pick: Pick = {
      symbol: symbol.toUpperCase(),
      asset_type: atype,
      exchange: atype === "crypto" ? exchange.toLowerCase() : "binance",
    };
    setPicks((prev) => {
      if (prev.some((p) => entryKey(p) === entryKey(pick))) return prev;
      const next = [...prev, pick];
      persist(next);
      return next;
    });
  };

  const removePick = (key: string) => {
    setPicks((prev) => {
      const next = prev.filter((p) => entryKey(p) !== key);
      persist(next);
      return next;
    });
  };

  // Fetch series whenever the pick set or period changes.
  useEffect(() => {
    if (picks.length === 0) {
      setItems([]);
      setFailed([]);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .analyticsCompareRibbon<Resp>(picks.map(entryKey), period)
      .then((r) => {
        if (cancelled) return;
        setItems(r.items);
        setFailed(r.failed);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [picks, period]);

  // Build/rebuild the overlay chart.
  useEffect(() => {
    if (!containerRef.current || items.length === 0) {
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
      return;
    }
    const cutoff =
      Math.floor(Date.now() / 1000) - PERIOD_DAYS[period] * 86400;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#94a3b8",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      rightPriceScale: {
        borderColor: "#334155",
        scaleMargins: { top: 0.1, bottom: 0.1 },
      },
      timeScale: { borderColor: "#334155", timeVisible: false },
      crosshair: { mode: 1 },
      autoSize: true,
    });
    chartRef.current = chart;

    for (const it of items) {
      const pts = it.series.filter((p) => p.t >= cutoff);
      const base = pts[0]?.c;
      if (!base || pts.length < 2) continue;
      const color =
        colorOf.get(`${it.symbol}:${it.asset_type}:${it.exchange}`) ??
        "#94a3b8";
      const line = chart.addLineSeries({
        color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        title: it.symbol,
        priceFormat: {
          type: "custom",
          formatter: (p: number) => `${p.toFixed(1)}%`,
        },
      });
      line.setData(
        pts.map((p) => ({
          time: p.t as UTCTimestamp,
          value: ((p.c - base) / base) * 100,
        })),
      );
    }
    chart.timeScale().fitContent();

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [items, period, colorOf]);

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 flex flex-col h-full min-h-[420px]">
      <header className="px-4 py-2.5 border-b border-slate-800 flex items-center gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-200">
            Comparison ribbon
          </h2>
          <p className="text-[10px] text-slate-500 mt-0.5">
            % change since start of window · pick any stock or crypto
          </p>
        </div>
        <div className="ml-auto inline-flex rounded-md bg-slate-950 p-0.5 ring-1 ring-slate-800">
          {PERIODS.map((p) => (
            <button
              key={p.value}
              onClick={() => setPeriod(p.value)}
              className={`px-2.5 py-1 text-[10px] font-semibold rounded transition ${
                period === p.value
                  ? "bg-slate-800 text-slate-100"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </header>

      {/* Picker */}
      <div className="px-4 py-2 border-b border-slate-800 flex items-center gap-2 shrink-0">
        <div className="inline-flex rounded-md border border-slate-700 bg-slate-950 p-0.5 shrink-0">
          <button
            onClick={() => setAtype("crypto")}
            className={`px-2 py-1 text-[10px] font-semibold rounded transition ${
              atype === "crypto"
                ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Crypto
          </button>
          <button
            onClick={() => setAtype("stock")}
            className={`px-2 py-1 text-[10px] font-semibold rounded transition ${
              atype === "stock"
                ? "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Stock
          </button>
        </div>
        <SymbolSearch
          assetType={atype}
          placeholder={
            atype === "crypto" ? "Add BTC, ETH…" : "Add AAPL, GLD, GC=F…"
          }
          onPick={addPick}
        />
      </div>

      {/* Selected chips */}
      <div className="px-4 py-2 border-b border-slate-800 flex flex-wrap items-center gap-1.5 text-[10px] shrink-0 min-h-[36px]">
        {picks.length === 0 && (
          <span className="text-slate-600 italic">
            No symbols yet — search above to add some.
          </span>
        )}
        {picks.map((p) => {
          const key = entryKey(p);
          const isFailed = failed.includes(p.symbol);
          return (
            <button
              key={key}
              onClick={() => removePick(key)}
              title={isFailed ? "No data — click to remove" : "Click to remove"}
              className={`group inline-flex items-center gap-1 px-2 py-0.5 rounded ring-1 transition ${
                isFailed
                  ? "bg-rose-500/10 ring-rose-500/30 text-rose-300"
                  : "bg-slate-800 ring-slate-700 text-slate-200 hover:ring-slate-600"
              }`}
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: colorOf.get(key) }}
              />
              {p.symbol}
              {p.asset_type === "crypto" && p.exchange === "mexc" && (
                <span className="text-[8px] text-slate-500">MEXC</span>
              )}
              <svg
                width="9"
                height="9"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-slate-500 group-hover:text-slate-300"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 relative">
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
            Loading…
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-rose-300">
            {error}
          </div>
        )}
        {!loading && !error && picks.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500 italic">
            Add stocks or crypto above to compare their performance.
          </div>
        )}
        {!loading && !error && picks.length > 0 && items.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500 italic">
            No data for the selected symbols.
          </div>
        )}
        <div ref={containerRef} className="h-full w-full" />
      </div>
    </section>
  );
}

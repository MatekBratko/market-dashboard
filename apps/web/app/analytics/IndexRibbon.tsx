"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";

import { api } from "@/lib/api";

type SeriesItem = {
  label: string;
  symbol: string;
  color: string;
  default: boolean;
  series: { t: number; c: number }[];
};

type Resp = { items: SeriesItem[]; period: string; as_of: string };

type Period = "3mo" | "6mo" | "1y";
const PERIODS: { value: Period; label: string }[] = [
  { value: "3mo", label: "3M" },
  { value: "6mo", label: "6M" },
  { value: "1y",  label: "1Y" },
];

export function IndexRibbon() {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [items, setItems] = useState<SeriesItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>("3mo");
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});

  // Fetch on period change
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .analyticsIndexRibbon<Resp>(period)
      .then((r) => {
        if (cancelled) return;
        setItems(r.items);
        // Initialize enabled state from server defaults on first load only.
        setEnabled((prev) => {
          if (Object.keys(prev).length > 0) return prev;
          const init: Record<string, boolean> = {};
          for (const it of r.items) init[it.symbol] = it.default;
          return init;
        });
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
  }, [period]);

  const visible = useMemo(
    () => items.filter((it) => enabled[it.symbol]),
    [items, enabled],
  );

  // Build/rebuild chart whenever the visible set or items change.
  useEffect(() => {
    if (!containerRef.current || visible.length === 0) {
      if (chartRef.current) {
        chartRef.current.remove();
        chartRef.current = null;
      }
      return;
    }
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

    const linesAdded: ISeriesApi<"Line">[] = [];
    for (const it of visible) {
      const base = it.series[0]?.c ?? 1;
      if (!base) continue;
      const line = chart.addLineSeries({
        color: it.color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        title: it.label,
        priceFormat: { type: "custom", formatter: (p: number) => `${p.toFixed(1)}%` },
      });
      line.setData(
        it.series.map((p) => ({
          time: p.t as UTCTimestamp,
          value: ((p.c - base) / base) * 100,
        })),
      );
      linesAdded.push(line);
    }
    chart.timeScale().fitContent();

    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [visible]);

  const toggle = (symbol: string) =>
    setEnabled((prev) => ({ ...prev, [symbol]: !prev[symbol] }));

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 flex flex-col h-full min-h-[420px]">
      <header className="px-4 py-2.5 border-b border-slate-800 flex items-center gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-200">Index ribbon</h2>
          <p className="text-[10px] text-slate-500 mt-0.5">
            % change since start of window · click to toggle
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
      <div className="px-4 py-2 border-b border-slate-800 flex flex-wrap items-center gap-1.5 text-[10px] shrink-0">
        {items.map((it) => {
          const on = !!enabled[it.symbol];
          return (
            <button
              key={it.symbol}
              onClick={() => toggle(it.symbol)}
              title={`${it.label} · ${it.symbol}`}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded transition ${
                on
                  ? "bg-slate-800 ring-1 ring-slate-700 text-slate-200"
                  : "text-slate-600 hover:text-slate-400"
              }`}
            >
              <span
                className="inline-block h-2 w-2 rounded-full transition-opacity"
                style={{
                  backgroundColor: it.color,
                  opacity: on ? 1 : 0.3,
                }}
              />
              {it.label}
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
        {!loading && !error && visible.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500 italic">
            All series hidden — click a chip above to show one.
          </div>
        )}
        <div ref={containerRef} className="h-full w-full" />
      </div>
    </section>
  );
}

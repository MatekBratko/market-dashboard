"use client";

import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";

type Sector = {
  sector: string;
  count: number;
  avg_1h: number | null;
  avg_4h: number | null;
  avg_1d: number | null;
  avg_1w: number | null;
  avg_1m: number | null;
  total_market_cap: number;
};

type Resp = { items: Sector[] };

type Timeframe = "avg_1h" | "avg_4h" | "avg_1d" | "avg_1w" | "avg_1m";
const TFS: { key: Timeframe; label: string }[] = [
  { key: "avg_1h", label: "1h" },
  { key: "avg_4h", label: "4h" },
  { key: "avg_1d", label: "1d" },
  { key: "avg_1w", label: "1w" },
  { key: "avg_1m", label: "1m" },
];

function pctCls(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "bg-slate-800 text-slate-400";
  if (v > 2) return "bg-emerald-500/30 text-emerald-200";
  if (v > 0.5) return "bg-emerald-500/15 text-emerald-300";
  if (v > 0) return "bg-emerald-500/5 text-emerald-400";
  if (v > -0.5) return "bg-rose-500/5 text-rose-400";
  if (v > -2) return "bg-rose-500/15 text-rose-300";
  return "bg-rose-500/30 text-rose-200";
}

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function SectorRollup() {
  const [items, setItems] = useState<Sector[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tf, setTf] = useState<Timeframe>("avg_1d");

  useEffect(() => {
    let cancelled = false;
    api
      .analyticsSectors<Resp>()
      .then((r) => {
        if (!cancelled) setItems(r.items);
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
  }, []);

  const sorted = useMemo(
    () =>
      [...items].sort(
        (a, b) => (b[tf] ?? -Infinity) - (a[tf] ?? -Infinity),
      ),
    [items, tf],
  );

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 flex flex-col h-full min-h-[420px]">
      <header className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-200">Sector rollup</h2>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Avg % change across stocks in each sector
          </p>
        </div>
        <div className="inline-flex rounded-md bg-slate-950 p-0.5 ring-1 ring-slate-800">
          {TFS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTf(t.key)}
              className={`px-2 py-0.5 text-[10px] font-semibold rounded transition ${
                tf === t.key
                  ? "bg-slate-800 text-slate-100"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>
      <div className="p-3">
        {error && <div className="text-sm text-rose-300">{error}</div>}
        {loading ? (
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="h-[46px] rounded ring-1 ring-slate-800 bg-slate-800/30 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {sorted.map((s) => {
              const v = s[tf];
              return (
                <div
                  key={s.sector}
                  className={`flex items-center justify-between px-3 py-2 rounded ring-1 ring-slate-800 ${pctCls(v)}`}
                  title={`${s.count} stocks · total mcap $${(s.total_market_cap / 1e9).toFixed(0)}B`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">
                      {s.sector}
                    </div>
                    <div className="text-[10px] opacity-70">
                      {s.count} stocks
                    </div>
                  </div>
                  <div className="text-sm font-mono font-bold tabular-nums">
                    {fmtPct(v)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";

type Resp = {
  labels: string[];
  matrix: number[][];
  window_days: number;
  rows: number;
};

type Window = 30 | 60 | 90;

function corrColor(v: number): string {
  // Red ≈ +1 (positive corr), white ≈ 0, blue ≈ -1 (negative corr)
  const abs = Math.min(Math.abs(v), 1);
  if (v > 0) {
    const alpha = 0.1 + abs * 0.5;
    return `rgba(248, 113, 113, ${alpha})`; // rose-400
  }
  const alpha = 0.1 + abs * 0.5;
  return `rgba(96, 165, 250, ${alpha})`; // blue-400
}

function textColor(v: number): string {
  if (Math.abs(v) > 0.6) return "text-slate-50";
  return "text-slate-300";
}

export function CorrelationMatrix() {
  const [data, setData] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [windowDays, setWindowDays] = useState<Window>(30);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .analyticsCorrelations<Resp>(windowDays)
      .then((r) => {
        if (!cancelled) setData(r);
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
  }, [windowDays]);

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 flex flex-col h-full min-h-[420px]">
      <header className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-200">
            Cross-asset correlation
          </h2>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Pearson on daily returns · red = together · blue = opposite
          </p>
        </div>
        <div className="inline-flex rounded-md bg-slate-950 p-0.5 ring-1 ring-slate-800">
          {([30, 60, 90] as Window[]).map((w) => (
            <button
              key={w}
              onClick={() => setWindowDays(w)}
              className={`px-2.5 py-1 text-[10px] font-semibold rounded transition ${
                windowDays === w
                  ? "bg-slate-800 text-slate-100"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {w}d
            </button>
          ))}
        </div>
      </header>
      <div className="p-3 flex-1 flex items-center justify-center">
        {error && <div className="text-sm text-rose-300">{error}</div>}
        {loading && !data && (
          <div className="overflow-x-auto w-full">
            <table className="text-[12px] font-mono mx-auto animate-pulse">
              <thead>
                <tr>
                  <th className="px-2 py-1" />
                  {Array.from({ length: 9 }).map((_, j) => (
                    <th key={j} className="px-2 py-1">
                      <div className="h-3 w-8 mx-auto rounded bg-slate-800" />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 9 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1">
                      <div className="h-3 w-10 ml-auto rounded bg-slate-800" />
                    </td>
                    {Array.from({ length: 9 }).map((_, j) => (
                      <td key={j} className="p-0.5" style={{ width: 56, height: 32 }}>
                        <div className="h-full w-full rounded bg-slate-800/60" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && (
          <div className="overflow-x-auto w-full">
            <table className="text-[12px] font-mono mx-auto">
              <thead>
                <tr>
                  <th className="px-2 py-1"></th>
                  {data.labels.map((l) => (
                    <th
                      key={l}
                      className="px-2 py-1 text-slate-400 font-semibold text-center"
                    >
                      {l}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.labels.map((rowLabel, i) => (
                  <tr key={rowLabel}>
                    <td className="px-2 py-1 text-slate-400 font-semibold text-right whitespace-nowrap">
                      {rowLabel}
                    </td>
                    {data.matrix[i].map((v, j) => (
                      <td
                        key={j}
                        className={`text-center tabular-nums font-semibold ${textColor(v)}`}
                        style={{
                          backgroundColor: corrColor(v),
                          width: 56,
                          height: 32,
                        }}
                        title={`${rowLabel} ↔ ${data.labels[j]}: ${v.toFixed(2)}`}
                      >
                        {v.toFixed(2)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

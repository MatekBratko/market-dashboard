"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";

type Item = {
  label: string;
  name: string;
  symbol: string;
  description: string;
  price: number;
  change_1d: number | null;
  change_1w: number | null;
  change_1m: number | null;
  change_ytd: number | null;
};

type Resp = { items: Item[]; as_of: string };

// Server returns one row per ASSET_CLASSES entry — keep the skeleton row count
// in sync so the table doesn't resize when data lands.
const ASSET_ROWS = 8;

const TFS: { key: keyof Item; label: string }[] = [
  { key: "change_1d", label: "1d" },
  { key: "change_1w", label: "1w" },
  { key: "change_1m", label: "1m" },
  { key: "change_ytd", label: "YTD" },
];

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function pctCls(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "text-slate-500";
  if (Math.abs(v) < 0.05) return "text-slate-400";
  return v > 0 ? "text-emerald-300" : "text-rose-300";
}

export function AssetClassReturns() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .analyticsAssetClasses<Resp>()
      .then((r) => {
        if (!cancelled) setItems(r.items);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 h-full min-h-[420px]">
      <header className="px-4 py-3 border-b border-slate-800 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-slate-200">Asset class returns</h2>
        <span className="text-[10px] uppercase tracking-wider text-slate-500">
          Daily closes
        </span>
      </header>
      {error && (
        <div className="px-4 py-3 text-sm text-rose-300">{error}</div>
      )}
      {!error && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2 font-normal">Asset</th>
                <th className="px-4 py-2 font-normal text-right">Price</th>
                {TFS.map((tf) => (
                  <th key={tf.label} className="px-4 py-2 font-normal text-right">
                    {tf.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: ASSET_ROWS }).map((_, i) => (
                    <tr key={i} className="border-t border-slate-800/60">
                      <td colSpan={6} className="px-4 py-2">
                        <div className="h-[34px] flex flex-col justify-center gap-1.5">
                          <div className="h-3 w-28 rounded bg-slate-800 animate-pulse" />
                          <div className="h-2 w-20 rounded bg-slate-800/60 animate-pulse" />
                        </div>
                      </td>
                    </tr>
                  ))
                : items.map((it) => (
                    <tr
                      key={it.symbol}
                      className="border-t border-slate-800/60 hover:bg-slate-800/30"
                    >
                      <td
                        className="px-4 py-2"
                        title={
                          it.description
                            ? `${it.name} (${it.symbol})\n\n${it.description}`
                            : `${it.name} (${it.symbol})`
                        }
                      >
                        <div className="flex items-baseline gap-2">
                          <span className="font-semibold text-slate-200">
                            {it.label}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {it.symbol}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {it.name}
                        </div>
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-slate-300">
                        {it.price.toLocaleString(undefined, {
                          maximumFractionDigits: it.price > 1000 ? 0 : 2,
                        })}
                      </td>
                      {TFS.map((tf) => (
                        <td
                          key={tf.label}
                          className={`px-4 py-2 text-right font-mono font-semibold ${pctCls(
                            it[tf.key] as number | null,
                          )}`}
                        >
                          {fmtPct(it[tf.key] as number | null)}
                        </td>
                      ))}
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

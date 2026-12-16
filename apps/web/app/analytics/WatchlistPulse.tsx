"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";

type Mover = {
  symbol: string;
  asset_type: string;
  change_1d: number | null;
  price: number | null;
} | null;

type Pulse = {
  total_items: number;
  with_data: number;
  green: number;
  red: number;
  flat: number;
  biggest_gainer: Mover;
  biggest_loser: Mover;
  earnings_count: number;
  earnings_list: { symbol: string; date: string }[];
  alerts_today: number;
  active_alerts: number;
};

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function WatchlistPulse() {
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .analyticsWatchlistPulse<Pulse>()
      .then((p) => {
        if (!cancelled) setPulse(p);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const greenPct =
    pulse && pulse.with_data > 0
      ? Math.round((pulse.green / pulse.with_data) * 100)
      : 0;

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 flex flex-col h-full min-h-[420px]">
      <header className="px-4 py-3 border-b border-slate-800">
        <h2 className="text-sm font-semibold text-slate-200">Watchlist pulse</h2>
        <p className="text-[10px] text-slate-500 mt-0.5">
          Your symbols, today
        </p>
      </header>
      <div className="p-4 space-y-4">
        {error && <div className="text-sm text-rose-300">{error}</div>}
        {!pulse && !error && (
          <div className="animate-pulse space-y-4">
            {/* split bar */}
            <div>
              <div className="h-3 w-32 rounded bg-slate-800 mb-1.5" />
              <div className="h-2 rounded bg-slate-800" />
            </div>
            {/* biggest movers */}
            <div className="grid grid-cols-2 gap-2">
              <div className="h-[52px] rounded border border-slate-800 bg-slate-800/20" />
              <div className="h-[52px] rounded border border-slate-800 bg-slate-800/20" />
            </div>
            {/* stat boxes */}
            <div className="grid grid-cols-3 gap-2">
              <div className="h-[58px] rounded border border-slate-800 bg-slate-800/20" />
              <div className="h-[58px] rounded border border-slate-800 bg-slate-800/20" />
              <div className="h-[58px] rounded border border-slate-800 bg-slate-800/20" />
            </div>
          </div>
        )}
        {pulse && pulse.total_items === 0 && (
          <div className="text-xs text-slate-500 italic">
            No watchlist items yet — add some on the Charts page.
          </div>
        )}
        {pulse && pulse.total_items > 0 && (
          <>
            {/* Green / red bar */}
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <span className="text-[11px] uppercase tracking-wider text-slate-500">
                  Today's split
                </span>
                <span className="text-[11px] tabular-nums text-slate-400">
                  {pulse.green}/{pulse.with_data} green ({greenPct}%)
                </span>
              </div>
              <div className="flex h-2 rounded overflow-hidden bg-slate-800">
                <div
                  className="bg-emerald-500"
                  style={{ width: `${(pulse.green / Math.max(pulse.with_data, 1)) * 100}%` }}
                  title={`${pulse.green} green`}
                />
                <div
                  className="bg-slate-600"
                  style={{ width: `${(pulse.flat / Math.max(pulse.with_data, 1)) * 100}%` }}
                  title={`${pulse.flat} flat`}
                />
                <div
                  className="bg-rose-500"
                  style={{ width: `${(pulse.red / Math.max(pulse.with_data, 1)) * 100}%` }}
                  title={`${pulse.red} red`}
                />
              </div>
            </div>

            {/* Biggest movers */}
            <div className="grid grid-cols-2 gap-2">
              {pulse.biggest_gainer && (
                <div className="rounded border border-emerald-500/20 bg-emerald-500/5 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-400/70">
                    Top gainer
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-semibold text-slate-200">
                      {pulse.biggest_gainer.symbol}
                    </span>
                    <span className="ml-auto font-mono text-emerald-300">
                      {fmtPct(pulse.biggest_gainer.change_1d)}
                    </span>
                  </div>
                </div>
              )}
              {pulse.biggest_loser && (
                <div className="rounded border border-rose-500/20 bg-rose-500/5 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-rose-400/70">
                    Top loser
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-semibold text-slate-200">
                      {pulse.biggest_loser.symbol}
                    </span>
                    <span className="ml-auto font-mono text-rose-300">
                      {fmtPct(pulse.biggest_loser.change_1d)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded border border-slate-800 px-2 py-2">
                <div className="text-lg font-bold text-slate-200 tabular-nums">
                  {pulse.total_items}
                </div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                  Symbols
                </div>
              </div>
              <div className="rounded border border-slate-800 px-2 py-2">
                <div className="text-lg font-bold text-amber-300 tabular-nums">
                  {pulse.earnings_count}
                </div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                  Earnings ≤7d
                </div>
              </div>
              <div className="rounded border border-slate-800 px-2 py-2">
                <div className="text-lg font-bold text-blue-300 tabular-nums">
                  {pulse.alerts_today}
                </div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                  Alerts today
                </div>
              </div>
            </div>

            {/* Upcoming earnings list */}
            {pulse.earnings_list.length > 0 && (
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">
                  Upcoming earnings
                </div>
                <div className="space-y-1">
                  {pulse.earnings_list.map((e) => (
                    <div
                      key={e.symbol}
                      className="flex items-center justify-between text-xs px-2 py-1 rounded bg-amber-500/5 border border-amber-500/20"
                    >
                      <span className="font-mono font-semibold text-slate-200">
                        {e.symbol}
                      </span>
                      <span className="text-amber-300 text-[11px]">
                        {fmtDate(e.date)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

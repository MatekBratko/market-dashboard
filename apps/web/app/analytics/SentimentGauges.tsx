"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";

type Vix = {
  current: number;
  change_1d: number | null;
  year_low: number;
  year_high: number;
  median: number;
};

type Fng = {
  value: number;
  classification: string;
};

function vixLevel(v: number): { label: string; color: string } {
  if (v < 13) return { label: "Complacent", color: "text-emerald-300" };
  if (v < 20) return { label: "Calm", color: "text-emerald-400" };
  if (v < 28) return { label: "Cautious", color: "text-amber-300" };
  if (v < 40) return { label: "Stressed", color: "text-orange-300" };
  return { label: "Panicked", color: "text-rose-400" };
}

function fngColor(v: number): string {
  if (v >= 75) return "text-emerald-300";
  if (v >= 55) return "text-emerald-400";
  if (v >= 45) return "text-amber-300";
  if (v >= 25) return "text-orange-300";
  return "text-rose-400";
}

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function SentimentGauges() {
  const [vix, setVix] = useState<Vix | null>(null);
  const [fng, setFng] = useState<Fng | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .analyticsVix<Vix>()
      .then((v) => !cancelled && setVix(v))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "VIX failed"));
    api
      .analyticsCryptoFng<Fng>()
      .then((v) => !cancelled && setFng(v))
      .catch(() => {
        /* non-fatal — show VIX even if F&G fails */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 flex flex-col h-full min-h-[420px]">
      <header className="px-4 py-3 border-b border-slate-800">
        <h2 className="text-sm font-semibold text-slate-200">Sentiment</h2>
        <p className="text-[10px] text-slate-500 mt-0.5">
          VIX (stocks fear) · Crypto F&amp;G
        </p>
      </header>
      <div className="p-4 grid grid-cols-1 gap-3">
        {/* VIX */}
        <div className="rounded border border-slate-800 p-3">
          <div className="flex items-baseline justify-between mb-1.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">
              VIX
            </div>
            <div className="text-[10px] text-slate-500">^VIX</div>
          </div>
          {vix ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-slate-100 tabular-nums">
                  {vix.current.toFixed(2)}
                </span>
                <span
                  className={`text-xs font-mono ${
                    (vix.change_1d ?? 0) >= 0
                      ? "text-rose-300"
                      : "text-emerald-300"
                  }`}
                  title="VIX moves opposite to stocks — higher VIX = more fear"
                >
                  {fmtPct(vix.change_1d)}
                </span>
              </div>
              <div className={`text-[11px] font-semibold mt-0.5 ${vixLevel(vix.current).color}`}>
                {vixLevel(vix.current).label}
              </div>
              {/* 1y range bar */}
              <div className="mt-3">
                <div className="flex items-center justify-between text-[9px] text-slate-500 mb-0.5">
                  <span>{vix.year_low.toFixed(1)}</span>
                  <span className="opacity-70">1y range</span>
                  <span>{vix.year_high.toFixed(1)}</span>
                </div>
                <div className="relative h-1.5 rounded bg-slate-800">
                  <div
                    className="absolute top-0 h-1.5 w-0.5 bg-slate-200 rounded"
                    style={{
                      left: `${
                        ((vix.current - vix.year_low) /
                          Math.max(vix.year_high - vix.year_low, 0.001)) *
                        100
                      }%`,
                    }}
                  />
                </div>
              </div>
            </>
          ) : error ? (
            <div className="text-xs text-rose-300">{error}</div>
          ) : (
            <GaugeSkeleton />
          )}
        </div>

        {/* Crypto F&G */}
        <div className="rounded border border-slate-800 p-3">
          <div className="flex items-baseline justify-between mb-1.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">
              Crypto F&amp;G
            </div>
            <div
              className="text-[10px] text-slate-500"
              title="Source: alternative.me"
            >
              0-100
            </div>
          </div>
          {fng ? (
            <>
              <div className="flex items-baseline gap-2">
                <span className={`text-2xl font-bold tabular-nums ${fngColor(fng.value)}`}>
                  {fng.value}
                </span>
              </div>
              <div className={`text-[11px] font-semibold mt-0.5 ${fngColor(fng.value)}`}>
                {fng.classification}
              </div>
              {/* 0-100 bar */}
              <div className="mt-3">
                <div className="flex items-center justify-between text-[9px] text-slate-500 mb-0.5">
                  <span>0</span>
                  <span className="opacity-70">fear → greed</span>
                  <span>100</span>
                </div>
                <div className="relative h-1.5 rounded overflow-hidden">
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(90deg, #fb7185, #f59e0b, #34d399)",
                    }}
                  />
                  <div
                    className="absolute top-0 h-1.5 w-0.5 bg-slate-100"
                    style={{ left: `${fng.value}%` }}
                  />
                </div>
              </div>
            </>
          ) : (
            <GaugeSkeleton />
          )}
        </div>
      </div>
    </section>
  );
}

// Mirrors the loaded gauge layout (big number → label → range bar) so the
// card keeps its height while VIX / F&G are still in flight.
function GaugeSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="flex items-baseline gap-2">
        <div className="h-7 w-16 rounded bg-slate-800" />
        <div className="h-3 w-10 rounded bg-slate-800" />
      </div>
      <div className="h-3 w-20 rounded bg-slate-800 mt-1.5" />
      <div className="mt-3">
        <div className="h-2.5 mb-0.5" />
        <div className="h-1.5 rounded bg-slate-800" />
      </div>
    </div>
  );
}

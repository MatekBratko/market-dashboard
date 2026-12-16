"use client";

import { useEffect, useState } from "react";

import type { Alert, WatchlistItem } from "@/lib/types";

type AlertCreate = {
  symbol: string;
  asset_type: string;
  exchange: string;
  condition: "above" | "below";
  price: number;
};

type Props = {
  item: WatchlistItem;
  currentPrice: number | null;
  alerts: Alert[];
  onCreate: (body: AlertCreate) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onClose: () => void;
};

function formatPrice(p: number) {
  if (p >= 1000) return p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(2);
  return p.toPrecision(4);
}

export function AlertSidebar({
  item,
  currentPrice,
  alerts,
  onCreate,
  onDelete,
  onClose,
}: Props) {
  const [cond, setCond] = useState<"above" | "below">("above");
  const [price, setPrice] = useState("");

  const activeAlerts = alerts.filter((a) => a.active);

  useEffect(() => {
    setPrice("");
    setCond("above");
  }, [item.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleCreate = async () => {
    if (!price) return;
    const p = parseFloat(price);
    if (!Number.isFinite(p)) return;
    await onCreate({
      symbol: item.symbol,
      asset_type: item.asset_type,
      exchange: item.exchange ?? "binance",
      condition: cond,
      price: p,
    });
    setPrice("");
  };

  const setOffsetFromCurrent = (pct: number) => {
    if (currentPrice === null) return;
    const target = currentPrice * (1 + pct / 100);
    setCond(pct >= 0 ? "above" : "below");
    setPrice(target.toFixed(target >= 1 ? 2 : 6));
  };

  return (
    <aside className="w-80 shrink-0 border-l border-slate-800 bg-slate-900/40 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500">
            Price alerts
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-sm font-semibold text-slate-100">
              {item.symbol}
            </span>
            <span className="text-[10px] uppercase text-slate-500">
              {item.asset_type}
            </span>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Close alerts"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200 transition"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-800">
        <div className="text-[10px] uppercase tracking-wider text-slate-500">
          Current
        </div>
        <div className="font-mono text-lg text-slate-100 mt-0.5">
          {currentPrice !== null ? formatPrice(currentPrice) : "—"}
          {item.asset_type === "stock" && (
            <span className="ml-2 text-[10px] text-amber-400 align-middle">
              15m delay
            </span>
          )}
        </div>
      </div>

      <div className="p-4 space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-700 bg-slate-950 p-1">
          <button
            onClick={() => setCond("above")}
            className={`py-2 text-xs font-semibold rounded flex items-center justify-center gap-1.5 transition ${
              cond === "above"
                ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
            Above
          </button>
          <button
            onClick={() => setCond("below")}
            className={`py-2 text-xs font-semibold rounded flex items-center justify-center gap-1.5 transition ${
              cond === "below"
                ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            Below
          </button>
        </div>

        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">
            Trigger price
          </label>
          <input
            type="number"
            step="any"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={currentPrice !== null ? formatPrice(currentPrice) : "0.00"}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreate();
            }}
            className="w-full bg-slate-950 border border-slate-700 rounded-md px-3 py-2.5 text-base font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40"
            autoFocus
          />
          <div className="mt-2 grid grid-cols-6 gap-1">
            {[-2, -1, -0.5, 0.5, 1, 2].map((pct) => (
              <button
                key={pct}
                onClick={() => setOffsetFromCurrent(pct)}
                disabled={currentPrice === null}
                className={`py-1 text-[11px] font-mono rounded border transition disabled:opacity-30 disabled:cursor-not-allowed ${
                  pct >= 0
                    ? "border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/10"
                    : "border-rose-500/30 text-rose-300 hover:bg-rose-500/10"
                }`}
              >
                {pct > 0 ? "+" : ""}
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={handleCreate}
          disabled={!price}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed rounded-md text-sm font-semibold transition"
        >
          Add alert
        </button>
      </div>

      <div className="border-t border-slate-800 px-4 py-3 flex-1 min-h-0 flex flex-col">
        <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-2">
          Active ({activeAlerts.length})
        </div>
        {activeAlerts.length === 0 ? (
          <div className="text-xs text-slate-600 italic">
            No active alerts on this symbol.
          </div>
        ) : (
          <div className="space-y-1.5 overflow-y-auto pr-1">
            {activeAlerts.map((a) => (
              <div
                key={a.id}
                className={`flex items-center justify-between rounded-md border px-3 py-2 ${
                  a.condition === "above"
                    ? "border-emerald-500/20 bg-emerald-500/5"
                    : "border-rose-500/20 bg-rose-500/5"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded ${
                      a.condition === "above"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {a.condition === "above" ? <path d="m6 15 6-6 6 6" /> : <path d="m6 9 6 6 6-6" />}
                    </svg>
                  </span>
                  <span className="font-mono text-sm text-slate-100">
                    {formatPrice(a.price)}
                  </span>
                </div>
                <button
                  onClick={() => onDelete(a.id)}
                  aria-label="Delete alert"
                  className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-800 hover:text-rose-400 transition"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

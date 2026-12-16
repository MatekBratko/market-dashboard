"use client";

import { useState } from "react";

import { Chart } from "@/components/Chart";
import { FundamentalsPanel } from "@/components/FundamentalsPanel";
import { TimeframeSelector } from "@/components/TimeframeSelector";
import type { Alert, WatchlistItem } from "@/lib/types";

type Props = {
  pane: { item: WatchlistItem; tf: string } | null;
  active: boolean;
  alerts: Alert[];
  alertsOpen: boolean;
  onFocus: () => void;
  onClose: () => void;
  onTfChange: (tf: string) => void;
  onToggleAlerts: () => void;
  onPrice: (price: number | null) => void;
};

function formatPrice(p: number) {
  if (p >= 1000) return p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(2);
  return p.toPrecision(4);
}

export function ChartPane({
  pane,
  active,
  alerts,
  alertsOpen,
  onFocus,
  onClose,
  onTfChange,
  onToggleAlerts,
  onPrice,
}: Props) {
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [fundamentalsOpen, setFundamentalsOpen] = useState(false);
  const activeAlerts = alerts.filter((a) => a.active);
  const canShowFundamentals = pane?.item.asset_type === "stock";

  const handlePrice = (p: number) => {
    setCurrentPrice(p);
    onPrice(p);
  };

  return (
    <div
      onClick={onFocus}
      className={`flex flex-col border rounded overflow-hidden h-full ${
        active ? "border-blue-500" : "border-slate-800"
      }`}
    >
      <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900/60 border-b border-slate-800 text-xs">
        {pane ? (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold truncate">{pane.item.symbol}</span>
              <span className="text-slate-400">{pane.item.asset_type}</span>
              {pane.item.exchange === "mexc" && (
                <span
                  className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[10px] font-semibold uppercase tracking-wider"
                  title="MEXC — live updates not enabled, REST data only"
                >
                  MEXC
                </span>
              )}
              {pane.item.asset_type === "stock" && (
                <span className="text-amber-400">15m delay</span>
              )}
              {currentPrice !== null && (
                <span className="font-mono text-slate-200">
                  {formatPrice(currentPrice)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <TimeframeSelector value={pane.tf} onChange={onTfChange} />
              <div className="h-5 w-px bg-slate-700" />
              <div className="flex items-center gap-2">
                {canShowFundamentals && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setFundamentalsOpen((v) => !v);
                    }}
                    title="Fundamentals"
                    aria-label="Fundamentals"
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition ${
                      fundamentalsOpen
                        ? "border-blue-400/60 bg-blue-400/10 text-blue-300"
                        : "border-slate-700 text-slate-300 hover:border-slate-500 hover:text-blue-300"
                    }`}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 3v18h18" />
                      <path d="M7 14l4-4 4 4 5-5" />
                    </svg>
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleAlerts();
                  }}
                  title="Price alerts"
                  aria-label="Price alerts"
                  className={`relative inline-flex h-8 w-8 items-center justify-center rounded-md border transition ${
                    alertsOpen
                      ? "border-amber-400/60 bg-amber-400/10 text-amber-300"
                      : activeAlerts.length
                      ? "border-amber-400/40 bg-amber-400/5 text-amber-300 hover:bg-amber-400/10"
                      : "border-slate-700 text-slate-300 hover:border-slate-500 hover:text-amber-300"
                  }`}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 8a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7" />
                    <path d="M10 21a2 2 0 0 0 4 0" />
                  </svg>
                  {activeAlerts.length > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex min-w-[16px] h-4 px-1 items-center justify-center rounded-full bg-amber-400 text-[10px] font-bold text-slate-900">
                      {activeAlerts.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  aria-label="Close pane"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 text-slate-400 hover:border-red-500/60 hover:text-red-400 transition"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          </>
        ) : (
          <span className="text-slate-500">
            {active ? "Click a symbol to load here" : "Empty pane"}
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 flex">
        {pane && (
          <div className="flex-1 min-w-0">
            <Chart
              key={`${pane.item.id}-${pane.tf}`}
              symbol={pane.item.symbol}
              assetType={pane.item.asset_type}
              exchange={pane.item.exchange}
              timeframe={pane.tf}
              alerts={activeAlerts}
              onPrice={handlePrice}
            />
          </div>
        )}
        {pane && fundamentalsOpen && canShowFundamentals && (
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-56 shrink-0 border-l border-slate-800 bg-slate-950/40 flex flex-col min-h-0"
          >
            <FundamentalsPanel
              symbol={pane.item.symbol}
              assetType={pane.item.asset_type as "stock" | "etf" | "crypto"}
              currentPrice={currentPrice}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

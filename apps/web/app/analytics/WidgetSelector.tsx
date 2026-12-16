"use client";

import { useEffect, useRef, useState } from "react";

export type WidgetId =
  | "asset-classes"
  | "index-ribbon"
  | "comparison-ribbon"
  | "watchlist-pulse"
  | "sector-rollup"
  | "sentiment"
  | "correlation"
  | "calendar";

export type SectionId = "pulse" | "performance" | "composition" | "forward";

// On-page reading order. Page uses a 4-col grid (lg breakpoint+).
// colSpan = 1..4 → 25 / 50 / 75 / 100% width.
export type WidgetMeta = {
  id: WidgetId;
  label: string;
  section: SectionId;
  colSpan: 1 | 2 | 3 | 4;
};

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "pulse",       label: "Market pulse" },
  { id: "performance", label: "Performance" },
  { id: "composition", label: "Composition" },
  { id: "forward",     label: "Forward looking" },
];

export const WIDGETS: WidgetMeta[] = [
  // Market pulse: a wide index chart + a narrow sentiment column next to it
  { id: "index-ribbon",      label: "Index ribbon",        section: "pulse",       colSpan: 3 },
  { id: "sentiment",         label: "Sentiment",           section: "pulse",       colSpan: 1 },
  // Performance: side-by-side return views
  { id: "asset-classes",     label: "Asset class returns", section: "performance", colSpan: 2 },
  { id: "comparison-ribbon", label: "Comparison ribbon",   section: "performance", colSpan: 2 },
  // Composition: structure & correlations
  { id: "sector-rollup",     label: "Sector rollup",       section: "composition", colSpan: 2 },
  { id: "correlation",       label: "Correlation matrix",  section: "composition", colSpan: 2 },
  // Forward looking: what's coming
  { id: "calendar",          label: "Economic calendar",   section: "forward",     colSpan: 2 },
  { id: "watchlist-pulse",   label: "Watchlist pulse",     section: "forward",     colSpan: 2 },
];

type Props = {
  visible: Set<WidgetId>;
  onToggle: (id: WidgetId) => void;
  onShowAll: () => void;
};

export function WidgetSelector({ visible, onToggle, onShowAll }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border transition ${
          open
            ? "border-slate-500 bg-slate-800"
            : "border-slate-700 hover:border-slate-500 hover:bg-slate-800"
        }`}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
        <span className="font-semibold">Widgets</span>
        <span className="text-slate-500 tabular-nums">
          {visible.size}/{WIDGETS.length}
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-50 w-64 rounded-md border border-slate-700 bg-slate-900 shadow-xl overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-wider text-slate-500">
              Visible widgets
            </span>
            <button
              onClick={onShowAll}
              className="text-[10px] text-blue-400 hover:text-blue-300"
            >
              Show all
            </button>
          </div>
          <div className="py-1 max-h-[420px] overflow-y-auto">
            {SECTIONS.map((sec) => {
              const widgets = WIDGETS.filter((w) => w.section === sec.id);
              if (widgets.length === 0) return null;
              return (
                <div key={sec.id} className="py-1">
                  <div className="px-3 pt-1 pb-0.5 text-[9px] uppercase tracking-wider text-slate-600">
                    {sec.label}
                  </div>
                  {widgets.map((w) => {
                    const on = visible.has(w.id);
                    return (
                      <button
                        key={w.id}
                        onClick={() => onToggle(w.id)}
                        className="flex items-center gap-2.5 w-full text-left px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 transition"
                      >
                        <span
                          className={`inline-flex h-4 w-4 items-center justify-center rounded border shrink-0 ${
                            on
                              ? "bg-blue-500 border-blue-500"
                              : "border-slate-600 bg-slate-950"
                          }`}
                        >
                          {on && (
                            <svg
                              width="10"
                              height="10"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="white"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M5 12l5 5L20 7" />
                            </svg>
                          )}
                        </span>
                        <span className={on ? "text-slate-200" : "text-slate-500"}>
                          {w.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

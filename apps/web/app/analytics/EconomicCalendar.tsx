"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";

type Importance = "critical" | "high" | "medium" | "low";

type Event = {
  date: string;
  event: string;
  region: string;
  importance: Importance;
  days_until: number;
};

type Resp = { items: Event[]; horizon_days: number };

const REGION_FLAG: Record<string, string> = {
  US: "🇺🇸",
  EU: "🇪🇺",
  JP: "🇯🇵",
  UK: "🇬🇧",
  CN: "🇨🇳",
};

const IMP_STYLE: Record<Importance, string> = {
  critical: "bg-rose-500/15 text-rose-300 ring-rose-500/40",
  high:     "bg-amber-500/15 text-amber-300 ring-amber-500/40",
  medium:   "bg-slate-700/40 text-slate-300 ring-slate-600",
  low:      "bg-slate-800/40 text-slate-500 ring-slate-700",
};

function fmtDate(iso: string): string {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function fmtDays(n: number): string {
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  return `in ${n}d`;
}

export function EconomicCalendar() {
  const [items, setItems] = useState<Event[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    api
      .analyticsEconomicCalendar<Resp>(30)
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

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/40 flex flex-col h-full min-h-[420px]">
      <header className="px-4 py-3 border-b border-slate-800 flex items-baseline justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-200">Economic calendar</h2>
          <p className="text-[10px] text-slate-500 mt-0.5">
            Macro events · next 30 days
          </p>
        </div>
        <span className="text-[10px] uppercase tracking-wider text-slate-500">
          {items.length} events
        </span>
      </header>
      <div className="p-3 max-h-[400px] overflow-y-auto">
        {error && <div className="text-sm text-rose-300">{error}</div>}
        {loading && (
          <div className="space-y-1 animate-pulse">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-[29px] rounded bg-slate-800/40"
              />
            ))}
          </div>
        )}
        {!loading && items.length === 0 && (
          <div className="text-xs text-slate-500 italic">
            No upcoming events on file.
          </div>
        )}
        <div className="space-y-1">
          {items.map((ev, idx) => (
            <div
              key={`${ev.date}-${idx}`}
              className="grid grid-cols-[auto_auto_1fr_auto] items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-800/40"
            >
              <span className="text-base shrink-0" aria-label={ev.region}>
                {REGION_FLAG[ev.region] ?? ev.region}
              </span>
              <span
                className={`text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ring-1 ${IMP_STYLE[ev.importance]}`}
              >
                {ev.importance}
              </span>
              <span className="text-xs text-slate-200 truncate">
                {ev.event}
              </span>
              <span className="text-[10px] text-slate-400 tabular-nums text-right shrink-0">
                {fmtDate(ev.date)}{" "}
                <span className="text-slate-500">· {fmtDays(ev.days_until)}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

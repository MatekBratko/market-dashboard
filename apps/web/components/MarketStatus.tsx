"use client";

import { useEffect, useState } from "react";

type MarketSpec = {
  label: string;
  tz: string;        // IANA timezone name
  openMin: number;   // minutes from midnight in `tz`
  closeMin: number;
};

// Trading sessions are intentionally coarse — pre/post and lunch breaks
// (Tokyo, HK) are ignored for the status badge. The point is "is the cash
// market open right now", not exact session boundaries.
const MARKETS: MarketSpec[] = [
  { label: "US",    tz: "America/New_York", openMin: 9 * 60 + 30, closeMin: 16 * 60 },
  { label: "EU",    tz: "Europe/Berlin",    openMin: 9 * 60,      closeMin: 17 * 60 + 30 },
  { label: "Asia",  tz: "Asia/Tokyo",       openMin: 9 * 60,      closeMin: 15 * 60 },
];

type Status = {
  open: boolean;
  // Minutes until next state change (open → close, or closed → open)
  minsUntilChange: number;
};

/** Returns {day-of-week (0=Sun), minutes-of-day} for `now` rendered in `tz`. */
function localDayAndMinutes(now: Date, tz: string): { dow: number; min: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => fmt.find((p) => p.type === t)?.value ?? "";
  const dowMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  const dow = dowMap[get("weekday")] ?? 1;
  const hour = parseInt(get("hour"), 10) || 0;
  const minute = parseInt(get("minute"), 10) || 0;
  return { dow, min: hour * 60 + minute };
}

function computeStatus(now: Date, spec: MarketSpec): Status {
  const { dow, min } = localDayAndMinutes(now, spec.tz);
  const isWeekday = dow >= 1 && dow <= 5;
  if (isWeekday && min >= spec.openMin && min < spec.closeMin) {
    return { open: true, minsUntilChange: spec.closeMin - min };
  }
  // Closed — compute minutes until next weekday open
  let daysAhead = 0;
  let cursorDow = dow;
  let cursorMin = min;
  // If still today before open and a weekday, opens today
  if (isWeekday && min < spec.openMin) {
    return { open: false, minsUntilChange: spec.openMin - min };
  }
  // Otherwise look forward to next weekday's open
  do {
    daysAhead += 1;
    cursorDow = (cursorDow + 1) % 7;
    cursorMin = 0;
  } while (cursorDow === 0 || cursorDow === 6);
  return {
    open: false,
    minsUntilChange: daysAhead * 24 * 60 - min + spec.openMin,
  };
}

function fmtCountdown(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m === 0 ? `${h}h` : `${h}h ${m}m`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}

export function MarketStatus() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!now) return null;

  return (
    <div className="flex items-center gap-1.5 text-[11px]">
      {MARKETS.map((m) => {
        const s = computeStatus(now, m);
        const countdown = fmtCountdown(s.minsUntilChange);
        const verb = s.open ? "closes in" : "opens in";
        return (
          <div
            key={m.label}
            title={`${m.label} market — ${s.open ? "OPEN" : "CLOSED"} · ${verb} ${countdown}`}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md ring-1 ${
              s.open
                ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30"
                : "bg-rose-500/10 text-rose-300 ring-rose-500/30"
            }`}
          >
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                s.open ? "bg-emerald-400 animate-pulse" : "bg-rose-400"
              }`}
            />
            <span className="font-semibold tracking-wide">{m.label}</span>
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider ${
                s.open ? "text-emerald-400/90" : "text-rose-400/90"
              }`}
            >
              {s.open ? "open" : "closed"}
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-[10px] text-slate-400">
              {verb}{" "}
              <span className="tabular-nums font-semibold text-slate-200">
                {countdown}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

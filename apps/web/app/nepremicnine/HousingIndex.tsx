"use client";

import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";

type SeriesPoint = {
  period: string;
  value: number;
  mortgage_pct: number | null;
};

type RegionItem = {
  region: string;
  label: string;
  continent: string;
  source: string;
  latest_period: string;
  latest_value: number;
  yoy_pct: number | null;
  latest_mortgage_pct: number | null;
  series: SeriesPoint[];
};

type Response = {
  items: RegionItem[];
  as_of: string;
};

const COLORS = [
  "#60a5fa", "#34d399", "#f59e0b", "#f472b6",
  "#a78bfa", "#22d3ee", "#fb7185",
];

function pnlCls(v: number | null) {
  if (v === null || !Number.isFinite(v) || v === 0) return "text-slate-400";
  return v > 0 ? "text-emerald-400" : "text-rose-400";
}

function fmtPct(v: number | null) {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function periodSort(p: string): number {
  return periodToYear(p);
}

// Compact axis label, e.g. "2024Q3" -> "Q3 ’24", "2024-03" -> "’24-03".
function fmtPeriod(p: string): string {
  if (p.includes("Q")) {
    const [y, q] = p.split("Q");
    return `Q${q} ’${y.slice(2)}`;
  }
  if (p.includes("-")) {
    const [y, m] = p.split("-");
    return `’${y.slice(2)}-${m}`;
  }
  return p;
}

// Period -> fractional calendar year, so we can both sort and window by a
// real time span regardless of "YYYYQn" vs "YYYY-MM" granularity.
function periodToYear(p: string): number {
  if (p.includes("Q")) {
    const [y, q] = p.split("Q");
    return parseInt(y) + (parseInt(q) - 1) / 4;
  }
  if (p.includes("-")) {
    const [y, m] = p.split("-");
    return parseInt(y) + (parseInt(m) - 1) / 12;
  }
  return 0;
}

// Time-window chips. Eurostat HPI is quarterly and FRED Case-Shiller monthly —
// the API has no finer grain, so we window by span (years) rather than by
// day/week/month. "Max" shows everything we stored (~20y).
type WindowKey = "5Y" | "10Y" | "Max";
const WINDOWS: { key: WindowKey; years: number }[] = [
  { key: "5Y", years: 5 },
  { key: "10Y", years: 10 },
  { key: "Max", years: Infinity },
];

// Display order for the continent filter; any continent not listed falls to
// the end. Default selection is Europe.
const CONTINENT_ORDER = ["Europe", "Americas", "Asia", "Oceania", "Africa"];

export function HousingIndexWidget() {
  const [data, setData] = useState<Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverRegion, setHoverRegion] = useState<string | null>(null);
  // Period under the cursor — drives the vertical crosshair + value tooltip.
  const [hoverPeriod, setHoverPeriod] = useState<string | null>(null);
  const [width, setWidth] = useState(720);
  const [windowKey, setWindowKey] = useState<WindowKey>("10Y");
  const [continent, setContinent] = useState<string>("Europe");
  // Regions the user has toggled off — hidden from the chart but kept in the
  // card grid so they can be switched back on.
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const toggleRegion = (region: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      next.has(region) ? next.delete(region) : next.add(region);
      return next;
    });

  useEffect(() => {
    api
      .analyticsHousing<Response>()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Failed"))
      .finally(() => setLoading(false));
  }, []);

  const containerRef = (el: HTMLDivElement | null) => {
    if (!el || typeof ResizeObserver === "undefined") return;
    setWidth(el.clientWidth || 720);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      if (w > 0) setWidth(Math.round(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  };

  // Continents present in the response, in display order.
  const continents = useMemo(() => {
    const present = new Set((data?.items ?? []).map((it) => it.continent));
    const ordered = CONTINENT_ORDER.filter((c) => present.has(c));
    const extra = [...present].filter((c) => !CONTINENT_ORDER.includes(c));
    return [...ordered, ...extra];
  }, [data]);

  // Items for the selected continent — drives both the chart and the cards.
  const visibleItems = useMemo(
    () => (data?.items ?? []).filter((it) => it.continent === continent),
    [data, continent],
  );

  // Stable color per region within the current continent, so each visible
  // region gets a distinct palette slot.
  const colorByRegion = useMemo(() => {
    const m = new Map<string, string>();
    visibleItems.forEach((it, i) => m.set(it.region, COLORS[i % COLORS.length]));
    return m;
  }, [visibleItems]);

  const view = useMemo(() => {
    if (visibleItems.length === 0) return null;
    const W = Math.max(width, 320);
    const H = 220;
    const PAD = { l: 44, r: 56, t: 16, b: 28 };

    const years = WINDOWS.find((w) => w.key === windowKey)?.years ?? Infinity;

    // Visible regions only, each clipped to the selected time window. Cutoff is
    // measured from the most recent point across all regions so every line
    // shares the same x-range.
    const latestYear = Math.max(
      0,
      ...visibleItems.flatMap((it) => it.series.map((p) => periodToYear(p.period))),
    );
    const cutoff = years === Infinity ? -Infinity : latestYear - years - 0.001;

    const windowed = visibleItems
      .filter((it) => !hidden.has(it.region))
      .map((it) => ({
        ...it,
        series: it.series.filter((p) => periodToYear(p.period) >= cutoff),
      }))
      .filter((it) => it.series.length >= 2);

    if (windowed.length === 0) return null;

    // Normalize each region to its first *visible* point = 100 so different
    // base levels are comparable, and the window start is the rebase anchor.
    const normalized = windowed.map((it) => {
      const base = it.series[0]?.value || 1;
      return {
        ...it,
        norm: it.series.map((p) => ({
          ...p,
          v: (p.value / base) * 100,
        })),
      };
    });

    const allPeriods = Array.from(
      new Set(normalized.flatMap((n) => n.norm.map((p) => p.period))),
    ).sort((a, b) => periodSort(a) - periodSort(b));

    const xScale = (p: string) =>
      PAD.l +
      (allPeriods.indexOf(p) / Math.max(1, allPeriods.length - 1)) *
        (W - PAD.l - PAD.r);

    // ~6 evenly-spaced period labels for the x-axis (deduped at the ends).
    const xTickCount = Math.min(6, allPeriods.length);
    const xTicks = Array.from(
      new Set(
        Array.from({ length: xTickCount }, (_, k) =>
          allPeriods[
            Math.round((k / Math.max(1, xTickCount - 1)) * (allPeriods.length - 1))
          ],
        ),
      ),
    );

    const allValues = normalized.flatMap((n) => n.norm.map((p) => p.v));
    const vMin = Math.min(...allValues);
    const vMax = Math.max(...allValues);
    const pad = Math.max((vMax - vMin) * 0.1, 2);
    const yLo = vMin - pad;
    const yHi = vMax + pad;

    const yScale = (v: number) =>
      PAD.t + (1 - (v - yLo) / (yHi - yLo)) * (H - PAD.t - PAD.b);

    // Mortgage scale (US only) — separate right axis.
    const mortVals = normalized
      .flatMap((n) => n.norm.map((p) => p.mortgage_pct))
      .filter((m): m is number => m !== null && Number.isFinite(m));
    const hasMort = mortVals.length > 0;
    const mLo = hasMort ? Math.min(...mortVals) - 0.5 : 0;
    const mHi = hasMort ? Math.max(...mortVals) + 0.5 : 10;
    const mScale = (v: number) =>
      PAD.t + (1 - (v - mLo) / (mHi - mLo)) * (H - PAD.t - PAD.b);

    const lines = normalized.map((n, i) => ({
      ...n,
      color: colorByRegion.get(n.region) ?? COLORS[i % COLORS.length],
      path: n.norm
        .map((p, j) => `${j === 0 ? "M" : "L"} ${xScale(p.period)} ${yScale(p.v)}`)
        .join(" "),
      mortPath: hasMort
        ? n.norm
            .filter((p) => p.mortgage_pct !== null)
            .map(
              (p, j) =>
                `${j === 0 ? "M" : "L"} ${xScale(p.period)} ${mScale(p.mortgage_pct!)}`,
            )
            .join(" ")
        : "",
    }));

    // y-axis ticks at 25-pct points of the range
    const ticks = [yLo, yLo + (yHi - yLo) * 0.25, yLo + (yHi - yLo) * 0.5, yLo + (yHi - yLo) * 0.75, yHi];
    const mortTicks = hasMort ? [mLo, (mLo + mHi) / 2, mHi] : [];

    return {
      W, H, PAD, lines, allPeriods, xScale, yScale, mScale,
      ticks, mortTicks, hasMort, xTicks,
    };
  }, [visibleItems, width, windowKey, hidden, colorByRegion]);

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/40">
      <header className="px-4 py-3 border-b border-slate-800">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-1.5">
              Housing market
              <span
                className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-600 text-[8px] text-slate-400 cursor-help"
                title={
                  "What the numbers mean:\n" +
                  "• Card value = the house-price index level. Each source uses its own base year (Eurostat 2015 = 100, BIS 2010 = 100, US Case-Shiller its own), so compare changes, not absolute levels.\n" +
                  "• YoY = change in that index vs. one year earlier (4 quarters back).\n" +
                  "• Chart = each region rebased to 100 at the start of the selected window, so differently-priced markets are comparable on one axis.\n" +
                  "• Dashed amber line = US 30y mortgage rate (right axis).\n" +
                  "Sources: Eurostat HPI (Europe), BIS via FRED (other continents), FRED Case-Shiller (US) — all quarterly.\n" +
                  "Use the continent filter to switch regions; click a card to toggle its line."
                }
              >
                i
              </span>
            </h3>
            <p className="text-[11px] text-slate-500">
              Rebased to 100 at window start · Eurostat + BIS + FRED
              {view?.hasMort && (
                <span className="text-amber-400/80">
                  {" "}· dashed = US 30y mortgage (right axis)
                </span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded bg-slate-900 p-0.5 ring-1 ring-slate-800">
              {WINDOWS.map((w) => (
                <button
                  key={w.key}
                  onClick={() => setWindowKey(w.key)}
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                    windowKey === w.key
                      ? "bg-slate-800 text-slate-100"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {w.key}
                </button>
              ))}
            </div>
            {data?.as_of && (
              <span className="text-[10px] text-slate-600">
                as of {new Date(data.as_of).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
      </header>

      {loading ? (
        <div className="px-4 py-8 text-sm text-slate-500">Loading…</div>
      ) : error ? (
        <div className="px-4 py-3 text-xs text-rose-300">{error}</div>
      ) : !data || data.items.length === 0 ? (
        <div className="px-4 py-8 text-xs text-slate-500 text-center">
          No housing data yet. Worker fetches Eurostat + FRED daily; first tick
          runs at API startup.
        </div>
      ) : (
        <div className="p-3 space-y-3" ref={containerRef}>
          {continents.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {continents.map((c) => (
                <button
                  key={c}
                  onClick={() => setContinent(c)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-full border transition ${
                    continent === c
                      ? "border-slate-600 bg-slate-800 text-slate-100"
                      : "border-slate-800 text-slate-500 hover:text-slate-300 hover:border-slate-700"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
          {view ? (
            <div className="relative">
            <svg
              width={view.W}
              height={view.H}
              className="block"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const mx = e.clientX - rect.left;
                const inner = view.W - view.PAD.l - view.PAD.r;
                const frac = (mx - view.PAD.l) / inner;
                const idx = Math.max(
                  0,
                  Math.min(
                    view.allPeriods.length - 1,
                    Math.round(frac * (view.allPeriods.length - 1)),
                  ),
                );
                setHoverPeriod(view.allPeriods[idx]);
              }}
              onMouseLeave={() => setHoverPeriod(null)}
            >
              {/* Left y-axis (HPI ticks) */}
              {view.ticks.map((t, i) => (
                <g key={`l${i}`}>
                  <line
                    x1={view.PAD.l}
                    x2={view.W - view.PAD.r}
                    y1={view.yScale(t)}
                    y2={view.yScale(t)}
                    stroke="#1e293b"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={view.PAD.l - 6}
                    y={view.yScale(t) + 3}
                    textAnchor="end"
                    className="fill-slate-500 text-[9px] font-mono"
                  >
                    {t.toFixed(0)}
                  </text>
                </g>
              ))}
              {/* Right y-axis (mortgage % ticks) */}
              {view.mortTicks.map((t, i) => (
                <g key={`r${i}`}>
                  <text
                    x={view.W - view.PAD.r + 6}
                    y={view.mScale(t) + 3}
                    textAnchor="start"
                    className="fill-amber-400/60 text-[9px] font-mono"
                  >
                    {t.toFixed(1)}%
                  </text>
                </g>
              ))}
              {/* X-axis (time) — vertical guides + period labels */}
              {view.xTicks.map((p, i) => (
                <g key={`x${i}`}>
                  <line
                    x1={view.xScale(p)}
                    x2={view.xScale(p)}
                    y1={view.PAD.t}
                    y2={view.H - view.PAD.b}
                    stroke="#1e293b"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={view.xScale(p)}
                    y={view.H - view.PAD.b + 16}
                    textAnchor={i === 0 ? "start" : i === view.xTicks.length - 1 ? "end" : "middle"}
                    className="fill-slate-500 text-[9px] font-mono"
                  >
                    {fmtPeriod(p)}
                  </text>
                </g>
              ))}
              {/* Region lines */}
              {view.lines.map((l) => (
                <g key={l.region}>
                  {l.mortPath && (
                    <path
                      d={l.mortPath}
                      stroke="#fbbf24"
                      strokeWidth="1.25"
                      strokeDasharray="4 3"
                      fill="none"
                      opacity={hoverRegion === null || hoverRegion === l.region ? 0.85 : 0.2}
                    />
                  )}
                  <path
                    d={l.path}
                    stroke={l.color}
                    strokeWidth="1.75"
                    fill="none"
                    opacity={hoverRegion === null || hoverRegion === l.region ? 1 : 0.25}
                  />
                </g>
              ))}
              {/* Vertical hover crosshair + intersection dots */}
              {hoverPeriod && view.allPeriods.includes(hoverPeriod) && (
                <g pointerEvents="none">
                  <line
                    x1={view.xScale(hoverPeriod)}
                    x2={view.xScale(hoverPeriod)}
                    y1={view.PAD.t}
                    y2={view.H - view.PAD.b}
                    stroke="#64748b"
                    strokeDasharray="3 3"
                  />
                  {view.lines.map((l) => {
                    const pt = l.norm.find((p) => p.period === hoverPeriod);
                    if (!pt) return null;
                    return (
                      <circle
                        key={l.region}
                        cx={view.xScale(hoverPeriod)}
                        cy={view.yScale(pt.v)}
                        r={3}
                        fill={l.color}
                        stroke="#0f172a"
                        strokeWidth="1"
                      />
                    );
                  })}
                </g>
              )}
            </svg>
            {hoverPeriod && view.allPeriods.includes(hoverPeriod) && (
              <div
                className="absolute top-1 z-10 pointer-events-none rounded-md border border-slate-700 bg-slate-900/95 px-2.5 py-1.5 shadow-xl"
                style={{
                  left:
                    view.xScale(hoverPeriod) > view.W / 2
                      ? undefined
                      : view.xScale(hoverPeriod) + 10,
                  right:
                    view.xScale(hoverPeriod) > view.W / 2
                      ? view.W - view.xScale(hoverPeriod) + 10
                      : undefined,
                }}
              >
                <div className="text-[10px] font-mono text-slate-400 mb-1">
                  {hoverPeriod}
                </div>
                <div className="space-y-0.5">
                  {view.lines
                    .map((l) => ({
                      l,
                      pt: l.norm.find((p) => p.period === hoverPeriod),
                    }))
                    .filter((x) => x.pt)
                    .map(({ l, pt }) => (
                      <div
                        key={l.region}
                        className="flex items-center gap-1.5 text-[11px]"
                      >
                        <span
                          className="inline-block h-2 w-2 rounded-full shrink-0"
                          style={{ background: l.color }}
                        />
                        <span className="text-slate-300">{l.label}</span>
                        <span className="ml-auto font-mono text-slate-100 tabular-nums">
                          {pt!.value.toFixed(1)}
                        </span>
                        {pt!.mortgage_pct !== null &&
                          Number.isFinite(pt!.mortgage_pct) && (
                            <span className="font-mono text-amber-300/80 tabular-nums">
                              {pt!.mortgage_pct!.toFixed(2)}%
                            </span>
                          )}
                      </div>
                    ))}
                </div>
              </div>
            )}
            </div>
          ) : (
            <div className="py-8 text-xs text-slate-500 text-center">
              No data for {continent} yet.
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
            {visibleItems.map((it) => {
              const off = hidden.has(it.region);
              return (
              <button
                type="button"
                key={it.region}
                onMouseEnter={() => setHoverRegion(it.region)}
                onMouseLeave={() => setHoverRegion(null)}
                onClick={() => toggleRegion(it.region)}
                title={off ? "Show on chart" : "Hide from chart"}
                className={`text-left rounded border px-2.5 py-2 transition ${
                  off
                    ? "border-slate-800/60 bg-slate-900/20 opacity-40 hover:opacity-70"
                    : "border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{
                      background: off
                        ? "transparent"
                        : colorByRegion.get(it.region) ?? "#475569",
                      boxShadow: off
                        ? `inset 0 0 0 1px ${colorByRegion.get(it.region) ?? "#475569"}`
                        : undefined,
                    }}
                  />
                  <span className="text-[10px] font-semibold text-slate-200">
                    {it.label}
                  </span>
                  <span className="text-[9px] text-slate-600 ml-auto">
                    {it.latest_period}
                  </span>
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-sm font-mono font-semibold text-slate-100 tabular-nums">
                    {it.latest_value.toFixed(1)}
                  </span>
                  <span
                    className={`text-[10px] font-mono ${pnlCls(it.yoy_pct)}`}
                  >
                    {fmtPct(it.yoy_pct)} YoY
                  </span>
                </div>
                {it.latest_mortgage_pct !== null && (
                  <div className="text-[10px] text-amber-300/80 font-mono mt-0.5">
                    30y mortgage: {it.latest_mortgage_pct.toFixed(2)}%
                  </div>
                )}
              </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

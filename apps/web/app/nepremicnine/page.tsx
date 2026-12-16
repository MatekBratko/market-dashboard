"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import type {
  LjubljanaDistrictItem,
  LjubljanaDistrictsResponse,
  MortgageResponse,
  RealEstatePropertyType,
  RealEstateRegionItem,
  RealEstateRegionsResponse,
  RealEstateSeriesItem,
  RealEstateSeriesResponse,
} from "@/lib/types";

import { HousingIndexWidget } from "./HousingIndex";
import { SiRegionsMap } from "./SiRegionsMap";

function fmtEur(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `€${Math.round(v).toLocaleString("sl-SI")}`;
}

function fmtPct(v: number | null, digits = 1): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(digits)}%`;
}

function pnlCls(v: number | null): string {
  if (v === null || !Number.isFinite(v) || v === 0) return "text-slate-400";
  return v > 0 ? "text-emerald-400" : "text-rose-400";
}

export default function NepremicninePage() {
  const [propertyType, setPropertyType] =
    useState<RealEstatePropertyType>("apartment");
  const [regionsData, setRegionsData] =
    useState<RealEstateRegionsResponse | null>(null);
  const [seriesData, setSeriesData] =
    useState<RealEstateSeriesResponse | null>(null);
  const [districtsData, setDistrictsData] =
    useState<LjubljanaDistrictsResponse | null>(null);
  const [mortgageData, setMortgageData] =
    useState<MortgageResponse | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<
    "value" | "label" | "sample" | "yoy" | "five_y"
  >("value");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Stale-while-revalidate: we never clear regionsData/districtsData when a
  // refetch starts (e.g. on Stanovanja↔Hiše toggle). The old data stays on
  // screen until the new one arrives, so the user sees a single content
  // swap rather than a skeleton flash in between.
  //
  // Showing skeletons only when there's no prior data (i.e. the very first
  // page load) is what makes the toggle feel instant.
  const initialLoad = regionsData === null;
  // Race guard: if the user clicks the toggle quickly, a slow earlier fetch
  // could land after a faster later one and revert the UI. We tag each fetch
  // with an incrementing sequence and discard any result whose sequence is
  // no longer the latest.
  const reqSeqRef = useRef(0);

  // Mortgage data is independent of property type — fetch once.
  useEffect(() => {
    api
      .realEstateMortgage<MortgageResponse>()
      .then(setMortgageData)
      .catch(() => {/* non-critical; section shows fallback */});
  }, []);

  useEffect(() => {
    const mySeq = ++reqSeqRef.current;
    setError(null);
    Promise.all([
      api.realEstateRegions<RealEstateRegionsResponse>(propertyType),
      api.realEstateSeries<RealEstateSeriesResponse>(propertyType),
      api.realEstateLjubljanaDistricts<LjubljanaDistrictsResponse>(propertyType),
    ])
      .then(([r, s, d]) => {
        if (reqSeqRef.current !== mySeq) return;   // a newer request landed first
        setRegionsData(r);
        setSeriesData(s);
        setDistrictsData(d);
      })
      .catch((e) => {
        if (reqSeqRef.current !== mySeq) return;
        setError(e instanceof Error ? e.message : "Failed");
      });
  }, [propertyType]);

  const items = regionsData?.items ?? [];
  // The property_type that the currently-displayed data is for. Differs from
  // the `propertyType` state momentarily while a refetch is in flight after
  // the user clicks Stanovanja↔Hiše — using this for content labels keeps
  // them in sync with what the user actually sees rendered.
  const displayType: RealEstatePropertyType =
    regionsData?.property_type ?? propertyType;
  const districtsDisplayType: RealEstatePropertyType =
    districtsData?.property_type ?? propertyType;

  const sortedItems = useMemo(() => {
    const arr = [...items];
    const dir = sortDir === "asc" ? 1 : -1;
    const sortVal = (it: RealEstateRegionItem): number | string => {
      switch (sortKey) {
        case "label":   return it.region_label;
        case "value":   return it.median_eur_per_m2;
        case "sample":  return it.sample ?? -1;
        case "yoy":     return it.yoy_pct ?? -Infinity;
        case "five_y":  return it.five_y_pct ?? -Infinity;
      }
    };
    arr.sort((a, b) => {
      const va = sortVal(a);
      const vb = sortVal(b);
      if (typeof va === "string" && typeof vb === "string") {
        return va.localeCompare(vb) * dir;
      }
      return ((va as number) - (vb as number)) * dir;
    });
    return arr;
  }, [items, sortKey, sortDir]);

  const toggleSort = (k: typeof sortKey) => {
    if (k === sortKey) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(k);
      setSortDir(k === "label" ? "asc" : "desc");
    }
  };

  const detailItem = useMemo(() => {
    if (selectedRegion) {
      return items.find((it) => it.region_code === selectedRegion) ?? null;
    }
    if (items.length === 0) return null;
    return [...items].sort(
      (a, b) => b.median_eur_per_m2 - a.median_eur_per_m2,
    )[0];
  }, [selectedRegion, items]);

  const detailSeries: RealEstateSeriesItem | null = useMemo(() => {
    if (!detailItem || !seriesData) return null;
    return (
      seriesData.items.find((s) => s.region_code === detailItem.region_code) ??
      null
    );
  }, [detailItem, seriesData]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="px-4 py-4 space-y-4 max-w-[1600px] mx-auto">
        <header className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-slate-100">
              Slovenski nepremičninski trg
            </h1>
            <span className="inline-block rounded border border-emerald-700/50 bg-emerald-900/50 text-emerald-300 px-1.5 py-0.5 text-[9px] uppercase tracking-wider font-semibold">
              vir: GURS · {regionsData?.anchor_period ?? "—"}
            </span>
          </div>
          <div className="inline-flex rounded bg-slate-900 p-0.5 ring-1 ring-slate-800">
            {(["apartment", "house"] as const).map((p) => (
              <button
                key={p}
                onClick={() => {
                  setPropertyType(p);
                  setSelectedRegion(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded transition ${
                  propertyType === p
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {p === "apartment" ? "Stanovanja" : "Hiše"}
              </button>
            ))}
          </div>
        </header>

        {/* KPI strip — only real values */}
        {regionsData && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <KpiCard
              label="SI povprečje"
              value={fmtEur(regionsData.national.mean_eur_per_m2)}
              hint={`€/m² · povprečje ${regionsData.items.length} regij`}
            />
            <KpiCard
              label="YoY (povprečje)"
              value={fmtPct(regionsData.national.yoy_pct)}
              valueClass={pnlCls(regionsData.national.yoy_pct)}
              hint="povprečje per-regija YoY"
            />
            <KpiCard
              label={`Najdražja · ${regionsData.national.most_expensive_label ?? "—"}`}
              value={fmtEur(regionsData.national.most_expensive_eur_per_m2)}
              hint="€/m²"
            />
            <KpiCard
              label="Hipoteka fix >10y"
              value={
                mortgageData?.latest_fixed_over_10y_pct !== null &&
                mortgageData?.latest_fixed_over_10y_pct !== undefined
                  ? `${mortgageData.latest_fixed_over_10y_pct.toFixed(2)}%`
                  : "—"
              }
              hint="ECB MIR · zadnji mesec"
            />
          </div>
        )}

        {/* Map + detail panel */}
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3 rounded-lg border border-slate-800 bg-slate-900/40">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-200">
                {displayType === "apartment" ? "Stanovanja" : "Hiše"} po
                statističnih regijah
              </h2>
              <a
                href={regionsData?.source_url ?? "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline"
              >
                Vir: GURS ↗
              </a>
            </div>
            <div className="p-2">
              {error && items.length === 0 ? (
                <div className="px-4 py-3 text-xs text-rose-300">{error}</div>
              ) : initialLoad ? (
                <div className="px-4 py-12 text-sm text-slate-500">Nalagam…</div>
              ) : (
                <SiRegionsMap
                  items={items}
                  selectedRegion={selectedRegion}
                  onSelect={setSelectedRegion}
                />
              )}
            </div>
          </div>

          <div className="lg:col-span-2 rounded-lg border border-slate-800 bg-slate-900/40">
            <div className="px-4 py-3 border-b border-slate-800">
              <h2 className="text-sm font-semibold text-slate-200">
                {detailItem ? detailItem.region_label : "Detajl regije"}
              </h2>
              <p className="text-[11px] text-slate-500">
                {selectedRegion
                  ? "Klikni regijo na zemljevidu za drugo"
                  : "Avtomatsko izbrana najdražja — klikni regijo za drugo"}
              </p>
            </div>
            {detailItem ? (
              <div className="p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <DetailStat
                    label="€/m²"
                    value={fmtEur(detailItem.median_eur_per_m2)}
                  />
                  <DetailStat
                    label="Vzorec (n)"
                    value={
                      detailItem.sample !== null
                        ? detailItem.sample.toString()
                        : "—"
                    }
                  />
                  <DetailStat
                    label="YoY"
                    value={fmtPct(detailItem.yoy_pct)}
                    valueClass={pnlCls(detailItem.yoy_pct)}
                  />
                  <DetailStat
                    label="5y"
                    value={fmtPct(detailItem.five_y_pct, 0)}
                    valueClass={pnlCls(detailItem.five_y_pct)}
                  />
                </div>
                <div className="text-[10px] text-slate-500">
                  {displayType === "apartment" ? "Stanovanje" : "Hiša"} ·{" "}
                  obdobje {detailItem.latest_period}
                </div>
              </div>
            ) : (
              <div className="px-4 py-12 text-xs text-slate-500 text-center">
                Ni podatkov.
              </div>
            )}
          </div>
        </div>

        {/* Real annual timeseries for the selected region — full width */}
        {detailItem && detailSeries && detailSeries.series.length >= 2 && (
          <div className="rounded-lg border border-slate-800 bg-slate-900/40">
            <div className="px-4 py-3 border-b border-slate-800 flex items-baseline justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-sm font-semibold text-slate-200">
                  {detailItem.region_label} — €/m² letno
                </h2>
                <p className="text-[11px] text-slate-500">
                  {detailSeries.series.length} let GURS letnih poročil ·{" "}
                  {detailSeries.series[0].period}–
                  {detailSeries.series[detailSeries.series.length - 1].period}
                </p>
              </div>
              {regionsData?.source_url && (
                <a
                  href={regionsData.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline"
                >
                  Vir: GURS ↗
                </a>
              )}
            </div>
            <div className="p-3">
              <SeriesChart series={detailSeries.series} />
            </div>
          </div>
        )}

        {/* Mortgage rate chart — full width */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/40">
          <div className="px-4 py-3 border-b border-slate-800 flex items-baseline justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-1.5">
                Stanovanjski krediti SI — obrestne mere
                <span
                  className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-600 text-[8px] text-slate-400 cursor-help"
                  title={
                    "Kaj prikazuje:\n" +
                    "• Mesečna povprečna obrestna mera za NOVO sklenjene stanovanjske kredite v Sloveniji (fizične osebe, EUR, nakup nepremičnine).\n" +
                    "• Vse ročnosti = vsi novi krediti tega meseca ne glede na fiksacijo (variabilni + mešani + fiksni). Headline figura.\n" +
                    "• Fiksna nad 10 let = krediti s fiksno obrestno mero, fiksirano za več kot 10 let. To je tipično vidiš v banki kot dolgoročno fiksno hipoteko.\n" +
                    "Vir: ECB MIR (MFI Interest Rate Statistics), dataset key M.SI.B.A2C.{A|P}.R.A.2250.EUR.N. Mesečna kadenca, 10 let zgodovine."
                  }
                >
                  i
                </span>
              </h2>
              <p className="text-[11px] text-slate-500">
                mesečno povprečje za nove kredite · zadnjih 10 let · vir
                ECB MIR
              </p>
            </div>
            {mortgageData?.source_url && (
              <a
                href={mortgageData.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline"
              >
                Vir: ECB ↗
              </a>
            )}
          </div>
          <div className="p-3">
            {mortgageData && mortgageData.items.length > 0 ? (
              <MortgageChart data={mortgageData} />
            ) : (
              <div className="px-4 py-12 text-xs text-slate-500 text-center">
                {mortgageData ? "Ni podatkov." : "Nalagam…"}
              </div>
            )}
          </div>
        </div>

        {/* Ljubljana districts — full width */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/40">
          <div className="px-4 py-3 border-b border-slate-800 flex items-baseline justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-slate-200">
                Ljubljana po območjih (LAO)
              </h2>
              <p className="text-[11px] text-slate-500">
                GURS Pregled. {districtsDisplayType === "apartment" ? "14" : "15"} ·{" "}
                {districtsData?.items.length ?? 0} območij
              </p>
            </div>
            {districtsData?.source_url && (
              <a
                href={districtsData.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-sky-400 hover:text-sky-300 hover:underline"
              >
                Vir: GURS ↗
              </a>
            )}
          </div>
          {districtsData && districtsData.items.length > 0 ? (
            <LjubljanaDistrictsTable
              items={districtsData.items}
              propertyType={districtsDisplayType}
            />
          ) : (
            <div className="px-4 py-12 text-xs text-slate-500 text-center">
              {districtsData ? "Ni podatkov." : "Nalagam…"}
            </div>
          )}
        </div>

        {/* Sortable regions table */}
        <div className="rounded-lg border border-slate-800 bg-slate-900/40">
          <div className="px-4 py-3 border-b border-slate-800">
            <h2 className="text-sm font-semibold text-slate-200">
              Vse regije — primerjava
            </h2>
            <p className="text-[11px] text-slate-500">
              Klikni naslov stolpca za sortiranje · vsi podatki neposredno iz
              GURS letnega poročila
            </p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
                <Th onClick={() => toggleSort("label")} active={sortKey === "label"} dir={sortDir} align="left">Regija</Th>
                <Th onClick={() => toggleSort("value")} active={sortKey === "value"} dir={sortDir} align="right">€/m²</Th>
                <Th onClick={() => toggleSort("yoy")} active={sortKey === "yoy"} dir={sortDir} align="right">YoY</Th>
                <Th onClick={() => toggleSort("five_y")} active={sortKey === "five_y"} dir={sortDir} align="right">5y</Th>
                <Th onClick={() => toggleSort("sample")} active={sortKey === "sample"} dir={sortDir} align="right">Vzorec (n)</Th>
              </tr>
            </thead>
            <tbody>
              {sortedItems.map((it) => (
                <tr
                  key={it.region_code}
                  onClick={() => setSelectedRegion(it.region_code)}
                  className={`border-b border-slate-800/50 cursor-pointer transition ${
                    selectedRegion === it.region_code
                      ? "bg-slate-800/40"
                      : "hover:bg-slate-800/20"
                  }`}
                >
                  <td className="px-3 py-2 text-slate-200">{it.region_label}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-100">
                    {fmtEur(it.median_eur_per_m2)}
                  </td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums ${pnlCls(it.yoy_pct)}`}>
                    {fmtPct(it.yoy_pct)}
                  </td>
                  <td className={`px-3 py-2 text-right font-mono tabular-nums ${pnlCls(it.five_y_pct)}`}>
                    {fmtPct(it.five_y_pct, 0)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-400">
                    {it.sample !== null ? it.sample.toLocaleString("sl-SI") : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* International context — Eurostat HPI + BIS + FRED. Lives below
            the SI-specific sections because users come here for SI data
            first; international comparison answers "is this normal globally?"
            after they have the SI picture. */}
        <div className="pt-2">
          <div className="flex items-baseline gap-2 mb-2 px-1">
            <div className="flex-1 h-px bg-slate-800" />
            <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Mednarodni kontekst
            </span>
            <div className="flex-1 h-px bg-slate-800" />
          </div>
          <HousingIndexWidget />
        </div>

        <div className="text-[10px] text-slate-600 px-1 pb-4 leading-relaxed">
          Vsi prikazani podatki so neposredno preverjeni iz objavljenih virov:
          GURS Letna poročila o trgu nepremičnin{" "}
          {regionsData?.history_years && regionsData.history_years.length > 0
            ? `(${regionsData.history_years[0]}–${regionsData.history_years[regionsData.history_years.length - 1]})`
            : ""}{" "}
          — €/m² per regija, YoY in 5y od dejanske primerjave istih regij med
          letniki, plus Ljubljana LAO breakdown za najnovejši letnik. Hipotekarne
          mere iz ECB MIR statistike (mesečno, SI). Mednarodna HPI primerjava
          spodaj iz Eurostat / BIS / FRED.
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  hint,
  valueClass = "text-slate-100",
}: {
  label: string;
  value: string;
  hint?: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-500">
        {label}
      </div>
      <div
        className={`text-lg font-mono font-semibold tabular-nums ${valueClass}`}
      >
        {value}
      </div>
      {hint && <div className="text-[10px] text-slate-600 mt-0.5">{hint}</div>}
    </div>
  );
}

function DetailStat({
  label,
  value,
  valueClass = "text-slate-100",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded border border-slate-800 bg-slate-900/40 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-slate-500">
        {label}
      </div>
      <div
        className={`text-sm font-mono font-semibold tabular-nums ${valueClass}`}
      >
        {value}
      </div>
    </div>
  );
}

function Th({
  children,
  onClick,
  active,
  dir,
  align,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active: boolean;
  dir: "asc" | "desc";
  align: "left" | "right";
}) {
  return (
    <th
      onClick={onClick}
      className={`px-3 py-2 cursor-pointer select-none ${
        align === "right" ? "text-right" : "text-left"
      } ${active ? "text-slate-200" : "text-slate-500 hover:text-slate-300"}`}
    >
      {children}
      {active && (
        <span className="ml-1 text-[8px]">{dir === "asc" ? "▲" : "▼"}</span>
      )}
    </th>
  );
}

// Hook: keep a containerRef and emit its current width whenever the layout
// changes. Used to make SVG charts fill their parent column.
function useContainerWidth(initial = 720): [
  (el: HTMLDivElement | null) => void,
  number,
] {
  const [width, setWidth] = useState(initial);
  const cleanupRef = useRef<(() => void) | null>(null);
  const ref = (el: HTMLDivElement | null) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    setWidth(el.clientWidth || initial);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? el.clientWidth;
      if (w > 0) setWidth(Math.round(w));
    });
    ro.observe(el);
    cleanupRef.current = () => ro.disconnect();
  };
  return [ref, width];
}

// Format "YYYY-MM" -> "mmm YYYY" in Slovenian month names. Used in the
// crosshair tooltip so the hovered month reads naturally.
const SI_MONTHS = [
  "jan", "feb", "mar", "apr", "maj", "jun",
  "jul", "avg", "sep", "okt", "nov", "dec",
];
function fmtMonth(period: string): string {
  const [y, m] = period.split("-");
  const idx = parseInt(m, 10) - 1;
  if (idx < 0 || idx > 11) return period;
  return `${SI_MONTHS[idx]} ${y}`;
}

// Mortgage-rate chart — two lines (total + over-10y fixed). Full-container
// width, 240px tall. X-axis labels each January; hover anywhere on the chart
// shows a dashed vertical crosshair at the nearest month with a floating
// tooltip listing the rate per series for that exact month.
function MortgageChart({ data }: { data: MortgageResponse }) {
  const [containerRef, W] = useContainerWidth(800);
  const [hoverPeriod, setHoverPeriod] = useState<string | null>(null);
  const H = 240;
  const PAD = { l: 40, r: 12, t: 12, b: 28 };

  const allPeriods = useMemo(() => {
    const set = new Set<string>();
    data.items.forEach((s) => s.series.forEach((p) => set.add(p.period)));
    return Array.from(set).sort();
  }, [data]);

  if (allPeriods.length < 2 || data.items.length === 0) return null;

  const allVals = data.items.flatMap((s) => s.series.map((p) => p.rate_pct));
  const vMin = Math.min(...allVals);
  const vMax = Math.max(...allVals);
  const pad = Math.max((vMax - vMin) * 0.1, 0.3);
  const yLo = Math.max(0, vMin - pad);
  const yHi = vMax + pad;

  const xScale = (p: string) =>
    PAD.l + (allPeriods.indexOf(p) / (allPeriods.length - 1)) * (W - PAD.l - PAD.r);
  const yScale = (v: number) =>
    PAD.t + (1 - (v - yLo) / (yHi - yLo)) * (H - PAD.t - PAD.b);

  const colors: Record<string, string> = {
    total: "#60a5fa",
    fixed_over_10y: "#f59e0b",
  };

  // Pre-index each series' observations by period for O(1) tooltip lookups
  // instead of scanning the series array on every mousemove.
  const lines = data.items.map((s) => {
    const byPeriod = new Map<string, number>();
    for (const p of s.series) byPeriod.set(p.period, p.rate_pct);
    return {
      ...s,
      color: colors[s.maturity] ?? "#cbd5e1",
      byPeriod,
      path: s.series
        .map(
          (p, i) =>
            `${i === 0 ? "M" : "L"} ${xScale(p.period)} ${yScale(p.rate_pct)}`,
        )
        .join(" "),
      latest: s.series[s.series.length - 1],
    };
  });

  const yTickCount = 5;
  const yTicks = Array.from({ length: yTickCount }, (_, i) =>
    yLo + ((yHi - yLo) * i) / (yTickCount - 1),
  );

  const yearTicks = allPeriods.filter((p) => p.endsWith("-01"));
  const minorTicks = allPeriods.filter((p) => p.endsWith("-07"));

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const inner = W - PAD.l - PAD.r;
    if (inner <= 0) return;
    const frac = (mx - PAD.l) / inner;
    const idx = Math.max(
      0,
      Math.min(
        allPeriods.length - 1,
        Math.round(frac * (allPeriods.length - 1)),
      ),
    );
    setHoverPeriod(allPeriods[idx]);
  };

  return (
    <div ref={containerRef} className="relative">
      <svg
        width={W}
        height={H}
        className="block"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverPeriod(null)}
      >
        {minorTicks.map((p) => (
          <line
            key={`m${p}`}
            x1={xScale(p)}
            x2={xScale(p)}
            y1={PAD.t}
            y2={H - PAD.b}
            stroke="#1e293b"
            strokeOpacity={0.4}
          />
        ))}
        {yTicks.map((t, i) => (
          <g key={`y${i}`}>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={yScale(t)}
              y2={yScale(t)}
              stroke="#1e293b"
              strokeDasharray="2 4"
            />
            <text
              x={PAD.l - 6}
              y={yScale(t) + 3}
              textAnchor="end"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {t.toFixed(1)}%
            </text>
          </g>
        ))}
        {yearTicks.map((p) => (
          <g key={`x${p}`}>
            <line
              x1={xScale(p)}
              x2={xScale(p)}
              y1={H - PAD.b}
              y2={H - PAD.b + 3}
              stroke="#64748b"
            />
            <text
              x={xScale(p)}
              y={H - PAD.b + 14}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {p.slice(0, 4)}
            </text>
          </g>
        ))}
        {lines.map((l) => (
          <g key={l.maturity}>
            <path
              d={l.path}
              stroke={l.color}
              strokeWidth="1.75"
              fill="none"
            />
            {l.latest && (
              <circle
                cx={xScale(l.latest.period)}
                cy={yScale(l.latest.rate_pct)}
                r={3.5}
                fill={l.color}
                stroke="#0f172a"
                strokeWidth="1"
              />
            )}
          </g>
        ))}
        {/* Hover crosshair + intersection dots */}
        {hoverPeriod && (
          <g pointerEvents="none">
            <line
              x1={xScale(hoverPeriod)}
              x2={xScale(hoverPeriod)}
              y1={PAD.t}
              y2={H - PAD.b}
              stroke="#64748b"
              strokeDasharray="3 3"
            />
            {lines.map((l) => {
              const v = l.byPeriod.get(hoverPeriod);
              if (v === undefined) return null;
              return (
                <circle
                  key={l.maturity}
                  cx={xScale(hoverPeriod)}
                  cy={yScale(v)}
                  r={3.5}
                  fill={l.color}
                  stroke="#0f172a"
                  strokeWidth="1"
                />
              );
            })}
          </g>
        )}
      </svg>
      {/* Floating tooltip — flips side based on cursor position so it never
          clips the chart edge. */}
      {hoverPeriod && (
        <div
          className="absolute top-1 z-10 pointer-events-none rounded-md border border-slate-700 bg-slate-900/95 px-2.5 py-1.5 shadow-xl"
          style={{
            left:
              xScale(hoverPeriod) > W / 2
                ? undefined
                : xScale(hoverPeriod) + 12,
            right:
              xScale(hoverPeriod) > W / 2
                ? W - xScale(hoverPeriod) + 12
                : undefined,
          }}
        >
          <div className="text-[10px] font-mono text-slate-400 mb-1">
            {fmtMonth(hoverPeriod)}
            <span className="text-slate-600 ml-1">· {hoverPeriod}</span>
          </div>
          <div className="space-y-0.5">
            {lines.map((l) => {
              const v = l.byPeriod.get(hoverPeriod);
              if (v === undefined) return null;
              return (
                <div
                  key={l.maturity}
                  className="flex items-center gap-1.5 text-[11px]"
                >
                  <span
                    className="inline-block h-2 w-2 rounded-full shrink-0"
                    style={{ background: l.color }}
                  />
                  <span className="text-slate-300">{l.label}</span>
                  <span className="ml-3 font-mono text-slate-100 tabular-nums">
                    {v.toFixed(2)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex gap-4 mt-2 px-2 text-[11px] flex-wrap">
        {lines.map((l) => (
          <div key={l.maturity} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: l.color }}
            />
            <span className="text-slate-400">{l.label}</span>
            {l.latest && (
              <span className="font-mono text-slate-200 tabular-nums">
                {l.latest.rate_pct.toFixed(2)}% ({l.latest.period})
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// Real annual €/m² timeseries for one region. Full-container width, hover
// crosshair like the mortgage chart. Each point is one GURS annual report.
function SeriesChart({
  series,
}: {
  series: { period: string; median_eur_per_m2: number; sample: number | null }[];
}) {
  const [containerRef, W] = useContainerWidth(800);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const H = 240;
  const PAD = { l: 52, r: 16, t: 16, b: 28 };

  const sorted = useMemo(
    () => [...series].sort((a, b) => a.period.localeCompare(b.period)),
    [series],
  );
  if (sorted.length < 2) return null;

  const values = sorted.map((s) => s.median_eur_per_m2);
  const vMin = Math.min(...values);
  const vMax = Math.max(...values);
  const pad = Math.max((vMax - vMin) * 0.1, 50);
  const yLo = Math.max(0, vMin - pad);
  const yHi = vMax + pad;

  const xScale = (i: number) =>
    PAD.l + (i / Math.max(1, sorted.length - 1)) * (W - PAD.l - PAD.r);
  const yScale = (v: number) =>
    PAD.t + (1 - (v - yLo) / (yHi - yLo)) * (H - PAD.t - PAD.b);

  const path = sorted
    .map(
      (s, i) =>
        `${i === 0 ? "M" : "L"} ${xScale(i)} ${yScale(s.median_eur_per_m2)}`,
    )
    .join(" ");

  const yTickCount = 5;
  const yTicks = Array.from({ length: yTickCount }, (_, i) =>
    yLo + ((yHi - yLo) * i) / (yTickCount - 1),
  );

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const inner = W - PAD.l - PAD.r;
    if (inner <= 0) return;
    const frac = (mx - PAD.l) / inner;
    const idx = Math.max(
      0,
      Math.min(sorted.length - 1, Math.round(frac * (sorted.length - 1))),
    );
    setHoverIdx(idx);
  };

  const hover = hoverIdx !== null ? sorted[hoverIdx] : null;

  return (
    <div ref={containerRef} className="relative">
      <svg
        width={W}
        height={H}
        className="block"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {yTicks.map((t, i) => (
          <g key={`y${i}`}>
            <line
              x1={PAD.l}
              x2={W - PAD.r}
              y1={yScale(t)}
              y2={yScale(t)}
              stroke="#1e293b"
              strokeDasharray="2 4"
            />
            <text
              x={PAD.l - 6}
              y={yScale(t) + 3}
              textAnchor="end"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {`€${Math.round(t).toLocaleString("sl-SI")}`}
            </text>
          </g>
        ))}
        {sorted.map((s, i) => (
          <g key={`x${s.period}`}>
            <line
              x1={xScale(i)}
              x2={xScale(i)}
              y1={H - PAD.b}
              y2={H - PAD.b + 3}
              stroke="#64748b"
            />
            <text
              x={xScale(i)}
              y={H - PAD.b + 14}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {s.period}
            </text>
          </g>
        ))}
        <path d={path} stroke="#a78bfa" strokeWidth="1.75" fill="none" />
        {/* All data-point markers */}
        {sorted.map((s, i) => (
          <circle
            key={`p${s.period}`}
            cx={xScale(i)}
            cy={yScale(s.median_eur_per_m2)}
            r={hoverIdx === i ? 4.5 : 3}
            fill={hoverIdx === i ? "#c4b5fd" : "#a78bfa"}
            stroke="#0f172a"
            strokeWidth="1"
          />
        ))}
        {hoverIdx !== null && (
          <line
            pointerEvents="none"
            x1={xScale(hoverIdx)}
            x2={xScale(hoverIdx)}
            y1={PAD.t}
            y2={H - PAD.b}
            stroke="#64748b"
            strokeDasharray="3 3"
          />
        )}
      </svg>
      {hover && (
        <div
          className="absolute top-1 z-10 pointer-events-none rounded-md border border-slate-700 bg-slate-900/95 px-2.5 py-1.5 shadow-xl"
          style={{
            left:
              xScale(hoverIdx!) > W / 2
                ? undefined
                : xScale(hoverIdx!) + 12,
            right:
              xScale(hoverIdx!) > W / 2
                ? W - xScale(hoverIdx!) + 12
                : undefined,
          }}
        >
          <div className="text-[10px] font-mono text-slate-400 mb-1">
            {hover.period}
          </div>
          <div className="text-[11px] font-mono text-slate-100 tabular-nums">
            {fmtEur(hover.median_eur_per_m2)}/m²
          </div>
          {hover.sample !== null && (
            <div className="text-[10px] font-mono text-slate-500 tabular-nums">
              vzorec: {hover.sample.toLocaleString("sl-SI")}
            </div>
          )}
          {hoverIdx! > 0 && (
            <div
              className={`text-[10px] font-mono tabular-nums ${
                pnlCls(
                  ((hover.median_eur_per_m2 -
                    sorted[hoverIdx! - 1].median_eur_per_m2) /
                    sorted[hoverIdx! - 1].median_eur_per_m2) *
                    100,
                )
              }`}
            >
              YoY:{" "}
              {fmtPct(
                ((hover.median_eur_per_m2 -
                  sorted[hoverIdx! - 1].median_eur_per_m2) /
                  sorted[hoverIdx! - 1].median_eur_per_m2) *
                  100,
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LjubljanaDistrictsTable({
  items,
  propertyType,
}: {
  items: LjubljanaDistrictItem[];
  propertyType: RealEstatePropertyType;
}) {
  return (
    <div className="max-h-[420px] overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-slate-900/95 backdrop-blur">
          <tr className="text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
            <th className="px-3 py-2 text-left">Območje (LAO)</th>
            <th className="px-3 py-2 text-right">€/m²</th>
            {propertyType === "house" && (
              <th className="px-3 py-2 text-right">Cena</th>
            )}
            <th className="px-3 py-2 text-right">N</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr
              key={it.lao_name}
              className="border-b border-slate-800/50 hover:bg-slate-800/20"
            >
              <td className="px-3 py-1.5 text-slate-200 text-[11px]">
                {it.lao_name}
              </td>
              <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-100">
                {fmtEur(it.median_eur_per_m2)}
              </td>
              {propertyType === "house" && (
                <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-400">
                  {fmtEur(it.median_price_eur)}
                </td>
              )}
              <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-500">
                {it.sample}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

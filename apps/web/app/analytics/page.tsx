"use client";

import { useEffect, useState, type ReactNode } from "react";

import { ExportButtons } from "@/components/ExportButtons";
import { exportStamp, printToPdf } from "@/lib/export";

import { AssetClassReturns } from "./AssetClassReturns";
import { ComparisonRibbon } from "./ComparisonRibbon";
import { CorrelationMatrix } from "./CorrelationMatrix";
import { EconomicCalendar } from "./EconomicCalendar";
import { IndexRibbon } from "./IndexRibbon";
import { SectorRollup } from "./SectorRollup";
import { SentimentGauges } from "./SentimentGauges";
import { WatchlistPulse } from "./WatchlistPulse";
import {
  SECTIONS,
  WIDGETS,
  WidgetSelector,
  type WidgetId,
} from "./WidgetSelector";

const STORAGE_KEY = "analytics:visible";

function colSpanClass(span: 1 | 2 | 3 | 4): string {
  // Tailwind doesn't pick up dynamic class names from string interpolation,
  // so each span maps to a literal class that the JIT can detect.
  switch (span) {
    case 1: return "lg:col-span-1";
    case 2: return "lg:col-span-2";
    case 3: return "lg:col-span-3";
    case 4: return "lg:col-span-4";
  }
}

const COMPONENTS: Record<WidgetId, ReactNode> = {
  "asset-classes":     <AssetClassReturns />,
  "index-ribbon":      <IndexRibbon />,
  "comparison-ribbon": <ComparisonRibbon />,
  "watchlist-pulse":   <WatchlistPulse />,
  "sector-rollup":   <SectorRollup />,
  "sentiment":       <SentimentGauges />,
  "correlation":     <CorrelationMatrix />,
  "calendar":        <EconomicCalendar />,
};

const ALL_IDS = new Set<WidgetId>(WIDGETS.map((w) => w.id));

export default function AnalyticsPage() {
  const [visible, setVisible] = useState<Set<WidgetId>>(ALL_IDS);
  const [hydrated, setHydrated] = useState(false);

  // Load persisted selection on mount. Render placeholder until hydration
  // is done to avoid SSR/CSR mismatch on initial markup.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          const valid = (arr as string[]).filter((id): id is WidgetId =>
            ALL_IDS.has(id as WidgetId),
          );
          setVisible(new Set(valid));
        }
      }
    } catch {
      /* ignore malformed storage */
    }
    setHydrated(true);
  }, []);

  const persist = (next: Set<WidgetId>) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      /* ignore quota / private-mode errors */
    }
  };

  const toggle = (id: WidgetId) => {
    setVisible((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      persist(next);
      return next;
    });
  };

  const showAll = () => {
    const next = new Set(ALL_IDS);
    persist(next);
    setVisible(next);
  };

  if (!hydrated) {
    return <div className="h-full" />;
  }

  const visibleWidgets = WIDGETS.filter((w) => visible.has(w.id));

  return (
    <div className="h-full overflow-y-auto print-flow">
      <div className="px-4 py-4 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-100">Market overview</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Top-down snapshot — where to look, what&apos;s moving, what&apos;s coming
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ExportButtons
              onPdf={() => printToPdf(`analytics_${exportStamp()}`)}
              disabled={visibleWidgets.length === 0}
              pdfTitle="Print the visible widgets — pick “Save as PDF” as the destination"
            />
            <div className="print-hide">
              <WidgetSelector
                visible={visible}
                onToggle={toggle}
                onShowAll={showAll}
              />
            </div>
          </div>
        </div>

        {visibleWidgets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 px-6 py-12 text-center text-sm text-slate-500">
            No widgets visible. Pick some from the
            <span className="text-slate-300 font-semibold"> Widgets </span>
            menu in the top right.
          </div>
        ) : (
          <div className="space-y-6">
            {SECTIONS.map((sec) => {
              const inSection = visibleWidgets.filter(
                (w) => w.section === sec.id,
              );
              if (inSection.length === 0) return null;
              return (
                <section key={sec.id} className="space-y-2">
                  <h2 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold px-1">
                    {sec.label}
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                    {inSection.map((w) => (
                      <div key={w.id} className={"print-block " + colSpanClass(w.colSpan)}>
                        {COMPONENTS[w.id]}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

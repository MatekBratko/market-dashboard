"use client";

import { useEffect, useMemo, useState } from "react";

import { AlertSidebar } from "@/components/AlertSidebar";
import { ChartPane } from "@/components/ChartPane";
import { WatchlistPanel } from "@/components/Watchlist";
import { api } from "@/lib/api";
import { useDashStore, type Layout } from "@/lib/store";
import type { Alert, Watchlist, WatchlistItem } from "@/lib/types";

const LAYOUT_CLASS: Record<Layout, string> = {
  1: "grid-cols-1 grid-rows-1",
  2: "grid-cols-2 grid-rows-1",
  4: "grid-cols-2 grid-rows-2",
  9: "grid-cols-3 grid-rows-3",
};

const LAYOUT_LABEL: Record<Layout, string> = {
  1: "1",
  2: "2",
  4: "2×2",
  9: "3×3",
};

type AlertCreate = {
  symbol: string;
  asset_type: string;
  exchange: string;
  condition: "above" | "below";
  price: number;
};

export default function Home() {
  const layout = useDashStore((s) => s.layout);
  const panes = useDashStore((s) => s.panes);
  const active = useDashStore((s) => s.active);
  const alertPaneIndex = useDashStore((s) => s.alertPaneIndex);
  const watchlistCollapsed = useDashStore((s) => s.watchlistCollapsed);
  const setLayout = useDashStore((s) => s.setLayout);
  const setActive = useDashStore((s) => s.setActive);
  const setPaneAt = useDashStore((s) => s.setPaneAt);
  const setTfAt = useDashStore((s) => s.setTfAt);
  const closePaneAt = useDashStore((s) => s.closePaneAt);
  const toggleAlertsFor = useDashStore((s) => s.toggleAlertsFor);
  const closeAlerts = useDashStore((s) => s.closeAlerts);
  const toggleWatchlistCollapsed = useDashStore((s) => s.toggleWatchlistCollapsed);
  const openMany = useDashStore((s) => s.openMany);

  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [earningsMap, setEarningsMap] = useState<Record<string, string>>({});
  const [paneCurrentPrices, setPaneCurrentPrices] = useState<
    Record<number, number | null>
  >({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => setHydrated(true), []);

  const refreshWatchlists = async () =>
    setWatchlists(await api.listWatchlists<Watchlist[]>());
  const refreshAlerts = async () => setAlerts(await api.listAlerts<Alert[]>());

  useEffect(() => {
    refreshWatchlists();
    refreshAlerts();
    api
      .earningsMap<Record<string, string>>()
      .then(setEarningsMap)
      .catch(() => setEarningsMap({}));
  }, []);

  const alertCounts = useMemo(() => {
    const m = new Map<string, number>();
    alerts
      .filter((a) => a.active)
      .forEach((a) => {
        const k = `${a.asset_type}:${a.exchange ?? "binance"}:${a.symbol}`;
        m.set(k, (m.get(k) ?? 0) + 1);
      });
    return m;
  }, [alerts]);

  const handleSelect = (_wid: number, item: WatchlistItem) => {
    const tf = panes[active]?.tf ?? "1h";
    setPaneAt(active, { item, tf });
    const next = (active + 1) % layout;
    if (panes[next] == null) setActive(next);
  };

  const createAlert = async (body: AlertCreate) => {
    await api.createAlert(body);
    refreshAlerts();
  };
  const deleteAlert = async (id: number) => {
    await api.deleteAlert(id);
    refreshAlerts();
  };

  const alertsForPane = (p: (typeof panes)[number]) =>
    p
      ? alerts.filter(
          (a) =>
            a.symbol === p.item.symbol &&
            a.asset_type === p.item.asset_type &&
            (a.exchange ?? "binance") === (p.item.exchange ?? "binance"),
        )
      : [];

  const sidebarPane =
    alertPaneIndex !== null ? panes[alertPaneIndex] : null;

  if (!hydrated) {
    return <div className="h-full" />;
  }

  return (
    <div className="flex h-full">
      {watchlistCollapsed ? (
        <aside className="w-12 border-r border-slate-800 shrink-0 flex flex-col items-center py-4 px-2">
          <button
            onClick={toggleWatchlistCollapsed}
            aria-label="Expand watchlists"
            title="Expand watchlists"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-slate-100 transition"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>
        </aside>
      ) : (
        <aside className="w-80 border-r border-slate-800 shrink-0 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 shrink-0">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Watchlists
            </div>
            <button
              onClick={toggleWatchlistCollapsed}
              aria-label="Collapse watchlists"
              title="Collapse"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200 transition"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-3">
            <WatchlistPanel
              watchlists={watchlists}
              alertCounts={alertCounts}
              earningsMap={earningsMap}
              active={
                panes[active]
                  ? {
                      wid: panes[active]!.item.watchlist_id,
                      iid: panes[active]!.item.id,
                    }
                  : undefined
              }
              onSelect={handleSelect}
              onOpenAll={openMany}
              onChange={refreshWatchlists}
            />
          </div>
        </aside>
      )}

      <main className="flex-1 p-3 flex flex-col min-w-0">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-xs text-slate-400">Layout:</span>
          {([1, 2, 4, 9] as Layout[]).map((n) => (
            <button
              key={n}
              onClick={() => setLayout(n)}
              className={`px-2 py-0.5 text-xs rounded ${
                layout === n
                  ? "bg-blue-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {LAYOUT_LABEL[n]}
            </button>
          ))}
        </div>

        <div className={`grid gap-2 flex-1 min-h-0 ${LAYOUT_CLASS[layout]}`}>
          {panes.map((p, i) => {
            return (
              <ChartPane
                key={i}
                pane={p}
                active={i === active}
                alerts={alertsForPane(p)}
                alertsOpen={alertPaneIndex === i}
                onFocus={() => setActive(i)}
                onClose={() => closePaneAt(i)}
                onTfChange={(tf) => setTfAt(i, tf)}
                onToggleAlerts={() => toggleAlertsFor(i)}
                onPrice={(price) =>
                  setPaneCurrentPrices((prev) =>
                    prev[i] === price ? prev : { ...prev, [i]: price },
                  )
                }
              />
            );
          })}
        </div>
      </main>

      {sidebarPane && alertPaneIndex !== null && (
        <AlertSidebar
          item={sidebarPane.item}
          currentPrice={paneCurrentPrices[alertPaneIndex] ?? null}
          alerts={alertsForPane(sidebarPane)}
          onCreate={createAlert}
          onDelete={deleteAlert}
          onClose={closeAlerts}
        />
      )}
    </div>
  );
}

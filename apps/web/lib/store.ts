"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { WatchlistItem } from "./types";

export type Pane = { item: WatchlistItem; tf: string } | null;
export type Layout = 1 | 2 | 4 | 9;

type State = {
  layout: Layout;
  panes: Pane[];
  active: number;
  alertPaneIndex: number | null;
  watchlistCollapsed: boolean;

  setLayout: (l: Layout) => void;
  setActive: (a: number) => void;
  setPaneAt: (i: number, p: Pane) => void;
  setTfAt: (i: number, tf: string) => void;
  closePaneAt: (i: number) => void;
  openAlertsFor: (i: number) => void;
  closeAlerts: () => void;
  toggleAlertsFor: (i: number) => void;
  setWatchlistCollapsed: (v: boolean) => void;
  toggleWatchlistCollapsed: () => void;
  openMany: (items: WatchlistItem[]) => void;
};

export const useDashStore = create<State>()(
  persist(
    (set) => ({
      layout: 1,
      panes: [null],
      active: 0,
      alertPaneIndex: null,
      watchlistCollapsed: false,

      setLayout: (l) =>
        set((s) => {
          const out = s.panes.slice(0, l);
          while (out.length < l) out.push(null);
          return {
            layout: l,
            panes: out,
            active: Math.min(s.active, l - 1),
            alertPaneIndex:
              s.alertPaneIndex !== null && s.alertPaneIndex >= l
                ? null
                : s.alertPaneIndex,
          };
        }),
      setActive: (a) => set({ active: a }),
      setPaneAt: (i, p) =>
        set((s) => ({ panes: s.panes.map((x, idx) => (idx === i ? p : x)) })),
      setTfAt: (i, tf) =>
        set((s) => ({
          panes: s.panes.map((x, idx) => (idx === i && x ? { ...x, tf } : x)),
        })),
      closePaneAt: (i) =>
        set((s) => ({
          panes: s.panes.map((x, idx) => (idx === i ? null : x)),
          alertPaneIndex: s.alertPaneIndex === i ? null : s.alertPaneIndex,
        })),
      openAlertsFor: (i) => set({ alertPaneIndex: i }),
      closeAlerts: () => set({ alertPaneIndex: null }),
      toggleAlertsFor: (i) =>
        set((s) => ({ alertPaneIndex: s.alertPaneIndex === i ? null : i })),
      setWatchlistCollapsed: (v) => set({ watchlistCollapsed: v }),
      toggleWatchlistCollapsed: () =>
        set((s) => ({ watchlistCollapsed: !s.watchlistCollapsed })),
      openMany: (items) =>
        set((s) => {
          if (items.length === 0) return s;
          const fitted: Layout =
            items.length === 1
              ? 1
              : items.length === 2
              ? 2
              : items.length <= 4
              ? 4
              : 9;
          const layout: Layout = Math.max(s.layout, fitted) as Layout;
          const fallbackTf = s.panes.find((p) => p)?.tf ?? "1h";
          const next: Pane[] = Array(layout).fill(null);
          for (let i = 0; i < layout; i++) {
            const it = items[i];
            if (!it) break;
            next[i] = { item: it, tf: s.panes[i]?.tf ?? fallbackTf };
          }
          return {
            layout,
            panes: next,
            active: 0,
            alertPaneIndex: null,
          };
        }),
    }),
    {
      name: "stock-dash:layout",
      version: 1,
      partialize: (s) => ({
        layout: s.layout,
        panes: s.panes,
        active: s.active,
        watchlistCollapsed: s.watchlistCollapsed,
      }),
    },
  ),
);

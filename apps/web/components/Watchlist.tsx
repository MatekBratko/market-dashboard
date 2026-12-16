"use client";

import { useEffect, useState } from "react";

import { SymbolSearch } from "@/components/SymbolSearch";
import { api } from "@/lib/api";
import type { AssetType, Watchlist as WL, WatchlistItem } from "@/lib/types";

type Props = {
  watchlists: WL[];
  alertCounts?: Map<string, number>;
  earningsMap?: Record<string, string>;
  active?: { wid: number; iid: number };
  onSelect: (wid: number, item: WatchlistItem) => void;
  onOpenAll: (items: WatchlistItem[]) => void;
  onChange: () => void;
};

// Item currently being dragged.
type DragState = { wid: number; iid: number; index: number };
// Where the drop would land: `index` is the slot in the target list's full
// visible order (0..items.length).
type DropTarget = { wid: number; index: number };

function earningsDaysAway(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return Math.round((t - startOfToday.getTime()) / 86400000);
}

export function WatchlistPanel({
  watchlists,
  alertCounts,
  earningsMap,
  active,
  onSelect,
  onOpenAll,
  onChange,
}: Props) {
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState<number | null>(null);
  const [atype, setAtype] = useState<AssetType>("crypto");
  const [collapsedWls, setCollapsedWls] = useState<Set<number>>(new Set());
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Local mirror of the watchlists so a drag-drop can reorder optimistically;
  // `onChange()` refetches and this re-syncs to server truth.
  const [wls, setWls] = useState<WL[]>(watchlists);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  useEffect(() => setWls(watchlists), [watchlists]);

  const toggleWl = (id: number) =>
    setCollapsedWls((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const startRename = (wl: WL) => {
    setRenaming(wl.id);
    setRenameValue(wl.name);
  };

  const cancelRename = () => {
    setRenaming(null);
    setRenameValue("");
  };

  const commitRename = async (wl: WL) => {
    const name = renameValue.trim();
    if (!name || name === wl.name) {
      cancelRename();
      return;
    }
    try {
      await api.renameWatchlist(wl.id, name);
      onChange();
    } catch (e) {
      console.error(e);
    } finally {
      cancelRename();
    }
  };

  const clearDrag = () => {
    setDrag(null);
    setDropTarget(null);
  };

  // `slot` is the desired index in the target list's full visible order.
  const commitMove = async (tgtWid: number, slot: number) => {
    if (!drag) return;
    const { wid: srcWid, iid, index: srcIndex } = drag;
    clearDrag();

    // Translate the visible slot into an index among the *other* items of the
    // target list (what the API expects): dropping below the dragged item's
    // own slot within the same list shifts everything down by one.
    let newIndex = slot;
    if (srcWid === tgtWid && srcIndex < slot) newIndex -= 1;

    // No-op: same list, same resulting position.
    if (srcWid === tgtWid && newIndex === srcIndex) return;

    // Optimistic reorder.
    setWls((prev) => {
      let moved: WatchlistItem | undefined;
      const removed = prev.map((wl) =>
        wl.id === srcWid
          ? {
              ...wl,
              items: wl.items.filter((it) => {
                if (it.id === iid) {
                  moved = it;
                  return false;
                }
                return true;
              }),
            }
          : wl,
      );
      if (!moved) return prev;
      const movedItem: WatchlistItem = { ...moved, watchlist_id: tgtWid };
      return removed.map((wl) => {
        if (wl.id !== tgtWid) return wl;
        const items = [...wl.items];
        items.splice(Math.max(0, Math.min(newIndex, items.length)), 0, movedItem);
        return { ...wl, items };
      });
    });

    try {
      await api.moveItem(srcWid, iid, tgtWid, newIndex);
    } catch (e) {
      console.error(e);
    } finally {
      onChange();
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-[10px] uppercase tracking-wider text-slate-500 mb-1.5">
          New watchlist
        </label>
        <div className="flex gap-1.5">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Majors"
            onKeyDown={async (e) => {
              if (e.key === "Enter" && newName) {
                await api.createWatchlist(newName);
                setNewName("");
                onChange();
              }
            }}
            className="flex-1 bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40"
          />
          <button
            onClick={async () => {
              if (!newName) return;
              await api.createWatchlist(newName);
              setNewName("");
              onChange();
            }}
            disabled={!newName.trim()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition"
            aria-label="Create watchlist"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
      </div>

      {wls.length === 0 && (
        <div className="text-xs text-slate-600 italic px-1">
          No watchlists yet — create one above.
        </div>
      )}

      {wls.map((wl) => {
        const collapsed = collapsedWls.has(wl.id);
        const isDropList = dropTarget?.wid === wl.id;
        return (
          <div
            key={wl.id}
            className="rounded-lg border border-slate-700 bg-slate-900/40 overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-900/60 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  onClick={() => toggleWl(wl.id)}
                  aria-label={collapsed ? "Expand" : "Collapse"}
                  className="shrink-0"
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`text-slate-500 hover:text-slate-300 transition-transform ${collapsed ? "-rotate-90" : ""}`}
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                {renaming === wl.id ? (
                  <input
                    autoFocus
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename(wl);
                      else if (e.key === "Escape") cancelRename();
                    }}
                    onBlur={() => commitRename(wl)}
                    className="flex-1 min-w-0 bg-slate-950 border border-blue-500/40 rounded px-2 py-0.5 text-sm font-semibold text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                ) : (
                  <button
                    onClick={() => toggleWl(wl.id)}
                    onDoubleClick={() => startRename(wl)}
                    title="Double-click to rename"
                    className="flex items-center gap-2 min-w-0 flex-1 group"
                  >
                    <span className="text-sm font-semibold truncate group-hover:text-slate-100">
                      {wl.name}
                    </span>
                    <span
                      className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-slate-800 text-slate-300 ring-1 ring-slate-700 text-[10px] font-semibold tabular-nums shrink-0"
                      title={`${wl.items.length} symbol${wl.items.length === 1 ? "" : "s"}`}
                    >
                      {wl.items.length}
                    </span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => onOpenAll(wl.items)}
                  disabled={wl.items.length === 0}
                  aria-label="Open all in chart panes"
                  title={
                    wl.items.length === 0
                      ? "Empty watchlist"
                      : wl.items.length > 4
                      ? `Open first 4 of ${wl.items.length} in chart panes`
                      : `Open all ${wl.items.length} in chart panes`
                  }
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:border-emerald-500/60 hover:text-emerald-300 disabled:opacity-30 disabled:cursor-not-allowed transition"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="8" height="8" rx="1" />
                    <rect x="13" y="3" width="8" height="8" rx="1" />
                    <rect x="3" y="13" width="8" height="8" rx="1" />
                    <rect x="13" y="13" width="8" height="8" rx="1" />
                  </svg>
                </button>
                <button
                  onClick={() => setAdding(adding === wl.id ? null : wl.id)}
                  aria-label="Add symbol"
                  title="Add symbol"
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition ${
                    adding === wl.id
                      ? "border-blue-400/60 bg-blue-400/10 text-blue-300"
                      : "border-slate-700 text-slate-300 hover:border-slate-500 hover:text-blue-300"
                  }`}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
                <button
                  onClick={() => startRename(wl)}
                  aria-label="Rename watchlist"
                  title="Rename watchlist"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200 transition"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                </button>
                <button
                  onClick={async () => {
                    if (confirm(`Delete watchlist "${wl.name}"?`)) {
                      await api.deleteWatchlist(wl.id);
                      onChange();
                    }
                  }}
                  aria-label="Delete watchlist"
                  title="Delete watchlist"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 text-slate-400 hover:border-rose-500/60 hover:text-rose-400 transition"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  </svg>
                </button>
              </div>
            </div>

            {!collapsed && adding === wl.id && (
              <div className="px-3 py-2.5 border-b border-slate-800 bg-slate-950/40 space-y-2">
                <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-700 bg-slate-950 p-1">
                  <button
                    onClick={() => setAtype("crypto")}
                    className={`py-1 text-[11px] font-semibold rounded transition ${
                      atype === "crypto"
                        ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Crypto
                  </button>
                  <button
                    onClick={() => setAtype("stock")}
                    className={`py-1 text-[11px] font-semibold rounded transition ${
                      atype === "stock"
                        ? "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/40"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Stock
                  </button>
                </div>
                <SymbolSearch
                  assetType={atype}
                  placeholder={atype === "crypto" ? "BTC, ETH…" : "AAPL, NVDA…"}
                  onPick={async (symbol, exchange) => {
                    await api.addItem(wl.id, symbol, atype, exchange);
                    setAdding(null);
                    onChange();
                  }}
                />
              </div>
            )}

            {!collapsed && (
              <ul
                className="py-1"
                onDragOver={(e) => {
                  // Fires only when the cursor is over list padding rather than
                  // an item (items stop propagation) — treat as "drop at end".
                  if (!drag) return;
                  e.preventDefault();
                  setDropTarget({ wid: wl.id, index: wl.items.length });
                }}
                onDrop={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  commitMove(wl.id, wl.items.length);
                }}
              >
                {wl.items.length === 0 && (
                  <li
                    className={`relative px-3 py-2 text-xs italic ${
                      isDropList && dropTarget?.index === 0
                        ? "text-blue-300"
                        : "text-slate-600"
                    }`}
                  >
                    {isDropList && dropTarget?.index === 0 && (
                      <div className="absolute left-0 right-0 -top-px h-0.5 bg-blue-500" />
                    )}
                    {drag ? "Drop here" : "Empty — click + to add a symbol."}
                  </li>
                )}
                {wl.items.map((it, idx) => {
                  const count =
                    alertCounts?.get(
                      `${it.asset_type}:${it.exchange ?? "binance"}:${it.symbol}`,
                    ) ?? 0;
                  const isActive =
                    active?.wid === wl.id && active.iid === it.id;
                  const isCrypto = it.asset_type === "crypto";
                  const isDragged = drag?.iid === it.id;
                  const earningsIso =
                    it.asset_type === "stock"
                      ? earningsMap?.[it.symbol]
                      : undefined;
                  const earningsDays = earningsDaysAway(earningsIso);
                  const showEarningsBadge =
                    earningsDays !== null && earningsDays >= 0 && earningsDays <= 7;
                  const lastItem = idx === wl.items.length - 1;
                  return (
                    <li
                      key={it.id}
                      draggable
                      onClick={() => onSelect(wl.id, it)}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        setDrag({ wid: wl.id, iid: it.id, index: idx });
                      }}
                      onDragEnd={clearDrag}
                      onDragOver={(e) => {
                        if (!drag) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const after =
                          e.clientY > rect.top + rect.height / 2;
                        setDropTarget({
                          wid: wl.id,
                          index: idx + (after ? 1 : 0),
                        });
                      }}
                      onDrop={(e) => {
                        if (!drag) return;
                        e.preventDefault();
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const after =
                          e.clientY > rect.top + rect.height / 2;
                        commitMove(wl.id, idx + (after ? 1 : 0));
                      }}
                      className={`group relative flex items-center justify-between px-3 py-2 text-sm cursor-pointer transition ${
                        isActive
                          ? "bg-blue-500/10 border-l-2 border-blue-500"
                          : "hover:bg-slate-800/60 border-l-2 border-transparent"
                      } ${isDragged ? "opacity-40" : ""}`}
                    >
                      {isDropList && dropTarget?.index === idx && (
                        <div className="absolute left-0 right-0 -top-px h-0.5 bg-blue-500 z-10" />
                      )}
                      {isDropList &&
                        lastItem &&
                        dropTarget?.index === wl.items.length && (
                          <div className="absolute left-0 right-0 -bottom-px h-0.5 bg-blue-500 z-10" />
                        )}
                      <span className="flex items-center gap-2 min-w-0">
                        <svg
                          width="10"
                          height="10"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          className="shrink-0 text-slate-700 group-hover:text-slate-500 cursor-grab transition"
                          aria-hidden="true"
                        >
                          <circle cx="9" cy="6" r="2" />
                          <circle cx="15" cy="6" r="2" />
                          <circle cx="9" cy="12" r="2" />
                          <circle cx="15" cy="12" r="2" />
                          <circle cx="9" cy="18" r="2" />
                          <circle cx="15" cy="18" r="2" />
                        </svg>
                        <span
                          className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold shrink-0 ${
                            isCrypto
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-sky-500/15 text-sky-300"
                          }`}
                          title={it.asset_type}
                        >
                          {isCrypto ? "C" : "S"}
                        </span>
                        <span
                          className={`font-mono truncate ${
                            isActive ? "text-slate-100" : "text-slate-200"
                          }`}
                        >
                          {it.symbol}
                        </span>
                        {(() => {
                          if (it.asset_type === "stock") {
                            return (
                              <span
                                className="shrink-0 px-1 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[9px] font-semibold uppercase tracking-wider"
                                title="Price data from Yahoo Finance (yfinance)"
                              >
                                Yahoo
                              </span>
                            );
                          }
                          if (it.exchange === "mexc") {
                            return (
                              <span
                                className="shrink-0 px-1 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[9px] font-semibold uppercase tracking-wider"
                                title="MEXC exchange"
                              >
                                MEXC
                              </span>
                            );
                          }
                          // crypto + binance (default)
                          return (
                            <span
                              className="shrink-0 px-1 py-0.5 rounded bg-yellow-500/15 text-yellow-300 text-[9px] font-semibold uppercase tracking-wider"
                              title="Binance exchange"
                            >
                              Binance
                            </span>
                          );
                        })()}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        {showEarningsBadge && (
                          <span
                            className="inline-flex items-center gap-0.5 px-1.5 h-5 rounded bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30 text-[10px] font-semibold"
                            title={`Earnings on ${earningsIso ? new Date(earningsIso).toUTCString() : ""}`}
                          >
                            📅 {earningsDays === 0 ? "today" : `${earningsDays}d`}
                          </span>
                        )}
                        {count > 0 && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 h-5 rounded bg-amber-400/15 text-amber-300 text-[10px] font-semibold"
                            title={`${count} active alert${count === 1 ? "" : "s"}`}
                          >
                            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M6 8a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7" />
                              <path d="M10 21a2 2 0 0 0 4 0" />
                            </svg>
                            {count}
                          </span>
                        )}
                        <button
                          onClick={async (e) => {
                            e.stopPropagation();
                            await api.removeItem(wl.id, it.id);
                            onChange();
                          }}
                          aria-label="Remove symbol"
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-slate-800 hover:text-rose-400 opacity-0 group-hover:opacity-100 transition"
                        >
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M18 6 6 18M6 6l12 12" />
                          </svg>
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

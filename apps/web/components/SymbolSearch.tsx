"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { api } from "@/lib/api";
import type { AssetType, SearchResult } from "@/lib/types";

type Props = {
  assetType: AssetType;
  onPick: (symbol: string, exchange: string) => void;
  placeholder?: string;
};

const DROPDOWN_WIDTH = 360;

export function SymbolSearch({ assetType, onPick, placeholder }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(
    null,
  );
  const [mounted, setMounted] = useState(false);
  const debRef = useRef<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (debRef.current) window.clearTimeout(debRef.current);
    if (!q.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debRef.current = window.setTimeout(async () => {
      try {
        const r = await api.search<SearchResult[]>(q, assetType);
        setResults(r);
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => {
      if (debRef.current) window.clearTimeout(debRef.current);
    };
  }, [q, assetType]);

  const recompute = () => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    // Anchor to input's left edge; clamp so the dropdown never overflows the viewport.
    let left = rect.left;
    if (left + DROPDOWN_WIDTH > vw - 8) left = Math.max(8, vw - DROPDOWN_WIDTH - 8);
    setAnchor({ left, top: rect.bottom + 4 });
  };

  useLayoutEffect(() => {
    if (!open) return;
    recompute();
    const onWin = () => recompute();
    window.addEventListener("resize", onWin);
    window.addEventListener("scroll", onWin, true);
    return () => {
      window.removeEventListener("resize", onWin);
      window.removeEventListener("scroll", onWin, true);
    };
  }, [open]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target)) return;
      if (dropRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const pick = (sym: string, exchange: string = "binance") => {
    onPick(sym.toUpperCase(), exchange.toLowerCase());
    setQ("");
    setResults([]);
    setOpen(false);
  };

  const useAsTyped = () => {
    const v = q.trim().toUpperCase();
    if (v) pick(v, "binance");
  };

  const dropdown =
    open && q.trim() && anchor && mounted ? (
      <div
        ref={dropRef}
        style={{
          position: "fixed",
          left: anchor.left,
          top: anchor.top,
          width: DROPDOWN_WIDTH,
          zIndex: 1000,
        }}
        className="bg-slate-900 border border-slate-700 rounded-md shadow-2xl max-h-80 overflow-y-auto"
      >
        {loading && (
          <div className="px-3 py-2 text-xs text-slate-500">Searching…</div>
        )}
        {!loading && results.length === 0 && (
          <button
            onClick={useAsTyped}
            className="w-full text-left px-3 py-2 hover:bg-slate-800 text-xs text-slate-300"
          >
            No matches — add{" "}
            <span className="font-mono font-semibold text-slate-100">
              {q.trim().toUpperCase()}
            </span>{" "}
            as typed
          </button>
        )}
        {results.map((r) => {
          const isMexc = r.exchange?.toLowerCase() === "mexc";
          return (
            <button
              key={`${r.symbol}-${r.exchange}`}
              onClick={() => pick(r.symbol, r.exchange)}
              className="w-full text-left px-3 py-2 hover:bg-slate-800 text-xs flex items-center gap-2 border-b border-slate-800/60 last:border-b-0"
            >
              <span className="font-mono font-semibold text-slate-100 shrink-0">
                {r.symbol}
              </span>
              <span className="text-slate-400 truncate flex-1">{r.name}</span>
              {r.exchange && (
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${
                    isMexc
                      ? "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30"
                      : "bg-slate-700/50 text-slate-300"
                  }`}
                >
                  {r.exchange}
                </span>
              )}
            </button>
          );
        })}
      </div>
    ) : null;

  return (
    <div ref={wrapRef} className="relative flex-1">
      <div className="flex gap-1.5">
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => q && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (results[0]) pick(results[0].symbol, results[0].exchange);
              else useAsTyped();
            }
          }}
          placeholder={placeholder || "Search…"}
          className="flex-1 bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1.5 text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40"
        />
        <button
          onClick={useAsTyped}
          disabled={!q.trim()}
          title="Add as typed"
          aria-label="Add"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed transition"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>
      {mounted && dropdown ? createPortal(dropdown, document.body) : null}
    </div>
  );
}

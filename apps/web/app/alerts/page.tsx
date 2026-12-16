"use client";

import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import type { Alert, AssetType } from "@/lib/types";

type StateFilter = "all" | "active" | "muted" | "fired_today";
type AssetFilter = "all" | "crypto" | "stock";

function timeAgo(iso: string | null) {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - t);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

function isToday(iso: string | null) {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function withinDays(iso: string | null, days: number) {
  if (!iso) return false;
  return Date.now() - new Date(iso).getTime() < days * 86400 * 1000;
}

function sourceBadge(a: Alert) {
  if (a.asset_type === "stock") {
    return {
      label: "Yahoo",
      cls: "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30",
      title: "Price polled from Yahoo Finance every 5 min (15-min delayed)",
    };
  }
  if (a.exchange === "mexc") {
    return {
      label: "MEXC",
      cls: "bg-blue-500/15 text-blue-300 ring-1 ring-blue-500/30",
      title: "MEXC exchange",
    };
  }
  return {
    label: "Binance",
    cls: "bg-yellow-500/15 text-yellow-300 ring-1 ring-yellow-500/30",
    title: "Binance WS trade stream",
  };
}

function formatPrice(p: number) {
  if (p >= 1000) return p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(2);
  return p.toPrecision(4);
}

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [sym, setSym] = useState("");
  const [atype, setAtype] = useState<AssetType>("crypto");
  const [cond, setCond] = useState<"above" | "below">("above");
  const [price, setPrice] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [assetFilter, setAssetFilter] = useState<AssetFilter>("all");

  const refresh = async () => setAlerts(await api.listAlerts<Alert[]>());

  useEffect(() => {
    refresh();
  }, []);

  const create = async () => {
    if (!sym || !price) return;
    await api.createAlert({
      symbol: sym.toUpperCase(),
      asset_type: atype,
      condition: cond,
      price: parseFloat(price),
    });
    setSym("");
    setPrice("");
    refresh();
  };

  const stats = useMemo(() => {
    const active = alerts.filter((a) => a.active).length;
    const muted = alerts.filter(
      (a) => a.muted_until && new Date(a.muted_until) > new Date(),
    ).length;
    const firedThisWeek = alerts.filter((a) =>
      withinDays(a.last_fired_at, 7),
    ).length;
    const firedToday = alerts.filter((a) => isToday(a.last_fired_at)).length;
    return {
      total: alerts.length,
      active,
      muted,
      firedThisWeek,
      firedToday,
    };
  }, [alerts]);

  const recentFires = useMemo(() => {
    return alerts
      .filter((a) => a.last_fired_at)
      .sort(
        (a, b) =>
          new Date(b.last_fired_at!).getTime() -
          new Date(a.last_fired_at!).getTime(),
      )
      .slice(0, 5);
  }, [alerts]);

  const filtered = useMemo(() => {
    let out = alerts;
    if (assetFilter !== "all")
      out = out.filter((a) => a.asset_type === assetFilter);
    if (stateFilter === "active") out = out.filter((a) => a.active);
    else if (stateFilter === "muted")
      out = out.filter(
        (a) => a.muted_until && new Date(a.muted_until) > new Date(),
      );
    else if (stateFilter === "fired_today")
      out = out.filter((a) => isToday(a.last_fired_at));
    return out;
  }, [alerts, assetFilter, stateFilter]);

  const stateTabs: { value: StateFilter; label: string; count: number }[] = [
    { value: "all", label: "All", count: stats.total },
    { value: "active", label: "Active", count: stats.active },
    { value: "muted", label: "Muted", count: stats.muted },
    { value: "fired_today", label: "Fired today", count: stats.firedToday },
  ];

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-baseline justify-between mb-2">
        <h1 className="text-2xl font-bold">All alerts</h1>
        <div className="text-xs text-slate-500 flex items-center gap-3">
          <span>
            <span className="text-emerald-300 font-semibold">{stats.active}</span>{" "}
            active
          </span>
          <span className="text-slate-700">•</span>
          <span>
            <span className="text-slate-300 font-semibold">{stats.total}</span>{" "}
            total
          </span>
          <span className="text-slate-700">•</span>
          <span>
            <span className="text-amber-300 font-semibold">
              {stats.firedThisWeek}
            </span>{" "}
            fired this week
          </span>
        </div>
      </div>

      {recentFires.length > 0 && (
        <section className="bg-amber-500/5 border border-amber-500/20 rounded-lg p-3 mb-6">
          <div className="text-[10px] uppercase tracking-wider text-amber-400/70 mb-2">
            Recent fires
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {recentFires.map((a) => {
              const src = sourceBadge(a);
              return (
                <div key={a.id} className="flex items-center gap-1.5">
                  <span className="text-amber-300">🚨</span>
                  <span className="font-mono font-semibold text-slate-200">
                    {a.symbol}
                  </span>
                  <span
                    className={`px-1 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider ${src.cls}`}
                  >
                    {src.label}
                  </span>
                  <span className="text-slate-400">
                    {a.condition} {formatPrice(a.price)}
                  </span>
                  <span className="text-slate-500">
                    · {timeAgo(a.last_fired_at)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="bg-slate-900/40 border border-slate-800 rounded-lg p-4 mb-6">
        <h2 className="text-xs uppercase tracking-wider text-slate-400 mb-3">
          Create alert
        </h2>
        <div className="grid grid-cols-[1fr_auto_auto_1fr_auto] gap-2">
          <input
            value={sym}
            onChange={(e) => setSym(e.target.value)}
            placeholder="Symbol (e.g. BTCUSDT, AAPL)"
            className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm"
          />
          <select
            value={atype}
            onChange={(e) => setAtype(e.target.value as AssetType)}
            className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm"
          >
            <option value="crypto">crypto</option>
            <option value="stock">stock</option>
          </select>
          <select
            value={cond}
            onChange={(e) => setCond(e.target.value as "above" | "below")}
            className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm"
          >
            <option value="above">above</option>
            <option value="below">below</option>
          </select>
          <input
            type="number"
            step="any"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Price"
            className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-sm font-mono"
          />
          <button
            onClick={create}
            className="bg-blue-600 hover:bg-blue-500 rounded px-4 py-1 text-sm font-medium"
          >
            Create
          </button>
        </div>
      </section>

      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-1">
          {stateTabs.map((t) => (
            <button
              key={t.value}
              onClick={() => setStateFilter(t.value)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                stateFilter === t.value
                  ? "bg-blue-500/20 text-blue-300 ring-1 ring-blue-500/40"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
              }`}
            >
              {t.label}{" "}
              <span className="ml-1 text-slate-500">({t.count})</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {(["all", "crypto", "stock"] as AssetFilter[]).map((a) => (
            <button
              key={a}
              onClick={() => setAssetFilter(a)}
              className={`px-3 py-1 text-[11px] font-semibold uppercase tracking-wider rounded transition ${
                assetFilter === a
                  ? a === "crypto"
                    ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                    : a === "stock"
                    ? "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/40"
                    : "bg-slate-700 text-slate-200"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {a === "all" ? "All assets" : a}
            </button>
          ))}
        </div>
      </div>

      <section className="bg-slate-900/40 border border-slate-800 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-slate-400 bg-slate-900/60">
            <tr>
              <th className="px-3 py-2">ID</th>
              <th className="px-3 py-2">Symbol</th>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2">Condition</th>
              <th className="px-3 py-2 text-right">Price</th>
              <th className="px-3 py-2">Last fired</th>
              <th className="px-3 py-2">State</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  className="px-3 py-6 text-center text-slate-500"
                >
                  {alerts.length === 0
                    ? "No alerts yet. Set them from the chart pane on the Charts page."
                    : "No alerts match the current filters."}
                </td>
              </tr>
            )}
            {filtered.map((a) => {
              const src = sourceBadge(a);
              const firedRecently = withinDays(a.last_fired_at, 1);
              return (
                <tr
                  key={a.id}
                  className="border-t border-slate-800 hover:bg-slate-800/30"
                >
                  <td className="px-3 py-2 text-slate-500">#{a.id}</td>
                  <td className="px-3 py-2 font-mono font-semibold">
                    {a.symbol}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${src.cls}`}
                      title={src.title}
                    >
                      {src.label}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={
                        a.condition === "above"
                          ? "text-emerald-400"
                          : "text-rose-400"
                      }
                    >
                      {a.condition === "above" ? "▲" : "▼"} {a.condition}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-right">
                    {formatPrice(a.price)}
                  </td>
                  <td
                    className={`px-3 py-2 text-xs ${
                      firedRecently ? "text-amber-300" : "text-slate-500"
                    }`}
                    title={a.last_fired_at ?? undefined}
                  >
                    {timeAgo(a.last_fired_at)}
                  </td>
                  <td className="px-3 py-2">
                    <button
                      onClick={async () => {
                        await api.toggleAlert(a.id, !a.active);
                        refresh();
                      }}
                      className={`px-2 py-0.5 rounded text-xs font-medium ${
                        a.active
                          ? "bg-emerald-700 hover:bg-emerald-600"
                          : "bg-slate-700 hover:bg-slate-600"
                      }`}
                    >
                      {a.active ? "ON" : "OFF"}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={async () => {
                        await api.deleteAlert(a.id);
                        refresh();
                      }}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

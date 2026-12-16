"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { Fundamentals } from "@/lib/types";

type Props = {
  symbol: string;
  assetType: "stock" | "etf" | "crypto";
  currentPrice: number | null;
};

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toFixed(digits);
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function fmtBig(v: number | null | undefined, ccy = ""): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const c = ccy ? ` ${ccy}` : "";
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(2)}T${c}`;
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B${c}`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(1)}M${c}`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}k${c}`;
  return `${sign}${abs.toFixed(0)}${c}`;
}

function pnlCls(v: number | null | undefined, invert = false) {
  if (v === null || v === undefined || !Number.isFinite(v) || v === 0)
    return "text-slate-400";
  const positive = invert ? v < 0 : v > 0;
  return positive ? "text-emerald-400" : "text-rose-400";
}

// Common "what's a reasonable value" thresholds for color hints. Not financial
// advice — quick visual cue only.
function valuationCls(metric: string, v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "text-slate-300";
  switch (metric) {
    case "pe":
      if (v < 0) return "text-rose-400";
      if (v < 15) return "text-emerald-400";
      if (v < 25) return "text-amber-300";
      return "text-rose-400";
    case "peg":
      if (v < 1) return "text-emerald-400";
      if (v < 2) return "text-amber-300";
      return "text-rose-400";
    case "pb":
      if (v < 1) return "text-emerald-400";
      if (v < 3) return "text-amber-300";
      return "text-rose-400";
    case "debt_to_equity":
      if (v < 50) return "text-emerald-400";
      if (v < 150) return "text-amber-300";
      return "text-rose-400";
    default:
      return "text-slate-300";
  }
}

export function FundamentalsPanel({ symbol, assetType, currentPrice }: Props) {
  const [data, setData] = useState<Fundamentals | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (assetType === "crypto") return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .fundamentals<Fundamentals>(symbol, assetType)
      .then((d) => {
        if (!cancelled) setData(d);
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
  }, [symbol, assetType]);

  if (assetType === "crypto") {
    return (
      <div className="px-3 py-2 text-[11px] text-slate-500">
        No fundamentals for crypto.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="px-3 py-2 text-[11px] text-slate-500">
        Loading fundamentals…
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="px-3 py-2 text-[11px] text-rose-400">
        {error ?? "No data"}
      </div>
    );
  }

  const fyLow = data.fifty_two_week_low;
  const fyHigh = data.fifty_two_week_high;
  const pricePos =
    currentPrice !== null && fyLow !== null && fyHigh !== null && fyHigh > fyLow
      ? ((currentPrice - fyLow) / (fyHigh - fyLow)) * 100
      : null;

  const upsidePct =
    currentPrice && data.analyst_target_mean && currentPrice > 0
      ? ((data.analyst_target_mean - currentPrice) / currentPrice) * 100
      : null;

  return (
    <div className="px-3 py-2 space-y-3 text-[11px] overflow-y-auto">
      {(data.sector || data.industry) && (
        <div className="text-slate-400 leading-tight">
          {data.sector}
          {data.industry && (
            <span className="text-slate-600"> · {data.industry}</span>
          )}
        </div>
      )}

      {/* Valuation */}
      <Section label="Valuation">
        <Row
          label="Market cap"
          value={fmtBig(data.market_cap, data.currency)}
        />
        <Row
          label="EV"
          value={fmtBig(data.enterprise_value, data.currency)}
        />
        <Row
          label="P/E TTM"
          value={fmtNum(data.pe_trailing)}
          valueCls={valuationCls("pe", data.pe_trailing)}
        />
        <Row
          label="P/E fwd"
          value={fmtNum(data.pe_forward)}
          valueCls={valuationCls("pe", data.pe_forward)}
        />
        <Row
          label="PEG"
          value={fmtNum(data.peg)}
          valueCls={valuationCls("peg", data.peg)}
        />
        <Row
          label="P/B"
          value={fmtNum(data.pb)}
          valueCls={valuationCls("pb", data.pb)}
        />
        <Row label="P/S" value={fmtNum(data.ps)} />
        <Row label="EV/EBITDA" value={fmtNum(data.ev_ebitda)} />
      </Section>

      {/* Profitability */}
      <Section label="Profitability">
        <Row
          label="ROE"
          value={fmtPct(data.roe_pct)}
          valueCls={pnlCls(data.roe_pct)}
        />
        <Row
          label="ROA"
          value={fmtPct(data.roa_pct)}
          valueCls={pnlCls(data.roa_pct)}
        />
        <Row
          label="Profit margin"
          value={fmtPct(data.profit_margin_pct)}
          valueCls={pnlCls(data.profit_margin_pct)}
        />
        <Row
          label="Op margin"
          value={fmtPct(data.operating_margin_pct)}
          valueCls={pnlCls(data.operating_margin_pct)}
        />
        <Row label="Gross margin" value={fmtPct(data.gross_margin_pct)} />
      </Section>

      {/* Growth */}
      <Section label="Growth">
        <Row
          label="Revenue (YoY)"
          value={fmtPct(data.revenue_growth_pct)}
          valueCls={pnlCls(data.revenue_growth_pct)}
        />
        <Row
          label="Earnings (YoY)"
          value={fmtPct(data.earnings_growth_pct)}
          valueCls={pnlCls(data.earnings_growth_pct)}
        />
      </Section>

      {/* Income */}
      <Section label="Income">
        <Row
          label="Div yield"
          value={fmtPct(data.dividend_yield_pct)}
          valueCls="text-amber-300"
        />
        <Row label="Div rate" value={fmtNum(data.dividend_rate)} />
        <Row label="Payout ratio" value={fmtPct(data.payout_ratio && data.payout_ratio * 100)} />
      </Section>

      {/* Balance sheet */}
      <Section label="Balance">
        <Row
          label="Debt / Equity"
          value={fmtNum(data.debt_to_equity)}
          valueCls={valuationCls("debt_to_equity", data.debt_to_equity)}
        />
        <Row label="Current ratio" value={fmtNum(data.current_ratio)} />
        <Row label="Quick ratio" value={fmtNum(data.quick_ratio)} />
        <Row label="FCF" value={fmtBig(data.free_cashflow, data.currency)} />
      </Section>

      {/* Range + analysts */}
      <Section label="Range">
        <Row label="52w low" value={fmtNum(data.fifty_two_week_low)} />
        <Row label="52w high" value={fmtNum(data.fifty_two_week_high)} />
        {pricePos !== null && (
          <div className="mt-1">
            <div className="h-1 rounded bg-slate-800 relative">
              <div
                className="absolute top-0 h-1 w-0.5 rounded bg-blue-400"
                style={{ left: `${Math.min(99, Math.max(0, pricePos))}%` }}
                title={`${pricePos.toFixed(0)}% through 52w range`}
              />
            </div>
          </div>
        )}
        <Row label="Beta" value={fmtNum(data.beta)} />
      </Section>

      {(data.analyst_target_mean || data.analyst_recommendation) && (
        <Section label="Analysts">
          <Row
            label="Target avg"
            value={fmtNum(data.analyst_target_mean)}
          />
          {upsidePct !== null && (
            <Row
              label="Upside"
              value={fmtPct(upsidePct)}
              valueCls={pnlCls(upsidePct)}
            />
          )}
          {data.analyst_recommendation && (
            <Row
              label="Rec"
              value={data.analyst_recommendation.toUpperCase()}
              valueCls="text-slate-200 font-semibold"
            />
          )}
          <Row label="Coverage" value={fmtNum(data.analyst_count, 0)} />
        </Section>
      )}

      <div className="text-[9px] text-slate-600 pt-1">
        as of {new Date(data.as_of).toLocaleString()}
      </div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold mb-1 border-b border-slate-800 pb-0.5">
        {label}
      </div>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function Row({
  label,
  value,
  valueCls,
}: {
  label: string;
  value: string;
  valueCls?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-slate-500">{label}</span>
      <span className={`font-mono tabular-nums ${valueCls ?? "text-slate-300"}`}>
        {value}
      </span>
    </div>
  );
}

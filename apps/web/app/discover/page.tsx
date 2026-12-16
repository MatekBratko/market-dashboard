"use client";

import { useState } from "react";

import { CommoditiesDiscover } from "./CommoditiesDiscover";
import { CryptoDiscover } from "./CryptoDiscover";
import { StockDiscover } from "./StockDiscover";

type AssetClass = "stock" | "crypto" | "commodity";

const TABS: { value: AssetClass; label: string }[] = [
  { value: "stock", label: "Stocks" },
  { value: "crypto", label: "Crypto" },
  { value: "commodity", label: "Commodities" },
];

export default function DiscoverPage() {
  const [assetClass, setAssetClass] = useState<AssetClass>("stock");

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-slate-800 px-6 py-3 flex items-center">
        <div className="inline-flex rounded-lg bg-slate-900 p-1 ring-1 ring-slate-800">
          {TABS.map((t) => (
            <button
              key={t.value}
              onClick={() => setAssetClass(t.value)}
              className={`px-5 py-1.5 text-xs font-semibold uppercase tracking-wider rounded-md transition ${
                assetClass === t.value
                  ? "bg-slate-800 text-slate-100 shadow-sm"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-h-0">
        {assetClass === "stock" && <StockDiscover />}
        {assetClass === "crypto" && <CryptoDiscover />}
        {assetClass === "commodity" && <CommoditiesDiscover />}
      </div>
    </div>
  );
}

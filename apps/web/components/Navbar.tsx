"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { MarketStatus } from "@/components/MarketStatus";

const TABS = [
  { href: "/", label: "Charts" },
  { href: "/discover", label: "Discover" },
  { href: "/analytics", label: "Analytics" },
  { href: "/nepremicnine", label: "Housing" },
  { href: "/alerts", label: "Alerts" },
];

export function Navbar() {
  const pathname = usePathname();
  return (
    <header className="print-hide h-12 flex items-center gap-6 px-4 border-b border-slate-800 shrink-0 bg-slate-950/40">
      <nav className="flex gap-1">
        {TABS.map((t) => {
          const active =
            t.href === "/" ? pathname === "/" : pathname.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`px-3 py-1 rounded text-sm transition ${
                active
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/50"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto">
        <MarketStatus />
      </div>
    </header>
  );
}

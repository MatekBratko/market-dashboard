"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  hierarchy,
  treemap,
  treemapSquarify,
  type HierarchyRectangularNode,
} from "d3-hierarchy";

export type HeatmapItem = {
  key: string;            // unique row key (symbol / coingecko_id)
  label: string;          // display label inside tile
  sublabel?: string;      // optional second line (full name)
  group: string;          // grouping bucket (sector / category)
  value: number;          // tile size driver (market cap)
  change: number | null;  // tile color driver (% change)
  href?: string;          // optional click target
  title?: string;         // hover tooltip
};

type Props = {
  items: HeatmapItem[];
  /** When true, items are clustered visually by their `group` value. */
  groupBy?: boolean;
};

/** HSL gradient: red for losses, green for gains, slate at zero/null. */
function tileColor(change: number | null): string {
  if (change === null || !Number.isFinite(change) || change === 0) {
    return "rgb(51, 65, 85)"; // slate-700
  }
  const clamped = Math.min(Math.abs(change), 6) / 6; // 0..1
  const lightness = 22 + clamped * 28; // 22..50%
  const hue = change > 0 ? 150 : 0;
  const saturation = change > 0 ? 55 : 65;
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

type Node = { name: string; value?: number; change?: number | null; raw?: HeatmapItem; children?: Node[] };

export function Heatmap({ items, groupBy = true }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    if (!containerRef.current) return;
    const el = containerRef.current;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ w: width, h: height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(() => {
    if (size.w <= 0 || size.h <= 0) return [];
    const valid = items.filter((i) => Number.isFinite(i.value) && i.value > 0);
    if (valid.length === 0) return [];

    let root: Node;
    if (groupBy) {
      const groups = new Map<string, HeatmapItem[]>();
      for (const it of valid) {
        const g = it.group || "Other";
        const list = groups.get(g) ?? [];
        list.push(it);
        groups.set(g, list);
      }
      root = {
        name: "root",
        children: Array.from(groups.entries()).map(([name, leaves]) => ({
          name,
          children: leaves.map((l) => ({
            name: l.key,
            value: l.value,
            change: l.change,
            raw: l,
          })),
        })),
      };
    } else {
      root = {
        name: "root",
        children: valid.map((l) => ({
          name: l.key,
          value: l.value,
          change: l.change,
          raw: l,
        })),
      };
    }

    const h = hierarchy<Node>(root)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));

    treemap<Node>()
      .size([size.w, size.h])
      .paddingInner(groupBy ? 2 : 1)
      .paddingOuter(groupBy ? 4 : 0)
      .paddingTop(groupBy ? 16 : 0)
      .tile(treemapSquarify)(h);

    return h.leaves() as HierarchyRectangularNode<Node>[];
  }, [items, size, groupBy]);

  // Group label boxes (rendered behind tiles when grouped).
  const groupBoxes = useMemo(() => {
    if (!groupBy || layout.length === 0) return [];
    // Reconstruct group parent rects by climbing up one level.
    const seen = new Set<string>();
    const out: { name: string; x: number; y: number; w: number; h: number }[] = [];
    for (const leaf of layout) {
      const parent = leaf.parent as HierarchyRectangularNode<Node> | null;
      if (!parent || seen.has(parent.data.name)) continue;
      seen.add(parent.data.name);
      out.push({
        name: parent.data.name,
        x: parent.x0,
        y: parent.y0,
        w: parent.x1 - parent.x0,
        h: parent.y1 - parent.y0,
      });
    }
    return out;
  }, [layout, groupBy]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-slate-950 overflow-hidden"
    >
      {/* Group label headers */}
      {groupBoxes.map((g) => (
        <div
          key={`grp-${g.name}`}
          className="absolute pointer-events-none text-[10px] uppercase tracking-wider text-slate-400 font-semibold px-1"
          style={{ left: g.x, top: g.y, width: g.w, height: 14 }}
        >
          <span className="truncate inline-block max-w-full">{g.name}</span>
        </div>
      ))}
      {/* Tiles */}
      {layout.map((leaf) => {
        const it = leaf.data.raw!;
        const x = leaf.x0;
        const y = leaf.y0;
        const w = leaf.x1 - leaf.x0;
        const h = leaf.y1 - leaf.y0;
        const bg = tileColor(it.change);
        const showLabel = w > 40 && h > 24;
        const showSubLabel = w > 80 && h > 44;
        const Tag = it.href ? "a" : "div";
        return (
          <Tag
            key={it.key}
            href={it.href}
            target={it.href ? "_blank" : undefined}
            rel={it.href ? "noopener noreferrer" : undefined}
            title={it.title || `${it.label} ${it.change?.toFixed(2)}%`}
            className="absolute flex flex-col items-center justify-center overflow-hidden border border-slate-950 hover:ring-2 hover:ring-blue-400 transition-shadow"
            style={{
              left: x,
              top: y,
              width: w,
              height: h,
              background: bg,
            }}
          >
            {showLabel && (
              <span className="text-[11px] font-mono font-bold text-white drop-shadow-sm leading-none truncate max-w-full px-1">
                {it.label}
              </span>
            )}
            {showLabel && it.change !== null && Number.isFinite(it.change) && (
              <span className="text-[10px] font-mono text-white/90 leading-tight">
                {it.change >= 0 ? "+" : ""}
                {it.change.toFixed(2)}%
              </span>
            )}
            {showSubLabel && it.sublabel && (
              <span className="text-[9px] text-white/60 leading-tight truncate max-w-full px-1">
                {it.sublabel}
              </span>
            )}
          </Tag>
        );
      })}
      {layout.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center text-slate-500 text-sm">
          No data to plot.
        </div>
      )}
    </div>
  );
}

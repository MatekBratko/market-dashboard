"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { RealEstateRegionItem } from "@/lib/types";

// SI NUTS-3 GeoJSON lives in /public so we can plain-fetch it client-side
// once on mount. It's ~10KB so no need for code-split.
const GEOJSON_URL = "/si-regions.geo.json";

type Geometry = {
  type: "Polygon" | "MultiPolygon";
  coordinates: number[][][] | number[][][][];
};

type Feature = {
  type: "Feature";
  properties: {
    NUTS_ID: string;
    NAME_LATN: string;
  };
  geometry: Geometry;
};

type GeoJson = {
  type: "FeatureCollection";
  features: Feature[];
};

// 5-stop sequential color scale. Anchored to the data percentile range
// (min-max), not a fixed €/m² range, so the contrast stays vivid even as
// nationwide prices drift over time.
const COLOR_STOPS = [
  [30, 41, 59],     // slate-800 — coldest
  [49, 46, 129],    // indigo-800
  [124, 58, 237],   // violet-600
  [219, 39, 119],   // pink-600
  [251, 191, 36],   // amber-400 — hottest
] as const;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function colorFor(value: number, min: number, max: number): string {
  if (max <= min) return "rgb(71,85,105)";
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const idxF = t * (COLOR_STOPS.length - 1);
  const lo = Math.floor(idxF);
  const hi = Math.min(COLOR_STOPS.length - 1, lo + 1);
  const f = idxF - lo;
  const r = Math.round(lerp(COLOR_STOPS[lo][0], COLOR_STOPS[hi][0], f));
  const g = Math.round(lerp(COLOR_STOPS[lo][1], COLOR_STOPS[hi][1], f));
  const b = Math.round(lerp(COLOR_STOPS[lo][2], COLOR_STOPS[hi][2], f));
  return `rgb(${r},${g},${b})`;
}

// Walk every coordinate in a feature to compute global lat/lon bounds — we
// use them to build a projection that fits the SVG viewport with a small
// margin. Done once across the FeatureCollection.
function computeBounds(features: Feature[]): {
  minLng: number; maxLng: number; minLat: number; maxLat: number;
} {
  let minLng = Infinity, maxLng = -Infinity;
  let minLat = Infinity, maxLat = -Infinity;
  for (const f of features) {
    const walk = (arr: any[]): void => {
      if (typeof arr[0] === "number") {
        const [lng, lat] = arr as [number, number];
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        return;
      }
      for (const item of arr) walk(item);
    };
    walk(f.geometry.coordinates as any);
  }
  return { minLng, maxLng, minLat, maxLat };
}

// Equirectangular projection with cos(lat) correction so SI looks proportional
// at its ~46° latitude. lng/lat -> [svgX, svgY]; y is flipped because SVG y
// grows downward.
function makeProjection(
  bounds: { minLng: number; maxLng: number; minLat: number; maxLat: number },
  w: number,
  h: number,
  pad: number,
): (lng: number, lat: number) => [number, number] {
  const { minLng, maxLng, minLat, maxLat } = bounds;
  const midLat = (minLat + maxLat) / 2;
  const cosMid = Math.cos((midLat * Math.PI) / 180);
  const innerW = w - 2 * pad;
  const innerH = h - 2 * pad;
  const lngSpan = (maxLng - minLng) * cosMid;
  const latSpan = maxLat - minLat;
  const scale = Math.min(innerW / lngSpan, innerH / latSpan);
  // Center the projected map in the viewport.
  const offsetX = pad + (innerW - lngSpan * scale) / 2;
  const offsetY = pad + (innerH - latSpan * scale) / 2;
  return (lng, lat) => [
    offsetX + (lng - minLng) * cosMid * scale,
    offsetY + (maxLat - lat) * scale,
  ];
}

// Flatten a Polygon | MultiPolygon down to a list of rings (each ring is
// an array of [lng, lat] pairs). Polygon coords are already `rings`, while
// MultiPolygon coords are `polygons[]` of rings — one extra dim to flatten.
type Ring = [number, number][];

function ringsOf(geom: Geometry): Ring[] {
  if (geom.type === "Polygon") {
    return geom.coordinates as unknown as Ring[];
  }
  const polys = geom.coordinates as unknown as Ring[][];
  const out: Ring[] = [];
  for (const poly of polys) {
    for (const ring of poly) out.push(ring);
  }
  return out;
}

function pathFor(
  geom: Geometry,
  project: (lng: number, lat: number) => [number, number],
): string {
  const parts: string[] = [];
  for (const ring of ringsOf(geom)) {
    if (!ring || ring.length === 0) continue;
    const [sx, sy] = project(ring[0][0], ring[0][1]);
    let d = `M ${sx.toFixed(1)} ${sy.toFixed(1)}`;
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = project(ring[i][0], ring[i][1]);
      d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    d += " Z";
    parts.push(d);
  }
  return parts.join(" ");
}

// Centroid of the largest-area ring — close enough for label placement.
function centroidOf(geom: Geometry): [number, number] {
  let bestRing: Ring | null = null;
  let bestArea = -Infinity;
  for (const ring of ringsOf(geom)) {
    if (!ring || ring.length < 3) continue;
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    }
    a = Math.abs(a) / 2;
    if (a > bestArea) {
      bestArea = a;
      bestRing = ring;
    }
  }
  if (!bestRing) return [0, 0];
  let cx = 0, cy = 0;
  for (const [x, y] of bestRing) {
    cx += x;
    cy += y;
  }
  return [cx / bestRing.length, cy / bestRing.length];
}

type Props = {
  items: RealEstateRegionItem[];
  selectedRegion: string | null;
  onSelect: (regionCode: string | null) => void;
};

export function SiRegionsMap({ items, selectedRegion, onSelect }: Props) {
  const [geo, setGeo] = useState<GeoJson | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 640, h: 460 });
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch(GEOJSON_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`GeoJSON ${r.status}`);
        return r.json();
      })
      .then((data) => setGeo(data as GeoJson))
      .catch((e) => setError(e instanceof Error ? e.message : "load failed"));
  }, []);

  useEffect(() => {
    if (!wrapRef.current || typeof ResizeObserver === "undefined") return;
    const el = wrapRef.current;
    const apply = () => {
      const w = el.clientWidth || 640;
      // 4:3-ish aspect; SI is wider than tall but we want a bit of headroom
      // for the legend at the bottom.
      const h = Math.round(w * 0.62);
      setSize({ w, h });
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const valueByRegion = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) {
      const v = it.median_eur_per_m2;
      if (Number.isFinite(v)) m.set(it.region_code, v);
    }
    return m;
  }, [items]);

  const itemByRegion = useMemo(() => {
    const m = new Map<string, RealEstateRegionItem>();
    for (const it of items) m.set(it.region_code, it);
    return m;
  }, [items]);

  const { vMin, vMax } = useMemo(() => {
    const vs = [...valueByRegion.values()];
    if (vs.length === 0) return { vMin: 0, vMax: 1 };
    return { vMin: Math.min(...vs), vMax: Math.max(...vs) };
  }, [valueByRegion]);

  const projected = useMemo(() => {
    if (!geo) return null;
    const bounds = computeBounds(geo.features);
    const project = makeProjection(bounds, size.w, size.h - 36, 12);
    return geo.features.map((f) => {
      const v = valueByRegion.get(f.properties.NUTS_ID);
      const [clng, clat] = centroidOf(f.geometry);
      const [cx, cy] = project(clng, clat);
      return {
        id: f.properties.NUTS_ID,
        name: f.properties.NAME_LATN,
        d: pathFor(f.geometry, project),
        fill: v !== undefined ? colorFor(v, vMin, vMax) : "#1e293b",
        cx,
        cy,
      };
    });
  }, [geo, size, valueByRegion, vMin, vMax]);

  return (
    <div ref={wrapRef} className="relative w-full">
      {error && (
        <div className="px-4 py-3 text-xs text-rose-300">
          Map: {error}
        </div>
      )}
      {!geo && !error && (
        <div className="px-4 py-12 text-xs text-slate-500 text-center">
          Loading map…
        </div>
      )}
      {projected && (
        <svg
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          className="block"
        >
          {/* Region polygons */}
          {projected.map((p) => {
            const isSel = selectedRegion === p.id;
            const isHover = hover === p.id;
            const dim =
              selectedRegion !== null && !isSel && !isHover ? 0.55 : 1;
            return (
              <path
                key={p.id}
                d={p.d}
                fill={p.fill}
                fillOpacity={dim}
                stroke={isSel ? "#f8fafc" : isHover ? "#cbd5e1" : "#0f172a"}
                strokeWidth={isSel ? 1.8 : isHover ? 1.4 : 0.6}
                style={{ cursor: "pointer", transition: "stroke-width 80ms" }}
                onMouseEnter={() => setHover(p.id)}
                onMouseLeave={() => setHover(null)}
                onClick={() =>
                  onSelect(selectedRegion === p.id ? null : p.id)
                }
              />
            );
          })}
          {/* Centroid labels (region name + value chip) — only render if the
              region has data, to avoid label clutter on missing rows. */}
          {projected.map((p) => {
            const it = itemByRegion.get(p.id);
            if (!it) return null;
            const v = it.median_eur_per_m2;
            if (!Number.isFinite(v)) return null;
            const display = `€${Math.round(v).toLocaleString("sl-SI")}`;
            return (
              <g
                key={`${p.id}-lbl`}
                pointerEvents="none"
                style={{
                  opacity:
                    selectedRegion !== null &&
                    selectedRegion !== p.id &&
                    hover !== p.id
                      ? 0.55
                      : 1,
                }}
              >
                <text
                  x={p.cx}
                  y={p.cy - 5}
                  textAnchor="middle"
                  className="fill-slate-100 text-[9px] font-semibold"
                  style={{ paintOrder: "stroke", stroke: "#0f172a", strokeWidth: 2.5 }}
                >
                  {p.name}
                </text>
                <text
                  x={p.cx}
                  y={p.cy + 8}
                  textAnchor="middle"
                  className="fill-slate-200 text-[10px] font-mono"
                  style={{ paintOrder: "stroke", stroke: "#0f172a", strokeWidth: 2.5 }}
                >
                  {display}
                </text>
              </g>
            );
          })}
          {/* Legend bar — 5 swatches with min/max labels. */}
          <g transform={`translate(${size.w / 2 - 110}, ${size.h - 22})`}>
            {COLOR_STOPS.map((c, i) => (
              <rect
                key={i}
                x={i * 44}
                y={0}
                width={44}
                height={8}
                fill={`rgb(${c[0]},${c[1]},${c[2]})`}
              />
            ))}
            <text
              x={0}
              y={20}
              className="fill-slate-500 text-[9px] font-mono"
            >
              €{Math.round(vMin).toLocaleString("sl-SI")}
            </text>
            <text
              x={220}
              y={20}
              textAnchor="end"
              className="fill-slate-500 text-[9px] font-mono"
            >
              €{Math.round(vMax).toLocaleString("sl-SI")}
            </text>
          </g>
        </svg>
      )}
    </div>
  );
}

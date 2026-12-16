"use client";

import { useEffect, useRef } from "react";
import {
  ColorType,
  createChart,
  LineStyle,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";

import { api } from "@/lib/api";
import type { Alert, AssetType, Candle } from "@/lib/types";

type Props = {
  symbol: string;
  assetType: AssetType;
  exchange?: string;
  timeframe: string;
  alerts?: Alert[];
  onPrice?: (price: number) => void;
};

const WS_INTERVAL: Record<string, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
  "1d": "1d",
  "1w": "1w",
};

const UP = "#26a69a";
const DOWN = "#ef5350";

export function Chart({
  symbol,
  assetType,
  exchange = "binance",
  timeframe,
  alerts,
  onPrice,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const linesByIdRef = useRef<Map<number, IPriceLine>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const onPriceRef = useRef(onPrice);
  onPriceRef.current = onPrice;

  useEffect(() => {
    if (!containerRef.current) return;
    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: "#0b0e14" },
        textColor: "#cdd6f4",
      },
      grid: {
        vertLines: { color: "#1f2330" },
        horzLines: { color: "#1f2330" },
      },
      timeScale: { timeVisible: true, secondsVisible: false },
      rightPriceScale: { scaleMargins: { top: 0.05, bottom: 0.25 } },
      autoSize: true,
    });
    const candle = chart.addCandlestickSeries({
      upColor: UP,
      downColor: DOWN,
      borderVisible: false,
      wickUpColor: UP,
      wickDownColor: DOWN,
    });
    const volume = chart.addHistogramSeries({
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    chartRef.current = chart;
    candleRef.current = candle;
    volumeRef.current = volume;

    return () => {
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volumeRef.current = null;
      linesByIdRef.current.clear();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const data = await api.candles<Candle[]>(
          symbol,
          assetType,
          timeframe,
          500,
          exchange,
        );
        if (cancelled) return;
        candleRef.current?.setData(
          data.map((c) => ({
            time: c.time as UTCTimestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          })) as CandlestickData[],
        );
        volumeRef.current?.setData(
          data.map((c) => ({
            time: c.time as UTCTimestamp,
            value: c.volume,
            color: c.close >= c.open ? `${UP}80` : `${DOWN}80`,
          })) as HistogramData[],
        );
        chartRef.current?.timeScale().fitContent();
        if (data.length) onPriceRef.current?.(data[data.length - 1].close);
      } catch (e) {
        console.error(e);
      }
    })();

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    if (assetType === "crypto" && exchange === "binance") {
      const interval = WS_INTERVAL[timeframe] || "1m";
      const ws = new WebSocket(api.liveWsUrl([symbol], interval, exchange));
      ws.onmessage = (ev) => {
        try {
          const m = JSON.parse(ev.data);
          if (
            !m.symbol ||
            m.symbol.toUpperCase() !== symbol.toUpperCase()
          )
            return;
          candleRef.current?.update({
            time: m.time as UTCTimestamp,
            open: m.open,
            high: m.high,
            low: m.low,
            close: m.close,
          });
          volumeRef.current?.update({
            time: m.time as UTCTimestamp,
            value: m.volume,
            color: m.close >= m.open ? `${UP}80` : `${DOWN}80`,
          });
          onPriceRef.current?.(m.close);
        } catch {}
      };
      wsRef.current = ws;
    }

    return () => {
      cancelled = true;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [symbol, assetType, exchange, timeframe]);

  // Price lines for alerts — diff by id so existing lines don't flicker on re-render.
  useEffect(() => {
    const series = candleRef.current;
    if (!series) return;
    const desired = (alerts ?? []).filter((a) => a.active);
    const desiredIds = new Set(desired.map((a) => a.id));
    const lines = linesByIdRef.current;

    for (const [id, line] of lines) {
      if (!desiredIds.has(id)) {
        try {
          series.removePriceLine(line);
        } catch {}
        lines.delete(id);
      }
    }

    for (const a of desired) {
      const opts = {
        price: a.price,
        color: a.condition === "above" ? UP : DOWN,
        lineWidth: 2 as const,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: a.condition === "above" ? "▲ Alert" : "▼ Alert",
      };
      const existing = lines.get(a.id);
      if (existing) {
        existing.applyOptions(opts);
      } else {
        lines.set(a.id, series.createPriceLine(opts));
      }
    }
  }, [alerts]);

  return <div ref={containerRef} className="w-full h-full" />;
}

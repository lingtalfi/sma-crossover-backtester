"use client";

import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  LineSeries,
  type SeriesMarker,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { BacktestResponse } from "@/lib/api";

const ts = (t: number) => t as UTCTimestamp;

export const chartTheme = {
  layout: {
    background: { type: ColorType.Solid, color: "transparent" },
    textColor: "#a1a1aa",
    fontFamily: "var(--font-geist-sans)",
  },
  grid: { vertLines: { color: "#27272a" }, horzLines: { color: "#27272a" } },
  rightPriceScale: { borderColor: "#3f3f46" },
  timeScale: { borderColor: "#3f3f46" },
  autoSize: true,
};

/** Candles + both moving averages + buy/sell markers. */
export function PriceChart({ data }: { data: BacktestResponse }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, chartTheme);

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderVisible: false,
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });
    candles.setData(data.candles.map((c) => ({ ...c, time: ts(c.time) })));

    const fast = chart.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 2, priceLineVisible: false });
    fast.setData(data.fast_sma.map((p) => ({ ...p, time: ts(p.time) })));
    const slow = chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 2, priceLineVisible: false });
    slow.setData(data.slow_sma.map((p) => ({ ...p, time: ts(p.time) })));

    const markers: SeriesMarker<Time>[] = data.trades.flatMap((t) => {
      const buy: SeriesMarker<Time> = {
        time: ts(t.entry_time),
        position: "belowBar",
        color: "#22c55e",
        shape: "arrowUp",
        text: "BUY",
      };
      if (t.open) return [buy];
      return [
        buy,
        {
          time: ts(t.exit_time),
          position: "aboveBar",
          color: "#ef4444",
          shape: "arrowDown",
          text: `SELL ${t.return_pct >= 0 ? "+" : ""}${t.return_pct.toFixed(1)}%`,
        },
      ];
    });
    createSeriesMarkers(candles, markers);

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data]);

  return <div ref={ref} className="h-[420px] w-full" />;
}

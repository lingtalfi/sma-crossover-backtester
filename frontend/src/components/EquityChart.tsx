"use client";

import { createChart, LineSeries, type UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { BacktestResponse } from "@/lib/api";
import { chartTheme } from "./PriceChart";

/** Portfolio value: strategy vs. buy & hold, both starting at $1,000. */
export function EquityChart({ data }: { data: BacktestResponse }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, chartTheme);
    const toLine = (pts: { time: number; value: number }[]) =>
      pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }));

    chart
      .addSeries(LineSeries, { color: "#71717a", lineWidth: 2, title: "Buy & hold", priceLineVisible: false })
      .setData(toLine(data.buy_hold));
    chart
      .addSeries(LineSeries, { color: "#a78bfa", lineWidth: 2, title: "Strategy", priceLineVisible: false })
      .setData(toLine(data.equity));

    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [data]);

  return <div ref={ref} className="h-[260px] w-full" />;
}

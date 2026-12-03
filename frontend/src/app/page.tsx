"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EquityChart } from "@/components/EquityChart";
import { PriceChart } from "@/components/PriceChart";
import { WalletPanel } from "@/components/WalletPanel";
import { fetchBacktest, type BacktestParams } from "@/lib/api";

const SYMBOLS = ["ETHUSDT", "BTCUSDT", "SOLUSDT", "BNBUSDT"];
const INTERVALS = [
  { value: "1d", label: "1 day" },
  { value: "4h", label: "4 hours" },
  { value: "1h", label: "1 hour" },
  { value: "1w", label: "1 week" },
];

const DEFAULTS: BacktestParams = { symbol: "ETHUSDT", interval: "1d", bars: 730, fast: 20, slow: 50, fee_bps: 10 };

const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const date = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB");

/** Same rules as the Rust API, checked before sending to give instant feedback. */
function validate(p: BacktestParams): string | null {
  if (!(p.fast >= 2 && p.fast <= 200)) return "Fast SMA must be between 2 and 200.";
  if (!(p.slow >= 3 && p.slow <= 400)) return "Slow SMA must be between 3 and 400.";
  if (p.fast >= p.slow) return "The fast SMA must be shorter than the slow one.";
  if (!(p.bars >= 50 && p.bars <= 5000) || p.bars <= p.slow) return "History must be 50 to 5000 candles, and longer than the slow SMA.";
  if (!(p.fee_bps >= 0 && p.fee_bps <= 100)) return "Fees must be between 0 and 100 bps.";
  return null;
}

export default function Home() {
  const [params, setParams] = useState<BacktestParams>(DEFAULTS);
  const [submitted, setSubmitted] = useState<BacktestParams>(DEFAULTS);
  const [formError, setFormError] = useState<string | null>(null);
  // React Query caches each parameter set and cancels stale requests.
  const { data, error, isFetching: loading } = useQuery({
    queryKey: ["backtest", submitted],
    queryFn: ({ signal }) => fetchBacktest(submitted, signal),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const errorMessage = formError ?? (error
    ? error.message === "Failed to fetch"
      ? "Backtest API unreachable. Is the Rust server running?"
      : error.message
    : null);

  const set = <K extends keyof BacktestParams>(key: K, value: BacktestParams[K]) =>
    setParams((p) => ({ ...p, [key]: value }));

  const s = data?.stats;
  const beat = s ? s.total_return_pct - s.buy_hold_return_pct : 0;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">SMA Crossover Backtester</h1>
        <p className="mt-1 text-zinc-400">
          Buy when the fast moving average crosses above the slow one, sell when it crosses back below.
          Engine written in Rust, market data from Binance, live reference price from Chainlink on Ethereum.
        </p>
      </header>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const problem = validate(params);
          setFormError(problem);
          if (!problem) setSubmitted(params);
        }}
        className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 sm:grid-cols-3 lg:grid-cols-7"
      >
        <Field label="Market" id="symbol">
          <select id="symbol" value={params.symbol} onChange={(e) => set("symbol", e.target.value)} className={input}>
            {SYMBOLS.map((s) => (
              <option key={s} value={s}>
                {s.replace("USDT", "/USDT")}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Candle" id="interval">
          <select id="interval" value={params.interval} onChange={(e) => set("interval", e.target.value)} className={input}>
            {INTERVALS.map((i) => (
              <option key={i.value} value={i.value}>
                {i.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="History (candles)" id="bars">
          <input id="bars" type="number" min={100} max={5000} step={10} value={params.bars} onChange={(e) => set("bars", +e.target.value)} className={input} />
        </Field>
        <Field label="Fast SMA" id="fast">
          <input id="fast" type="number" min={2} max={200} value={params.fast} onChange={(e) => set("fast", +e.target.value)} className={input} />
        </Field>
        <Field label="Slow SMA" id="slow">
          <input id="slow" type="number" min={3} max={400} value={params.slow} onChange={(e) => set("slow", +e.target.value)} className={input} />
        </Field>
        <Field label="Fees (bps/order)" id="fee_bps">
          <input id="fee_bps" type="number" min={0} max={100} step={1} value={params.fee_bps} onChange={(e) => set("fee_bps", +e.target.value)} className={input} />
        </Field>
        <div className="flex items-end">
          <button type="submit" disabled={loading} className="w-full rounded-lg bg-violet-600 px-4 py-2 font-medium hover:bg-violet-500 disabled:opacity-50">
            {loading ? "Running…" : "Run backtest"}
          </button>
        </div>
      </form>

      {errorMessage && <p className="rounded-lg border border-red-900 bg-red-950/50 p-4 text-red-300">{errorMessage}</p>}

      {!data && !loading && <WalletPanel symbol={submitted.symbol} />}

      {s && data && (
        <>
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Stat label="Strategy return" value={pct(s.total_return_pct)} tone={s.total_return_pct >= 0 ? "up" : "down"} />
            <Stat label="Buy & hold" value={pct(s.buy_hold_return_pct)} tone={s.buy_hold_return_pct >= 0 ? "up" : "down"} />
            <Stat label="vs. buy & hold" value={pct(beat)} tone={beat >= 0 ? "up" : "down"} />
            <Stat label="Max drawdown" value={`-${s.max_drawdown_pct.toFixed(1)}%`} tone="down" />
            <Stat label="Trades · win rate" value={`${s.trades} · ${s.win_rate_pct.toFixed(0)}%`} />
            <Stat label="Final capital" value={usd(s.final_capital)} hint={`from ${usd(s.initial_capital)}`} />
          </section>

          <Card
            title={`${data.symbol.replace("USDT", "/USDT")} · ${data.candles.length} candles`}
            legend={[["#38bdf8", `SMA ${submitted.fast}`], ["#f59e0b", `SMA ${submitted.slow}`]]}
          >
            <PriceChart data={data} />
          </Card>

          <Card title="Portfolio value" legend={[["#a78bfa", "Strategy"], ["#71717a", "Buy & hold"]]}>
            <EquityChart data={data} />
          </Card>


          <WalletPanel symbol={data.symbol} lastClose={data.candles.at(-1)?.close} />

          <Card title="Trades">
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-zinc-900 text-left text-zinc-400">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Entry</th>
                    <th className="py-2 pr-4 font-medium">Exit</th>
                    <th className="py-2 pr-4 text-right font-medium">Entry price</th>
                    <th className="py-2 pr-4 text-right font-medium">Exit price</th>
                    <th className="py-2 text-right font-medium">Return</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {[...data.trades].reverse().map((t) => (
                    <tr key={t.entry_time} className="border-t border-zinc-800">
                      <td className="py-2 pr-4">{date(t.entry_time)}</td>
                      <td className="py-2 pr-4">{t.open ? <span className="text-violet-400">open</span> : date(t.exit_time)}</td>
                      <td className="py-2 pr-4 text-right">{usd(t.entry_price)}</td>
                      <td className="py-2 pr-4 text-right">{usd(t.exit_price)}</td>
                      <td className={`py-2 text-right ${t.return_pct >= 0 ? "text-green-400" : "text-red-400"}`}>{pct(t.return_pct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.trades.length === 0 && <p className="py-4 text-zinc-500">No crossover in this period.</p>}
            </div>
          </Card>
        </>
      )}

      <footer className="pb-4 text-xs text-zinc-500">
        Educational project, not financial advice. Orders filled at candle close, long only, fees applied on each order.
      </footer>
    </main>
  );
}

const input =
  "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm focus:border-violet-500 focus:outline-none";

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-zinc-400">
        {label}
      </label>
      {children}
    </div>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: string; tone?: "up" | "down"; hint?: string }) {
  const color = tone === "up" ? "text-green-400" : tone === "down" ? "text-red-400" : "text-zinc-100";
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
      <p className="text-xs text-zinc-400">{label}</p>
      <p className={`mt-1 font-mono text-xl ${color}`}>{value}</p>
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

function Card({ title, legend, children }: { title: string; legend?: [string, string][]; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{title}</h2>
        {legend && (
          <div className="flex gap-4 text-xs text-zinc-400">
            {legend.map(([color, label]) => (
              <span key={label} className="flex items-center gap-1.5">
                <span className="h-0.5 w-4" style={{ background: color }} />
                {label}
              </span>
            ))}
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

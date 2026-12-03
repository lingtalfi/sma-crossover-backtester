// Client of the Rust backtest API (see ../backend).

export type Candle = { time: number; open: number; high: number; low: number; close: number };
export type Point = { time: number; value: number };
export type Trade = {
  entry_time: number;
  entry_price: number;
  exit_time: number;
  exit_price: number;
  return_pct: number;
  open: boolean;
};
export type Stats = {
  initial_capital: number;
  final_capital: number;
  total_return_pct: number;
  buy_hold_return_pct: number;
  max_drawdown_pct: number;
  trades: number;
  win_rate_pct: number;
  exposure_pct: number;
};
export type BacktestResponse = {
  symbol: string;
  interval: string;
  candles: Candle[];
  fast_sma: Point[];
  slow_sma: Point[];
  trades: Trade[];
  equity: Point[];
  buy_hold: Point[];
  stats: Stats;
};

export type BacktestParams = {
  symbol: string;
  interval: string;
  bars: number;
  fast: number;
  slow: number;
  fee_bps: number;
};

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

export async function fetchBacktest(params: BacktestParams, signal?: AbortSignal): Promise<BacktestResponse> {
  const query = new URLSearchParams(
    Object.entries(params).map(([k, v]) => [k, String(v)]),
  );
  const res = await fetch(`${API_URL}/api/backtest?${query}`, { signal });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `API error ${res.status}`);
  return body as BacktestResponse;
}

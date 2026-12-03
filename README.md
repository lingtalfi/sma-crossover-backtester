# SMA Crossover Backtester

Backtest a moving-average crossover strategy on crypto markets, with a Rust engine,
a Next.js dashboard and on-chain reference prices from Chainlink.

**Live demo: https://sma-backtester.vercel.app** (API: https://sma-backtest-api.vercel.app/api/health)

![stack](https://img.shields.io/badge/Rust-axum-orange) ![stack](https://img.shields.io/badge/TypeScript-Next.js%20%2B%20React-blue) ![stack](https://img.shields.io/badge/Web3-viem%20%2B%20wagmi-purple)

![Dashboard](docs/screenshots/hero.png)

## What it does

- **Strategy**: buy when the fast SMA crosses above the slow SMA (golden cross), sell when it crosses back below (death cross). Long only, fees applied on every order, fills at candle close.
- **Metrics**: total return, buy & hold comparison, max drawdown, number of trades, win rate, market exposure.
- **Charts**: candlesticks with both SMAs and buy/sell markers, portfolio value vs. buy & hold.
- **Web3**: live price read directly from the Chainlink oracle on Ethereum mainnet (compared with the Binance close), and optional read-only wallet connection (MetaMask, Rabby…) showing the ETH balance. No transaction is ever sent.

## Screenshots

| BTC/USDT, 4h candles, SMA 50/200 | Web3 panel (Chainlink + wallet) |
|---|---|
| ![BTC chart](docs/screenshots/btc-4h-chart.png) | ![Web3 panel](docs/screenshots/web3-panel.png) |

<details>
<summary>Full page and mobile</summary>

![Full page](docs/screenshots/overview.png)
![Mobile](docs/screenshots/mobile.png)

</details>

## Architecture

```
frontend/  Next.js 16 · React 19 · TypeScript · Tailwind · lightweight-charts · wagmi/viem
   │  GET /api/backtest?symbol=ETHUSDT&interval=1d&bars=730&fast=20&slow=50&fee_bps=10
   ▼
backend/   Rust · axum · tokio · reqwest
   │  paginated klines (1000 candles per call)
   ▼
Binance public market data API
```

- `backend/src/strategy.rs`: the engine (O(n) rolling SMA, crossover detection, equity curve, drawdown) with unit tests.
- `backend/src/binance.rs`: market data client with pagination.
- `backend/src/main.rs`: HTTP API, input validation, JSON errors, CORS.
- `frontend/src/lib/wagmi.ts`: chain config and Chainlink feed addresses.

## Run locally

Requirements: Rust (stable) and Node.js 20+.

```bash
# API on http://localhost:8080
cd backend && cargo run --release

# Dashboard on http://localhost:3000
cd frontend && npm install && npm run dev
```

Tests: `cd backend && cargo test`

## Deploy

Both parts run on Vercel, in the Paris region (`cdg1`, set in each `vercel.json`):

- **Backend**: the unchanged axum server, deployed with Vercel's Rust runtime in standalone mode (it listens on `PORT`, no Vercel-specific code). `cd backend && vercel deploy --prod`. `backend/Dockerfile` still works for any container host.
- **Frontend**: `cd frontend && vercel deploy --prod`, with the environment variable `NEXT_PUBLIC_API_URL` set to the API's URL.

---

Educational project, not financial advice.

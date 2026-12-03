//! API HTTP du backtest.
//!
//! GET /api/health                  → "ok"
//! GET /api/backtest?symbol=ETHUSDT&interval=1d&bars=730&fast=20&slow=50&fee_bps=10

mod binance;
mod strategy;

use axum::{
    extract::{Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::{net::SocketAddr, time::Duration};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

const SYMBOLS: [&str; 4] = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"];

#[derive(Clone)]
struct AppState {
    http: reqwest::Client,
}

#[derive(Debug, Deserialize)]
struct BacktestQuery {
    #[serde(default = "default_symbol")]
    symbol: String,
    #[serde(default = "default_interval")]
    interval: String,
    #[serde(default = "default_bars")]
    bars: usize,
    #[serde(default = "default_fast")]
    fast: usize,
    #[serde(default = "default_slow")]
    slow: usize,
    #[serde(default = "default_fee")]
    fee_bps: f64,
}

fn default_symbol() -> String { "ETHUSDT".into() }
fn default_interval() -> String { "1d".into() }
fn default_bars() -> usize { 730 }
fn default_fast() -> usize { 20 }
fn default_slow() -> usize { 50 }
fn default_fee() -> f64 { 10.0 }

#[derive(Serialize)]
struct BacktestResponse {
    symbol: String,
    interval: String,
    candles: Vec<strategy::Candle>,
    #[serde(flatten)]
    result: strategy::BacktestResult,
}

/// Erreur renvoyée au front sous forme JSON : { "error": "…" }.
struct ApiError(StatusCode, String);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(serde_json::json!({ "error": self.1 }))).into_response()
    }
}

fn validate(q: &BacktestQuery) -> Result<(), String> {
    if !SYMBOLS.contains(&q.symbol.as_str()) {
        return Err(format!("symbole non pris en charge (choix : {})", SYMBOLS.join(", ")));
    }
    if binance::interval_seconds(&q.interval).is_none() {
        return Err("intervalle non pris en charge (1h, 4h, 1d, 1w)".into());
    }
    if !(2..=200).contains(&q.fast) || !(3..=400).contains(&q.slow) {
        return Err("périodes hors limites (rapide 2-200, lente 3-400)".into());
    }
    if q.fast >= q.slow {
        return Err("la moyenne rapide doit être plus courte que la lente".into());
    }
    if !(50..=5000).contains(&q.bars) || q.bars <= q.slow {
        return Err("nombre de bougies entre 50 et 5000, et supérieur à la période lente".into());
    }
    if !(0.0..=100.0).contains(&q.fee_bps) {
        return Err("frais entre 0 et 100 points de base".into());
    }
    Ok(())
}

async fn backtest(
    State(state): State<AppState>,
    Query(q): Query<BacktestQuery>,
) -> Result<Json<BacktestResponse>, ApiError> {
    validate(&q).map_err(|e| ApiError(StatusCode::BAD_REQUEST, e))?;

    let candles = binance::fetch_candles(&state.http, &q.symbol, &q.interval, q.bars)
        .await
        .map_err(|e| ApiError(StatusCode::BAD_GATEWAY, e.to_string()))?;

    let result = strategy::run(
        &candles,
        strategy::Params { fast: q.fast, slow: q.slow, fee_bps: q.fee_bps, initial_capital: 1000.0 },
    );

    Ok(Json(BacktestResponse { symbol: q.symbol, interval: q.interval, candles, result }))
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "backtest_api=info,tower_http=info".into()),
        )
        .init();

    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("backtest-crypto/0.1")
        .build()
        .expect("client HTTP");

    let app = Router::new()
        .route("/api/health", get(|| async { "ok" }))
        .route("/api/backtest", get(backtest))
        .layer(CorsLayer::permissive()) // API publique en lecture seule
        .layer(TraceLayer::new_for_http())
        .with_state(AppState { http });

    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8080);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    tracing::info!("API backtest sur http://localhost:{port}");
    let listener = tokio::net::TcpListener::bind(addr).await.expect("port libre");
    axum::serve(listener, app).await.expect("serveur");
}

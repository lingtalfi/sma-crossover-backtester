//! Récupération de l'historique des prix sur l'API publique de Binance
//! (données de marché, sans clé d'API).

use crate::strategy::Candle;
use serde_json::Value;

const BASE_URL: &str = "https://data-api.binance.vision/api/v3/klines";
/// Binance renvoie au plus 1000 bougies par appel : on pagine au-delà.
const PAGE: usize = 1000;

#[derive(Debug, thiserror::Error)]
pub enum FetchError {
    #[error("requête vers Binance impossible : {0}")]
    Http(#[from] reqwest::Error),
    #[error("réponse inattendue de Binance : {0}")]
    Format(String),
}

pub fn interval_seconds(interval: &str) -> Option<i64> {
    match interval {
        "1h" => Some(3_600),
        "4h" => Some(14_400),
        "1d" => Some(86_400),
        "1w" => Some(604_800),
        _ => None,
    }
}

/// Récupère les `count` dernières bougies de `symbol` (ex. "ETHUSDT").
pub async fn fetch_candles(
    client: &reqwest::Client,
    symbol: &str,
    interval: &str,
    count: usize,
) -> Result<Vec<Candle>, FetchError> {
    let mut all: Vec<Candle> = Vec::with_capacity(count);
    let mut end_time: Option<i64> = None; // en millisecondes, pour remonter le temps

    while all.len() < count {
        let limit = (count - all.len()).min(PAGE);
        let mut req = client
            .get(BASE_URL)
            .query(&[("symbol", symbol), ("interval", interval), ("limit", &limit.to_string())]);
        if let Some(end) = end_time {
            req = req.query(&[("endTime", end.to_string())]);
        }
        let rows: Vec<Vec<Value>> = req.send().await?.error_for_status()?.json().await?;
        if rows.is_empty() {
            break; // plus d'historique disponible
        }

        let mut page = rows.iter().map(|r| parse_row(r)).collect::<Result<Vec<_>, _>>()?;
        end_time = Some(page[0].time * 1000 - 1);
        let got = page.len();
        page.append(&mut all); // les pages plus anciennes passent devant
        all = page;
        if got < limit {
            break;
        }
    }
    Ok(all)
}

/// Une ligne Binance : [ouverture_ms, "open", "high", "low", "close", ...].
fn parse_row(row: &[Value]) -> Result<Candle, FetchError> {
    let num = |i: usize| -> Result<f64, FetchError> {
        row.get(i)
            .and_then(Value::as_str)
            .and_then(|s| s.parse().ok())
            .ok_or_else(|| FetchError::Format(format!("colonne {i} illisible")))
    };
    let open_ms = row
        .first()
        .and_then(Value::as_i64)
        .ok_or_else(|| FetchError::Format("horodatage illisible".into()))?;
    Ok(Candle { time: open_ms / 1000, open: num(1)?, high: num(2)?, low: num(3)?, close: num(4)? })
}

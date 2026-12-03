//! Moteur de backtest : croisement de deux moyennes mobiles simples (SMA).
//!
//! Règle : on achète quand la SMA rapide passe au-dessus de la SMA lente
//! (« golden cross »), on revend quand elle repasse en dessous (« death cross »).
//! Position longue uniquement, tout le capital engagé, frais appliqués à chaque ordre.
//! Les ordres sont exécutés au cours de clôture de la bougie qui donne le signal.

use serde::Serialize;

/// Une bougie (chandelier) : prix d'ouverture, plus haut, plus bas, clôture.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Candle {
    /// Horodatage Unix en secondes (ouverture de la bougie).
    pub time: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
}

/// Un point d'une courbe (moyenne mobile, capital…).
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
pub struct Point {
    pub time: i64,
    pub value: f64,
}

/// Une transaction complète (achat puis vente), ou encore ouverte.
#[derive(Debug, Clone, Serialize)]
pub struct Trade {
    pub entry_time: i64,
    pub entry_price: f64,
    pub exit_time: i64,
    pub exit_price: f64,
    /// Rendement net de frais, en pourcentage.
    pub return_pct: f64,
    /// Vrai si la position n'est pas encore revendue (valorisée au dernier cours).
    pub open: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Stats {
    pub initial_capital: f64,
    pub final_capital: f64,
    pub total_return_pct: f64,
    pub buy_hold_return_pct: f64,
    pub max_drawdown_pct: f64,
    pub trades: usize,
    pub win_rate_pct: f64,
    pub exposure_pct: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BacktestResult {
    pub fast_sma: Vec<Point>,
    pub slow_sma: Vec<Point>,
    pub trades: Vec<Trade>,
    pub equity: Vec<Point>,
    pub buy_hold: Vec<Point>,
    pub stats: Stats,
}

#[derive(Debug, Clone, Copy)]
pub struct Params {
    pub fast: usize,
    pub slow: usize,
    /// Frais par ordre, en points de base (10 = 0,1 %).
    pub fee_bps: f64,
    pub initial_capital: f64,
}

/// Moyenne mobile simple. Renvoie `None` tant qu'il n'y a pas assez de données.
/// Calcul en fenêtre glissante : O(n) au lieu de O(n × période).
pub fn sma(values: &[f64], period: usize) -> Vec<Option<f64>> {
    let mut out = vec![None; values.len()];
    if period == 0 {
        return out;
    }
    let mut sum = 0.0;
    for (i, v) in values.iter().enumerate() {
        sum += v;
        if i >= period {
            sum -= values[i - period];
        }
        if i + 1 >= period {
            out[i] = Some(sum / period as f64);
        }
    }
    out
}

/// Perte maximale depuis un sommet (en %, valeur positive).
pub fn max_drawdown_pct(curve: &[Point]) -> f64 {
    let mut peak = f64::MIN;
    let mut worst = 0.0_f64;
    for p in curve {
        peak = peak.max(p.value);
        if peak > 0.0 {
            worst = worst.max((peak - p.value) / peak);
        }
    }
    worst * 100.0
}

pub fn run(candles: &[Candle], params: Params) -> BacktestResult {
    let closes: Vec<f64> = candles.iter().map(|c| c.close).collect();
    let fast = sma(&closes, params.fast);
    let slow = sma(&closes, params.slow);
    let fee = params.fee_bps / 10_000.0;

    let to_points = |series: &[Option<f64>]| -> Vec<Point> {
        series
            .iter()
            .zip(candles)
            .filter_map(|(v, c)| v.map(|value| Point { time: c.time, value }))
            .collect()
    };

    let mut cash = params.initial_capital;
    let mut units = 0.0; // quantité de crypto détenue
    let mut entry: Option<(i64, f64, f64)> = None; // (date, prix, capital engagé)
    let mut trades = Vec::new();
    let mut equity = Vec::with_capacity(candles.len());
    let mut bars_in_market = 0usize;

    for (i, c) in candles.iter().enumerate() {
        if i > 0 {
            if let (Some(f0), Some(s0), Some(f1), Some(s1)) = (fast[i - 1], slow[i - 1], fast[i], slow[i]) {
                let golden_cross = f0 <= s0 && f1 > s1;
                let death_cross = f0 >= s0 && f1 < s1;

                if golden_cross && entry.is_none() {
                    let invested = cash;
                    units = cash * (1.0 - fee) / c.close;
                    cash = 0.0;
                    entry = Some((c.time, c.close, invested));
                } else if death_cross {
                    if let Some((t, p, invested)) = entry.take() {
                        cash = units * c.close * (1.0 - fee);
                        units = 0.0;
                        trades.push(Trade {
                            entry_time: t,
                            entry_price: p,
                            exit_time: c.time,
                            exit_price: c.close,
                            return_pct: (cash / invested - 1.0) * 100.0,
                            open: false,
                        });
                    }
                }
            }
        }
        if entry.is_some() {
            bars_in_market += 1;
        }
        equity.push(Point { time: c.time, value: cash + units * c.close });
    }

    // Position encore ouverte : valorisée au dernier cours (sans frais de sortie).
    if let (Some((t, p, invested)), Some(last)) = (entry, candles.last()) {
        trades.push(Trade {
            entry_time: t,
            entry_price: p,
            exit_time: last.time,
            exit_price: last.close,
            return_pct: (units * last.close / invested - 1.0) * 100.0,
            open: true,
        });
    }

    // Référence : acheter au premier jour et ne plus bouger.
    let buy_hold: Vec<Point> = match candles.first() {
        Some(first) => {
            let qty = params.initial_capital * (1.0 - fee) / first.close;
            candles.iter().map(|c| Point { time: c.time, value: qty * c.close }).collect()
        }
        None => Vec::new(),
    };

    let final_capital = equity.last().map_or(params.initial_capital, |p| p.value);
    let pct = |end: f64| (end / params.initial_capital - 1.0) * 100.0;
    let wins = trades.iter().filter(|t| t.return_pct > 0.0).count();

    let stats = Stats {
        initial_capital: params.initial_capital,
        final_capital,
        total_return_pct: pct(final_capital),
        buy_hold_return_pct: buy_hold.last().map_or(0.0, |p| pct(p.value)),
        max_drawdown_pct: max_drawdown_pct(&equity),
        trades: trades.len(),
        win_rate_pct: if trades.is_empty() { 0.0 } else { wins as f64 / trades.len() as f64 * 100.0 },
        exposure_pct: if candles.is_empty() { 0.0 } else { bars_in_market as f64 / candles.len() as f64 * 100.0 },
    };

    BacktestResult {
        fast_sma: to_points(&fast),
        slow_sma: to_points(&slow),
        trades,
        equity,
        buy_hold,
        stats,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn candles(closes: &[f64]) -> Vec<Candle> {
        closes
            .iter()
            .enumerate()
            .map(|(i, &c)| Candle { time: i as i64 * 86_400, open: c, high: c, low: c, close: c })
            .collect()
    }

    fn params(fast: usize, slow: usize) -> Params {
        Params { fast, slow, fee_bps: 0.0, initial_capital: 1000.0 }
    }

    #[test]
    fn sma_basique() {
        let s = sma(&[1.0, 2.0, 3.0, 4.0], 2);
        assert_eq!(s, vec![None, Some(1.5), Some(2.5), Some(3.5)]);
    }

    #[test]
    fn sma_periode_trop_longue() {
        assert!(sma(&[1.0, 2.0], 5).iter().all(Option::is_none));
    }

    #[test]
    fn drawdown() {
        let curve: Vec<Point> = [100.0, 120.0, 90.0, 130.0]
            .iter()
            .enumerate()
            .map(|(i, &v)| Point { time: i as i64, value: v })
            .collect();
        assert!((max_drawdown_pct(&curve) - 25.0).abs() < 1e-9);
    }

    #[test]
    fn achat_puis_vente_sur_croisements() {
        // Baisse, hausse franche (golden cross), puis chute (death cross).
        let prix = [10.0, 9.0, 8.0, 7.0, 8.0, 10.0, 12.0, 14.0, 12.0, 9.0, 6.0, 5.0];
        let r = run(&candles(&prix), params(2, 4));
        assert_eq!(r.trades.len(), 1);
        let t = &r.trades[0];
        assert!(!t.open);
        assert!(t.exit_time > t.entry_time);
        // Capital final cohérent avec le rendement du trade.
        let attendu = 1000.0 * (1.0 + t.return_pct / 100.0);
        assert!((r.stats.final_capital - attendu).abs() < 1e-6);
    }

    #[test]
    fn position_ouverte_valorisee_au_dernier_cours() {
        let prix = [10.0, 9.0, 8.0, 7.0, 8.0, 10.0, 12.0, 14.0, 16.0];
        let r = run(&candles(&prix), params(2, 4));
        assert_eq!(r.trades.len(), 1);
        assert!(r.trades[0].open);
        assert!(r.stats.total_return_pct > 0.0);
    }

    #[test]
    fn les_frais_reduisent_le_resultat() {
        let prix = [10.0, 9.0, 8.0, 7.0, 8.0, 10.0, 12.0, 14.0, 12.0, 9.0, 6.0, 5.0];
        let sans = run(&candles(&prix), params(2, 4));
        let avec = run(&candles(&prix), Params { fee_bps: 50.0, ..params(2, 4) });
        assert!(avec.stats.final_capital < sans.stats.final_capital);
    }

    #[test]
    fn buy_and_hold() {
        let r = run(&candles(&[100.0, 150.0, 200.0]), params(2, 3));
        assert!((r.stats.buy_hold_return_pct - 100.0).abs() < 1e-9);
    }
}

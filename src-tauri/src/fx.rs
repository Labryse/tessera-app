//! Prices in the language's own money: lira in Turkish, dollars in English.
//! Stores answer in dollars (Steam sells to Turkey in dollars too), so a price is
//! turned into lira with the European Central Bank's reference rates, from
//! Frankfurter (no key), at most twice a day.

use crate::{db, AppState};
use serde_json::{json, Value};

const URL: &str = "https://api.frankfurter.dev/v1/latest?base=USD";
const KEY: &str = "fx:usd";
const FRESH: i64 = 12 * 3600;

/// the currency prices are shown in
pub fn target() -> &'static str {
    crate::l("TRY", "USD")
}

/// the last rates, however old: {base: "USD", rates: {TRY: 51.1, …}, date}
pub fn cached(st: &AppState) -> Value {
    db::cache_get(&st.db.lock().unwrap(), KEY, i64::MAX / 4).unwrap_or(Value::Null)
}

/// the rates, asked again when older than half a day; the old ones when the service is away
pub async fn rates(st: &AppState) -> Value {
    if let Some(v) = db::cache_get(&st.db.lock().unwrap(), KEY, FRESH) {
        return v;
    }
    let fresh: Option<Value> = async {
        let v: Value = st.http.get(URL).send().await.ok()?.json().await.ok()?;
        v["rates"].as_object()?;
        Some(json!({ "base": "USD", "rates": v["rates"], "date": v["date"] }))
    }
    .await;
    match fresh {
        Some(v) => {
            let _ = db::cache_put(&st.db.lock().unwrap(), KEY, &v);
            v
        }
        None => cached(st),
    }
}

/// how many of `cur` make one dollar
fn per_usd(rates: &Value, cur: &str) -> Option<f64> {
    if cur == "USD" {
        return Some(1.0);
    }
    rates["rates"][cur].as_f64().filter(|r| *r > 0.0)
}

/// an amount in the currency prices are shown in; None when there is no rate for it
pub fn convert(rates: &Value, amount: f64, from: &str) -> Option<f64> {
    convert_to(rates, amount, from, target())
}

fn convert_to(rates: &Value, amount: f64, from: &str, to: &str) -> Option<f64> {
    if from == to {
        return Some(amount);
    }
    Some(amount / per_usd(rates, from)? * per_usd(rates, to)?)
}

/// a price as text, in the shown currency when a rate is known, otherwise as the store gave it
pub fn money(rates: &Value, amount: f64, from: &str) -> String {
    match convert(rates, amount, from) {
        Some(v) => text(v, target()),
        None => text(amount, from),
    }
}

pub fn text(amount: f64, cur: &str) -> String {
    match cur {
        "USD" => format!("${amount:.2}"),
        "EUR" => format!("€{amount:.2}"),
        "GBP" => format!("£{amount:.2}"),
        "TRY" if amount >= 100.0 => format!("₺{}", amount.round() as i64),
        "TRY" => format!("₺{amount:.2}").replace('.', ","),
        c => format!("{amount:.2} {c}"),
    }
}

/// the currency of a price Steam wrote out ("$9.99", "₺199,00", "9,99€")
pub fn guess(formatted: &str) -> &'static str {
    if formatted.contains('₺') || formatted.contains("TL") {
        "TRY"
    } else if formatted.contains('€') {
        "EUR"
    } else if formatted.contains('£') {
        "GBP"
    } else {
        "USD"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_through_the_dollar() {
        let r = json!({ "base": "USD", "rates": { "TRY": 50.0, "EUR": 0.5 } });
        assert_eq!(convert_to(&r, 2.0, "USD", "TRY"), Some(100.0));
        assert_eq!(convert_to(&r, 1.0, "EUR", "TRY"), Some(100.0));
        assert_eq!(convert_to(&r, 1.0, "EUR", "USD"), Some(2.0));
        assert_eq!(convert_to(&r, 3.0, "USD", "USD"), Some(3.0));
        assert_eq!(convert_to(&r, 1.0, "XYZ", "TRY"), None);
        assert_eq!(text(499.5, "TRY"), "₺500");
        assert_eq!(text(12.5, "TRY"), "₺12,50");
        assert_eq!(text(9.99, "USD"), "$9.99");
    }
}

//! Games given away for keeps: Epic's weekly free games (and the next ones), and
//! Steam games at 100% off. Both from the stores' own public pages, no keys.
//! Looked at every six hours with the wishlist; a new one is told once.

use crate::{db, AppState};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashSet;

const KEY: &str = "freeGames";
const SEEN: &str = "freeSeen";
pub const EVERY: i64 = 6 * 3600;

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Free {
    /// "epic:<offer id>" or "steam:<appid>"
    pub key: String,
    pub title: String,
    pub store: String,
    pub url: String,
    pub image: Option<String>,
    /// unix seconds
    pub starts: Option<i64>,
    pub ends: Option<i64>,
    /// not free yet: the next one Epic announced
    pub soon: bool,
}

/// "2026-12-10T16:00:00.000Z" → unix seconds
pub fn iso(s: &str) -> Option<i64> {
    let n = |a: usize, b: usize| s.get(a..b)?.parse::<i64>().ok();
    let (y, m, d, h, mi, se) = (n(0, 4)?, n(5, 7)?, n(8, 10)?, n(11, 13)?, n(14, 16)?, n(17, 19)?);
    // days from civil (Howard Hinnant)
    let y2 = if m <= 2 { y - 1 } else { y };
    let era = y2.div_euclid(400);
    let yoe = y2 - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(days * 86_400 + h * 3600 + mi * 60 + se)
}

fn epic_image(e: &Value) -> Option<String> {
    let imgs = e["keyImages"].as_array()?;
    ["OfferImageWide", "DieselStoreFrontWide", "Thumbnail", "OfferImageTall"]
        .iter()
        .find_map(|k| imgs.iter().find(|i| i["type"] == *k).and_then(|i| i["url"].as_str()).map(str::to_string))
}

fn epic_slug(e: &Value) -> Option<String> {
    let from = |a: &Value| a.as_array().and_then(|l| l.iter().find_map(|m| m["pageSlug"].as_str().filter(|s| !s.is_empty()).map(str::to_string)));
    from(&e["offerMappings"])
        .or_else(|| from(&e["catalogNs"]["mappings"]))
        .or_else(|| e["productSlug"].as_str().filter(|s| !s.is_empty() && *s != "[]").map(|s| s.trim_end_matches("/home").to_string()))
}

/// the giveaways in Epic's promotions feed: free now, and announced
pub fn parse_epic(v: &Value) -> Vec<Free> {
    let mut out = vec![];
    for e in v["data"]["Catalog"]["searchStore"]["elements"].as_array().into_iter().flatten() {
        let title = e["title"].as_str().unwrap_or("").to_string();
        // the mystery boxes of a sale have no page and no name worth showing
        if title.is_empty() || e["offerType"] == "OTHERS" {
            continue;
        }
        let Some(slug) = epic_slug(e) else { continue };
        let free_in = |list: &Value| {
            list.as_array()?.iter().flat_map(|g| g["promotionalOffers"].as_array().into_iter().flatten()).find(|o| o["discountSetting"]["discountPercentage"].as_i64() == Some(0)).cloned()
        };
        let (offer, soon) = match (free_in(&e["promotions"]["promotionalOffers"]), free_in(&e["promotions"]["upcomingPromotionalOffers"])) {
            (Some(o), _) => (o, false),
            (None, Some(o)) => (o, true),
            _ => continue,
        };
        out.push(Free {
            key: format!("epic:{}", e["id"].as_str().unwrap_or(&slug)),
            title,
            store: "epic".into(),
            url: format!("https://store.epicgames.com/p/{slug}"),
            image: epic_image(e),
            starts: offer["startDate"].as_str().and_then(iso),
            ends: offer["endDate"].as_str().and_then(iso),
            soon,
        });
    }
    out
}

/// Steam's search for paid games that cost nothing today
pub fn parse_steam(v: &Value) -> Vec<Free> {
    v["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|it| {
            let logo = it["logo"].as_str()?;
            let appid: u32 = logo.split("/apps/").nth(1)?.split('/').next()?.parse().ok()?;
            Some(Free {
                key: format!("steam:{appid}"),
                title: it["name"].as_str()?.to_string(),
                store: "steam".into(),
                url: format!("https://store.steampowered.com/app/{appid}"),
                image: Some(format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{appid}/header.jpg")),
                starts: None,
                ends: None,
                soon: false,
            })
        })
        .collect()
}

async fn get(http: &reqwest::Client, url: &str) -> Option<Value> {
    http.get(url).send().await.ok()?.error_for_status().ok()?.json().await.ok()
}

/// asks both stores; None when neither answered
pub async fn fetch(http: &reqwest::Client) -> Option<Vec<Free>> {
    let epic = get(http, "https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US").await;
    let steam = get(http, "https://store.steampowered.com/search/results/?maxprice=free&specials=1&category1=998&json=1&l=english&cc=US").await;
    if epic.is_none() && steam.is_none() {
        return None;
    }
    let mut out = epic.map(|v| parse_epic(&v)).unwrap_or_default();
    out.extend(steam.map(|v| parse_steam(&v)).unwrap_or_default());
    let now = db::now();
    out.retain(|f| f.ends.is_none_or(|e| e > now));
    Some(out)
}

pub fn saved(st: &AppState) -> Value {
    db::setting(&st.db.lock().unwrap(), KEY).unwrap_or(json!({ "items": [], "checkedAt": 0 }))
}

/// asks again; returns the list and the games that became free since last time
pub async fn refresh(st: &AppState) -> Result<(Value, Vec<Free>), String> {
    let list = fetch(&st.http).await.ok_or(crate::l("Mağazalara ulaşılamadı.", "Couldn't reach the stores."))?;
    let c = st.db.lock().unwrap();
    let mut seen: HashSet<String> = db::setting(&c, SEEN)
        .and_then(|v| v.as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()))
        .unwrap_or_default();
    let first = seen.is_empty();
    let fresh: Vec<Free> = list.iter().filter(|f| !f.soon && !seen.contains(&f.key)).cloned().collect();
    seen.extend(list.iter().filter(|f| !f.soon).map(|f| f.key.clone()));
    let mut keep: Vec<String> = seen.into_iter().collect();
    keep.sort();
    let keep: Vec<String> = keep.into_iter().rev().take(300).collect();
    let _ = db::set_setting(&c, SEEN, &json!(keep));
    if !first {
        for f in &fresh {
            let data = json!({ "store": f.store, "url": f.url, "ends": f.ends });
            crate::inbox::add(&c, &format!("free:{}", f.key), "free", &f.title, f.image.as_deref(), &data);
        }
    }
    let v = json!({ "items": list, "checkedAt": db::now() });
    db::set_setting(&c, KEY, &v).map_err(|e| e.to_string())?;
    // the very first look only learns what is already out there
    Ok((v, if first { vec![] } else { fresh }))
}

pub fn message(fresh: &[Free]) -> Option<(String, String)> {
    match fresh.len() {
        0 => None,
        1 => Some((crate::l("Ücretsiz oyun", "Free game").into(), crate::tr!("{} · {} şu an ücretsiz, senin olur", "{} · {} is free to keep right now", fresh[0].title, store_name(&fresh[0].store)))),
        n => Some((
            crate::l("Ücretsiz oyunlar", "Free games").into(),
            crate::tr!("{n} oyun şu an ücretsiz: {}", "{n} games are free right now: {}", fresh.iter().take(3).map(|f| f.title.as_str()).collect::<Vec<_>>().join(", ")),
        )),
    }
}

fn store_name(s: &str) -> &'static str {
    match s {
        "epic" => "Epic Games Store",
        _ => "Steam",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_dates() {
        assert_eq!(iso("1970-01-01T00:00:00.000Z"), Some(0));
        assert_eq!(iso("2026-12-10T16:00:00.000Z"), Some(1_796_918_400));
        assert_eq!(iso("2024-02-29T12:30:15Z"), Some(1_709_209_815));
    }

    #[test]
    fn epic_free_now_and_next() {
        let v = json!({"data": {"Catalog": {"searchStore": {"elements": [
            {"title": "Paid", "id": "a", "offerType": "BASE_GAME", "offerMappings": [{"pageSlug": "paid"}],
             "promotions": {"promotionalOffers": [{"promotionalOffers": [{"startDate": "2026-12-03T16:00:00.000Z", "endDate": "2026-12-10T16:00:00.000Z", "discountSetting": {"discountPercentage": 40}}]}], "upcomingPromotionalOffers": []}},
            {"title": "Now Free", "id": "b", "offerType": "BASE_GAME", "productSlug": "now-free/home", "keyImages": [{"type": "Thumbnail", "url": "t.jpg"}, {"type": "OfferImageWide", "url": "w.jpg"}],
             "promotions": {"promotionalOffers": [{"promotionalOffers": [{"startDate": "2026-12-03T16:00:00.000Z", "endDate": "2026-12-10T16:00:00.000Z", "discountSetting": {"discountPercentage": 0}}]}], "upcomingPromotionalOffers": []}},
            {"title": "Next Free", "id": "c", "offerType": "BASE_GAME", "catalogNs": {"mappings": [{"pageSlug": "next-free"}]},
             "promotions": {"promotionalOffers": [], "upcomingPromotionalOffers": [{"promotionalOffers": [{"startDate": "2026-12-10T16:00:00.000Z", "endDate": "2026-12-17T16:00:00.000Z", "discountSetting": {"discountPercentage": 0}}]}]}},
            {"title": "Mystery Game", "id": "d", "offerType": "OTHERS",
             "promotions": {"promotionalOffers": [], "upcomingPromotionalOffers": [{"promotionalOffers": [{"discountSetting": {"discountPercentage": 0}}]}]}},
            {"title": "No Promo", "id": "e", "offerType": "BASE_GAME", "promotions": null}
        ]}}}});
        let l = parse_epic(&v);
        assert_eq!(l.len(), 2);
        assert_eq!(l[0].title, "Now Free");
        assert_eq!(l[0].url, "https://store.epicgames.com/p/now-free");
        assert_eq!(l[0].image.as_deref(), Some("w.jpg"));
        assert!(!l[0].soon);
        assert_eq!(l[1].title, "Next Free");
        assert!(l[1].soon);
        assert_eq!(l[1].starts, Some(1_796_918_400));
    }

    #[test]
    fn steam_search_items() {
        let v = json!({"items": [{"name": "Call of Juarez: Gunslinger", "logo": "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/204450/capsule_sm_120.jpg?t=1"}, {"name": "x"}]});
        let l = parse_steam(&v);
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].key, "steam:204450");
        assert_eq!(l[0].url, "https://store.steampowered.com/app/204450");
    }
}

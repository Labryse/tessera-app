//! Finding new games: the best of a genre, games like one you have, and picks
//! from what you play. All of it from the Steam store's public endpoints (no
//! key): its tag list, its item details and its store query, which ranks a tag's
//! games by what sells. Tessera re-ranks them by how well they are reviewed and
//! how closely their tags match.

use crate::{db, AppState};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

const CDN: &str = "https://shared.akamai.steamstatic.com/store_item_assets/";
const ITEM_FRESH: i64 = 7 * 86400;
const QUERY_FRESH: i64 = 86400;
const TAGS_FRESH: i64 = 14 * 86400;

/// Steam's query sorts: what sells now, and the newest
const SORT_SELLERS: u32 = 12;
const SORT_TRENDING: u32 = 11;
const SORT_NEW: u32 = 10;

/// tags that say little about what a game is like (English names, as Steam's own list gives them)
const BROAD: &[&str] = &[
    "Singleplayer", "Multiplayer", "Indie", "Action", "Adventure", "Casual", "2D", "3D", "Great Soundtrack", "Atmospheric",
    "Early Access", "Free to Play", "Colorful", "Cute", "Funny", "Beautiful", "Family Friendly", "Controller", "Full controller support",
    "Steam Achievements", "Single-player", "First-Person", "Third Person", "Realistic", "Stylized", "Fantasy", "Sci-fi", "Story Rich",
    "Difficult", "Replay Value", "Classic", "Masterpiece", "Addictive", "Relaxing", "Simulation", "Strategy", "RPG", "Online Co-Op",
    "Co-op", "PvP", "PvE", "Massively Multiplayer", "Anime", "Pixel Graphics", "Retro", "Female Protagonist", "Violent", "Gore",
    "Nudity", "Sexual Content", "Mature", "Dark", "Psychological", "Emotional", "Comedy", "Exploration", "Character Customization",
    "Moddable", "Sandbox", "Physics", "Hand-drawn", "Cartoony", "Cartoon", "Minimalist", "Short", "Great for Beginners", "Choices Matter",
    "Multiple Endings", "Immersive Sim", "Open World", "Combat", "Shooter", "Puzzle", "Platformer", "Survival", "Horror", "Racing", "Sports",
];

// ---------------------------------------------------------------- the store's endpoints

async fn steam(st: &AppState, service: &str, input: &Value) -> Option<Value> {
    let url = format!("https://api.steampowered.com/{service}/v1/");
    let r = st.http.get(url).query(&[("input_json", input.to_string())]).send().await.ok()?;
    if !r.status().is_success() {
        return None;
    }
    r.json::<Value>().await.ok().map(|v| v["response"].clone())
}

fn context() -> Value {
    json!({ "language": crate::steam_lang(), "country_code": crate::country() })
}

fn data_request() -> Value {
    json!({ "include_assets": true, "include_reviews": true, "include_tag_count": 20, "include_all_purchase_options": true, "include_release": true })
}

/// every Steam tag: id → name in the language in use, and id → English name (for matching and the broad list)
pub async fn tags(st: &AppState) -> (HashMap<u32, String>, HashMap<u32, String>) {
    let mut out = (HashMap::new(), HashMap::new());
    for (lang, slot) in [(crate::steam_lang(), 0), ("english", 1)] {
        let key = format!("steam:tags:{lang}");
        let cached = db::cache_get(&st.db.lock().unwrap(), &key, TAGS_FRESH);
        let list = match cached {
            Some(v) => v,
            None => {
                let Ok(r) = st.http.get("https://api.steampowered.com/IStoreService/GetTagList/v1/").query(&[("language", lang)]).send().await else { continue };
                let Ok(v) = r.json::<Value>().await else { continue };
                let list = v["response"]["tags"].clone();
                if list.is_array() {
                    let _ = db::cache_put(&st.db.lock().unwrap(), &key, &list);
                }
                list
            }
        };
        let m: HashMap<u32, String> = list
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|t| Some((t["tagid"].as_u64()? as u32, t["name"].as_str()?.to_string())))
            .collect();
        if slot == 0 { out.0 = m } else { out.1 = m }
    }
    if out.0.is_empty() {
        out.0 = out.1.clone();
    }
    out
}

/// store details (art, tags, reviews, price) for Steam apps, a week at a time
pub async fn items(st: &AppState, ids: &[u32]) -> HashMap<u32, Value> {
    let mut out = HashMap::new();
    let mut ask = vec![];
    {
        let c = st.db.lock().unwrap();
        for &a in ids {
            match db::cache_get(&c, &format!("steam:item:{}:{a}", crate::country()), ITEM_FRESH) {
                Some(v) => { out.insert(a, v); }
                None => ask.push(a),
            }
        }
    }
    for chunk in ask.chunks(100) {
        let input = json!({ "ids": chunk.iter().map(|a| json!({ "appid": a })).collect::<Vec<_>>(), "context": context(), "data_request": data_request() });
        let Some(r) = steam(st, "IStoreBrowseService/GetItems", &input).await else { continue };
        let c = st.db.lock().unwrap();
        for it in r["store_items"].as_array().into_iter().flatten() {
            let Some(a) = it["appid"].as_u64().map(|a| a as u32) else { continue };
            let _ = db::cache_put(&c, &format!("steam:item:{}:{a}", crate::country()), it);
            out.insert(a, it.clone());
        }
    }
    out
}

fn query_key(tagids: &[u32], sort: u32, count: u32) -> String {
    let mut ids = tagids.to_vec();
    ids.sort_unstable();
    format!("steam:query:{}:{sort}:{count}:{}", ids.iter().map(u32::to_string).collect::<Vec<_>>().join(","), crate::country())
}

/// one store query over the network (no cache): games carrying all of these tags
async fn fetch_query(http: reqwest::Client, tagids: Vec<u32>, sort: u32, count: u32) -> Vec<Value> {
    let mut filters = json!({ "type_filters": { "include_games": true } });
    if !tagids.is_empty() {
        filters["tagids_must_match"] = json!(tagids.iter().map(|t| json!({ "tagids": [t] })).collect::<Vec<_>>());
    }
    let input = json!({ "query": { "start": 0, "count": count, "sort": sort, "filters": filters }, "context": context(), "data_request": data_request() });
    let Ok(r) = http.get("https://api.steampowered.com/IStoreQueryService/Query/v1/").query(&[("input_json", input.to_string())]).send().await else { return vec![] };
    let Ok(v) = r.json::<Value>().await else { return vec![] };
    v["response"]["store_items"].as_array().cloned().unwrap_or_default().into_iter().filter(|i| i["success"].as_i64() == Some(1) && i["visible"].as_bool() != Some(false)).collect()
}

/// games carrying all of these tags, in Steam's order for the sort
async fn query(st: &AppState, tagids: &[u32], sort: u32, count: u32) -> Vec<Value> {
    many(st, vec![tagids.to_vec()], sort, count).await.pop().unwrap_or_default()
}

/// several queries side by side, each answered from the day's cache when it can be
async fn many(st: &AppState, asks: Vec<Vec<u32>>, sort: u32, count: u32) -> Vec<Vec<Value>> {
    let mut out: Vec<Option<Vec<Value>>> = asks
        .iter()
        .map(|a| match db::cache_get(&st.db.lock().unwrap(), &query_key(a, sort, count), QUERY_FRESH) {
            Some(Value::Array(v)) => Some(v),
            _ => None,
        })
        .collect();
    let jobs: Vec<(usize, _)> = asks
        .iter()
        .enumerate()
        .filter(|(i, _)| out[*i].is_none())
        .map(|(i, a)| (i, tauri::async_runtime::spawn(fetch_query(st.http.clone(), a.clone(), sort, count))))
        .collect();
    for (i, j) in jobs {
        let list = j.await.unwrap_or_default();
        store(st, &query_key(&asks[i], sort, count), &list);
        out[i] = Some(list);
    }
    out.into_iter().map(Option::unwrap_or_default).collect()
}

fn store(st: &AppState, key: &str, list: &[Value]) {
    if !list.is_empty() {
        let key = key.to_string();
        let list = list.to_vec();
        let c = st.db.lock().unwrap();
        let _ = db::cache_put(&c, &key, &Value::Array(list.clone()));
        for it in &list {
            if let Some(a) = it["appid"].as_u64() {
                let _ = db::cache_put(&c, &format!("steam:item:{}:{a}", crate::country()), it);
            }
        }
    }
}

// ---------------------------------------------------------------- shaping and ranking

/// a picture of the item by its asset name ("header", "library_capsule", "library_hero")
pub fn asset(it: &Value, name: &str) -> Option<String> {
    let a = &it["assets"];
    let fmt = a["asset_url_format"].as_str()?;
    let file = a[name].as_str()?;
    Some(format!("{CDN}{}", fmt.replace("${FILENAME}", file)))
}

/// the art Tessera shows for a Steam app, with the old fixed paths as a fallback
pub fn art(it: &Value, appid: u32) -> Value {
    let old = |f: &str| format!("{CDN}steam/apps/{appid}/{f}");
    json!({
        "header": asset(it, "header").unwrap_or_else(|| old("header.jpg")),
        "capsule": asset(it, "library_capsule").or_else(|| asset(it, "library_capsule_2x")).unwrap_or_else(|| old("library_600x900.jpg")),
        "hero": asset(it, "library_hero").or_else(|| asset(it, "page_background")),
        "wide": asset(it, "main_capsule").unwrap_or_else(|| old("capsule_616x353.jpg")),
    })
}

fn reviews(it: &Value) -> (f64, f64) {
    let r = &it["reviews"]["summary_filtered"];
    (r["percent_positive"].as_f64().unwrap_or(0.0), r["review_count"].as_f64().unwrap_or(0.0))
}

/// how sure we can be that a game is good: the lower bound of its positive share,
/// so 95% of 40 reviews counts for less than 92% of 40,000
pub fn quality(pct: f64, n: f64) -> f64 {
    if n <= 0.0 {
        return 0.0;
    }
    let p = (pct / 100.0).clamp(0.0, 1.0);
    let z = 1.64_f64;
    let d = 1.0 + z * z / n;
    ((p + z * z / (2.0 * n) - z * ((p * (1.0 - p) + z * z / (4.0 * n)) / n).sqrt()) / d).max(0.0)
}

fn tag_ids(it: &Value) -> Vec<(u32, f64)> {
    it["tags"].as_array().into_iter().flatten().filter_map(|t| Some((t["tagid"].as_u64()? as u32, t["weight"].as_f64().unwrap_or(1.0)))).collect()
}

/// a card for the page: {appid, title, art, score, reviews, label, tags, price, released}
fn card(it: &Value, names: &HashMap<u32, String>, why: Option<&str>) -> Option<Value> {
    let appid = it["appid"].as_u64()? as u32;
    let (pct, n) = reviews(it);
    let p = &it["best_purchase_option"];
    let price = if it["is_free"].as_bool() == Some(true) {
        json!({ "free": true })
    } else if p.is_object() {
        json!({
            "final": p["formatted_final_price"], "original": p["formatted_original_price"], "cut": p["discount_pct"].as_i64().unwrap_or(0),
            "cents": p["final_price_in_cents"].as_str().and_then(|s| s.parse::<i64>().ok()).or(p["final_price_in_cents"].as_i64()),
            "originalCents": p["original_price_in_cents"].as_str().and_then(|s| s.parse::<i64>().ok()).or(p["original_price_in_cents"].as_i64()),
            "currency": crate::fx::guess(p["formatted_final_price"].as_str().unwrap_or("")),
        })
    } else {
        Value::Null
    };
    Some(json!({
        "appid": appid,
        "title": it["name"].as_str()?,
        "art": art(it, appid),
        "score": if n > 0.0 { json!(pct) } else { Value::Null },
        "reviews": n,
        "label": it["reviews"]["summary_filtered"]["review_score_label"],
        "tags": tag_ids(it).iter().filter_map(|(t, _)| names.get(t).cloned()).take(4).collect::<Vec<_>>(),
        "price": price,
        "released": it["release"]["steam_release_date"],
        "why": why,
    }))
}

/// the tags that say what a game is: broad ones (Indie, Singleplayer…) left out, strongest first
fn telling(tags: &[(u32, f64)], english: &HashMap<u32, String>) -> Vec<(u32, f64)> {
    let broad: HashSet<&str> = BROAD.iter().copied().collect();
    tags.iter().filter(|(t, _)| english.get(t).is_some_and(|n| !broad.contains(n.as_str()))).copied().collect()
}

/// tag ids for names as Tessera stores them (Turkish or English)
fn ids_for(names: &[String], local: &HashMap<u32, String>, english: &HashMap<u32, String>) -> Vec<u32> {
    let mut by: HashMap<String, u32> = HashMap::new();
    for (id, n) in local.iter().chain(english.iter()) {
        by.entry(n.to_lowercase()).or_insert(*id);
    }
    let mut out = vec![];
    for n in names {
        if let Some(id) = by.get(&n.to_lowercase()) {
            if !out.contains(id) {
                out.push(*id);
            }
        }
    }
    out
}

/// candidates scored by how many of the wanted tags they share (weighted) and how well they are reviewed
fn rank(pool: Vec<Value>, want: &HashMap<u32, f64>, skip: &HashSet<u32>, min_reviews: f64) -> Vec<(f64, Value)> {
    let total: f64 = want.values().sum::<f64>().max(1.0);
    let mut seen = HashSet::new();
    let mut out: Vec<(f64, Value)> = pool
        .into_iter()
        .filter_map(|it| {
            let a = it["appid"].as_u64()? as u32;
            if skip.contains(&a) || !seen.insert(a) {
                return None;
            }
            let (pct, n) = reviews(&it);
            if n < min_reviews {
                return None;
            }
            let theirs: HashSet<u32> = tag_ids(&it).iter().take(15).map(|(t, _)| *t).collect();
            let overlap: f64 = want.iter().filter(|(t, _)| theirs.contains(t)).map(|(_, w)| w).sum::<f64>() / total;
            let score = (0.35 + overlap) * (0.25 + quality(pct, n)) * (1.0 + (n.max(1.0)).log10() / 12.0);
            Some((score, it))
        })
        .collect();
    out.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    out
}

// ---------------------------------------------------------------- what the pages ask for

/// games like one: from its Steam tags, or from the genres and tags Tessera has for it
pub async fn similar(st: &AppState, appid: Option<u32>, names: Vec<String>, owned: Vec<u32>, count: usize) -> Value {
    let (local, english) = tags(st).await;
    let mut mine: Vec<(u32, f64)> = vec![];
    if let Some(a) = appid {
        if let Some(it) = items(st, &[a]).await.get(&a) {
            mine = tag_ids(it);
        }
    }
    if mine.is_empty() {
        mine = ids_for(&names, &local, &english).into_iter().enumerate().map(|(i, t)| (t, 100.0 / (1.0 + i as f64))).collect();
    }
    let core: Vec<(u32, f64)> = telling(&mine, &english).into_iter().take(6).collect();
    let core = if core.is_empty() { mine.iter().take(4).copied().collect() } else { core };
    if core.is_empty() {
        return json!({ "tags": [], "items": [] });
    }
    // the two strongest together, then each of the first three alone
    let mut asks: Vec<Vec<u32>> = vec![];
    if core.len() >= 2 {
        asks.push(vec![core[0].0, core[1].0]);
    }
    for (t, _) in core.iter().take(3) {
        asks.push(vec![*t]);
    }
    let pools = futures_join(st, asks, SORT_SELLERS, 100).await;
    let want: HashMap<u32, f64> = core.iter().copied().collect();
    let mut skip: HashSet<u32> = owned.into_iter().collect();
    if let Some(a) = appid {
        skip.insert(a);
    }
    let ranked = rank(pools, &want, &skip, 200.0);
    let items: Vec<Value> = ranked.iter().filter_map(|(_, it)| card(it, &local, None)).take(count).collect();
    json!({ "tags": core.iter().filter_map(|(t, _)| local.get(t).cloned()).take(4).collect::<Vec<_>>(), "items": items })
}

async fn futures_join(st: &AppState, asks: Vec<Vec<u32>>, sort: u32, count: u32) -> Vec<Value> {
    many(st, asks, sort, count).await.into_iter().flatten().collect()
}

/// picks from what the user plays: their games' tags, weighted by time and score
pub async fn for_you(st: &AppState, played: Vec<(u32, f64)>, owned: Vec<u32>) -> Value {
    let (local, english) = tags(st).await;
    let ids: Vec<u32> = played.iter().map(|(a, _)| *a).collect();
    let found = items(st, &ids).await;
    let mut profile: HashMap<u32, f64> = HashMap::new();
    for (a, w) in &played {
        let Some(it) = found.get(a) else { continue };
        for (i, (t, _)) in telling(&tag_ids(it), &english).into_iter().take(8).enumerate() {
            *profile.entry(t).or_default() += w / (1.0 + i as f64 * 0.35);
        }
    }
    // games the user waved away weigh negative: their tags count for less
    let mut top: Vec<(u32, f64)> = profile.into_iter().filter(|(_, w)| *w > 0.0).collect();
    top.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    top.truncate(8);
    if top.is_empty() {
        return json!({ "tags": [], "items": [] });
    }
    let asks: Vec<Vec<u32>> = top.iter().take(5).map(|(t, _)| vec![*t]).collect();
    let pools = futures_join(st, asks, SORT_SELLERS, 100).await;
    let want: HashMap<u32, f64> = top.iter().copied().collect();
    let skip: HashSet<u32> = owned.into_iter().collect();
    let ranked = rank(pools, &want, &skip, 500.0);
    let items: Vec<Value> = ranked
        .iter()
        .filter_map(|(_, it)| {
            // the strongest tag of yours this game carries, as the reason
            let theirs: HashSet<u32> = tag_ids(it).iter().map(|(t, _)| *t).collect();
            let why = top.iter().find(|(t, _)| theirs.contains(t)).and_then(|(t, _)| local.get(t));
            card(it, &local, why.map(String::as_str))
        })
        .take(36)
        .collect();
    json!({ "tags": top.iter().filter_map(|(t, _)| local.get(t).map(|n| json!({ "id": t, "name": n }))).collect::<Vec<_>>(), "items": items })
}

/// a tag (or several together) ranked one of three ways
pub async fn browse(st: &AppState, tagids: Vec<u32>, sort: &str, owned: Vec<u32>) -> Value {
    let (local, _) = tags(st).await;
    let skip: HashSet<u32> = owned.into_iter().collect();
    let pool = match sort {
        "new" => query(st, &tagids, SORT_NEW, 100).await,
        "trending" => query(st, &tagids, SORT_TRENDING, 100).await,
        _ => query(st, &tagids, SORT_SELLERS, 200).await,
    };
    let list: Vec<Value> = if sort == "best" {
        let mut r: Vec<(f64, Value)> = pool.into_iter().filter(|it| reviews(it).1 >= 300.0).map(|it| { let (p, n) = reviews(&it); (quality(p, n), it) }).collect();
        r.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        r.into_iter().map(|(_, it)| it).collect()
    } else {
        pool
    };
    let items: Vec<Value> = list.iter().filter(|it| it["appid"].as_u64().is_some_and(|a| !skip.contains(&(a as u32)))).filter_map(|it| card(it, &local, None)).take(60).collect();
    json!({ "items": items })
}

/// the genres worth a tile, each with the art of its best seller
/// (Action RPG, Open World, Souls-like, Metroidvania, Action Roguelike, Roguelike Deckbuilder, Survival,
/// Open World Survival Craft, Horror, City Builder, Colony Sim, Automation, Grand Strategy, Turn-Based Strategy,
/// FPS, Fighting, Racing, Sports, Puzzle, Platformer, Cozy, Farming Sim, Visual Novel, Online Co-Op)
pub const CATEGORIES: &[u32] = &[
    4231, 1695, 29482, 1628, 42804, 1091588, 1662, 1100689, 1667, 4328, 220585, 255534, 4364, 1741, 1663, 1743, 699, 701, 1664,
    1625, 97376, 87918, 3799, 3843,
];

pub async fn categories(st: &AppState) -> Value {
    let (local, _) = tags(st).await;
    let mut out = vec![];
    let pools = many(st, CATEGORIES.iter().map(|t| vec![*t]).collect(), SORT_SELLERS, 12).await;
    for (&t, pool) in CATEGORIES.iter().zip(pools) {
        let Some(name) = local.get(&t) else { continue };
        let best = pool.iter().filter(|it| reviews(it).1 >= 1000.0).max_by(|a, b| {
            let (pa, na) = reviews(a);
            let (pb, nb) = reviews(b);
            quality(pa, na).partial_cmp(&quality(pb, nb)).unwrap_or(std::cmp::Ordering::Equal)
        });
        let art = best.and_then(|it| it["appid"].as_u64().map(|a| art(it, a as u32)));
        out.push(json!({ "id": t, "name": name, "art": art }));
    }
    json!(out)
}

/// every tag, by name, for the long list
pub async fn all_tags(st: &AppState) -> Value {
    let (local, english) = tags(st).await;
    let broad: HashSet<&str> = ["Software", "Utilities", "Design & Illustration", "Video Production", "Audio Production", "Web Publishing", "Education", "Animation & Modeling", "Photo Editing", "Game Development", "Software Training", "Accounting"].into_iter().collect();
    let mut list: Vec<Value> = local
        .iter()
        .filter(|(id, _)| english.get(id).is_none_or(|n| !broad.contains(n.as_str())))
        .map(|(id, n)| json!({ "id": id, "name": n }))
        .collect();
    list.sort_by(|a, b| a["name"].as_str().unwrap_or("").to_lowercase().cmp(&b["name"].as_str().unwrap_or("").to_lowercase()));
    json!(list)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quality_prefers_many_reviews() {
        assert!(quality(92.0, 40000.0) > quality(95.0, 40.0));
        assert!(quality(80.0, 1000.0) > quality(60.0, 1000.0));
        assert_eq!(quality(90.0, 0.0), 0.0);
    }

    #[test]
    #[ignore = "asks the Steam store"]
    fn real_discovery() {
        let dir = std::env::temp_dir().join("tessera-discover-test");
        std::fs::create_dir_all(&dir).unwrap();
        let st = AppState {
            db: std::sync::Mutex::new(db::open(&dir.join("t.db")).unwrap()),
            http: reqwest::Client::builder().user_agent("Tessera/0.1 (game library)").build().unwrap(),
            tracker: crate::tracker::Tracker::new(true),
            dir: dir.clone(),
        };
        use tauri::async_runtime::block_on as rt;
        let t0 = std::time::Instant::now();
        let s: Value = rt(similar(&st, Some(1145360), vec![], vec![1145350], 20));
        println!("like Hades ({:?}) tags {}: {}", t0.elapsed(), s["tags"], s["items"].as_array().unwrap().iter().map(|c| format!("{} {}%", c["title"].as_str().unwrap(), c["score"])).collect::<Vec<_>>().join(" | "));
        assert!(s["items"].as_array().unwrap().len() >= 15);
        let s: Value = rt(similar(&st, None, vec!["Dövüş".into(), "2D Dövüş".into()], vec![], 20));
        println!("from Turkish tags {}: {}", s["tags"], s["items"].as_array().unwrap().iter().take(8).map(|c| c["title"].as_str().unwrap().to_string()).collect::<Vec<_>>().join(" | "));
        let b: Value = rt(browse(&st, vec![1743], "best", vec![]));
        println!("best fighting: {}", b["items"].as_array().unwrap().iter().take(10).map(|c| format!("{} {}%/{}", c["title"].as_str().unwrap(), c["score"], c["reviews"])).collect::<Vec<_>>().join(" | "));
        let f: Value = rt(for_you(&st, vec![(1145360, 40.0), (367520, 20.0), (1091500, 30.0)], vec![1145360, 367520, 1091500]));
        println!("for you {}: {}", f["tags"], f["items"].as_array().unwrap().iter().take(10).map(|c| format!("{} ({})", c["title"].as_str().unwrap(), c["why"])).collect::<Vec<_>>().join(" | "));
        let t1 = std::time::Instant::now();
        let c: Value = rt(categories(&st));
        println!("categories ({:?}): {}", t1.elapsed(), c.as_array().unwrap().iter().map(|x| format!("{}{}", x["name"].as_str().unwrap(), if x["art"].is_null() { " (no art)" } else { "" })).collect::<Vec<_>>().join(", "));
        println!("first card: {}", s["items"][0]);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn asset_paths() {
        let it = json!({ "assets": { "asset_url_format": "steam/apps/10/${FILENAME}?t=1", "header": "abc/header.jpg" } });
        assert_eq!(asset(&it, "header").as_deref(), Some("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/abc/header.jpg?t=1"));
        assert_eq!(art(&it, 10)["capsule"], "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/library_600x900.jpg");
    }
}

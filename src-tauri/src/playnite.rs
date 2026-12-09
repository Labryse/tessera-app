//! Reads a Playnite library so someone moving over keeps their playtimes,
//! categories, favourites, scores, notes and completion states.
//!
//! Playnite 10 keeps its library in LiteDB 4 files (`library/games.db`,
//! `categories.db`, …). The format is simple enough to read here: 4 KB pages,
//! data pages hold BSON documents, long documents continue on "extend" pages.
//! Nothing is ever written back to Playnite's files.

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

const PAGE: usize = 4096;
const HEAD: usize = 25;
const DATA: u8 = 4;
const EXTEND: u8 = 5;
const NONE: u32 = u32::MAX;

fn u16_at(b: &[u8], at: usize) -> Option<usize> {
    Some(u16::from_le_bytes(b.get(at..at + 2)?.try_into().ok()?) as usize)
}
fn u32_at(b: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}
fn i32_at(b: &[u8], at: usize) -> Option<i32> {
    Some(i32::from_le_bytes(b.get(at..at + 4)?.try_into().ok()?))
}
fn i64_at(b: &[u8], at: usize) -> Option<i64> {
    Some(i64::from_le_bytes(b.get(at..at + 8)?.try_into().ok()?))
}

/// a .NET Guid as Playnite writes it (Guid.ToByteArray: the first three groups little-endian)
fn guid(b: &[u8]) -> String {
    let h = |r: &[u8]| r.iter().map(|x| format!("{x:02x}")).collect::<String>();
    let rev = |r: &[u8]| r.iter().rev().map(|x| format!("{x:02x}")).collect::<String>();
    format!("{}-{}-{}-{}-{}", rev(&b[0..4]), rev(&b[4..6]), rev(&b[6..8]), h(&b[8..10]), h(&b[10..16]))
}

fn cstr(b: &[u8], at: usize) -> Option<(String, usize)> {
    let end = at + b.get(at..)?.iter().position(|&c| c == 0)?;
    Some((String::from_utf8_lossy(&b[at..end]).into_owned(), end + 1))
}

/// one BSON document; dates become unix seconds, Guids their usual text
fn bson(b: &[u8]) -> Option<Value> {
    let len = i32_at(b, 0)? as usize;
    if len < 5 || len > b.len() || b[len - 1] != 0 {
        return None;
    }
    let mut out = Map::new();
    let mut at = 4;
    while at < len - 1 {
        let kind = b[at];
        let (key, next) = cstr(b, at + 1)?;
        at = next;
        let v = match kind {
            0x01 => {
                let v = f64::from_le_bytes(b.get(at..at + 8)?.try_into().ok()?);
                at += 8;
                json!(v)
            }
            0x02 | 0x0D | 0x0E => {
                let n = i32_at(b, at)? as usize;
                let s = b.get(at + 4..at + 4 + n.checked_sub(1)?)?;
                at += 4 + n;
                Value::String(String::from_utf8_lossy(s).into_owned())
            }
            0x03 | 0x04 => {
                let n = i32_at(b, at)? as usize;
                let inner = bson(b.get(at..at + n)?)?;
                at += n;
                if kind == 0x04 {
                    Value::Array(inner.as_object()?.values().cloned().collect())
                } else {
                    inner
                }
            }
            0x05 => {
                let n = i32_at(b, at)? as usize;
                let sub = *b.get(at + 4)?;
                let raw = b.get(at + 5..at + 5 + n)?;
                at += 5 + n;
                if (sub == 3 || sub == 4) && n == 16 {
                    Value::String(guid(raw))
                } else {
                    Value::Null
                }
            }
            0x06 | 0x0A | 0x7F | 0xFF => Value::Null,
            0x07 => {
                at += 12;
                Value::Null
            }
            0x08 => {
                let v = *b.get(at)? != 0;
                at += 1;
                Value::Bool(v)
            }
            0x09 => {
                let ms = i64_at(b, at)?;
                at += 8;
                json!(ms.div_euclid(1000))
            }
            0x0B => {
                let (_, n1) = cstr(b, at)?;
                let (_, n2) = cstr(b, n1)?;
                at = n2;
                Value::Null
            }
            0x10 => {
                let v = i32_at(b, at)?;
                at += 4;
                json!(v)
            }
            0x11 | 0x12 => {
                let v = i64_at(b, at)?;
                at += 8;
                json!(v)
            }
            0x13 => {
                at += 16;
                Value::Null
            }
            _ => return None,
        };
        out.insert(key, v);
    }
    Some(Value::Object(out))
}

/// every document in a LiteDB 4 file
pub fn documents(file: &[u8]) -> Vec<Value> {
    let mut out = vec![];
    let pages = file.len() / PAGE;
    for p in 1..pages {
        let pg = &file[p * PAGE..(p + 1) * PAGE];
        if pg[4] != DATA {
            continue;
        }
        let count = u16_at(pg, 13).unwrap_or(0);
        let mut at = HEAD;
        for _ in 0..count {
            // block index, extend page, size
            let Some(ext) = u32_at(pg, at + 2) else { break };
            at += 2 + 4;
            let Some(size) = u16_at(pg, at) else { break };
            at += 2;
            let Some(chunk) = pg.get(at..at + size) else { break };
            at += size;
            let mut data = chunk.to_vec();
            let mut next = ext;
            let mut hops = 0;
            while next != NONE && hops < 20_000 {
                let Some(e) = file.get(next as usize * PAGE..(next as usize + 1) * PAGE) else { break };
                if e[4] != EXTEND {
                    break;
                }
                let n = u16_at(e, 13).unwrap_or(0).min(PAGE - HEAD);
                data.extend_from_slice(&e[HEAD..HEAD + n]);
                next = u32_at(e, 9).unwrap_or(NONE);
                hops += 1;
            }
            if let Some(doc) = bson(&data) {
                out.push(doc);
            }
        }
    }
    out
}

/// LiteDB 5 (a future Playnite) is laid out differently
fn version(file: &[u8]) -> Option<u8> {
    let tag = b"** This is a LiteDB file **";
    let head = file.get(..PAGE.min(file.len()))?;
    let at = head.windows(tag.len()).position(|w| w == tag)?;
    head.get(at + tag.len()).copied()
}

fn read(dir: &Path, name: &str) -> Result<Vec<Value>, String> {
    let path = dir.join(name);
    if !path.exists() {
        return Ok(vec![]);
    }
    let bytes = std::fs::read(&path).map_err(|_| {
        crate::l(
            "Playnite'ın kütüphanesi okunamadı. Playnite açıksa kapatıp tekrar dene.",
            "Couldn't read Playnite's library. If Playnite is open, close it and try again.",
        )
        .to_string()
    })?;
    if version(&bytes).is_some_and(|v| v != 7) {
        return Err(crate::l("Bu Playnite sürümünün kütüphane biçimi henüz desteklenmiyor.", "This Playnite version's library format isn't supported yet.").into());
    }
    Ok(documents(&bytes))
}

fn names(dir: &Path, file: &str) -> HashMap<String, String> {
    read(dir, file)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|d| Some((d["_id"].as_str()?.to_lowercase(), d["Name"].as_str()?.to_string())))
        .collect()
}

/// Playnite's library plugins, mapped to the stores Tessera knows
fn store_of(plugin: &str) -> Option<&'static str> {
    Some(match plugin.to_lowercase().as_str() {
        "cb91dfc9-b977-43bf-8e70-55f46e410fab" => "steam",
        "00000002-dbd1-46c6-b5d0-b1ba559d10e4" => "epic",
        "aebe8b7c-6dc3-4a66-af31-e7375c6b5e9e" => "gog",
        "7e4fbb5e-2ae3-48d4-8ba0-6b30e7a4e287" => "xbox",
        "e3c26a3d-d695-4cb7-a769-5ff7612c7edd" => "battlenet",
        "85dd7072-2f20-4e76-a007-41035e390724" => "ea",
        "c2f038e5-8b92-4877-91f1-da9094155fc5" => "ubisoft",
        _ => return None,
    })
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PnGame {
    pub id: String,
    pub name: String,
    /// a store Tessera knows, or None for Playnite's own and other libraries
    pub store: Option<String>,
    pub game_id: String,
    pub minutes: i64,
    pub last_played: Option<i64>,
    pub added: Option<i64>,
    pub favorite: bool,
    pub hidden: bool,
    /// 0–100
    pub score: Option<i64>,
    pub notes: Option<String>,
    pub categories: Vec<String>,
    pub tags: Vec<String>,
    pub status: Option<String>,
    pub installed: bool,
    pub install_dir: Option<String>,
    /// a plain exe to start it, for games no store launches
    pub exe: Option<String>,
    pub platforms: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PnLibrary {
    pub folder: String,
    pub games: Vec<PnGame>,
}

fn list(d: &Value, key: &str, map: &HashMap<String, String>) -> Vec<String> {
    d[key]
        .as_array()
        .map(|a| a.iter().filter_map(|x| map.get(&x.as_str()?.to_lowercase()).cloned()).collect())
        .unwrap_or_default()
}

fn text(d: &Value, key: &str) -> Option<String> {
    d[key].as_str().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
}

fn exe_of(d: &Value, dir: Option<&str>) -> Option<String> {
    for a in d["GameActions"].as_array()? {
        let kind = &a["Type"];
        let file = kind.as_i64() == Some(0) || kind.as_str() == Some("File");
        if !file || a["IsPlayAction"].as_bool() == Some(false) {
            continue;
        }
        let path = a["Path"].as_str()?.replace("{InstallDir}", dir.unwrap_or(""));
        if path.to_lowercase().ends_with(".exe") && Path::new(&path).is_absolute() {
            return Some(path);
        }
    }
    None
}

pub fn games(dir: &Path) -> Result<Vec<PnGame>, String> {
    let docs = read(dir, "games.db")?;
    let cats = names(dir, "categories.db");
    let tags = names(dir, "tags.db");
    let states = names(dir, "completionstatuses.db");
    let plats = names(dir, "platforms.db");
    let mut out = vec![];
    for d in docs {
        let (Some(id), Some(name)) = (d["_id"].as_str(), text(&d, "Name")) else { continue };
        let install_dir = text(&d, "InstallDirectory");
        let status = d["CompletionStatusId"]
            .as_str()
            .and_then(|s| states.get(&s.to_lowercase()).cloned())
            // Playnite 8 kept it as a plain word
            .or_else(|| text(&d, "CompletionStatus"));
        let store = d["PluginId"].as_str().and_then(store_of).map(str::to_string);
        out.push(PnGame {
            id: id.to_lowercase(),
            exe: if store.is_none() { exe_of(&d, install_dir.as_deref()) } else { None },
            name,
            store,
            game_id: d["GameId"].as_str().unwrap_or("").to_string(),
            minutes: d["Playtime"].as_f64().map(|s| (s / 60.0).round() as i64).unwrap_or(0).max(0),
            last_played: d["LastActivity"].as_i64().filter(|t| *t > 0),
            added: d["Added"].as_i64().filter(|t| *t > 0),
            favorite: d["Favorite"].as_bool().unwrap_or(false),
            hidden: d["Hidden"].as_bool().unwrap_or(false),
            score: d["UserScore"].as_f64().map(|s| s.round() as i64).filter(|s| (0..=100).contains(s)),
            notes: text(&d, "Notes"),
            categories: list(&d, "CategoryIds", &cats),
            tags: list(&d, "TagIds", &tags),
            status,
            installed: d["IsInstalled"].as_bool().unwrap_or(false),
            install_dir,
            platforms: list(&d, "PlatformIds", &plats),
        });
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

/// where Playnite keeps its library: config.json may point elsewhere; a portable
/// copy keeps it next to Playnite.exe
pub fn library_dir(picked: Option<&str>) -> Option<PathBuf> {
    let mut roots: Vec<PathBuf> = vec![];
    if let Some(p) = picked {
        roots.push(PathBuf::from(p));
    } else if let Ok(app) = std::env::var("APPDATA") {
        roots.push(Path::new(&app).join("Playnite"));
    }
    for root in roots {
        if root.join("games.db").exists() {
            return Some(root);
        }
        if let Ok(cfg) = std::fs::read_to_string(root.join("config.json")) {
            if let Some(db) = serde_json::from_str::<Value>(cfg.trim_start_matches('\u{feff}')).ok().and_then(|v| v["DatabasePath"].as_str().map(str::to_string)) {
                let app = std::env::var("APPDATA").unwrap_or_default();
                let expanded = db.replace("%AppData%", &app).replace("%APPDATA%", &app);
                let p = if Path::new(&expanded).is_absolute() { PathBuf::from(expanded) } else { root.join(expanded) };
                if p.join("games.db").exists() {
                    return Some(p);
                }
            }
        }
        let lib = root.join("library");
        if lib.join("games.db").exists() {
            return Some(lib);
        }
    }
    None
}

/// a game from Playnite that isn't in the library yet
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewGame {
    pub id: String,
    pub name: String,
    pub store: Option<String>,
    pub game_id: String,
    pub minutes: i64,
    pub last_played: Option<i64>,
    pub added: Option<i64>,
    pub installed: bool,
    pub install_dir: Option<String>,
    pub exe: Option<String>,
    pub user: Value,
}

/// adds them with what the user kept in Playnite; store data comes later by name
pub fn add(c: &rusqlite::Connection, list: &[NewGame]) -> rusqlite::Result<usize> {
    let mut added = 0;
    let now = crate::db::now();
    for g in list {
        let (platform, ext) = match g.store.as_deref() {
            Some(s) if !g.game_id.is_empty() => (s.to_string(), g.game_id.clone()),
            _ => ("local".to_string(), format!("pn-{}", g.id)),
        };
        let id = format!("{platform}:{ext}");
        let mut meta = json!({});
        if let Some(exe) = &g.exe {
            meta["launch"] = json!(format!("exe:{exe}"));
        }
        let n = c.execute(
            "INSERT OR IGNORE INTO games (id, platform, external_id, title, installed, install_dir, size_bytes, playtime_min,
                                         last_played, meta_json, user_json, added_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8, ?9, ?10, ?11, ?12)",
            rusqlite::params![
                id,
                platform,
                ext,
                g.name,
                (g.installed && (g.store.is_some() || g.exe.is_some())) as i64,
                g.install_dir,
                g.minutes,
                g.last_played,
                meta.to_string(),
                g.user.to_string(),
                g.added.unwrap_or(now),
                now
            ],
        )?;
        added += n;
    }
    Ok(added)
}

/// Playnite's playtimes for games already here: the larger count wins, nothing goes down
pub fn times(c: &rusqlite::Connection, items: &[(String, i64, Option<i64>)]) -> rusqlite::Result<usize> {
    let mut n = 0;
    for (id, minutes, last) in items {
        n += c.execute(
            "UPDATE games SET playtime_min = MAX(playtime_min, ?2),
                    last_played = NULLIF(MAX(COALESCE(last_played, 0), COALESCE(?3, 0)), 0)
             WHERE id = ?1 AND (playtime_min < ?2 OR COALESCE(last_played, 0) < COALESCE(?3, 0))",
            rusqlite::params![id, minutes, last],
        )?;
    }
    Ok(n)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn doc(fields: &[(&str, Vec<u8>, u8)]) -> Vec<u8> {
        let mut body = vec![];
        for (k, v, t) in fields {
            body.push(*t);
            body.extend_from_slice(k.as_bytes());
            body.push(0);
            body.extend_from_slice(v);
        }
        let mut out = ((body.len() + 5) as i32).to_le_bytes().to_vec();
        out.extend(body);
        out.push(0);
        out
    }
    fn s(v: &str) -> Vec<u8> {
        let mut out = ((v.len() + 1) as i32).to_le_bytes().to_vec();
        out.extend_from_slice(v.as_bytes());
        out.push(0);
        out
    }

    #[test]
    fn reads_bson_with_guids_dates_and_lists() {
        let g = [0x33u8, 0x22, 0x11, 0x00, 0x55, 0x44, 0x77, 0x66, 0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff];
        let mut bin = 16i32.to_le_bytes().to_vec();
        bin.push(4);
        bin.extend_from_slice(&g);
        let arr = doc(&[("0", s("a"), 2), ("1", s("b"), 2)]);
        let d = doc(&[("_id", bin, 5), ("Name", s("Örnek"), 2), ("Added", 1_700_000_000_123i64.to_le_bytes().to_vec(), 9), ("L", arr, 4), ("P", 7200i64.to_le_bytes().to_vec(), 0x12)]);
        let v = bson(&d).unwrap();
        assert_eq!(v["_id"], "00112233-4455-6677-8899-aabbccddeeff");
        assert_eq!(v["Name"], "Örnek");
        assert_eq!(v["Added"], 1_700_000_000);
        assert_eq!(v["L"], json!(["a", "b"]));
        assert_eq!(v["P"], 7200);
    }

    #[test]
    fn follows_extend_pages() {
        let long = "x".repeat(6000);
        let d = doc(&[("Name", s(&long), 2)]);
        let mut file = vec![0u8; PAGE * 4];
        // page 1: a data block holding the first 100 bytes, continuing on page 2 then 3
        let p1 = &mut file[PAGE..2 * PAGE];
        p1[4] = DATA;
        p1[13..15].copy_from_slice(&1u16.to_le_bytes());
        let mut at = HEAD;
        p1[at + 2..at + 6].copy_from_slice(&2u32.to_le_bytes());
        at += 2 + 4;
        p1[at..at + 2].copy_from_slice(&100u16.to_le_bytes());
        at += 2;
        p1[at..at + 100].copy_from_slice(&d[..100]);
        let rest = &d[100..];
        let first = (PAGE - HEAD).min(rest.len());
        let p2 = &mut file[2 * PAGE..3 * PAGE];
        p2[4] = EXTEND;
        p2[9..13].copy_from_slice(&3u32.to_le_bytes());
        p2[13..15].copy_from_slice(&(first as u16).to_le_bytes());
        p2[HEAD..HEAD + first].copy_from_slice(&rest[..first]);
        let p3 = &mut file[3 * PAGE..4 * PAGE];
        p3[4] = EXTEND;
        p3[9..13].copy_from_slice(&NONE.to_le_bytes());
        p3[13..15].copy_from_slice(&((rest.len() - first) as u16).to_le_bytes());
        p3[HEAD..HEAD + rest.len() - first].copy_from_slice(&rest[first..]);
        let docs = documents(&file);
        assert_eq!(docs.len(), 1);
        assert_eq!(docs[0]["Name"].as_str().unwrap().len(), 6000);
    }
}

#[cfg(test)]
mod real_file {
    /// a library written by LiteDB 4.1.4 itself; set PLAYNITE_SAMPLE to its folder
    #[test]
    fn reads_a_litedb_library() {
        let Ok(dir) = std::env::var("PLAYNITE_SAMPLE") else { return };
        let games = super::games(std::path::Path::new(&dir)).unwrap();
        assert_eq!(games.len(), 121);
        let s = games.iter().find(|g| g.name == "Steam Oyunu").unwrap();
        assert_eq!(s.store.as_deref(), Some("steam"));
        assert_eq!(s.game_id, "620");
        assert_eq!(s.minutes, 121);
        assert_eq!(s.notes.as_ref().unwrap().len(), 9000);
        assert_eq!(s.categories, vec!["Favori RPG'ler"]);
        assert_eq!(s.tags, vec!["Co-op"]);
        assert_eq!(s.status.as_deref(), Some("Beaten"));
        assert_eq!(s.platforms, vec!["PC (Windows)"]);
        assert_eq!(s.last_played, Some(1714564800));
        let m = games.iter().find(|g| g.name == "Elle eklenen 7").unwrap();
        assert_eq!(m.exe.as_deref(), Some(r"C:\Games\X7\game.exe"));
        assert_eq!(m.status.as_deref(), Some("Beklemede"));
        assert_eq!(m.minutes, 70);
    }
}

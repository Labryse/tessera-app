//! Nintendo Switch games. There is no public list of dumps to match a file
//! against, so a game is known by its title id: from the file name
//! ("Name [0100…000][v0].nsp"), or from the ticket inside an NSP, whose name is
//! the rights id and starts with the title id. Nothing is decrypted.
//! Names, text and art come from api.nlib.cc by that id.

use crate::retro::Rom;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};

const EXTS: &[&str] = &["nsp", "xci", "nsz", "xcz"];
const API: &str = "https://api.nlib.cc/nx";
const FRESH: i64 = 30 * 86400;

fn is_hex16(s: &str) -> bool {
    s.len() == 16 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

/// "Game [0100ABCD12340000][v0]" → "0100ABCD12340000"
pub fn id_in_name(name: &str) -> Option<String> {
    name.split(|c: char| !c.is_ascii_alphanumeric())
        .find(|w| is_hex16(w) && w.starts_with("01"))
        .map(str::to_uppercase)
}

/// the title id from an NSP's (or NSZ's) ticket: the PFS0 file list is not encrypted
pub fn id_in_nsp(path: &Path) -> Option<String> {
    let mut f = std::fs::File::open(path).ok()?;
    let mut head = [0u8; 16];
    f.read_exact(&mut head).ok()?;
    if &head[..4] != b"PFS0" {
        return None;
    }
    let n = u32::from_le_bytes(head[4..8].try_into().ok()?) as usize;
    let strings = u32::from_le_bytes(head[8..12].try_into().ok()?) as usize;
    if n == 0 || n > 4096 || strings > 1 << 20 {
        return None;
    }
    let mut rest = vec![0u8; n * 24 + strings];
    f.read_exact(&mut rest).ok()?;
    let table = &rest[n * 24..];
    table
        .split(|b| *b == 0)
        .filter_map(|s| std::str::from_utf8(s).ok())
        .filter_map(|s| s.to_lowercase().strip_suffix(".tik").map(str::to_string))
        .find(|stem| stem.len() == 32 && stem.bytes().all(|b| b.is_ascii_hexdigit()))
        .map(|stem| stem[..16].to_uppercase())
}

/// updates end in 800 and add-ons count up from 001; only the base game is a game
pub fn is_base(id: &str) -> bool {
    u64::from_str_radix(id, 16).is_ok_and(|n| n & 0xFFF == 0)
}

/// "The_Game [0100…][v0] (USA)" → "The Game"
pub fn clean(stem: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in stem.chars() {
        match c {
            '[' | '(' => depth += 1,
            ']' | ')' => depth = (depth - 1).max(0),
            _ if depth == 0 => out.push(if c == '_' { ' ' } else { c }),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ").trim_end_matches(['-', ' ']).to_string()
}

fn tidy(name: &str) -> String {
    name.replace(['™', '®', '©'], "").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// one entry per base game: updates and add-ons sitting next to it are left out
pub fn find(files: Vec<PathBuf>) -> Vec<Rom> {
    let ext = |p: &Path| p.extension().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mut seen = HashSet::new();
    let mut out = vec![];
    for p in files.into_iter().filter(|p| EXTS.contains(&ext(p).as_str())) {
        let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
        let e = ext(&p);
        let id = id_in_name(&stem).or_else(|| if e == "nsp" || e == "nsz" { id_in_nsp(&p) } else { None });
        if id.as_deref().is_some_and(|i| !is_base(i)) {
            continue;
        }
        let key = id.clone().unwrap_or_else(|| clean(&stem).to_lowercase());
        if !seen.insert(key) {
            continue;
        }
        let size = std::fs::metadata(&p).map(|m| m.len() as i64).unwrap_or(0);
        out.push(Rom { path: p, size, crc: None, title_id: id });
    }
    out
}

/// what api.nlib.cc knows about each title id, kept for a month
pub async fn lookup(st: &crate::AppState, roms: &[Rom]) -> HashMap<String, Value> {
    let mut out = HashMap::new();
    let mut want = vec![];
    for id in roms.iter().filter_map(|r| r.title_id.clone()) {
        let key = format!("nx:{id}");
        match crate::db::cache_get(&st.db.lock().unwrap(), &key, FRESH) {
            Some(v) => { out.insert(id, v); }
            None => want.push(id),
        }
    }
    for chunk in want.chunks(8) {
        let jobs: Vec<_> = chunk
            .iter()
            .map(|id| {
                let http = st.http.clone();
                let id = id.clone();
                tauri::async_runtime::spawn(async move {
                    let r = http.get(format!("{API}/{id}")).timeout(std::time::Duration::from_secs(15)).send().await.ok()?;
                    // 404 is an answer (remembered); a server or network error is not
                    let v: Value = match r.status() {
                        s if s.is_success() => r.json().await.ok()?,
                        reqwest::StatusCode::NOT_FOUND => json!({ "missing": true }),
                        _ => return None,
                    };
                    Some((id, v))
                })
            })
            .collect();
        for j in jobs {
            if let Ok(Some((id, v))) = j.await {
                let _ = crate::db::cache_put(&st.db.lock().unwrap(), &format!("nx:{id}"), &v);
                out.insert(id, v);
            }
        }
    }
    out.retain(|_, v| v["name"].is_string());
    out
}

fn https(u: &Value) -> Value {
    u.as_str().map(|s| json!(s.replacen("http://", "https://", 1))).unwrap_or(Value::Null)
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

/// fills a Switch game's meta from what the title id told us
pub fn apply(m: &mut Value, id: &str, info: &Value) -> String {
    let name = tidy(info["name"].as_str().unwrap_or_default());
    let text = info["description"].as_str().unwrap_or_default().trim();
    let paras: Vec<&str> = text.split('\n').map(str::trim).filter(|p| !p.is_empty()).collect();
    let shots: Vec<Value> = info["screens"]["screenshots"].as_array().map(|a| a.iter().map(https).collect()).unwrap_or_default();
    m["name"] = json!(name);
    m["cover"] = https(&info["icon"]);
    m["hero"] = https(&info["banner"]);
    m["screenshots"] = json!(shots);
    if let Some(p) = paras.first() {
        m["short"] = json!(p);
        m["aboutHtml"] = json!(paras.iter().map(|p| format!("<p>{}</p>", esc(p))).collect::<String>());
    }
    if let Some(d) = info["developer"].as_str() {
        m["developers"] = json!([d]);
    }
    if let Some(p) = info["publisher"].as_str() {
        m["publishers"] = json!([p]);
    }
    if let Some(r) = info["releaseDate"].as_str() {
        m["release"] = json!(r);
    }
    let genres: Vec<&str> = info["category"].as_array().map(|a| a.iter().filter_map(Value::as_str).filter(|g| *g != "Other").collect()).unwrap_or_default();
    if !genres.is_empty() {
        m["genres"] = json!(genres);
    }
    m["rom"]["match"] = json!({ "db": "Nintendo eShop", "titleId": id });
    m["rom"]["dbName"] = json!(name);
    m["rom"]["titleId"] = json!(id);
    name
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_and_ids() {
        assert_eq!(id_in_name("The Legend of Zelda Breath of the Wild [01007EF00011E000][v0]").as_deref(), Some("01007EF00011E000"));
        assert_eq!(id_in_name("Some Game (USA)"), None);
        assert!(is_base("01007EF00011E000"));
        assert!(!is_base("01007EF00011E800"));
        assert!(!is_base("01007EF00011F001"));
        assert_eq!(clean("The_Legend of Zelda [01007EF00011E000][v0] (USA)"), "The Legend of Zelda");
        assert_eq!(tidy("The Legend of Zelda™: Breath of the Wild"), "The Legend of Zelda: Breath of the Wild");
    }

    #[test]
    fn reads_the_ticket_of_an_nsp() {
        let names = b"0123456789abcdef0123456789abcdef.nca\x0001007ef00011e0000000000000000004.tik\x00\x00\x00";
        let mut b = b"PFS0".to_vec();
        b.extend(2u32.to_le_bytes());
        b.extend((names.len() as u32).to_le_bytes());
        b.extend(0u32.to_le_bytes());
        b.extend(vec![0u8; 48]);
        b.extend(names);
        let p = std::env::temp_dir().join("tessera-test.nsp");
        std::fs::write(&p, &b).unwrap();
        assert_eq!(id_in_nsp(&p).as_deref(), Some("01007EF00011E000"));
        let _ = std::fs::remove_file(p);
    }
}

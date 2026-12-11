//! The bell: wishlist sales and releases, wishlist games that got cheaper, and games
//! given away, kept until the user ticks them off. Each note is written once (by its
//! key), so the same sale does not come back every time prices are asked again.
//! The window writes the words itself from `data`, in the language and money in use.

use crate::db;
use rusqlite::{params, Connection};
use serde_json::{json, Value};

const KEEP: i64 = 200;

pub fn create(c: &Connection) -> rusqlite::Result<()> {
    c.execute_batch(
        "CREATE TABLE IF NOT EXISTS inbox (
            id    INTEGER PRIMARY KEY AUTOINCREMENT,
            key   TEXT NOT NULL UNIQUE,
            kind  TEXT NOT NULL,
            name  TEXT NOT NULL,
            art   TEXT,
            data  TEXT NOT NULL,
            at    INTEGER NOT NULL,
            read  INTEGER NOT NULL DEFAULT 0,
            gone  INTEGER NOT NULL DEFAULT 0
        );",
    )
}

/// writes a note unless one with this key is there; true when it is new
pub fn add(c: &Connection, key: &str, kind: &str, name: &str, art: Option<&str>, data: &Value) -> bool {
    let n = c
        .execute(
            "INSERT OR IGNORE INTO inbox (key, kind, name, art, data, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![key, kind, name, art, data.to_string(), db::now()],
        )
        .unwrap_or(0);
    if n > 0 {
        let _ = c.execute(
            "DELETE FROM inbox WHERE id NOT IN (SELECT id FROM inbox ORDER BY at DESC, id DESC LIMIT ?1)",
            params![KEEP],
        );
    }
    n > 0
}

/// the newest notes first
pub fn list(c: &Connection) -> Value {
    let Ok(mut q) = c.prepare("SELECT id, kind, name, art, data, at, read FROM inbox WHERE gone = 0 ORDER BY at DESC, id DESC LIMIT 100") else {
        return json!([]);
    };
    let rows = q.query_map([], |r| {
        let data: String = r.get(4)?;
        Ok(json!({
            "id": r.get::<_, i64>(0)?,
            "kind": r.get::<_, String>(1)?,
            "name": r.get::<_, String>(2)?,
            "art": r.get::<_, Option<String>>(3)?,
            "data": serde_json::from_str::<Value>(&data).unwrap_or(Value::Null),
            "at": r.get::<_, i64>(5)?,
            "read": r.get::<_, i64>(6)? != 0,
        }))
    });
    json!(rows.map(|r| r.flatten().collect::<Vec<_>>()).unwrap_or_default())
}

/// ticks one note off, or all of them
pub fn read(c: &Connection, id: Option<i64>) -> rusqlite::Result<()> {
    match id {
        Some(id) => c.execute("UPDATE inbox SET read = 1 WHERE id = ?1", params![id])?,
        None => c.execute("UPDATE inbox SET read = 1 WHERE read = 0 AND gone = 0", [])?,
    };
    Ok(())
}

/// puts a note back as unread
pub fn unread(c: &Connection, id: i64) -> rusqlite::Result<()> {
    c.execute("UPDATE inbox SET read = 0 WHERE id = ?1", params![id])?;
    Ok(())
}

/// hides the notes already read (their keys stay, so they are not written again)
pub fn clear_read(c: &Connection) -> rusqlite::Result<()> {
    c.execute("UPDATE inbox SET gone = 1 WHERE read = 1", [])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_each_note_once_and_ticks_it_off() {
        let c = Connection::open_in_memory().unwrap();
        create(&c).unwrap();
        assert!(add(&c, "sale:1:50", "sale", "A", None, &json!({ "discount": 50 })));
        assert!(!add(&c, "sale:1:50", "sale", "A", None, &json!({ "discount": 50 })));
        assert!(add(&c, "free:x", "free", "B", Some("https://x"), &json!({})));
        let l = list(&c);
        assert_eq!(l.as_array().unwrap().len(), 2);
        assert_eq!(l[0]["read"], false);
        let id = l[0]["id"].as_i64().unwrap();
        read(&c, Some(id)).unwrap();
        assert_eq!(list(&c).as_array().unwrap().iter().filter(|n| n["read"] == true).count(), 1);
        read(&c, None).unwrap();
        clear_read(&c).unwrap();
        assert!(list(&c).as_array().unwrap().is_empty());
        // a cleared sale does not come back
        assert!(!add(&c, "sale:1:50", "sale", "A", None, &json!({})));
    }
}

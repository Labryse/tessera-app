//! Daily copies of the database. Once a day, while Tessera runs, a healthy database
//! is copied into `snapshots`; the newest seven are kept. Going back to one is done
//! at the next start, before anything opens the database, and the copy that was in
//! use is set aside first, so a restore can itself be undone.

use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::path::{Path, PathBuf};

const KEEP: usize = 7;
/// a little under a day, so a start at the same hour each day still takes one
const EVERY: i64 = 20 * 3600;
const MARKER: &str = "restore-pending";

pub fn folder(dir: &Path) -> PathBuf {
    dir.join("snapshots")
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub file: String,
    /// unix seconds
    pub at: i64,
    pub bytes: u64,
    pub games: Option<i64>,
}

/// the time a snapshot file was taken, from its name: tessera-<unix seconds>.db
fn stamp(name: &str) -> Option<i64> {
    name.strip_prefix("tessera-")?.strip_suffix(".db")?.parse().ok()
}

fn files(dir: &Path) -> Vec<(i64, PathBuf)> {
    let mut v: Vec<(i64, PathBuf)> = std::fs::read_dir(folder(dir))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            let at = stamp(p.file_name()?.to_str()?)?;
            Some((at, p))
        })
        .collect();
    v.sort_by(|a, b| b.0.cmp(&a.0));
    v
}

pub fn list(dir: &Path) -> Vec<Snapshot> {
    files(dir)
        .into_iter()
        .map(|(at, p)| {
            let games = Connection::open_with_flags(&p, OpenFlags::SQLITE_OPEN_READ_ONLY)
                .and_then(|c| c.query_row("SELECT COUNT(*) FROM games", [], |r| r.get(0)))
                .ok();
            Snapshot {
                file: p.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string(),
                at,
                bytes: std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0),
                games,
            }
        })
        .collect()
}

/// copies the database if the last copy is old enough; returns whether one was taken
pub fn take_if_due(conn: &Connection, dir: &Path, now: i64) -> Result<bool, String> {
    if files(dir).first().is_some_and(|(at, _)| now - at < EVERY) {
        return Ok(false);
    }
    take(conn, dir, now).map(|_| true)
}

/// a copy now, whatever the time of the last one
pub fn take(conn: &Connection, dir: &Path, now: i64) -> Result<String, String> {
    // a damaged database is never copied, or it would push the good copies out
    let ok: String = conn.query_row("PRAGMA quick_check(1)", [], |r| r.get(0)).map_err(|e| e.to_string())?;
    if ok != "ok" {
        return Err(crate::l("Veritabanında hata var, yedek alınmadı.", "The database has an error; no copy was taken.").into());
    }
    let out = folder(dir);
    std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let name = format!("tessera-{now}.db");
    let path = out.join(&name);
    let _ = std::fs::remove_file(&path);
    conn.execute("VACUUM INTO ?1", [path.to_string_lossy()]).map_err(|e| e.to_string())?;
    for (_, old) in files(dir).into_iter().skip(KEEP) {
        let _ = std::fs::remove_file(old);
    }
    Ok(name)
}

/// a snapshot's path, only for names this module made
fn named(dir: &Path, file: &str) -> Option<PathBuf> {
    stamp(file)?;
    let p = folder(dir).join(file);
    p.exists().then_some(p)
}

/// asks for `file` to replace the database at the next start
pub fn ask_restore(dir: &Path, file: &str) -> Result<(), String> {
    named(dir, file).ok_or_else(|| crate::l("Bu yedek bulunamadı.", "This copy was not found.").to_string())?;
    std::fs::write(dir.join(MARKER), file).map_err(|e| e.to_string())
}

/// at start, before the database is opened: puts a requested snapshot in place.
/// Returns a line for the user when it did.
pub fn restore_if_asked(dir: &Path, db: &Path) -> Option<String> {
    let marker = dir.join(MARKER);
    let file = std::fs::read_to_string(&marker).ok()?;
    let _ = std::fs::remove_file(&marker);
    let src = named(dir, file.trim())?;
    let at = stamp(file.trim())?;
    let aside = dir.join(format!("backup-before-restore-{}", crate::db::now()));
    std::fs::create_dir_all(&aside).ok()?;
    for ext in ["", "-wal", "-shm"] {
        let f = PathBuf::from(format!("{}{ext}", db.display()));
        if f.exists() {
            if std::fs::copy(&f, aside.join(format!("tessera.db{ext}"))).is_err() {
                return Some(crate::l("Yedeğe dönülemedi; veritabanı olduğu gibi bırakıldı.", "Could not go back to the copy; the database was left as it was.").into());
            }
        }
    }
    for ext in ["-wal", "-shm"] {
        let _ = std::fs::remove_file(format!("{}{ext}", db.display()));
    }
    if std::fs::copy(&src, db).is_err() {
        // put the one in use back
        let _ = std::fs::copy(aside.join("tessera.db"), db);
        return Some(crate::l("Yedeğe dönülemedi; veritabanı olduğu gibi bırakıldı.", "Could not go back to the copy; the database was left as it was.").into());
    }
    log::info!("restored snapshot {file} (taken {at}); previous files in {}", aside.display());
    Some(crate::l("Kütüphane seçtiğin yedeğe döndü. Önceki hali de ayrıca saklandı.", "The library went back to the copy you picked. The state before it was kept too.").into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("tessera-snap-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn db(dir: &Path) -> Connection {
        let c = Connection::open(dir.join("tessera.db")).unwrap();
        c.execute_batch("CREATE TABLE games (id TEXT); INSERT INTO games VALUES ('a'), ('b');").unwrap();
        c
    }

    #[test]
    fn takes_one_a_day_and_keeps_seven() {
        let dir = temp("keep");
        let c = db(&dir);
        assert!(take_if_due(&c, &dir, 1_000_000).unwrap());
        assert!(!take_if_due(&c, &dir, 1_000_000 + 3600).unwrap());
        for day in 1..10 {
            assert!(take_if_due(&c, &dir, 1_000_000 + day * 86_400).unwrap());
        }
        let l = list(&dir);
        assert_eq!(l.len(), KEEP);
        assert_eq!(l[0].at, 1_000_000 + 9 * 86_400);
        assert_eq!(l[0].games, Some(2));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn restore_puts_the_copy_in_place_and_keeps_the_old_one() {
        let dir = temp("restore");
        let c = db(&dir);
        let name = take(&c, &dir, 2_000_000).unwrap();
        c.execute("INSERT INTO games VALUES ('c')", []).unwrap();
        drop(c);
        ask_restore(&dir, &name).unwrap();
        assert!(restore_if_asked(&dir, &dir.join("tessera.db")).is_some());
        let n: i64 = Connection::open(dir.join("tessera.db")).unwrap().query_row("SELECT COUNT(*) FROM games", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 2);
        assert!(std::fs::read_dir(&dir).unwrap().flatten().any(|e| e.file_name().to_string_lossy().starts_with("backup-before-restore-")));
        // nothing asked, nothing done
        assert!(restore_if_asked(&dir, &dir.join("tessera.db")).is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn refuses_names_it_did_not_make() {
        let dir = temp("names");
        assert!(ask_restore(&dir, "../tessera.db").is_err());
        assert!(ask_restore(&dir, "tessera-12.db").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

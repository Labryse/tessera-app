//! Where the installed games sit: how full each drive is, opening a game's folder,
//! and sending the user to the store's own uninstall (Tessera never deletes a game).

use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Drive {
    /// "C:"
    pub letter: String,
    pub name: String,
    pub total: u64,
    pub free: u64,
}

pub fn drives() -> Vec<Drive> {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let mut out: Vec<Drive> = disks
        .list()
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| Drive {
            letter: d.mount_point().to_string_lossy().trim_end_matches(['\\', '/']).to_uppercase(),
            name: d.name().to_string_lossy().into_owned(),
            total: d.total_space(),
            free: d.available_space(),
        })
        .collect();
    out.sort_by(|a, b| a.letter.cmp(&b.letter));
    out.dedup_by(|a, b| a.letter == b.letter);
    out
}

/// what opens the store's own uninstall for a game; None when the store has no such link
pub fn uninstall_link(platform: &str, ext: &str) -> String {
    let digits = !ext.is_empty() && ext.bytes().all(|b| b.is_ascii_digit());
    match platform {
        "steam" if digits => format!("steam://uninstall/{ext}"),
        "gog" if digits => format!("goggalaxy://openGameView/{ext}"),
        "epic" => "com.epicgames.launcher://store/library".into(),
        // Xbox, EA, Ubisoft, Battle.net and the rest: Windows' own list of apps
        _ => "ms-settings:appsfeatures".into(),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn links() {
        assert_eq!(super::uninstall_link("steam", "620"), "steam://uninstall/620");
        assert_eq!(super::uninstall_link("steam", "620&x"), "ms-settings:appsfeatures");
        assert_eq!(super::uninstall_link("xbox", "Microsoft.Foo"), "ms-settings:appsfeatures");
    }
}

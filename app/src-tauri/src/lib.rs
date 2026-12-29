//! A thin window around the screens in `app/src`. It holds no rules, no AI
//! access and no key: all of that stays on the club server.

use std::path::{Path, PathBuf};
use tauri::Manager;

/// Keeps letters, digits, `-`, `_` and `.`, so a name can't point elsewhere.
fn safe_name(name: &str) -> String {
    let s: String = name.chars().filter(|c| c.is_alphanumeric() || "-_.".contains(*c)).take(80).collect();
    let s = s.trim_start_matches('.');
    if s.is_empty() { "export.json".into() } else { s.into() }
}

/// A path in `dir` that doesn't exist yet, so nothing gets overwritten.
fn free_path(dir: &Path, name: &str) -> PathBuf {
    let name = safe_name(name);
    let (stem, ext) = name.rsplit_once('.').unwrap_or((&name, "json"));
    (1..)
        .map(|n| dir.join(if n == 1 { format!("{stem}.{ext}") } else { format!("{stem}-{n}.{ext}") }))
        .find(|p| !p.exists())
        .expect("the counter never ends")
}

/// Saves a mentor's export in Downloads and returns where it went.
#[tauri::command]
fn save_export(app: tauri::AppHandle, name: String, contents: String) -> Result<String, String> {
    let dir = app.path().download_dir().or_else(|_| app.path().app_data_dir()).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = free_path(&dir, &name);
    std::fs::write(&path, contents).map_err(|e| e.to_string())?;
    Ok(path.display().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![save_export])
        .run(tauri::generate_context!())
        .expect("the app window could not be opened");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_cannot_escape_the_folder() {
        assert_eq!(safe_name("../../etc/passwd"), "etcpasswd");
        assert_eq!(safe_name("Zoë-club.json"), "Zoë-club.json");
        assert_eq!(safe_name("///"), "export.json");
    }

    #[test]
    fn existing_exports_are_kept() {
        let dir = std::env::temp_dir().join(format!("club-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.json"), "x").unwrap();
        assert_eq!(free_path(&dir, "a.json"), dir.join("a-2.json"));
        std::fs::remove_dir_all(dir).unwrap();
    }
}

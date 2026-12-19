use crate::{err, AppResult};
use rusqlite::Connection;
use serde_json::Value;
use std::{fs, path::{Path, PathBuf}, time::{SystemTime, UNIX_EPOCH}};

pub(crate) fn prepare(root: &Path) -> AppResult<Connection> {
    fs::create_dir_all(root.join("assets")).map_err(err)?;
    fs::create_dir_all(root.join("backups")).map_err(err)?;
    let connection = Connection::open(root.join("library.sqlite")).map_err(err)?;
    connection
        .busy_timeout(std::time::Duration::from_secs(5))
        .map_err(err)?;
    connection.execute_batch("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS library (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);").map_err(err)?;
    Ok(connection)
}
pub(crate) fn validate_data(data: &str) -> AppResult<()> {
    let value: Value = serde_json::from_str(data).map_err(err)?;
    if !matches!(value.get("schemaVersion").and_then(Value::as_u64), Some(1 | 2))
        || !value.get("characters").is_some_and(Value::is_array)
    {
        return Err("资料库结构无效".into());
    }
    Ok(())
}
pub(crate) fn asset_path(root: &Path, name: &str) -> AppResult<PathBuf> {
    let (stem, extension) = name.rsplit_once('.').ok_or("图片名称无效")?;
    if stem.is_empty()
        || stem.len() > 128
        || !stem
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        || !["png", "jpg", "jpeg", "webp", "gif", "mp4", "webm", "mavatar", "komarig"].contains(&extension)
    {
        return Err("图片名称无效".into());
    }
    Ok(root.join("assets").join(name))
}
pub(crate) fn atomic_write(path: &Path, data: &[u8]) -> AppResult<()> {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(err)?
        .as_nanos();
    let temporary = path.with_file_name(format!(".atlas-{}-{nonce}.tmp", std::process::id()));
    let file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temporary)
        .map_err(err)?;
    let result = (|| -> AppResult<()> {
        use std::io::Write;
        let mut file = file;
        file.write_all(data).map_err(err)?;
        file.sync_all().map_err(err)?;
        drop(file);
        // Rust rename replaces files atomically on Windows and Unix.
        fs::rename(&temporary, path).map_err(err)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}
pub(crate) fn snapshot(root: &Path) -> AppResult<()> {
    let seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(err)?
        .as_secs();
    let folder = root.join("backups");
    let mut previous: Vec<_> = fs::read_dir(&folder)
        .map_err(err)?
        .filter_map(Result::ok)
        .filter(|entry| entry.path().extension().is_some_and(|ext| ext == "sqlite"))
        .collect();
    previous.sort_by_key(|entry| entry.file_name());
    let newest = previous
        .last()
        .and_then(|entry| entry.metadata().ok())
        .and_then(|m| m.modified().ok());
    if newest.is_some_and(|t| {
        SystemTime::now()
            .duration_since(t)
            .unwrap_or_default()
            .as_secs()
            < 1800
    }) {
        return Ok(());
    }
    if root.join("library.sqlite").exists() {
        fs::copy(
            root.join("library.sqlite"),
            folder.join(format!("library-{seconds}.sqlite")),
        )
        .map_err(err)?;
    }
    while previous.len() >= 10 {
        let entry = previous.remove(0);
        fs::remove_file(entry.path()).map_err(err)?;
    }
    Ok(())
}

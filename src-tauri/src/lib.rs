use std::path::{Path, PathBuf};
use tauri::Manager;

/// Decodes an export and writes it into `dir`, creating the folder if needed.
fn write_export(dir: &Path, file_name: &str, base64: &str) -> Result<PathBuf, String> {
    use base64::Engine as _;

    // Only the file name is honoured, so a title can never escape the folder.
    let name = Path::new(file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .ok_or_else(|| "invalid file name".to_string())?;

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|error| error.to_string())?;

    std::fs::create_dir_all(dir).map_err(|error| error.to_string())?;

    let path = dir.join(name);
    std::fs::write(&path, bytes).map_err(|error| error.to_string())?;

    Ok(path)
}

/// Writes an exported drawing next to the user's other pictures and returns
/// where it landed. The write lives in Rust so it does not depend on the
/// webview's file system scope, which failed to resolve a download folder on
/// some PCs.
#[tauri::command]
fn save_export(
    app: tauri::AppHandle,
    file_name: String,
    base64: String,
) -> Result<String, String> {
    let pictures = app
        .path()
        .picture_dir()
        .or_else(|_| app.path().download_dir())
        .or_else(|_| app.path().home_dir())
        .map_err(|error| error.to_string())?;

    let path = write_export(&pictures.join("PandaDraw"), &file_name, &base64)?;

    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::write_export;

    #[test]
    fn writes_into_the_folder_and_keeps_only_the_file_name() {
        let dir = std::env::temp_dir().join(format!("pandadraw-export-{}", std::process::id()));
        let before = std::fs::read_dir(&dir).map(|_| ()).is_ok();
        assert!(!before, "test folder should not exist yet");

        let path = write_export(&dir, "../escape.txt", "aGVsbG8=").expect("write works");

        assert_eq!(path, dir.join("escape.txt"));
        assert_eq!(std::fs::read(&path).unwrap(), b"hello");

        std::fs::remove_dir_all(&dir).expect("cleanup works");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![save_export]);

    // MediaStore access exists on Android only.
    #[cfg(target_os = "android")]
    let builder = builder.plugin(tauri_plugin_android_fs::init());

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

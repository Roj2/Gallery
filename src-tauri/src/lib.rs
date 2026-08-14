use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::Manager;

const IMAGE_EXTS: &[&str] = &[
    "png", "jpg", "jpeg", "jfif", "gif", "webp", "bmp", "avif", "svg", "ico",
];

#[derive(Serialize, Clone)]
struct ImageFile {
    path: String,
    name: String,
    modified_ms: u64,
    size: u64,
}

#[derive(Serialize, Deserialize, Clone)]
struct TrashEntry {
    id: String,
    original_path: String,
    name: String,
    deleted_ms: u64,
    size: u64,
    trashed_path: String,
}

#[tauri::command]
fn list_images(dir: String) -> Result<Vec<ImageFile>, String> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase());
        if !matches!(&ext, Some(e) if IMAGE_EXTS.contains(&e.as_str())) {
            continue;
        }
        let meta = entry.metadata().ok();
        let modified_ms = meta
            .as_ref()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        out.push(ImageFile {
            path: path.to_string_lossy().into_owned(),
            name: entry.file_name().to_string_lossy().into_owned(),
            modified_ms,
            size,
        });
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

#[tauri::command]
fn save_image(path: String, base64_data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data)
        .map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| e.to_string())
}

fn move_file(from: &Path, to: &Path) -> std::io::Result<()> {
    match std::fs::rename(from, to) {
        Ok(()) => Ok(()),
        Err(_) => {
            std::fs::copy(from, to)?;
            std::fs::remove_file(from)
        }
    }
}

fn unique_path(p: &Path) -> PathBuf {
    if !p.exists() {
        return p.to_path_buf();
    }
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let ext = p.extension().and_then(|e| e.to_str());
    let parent = p.parent().unwrap_or_else(|| Path::new("."));
    let mut i = 1;
    loop {
        let name = match ext {
            Some(e) => format!("{stem} ({i}).{e}"),
            None => format!("{stem} ({i})"),
        };
        let cand = parent.join(name);
        if !cand.exists() {
            return cand;
        }
        i += 1;
    }
}

fn trash_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("trash");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn read_manifest(app: &tauri::AppHandle) -> Result<Vec<TrashEntry>, String> {
    let p = trash_dir(app)?.join("index.json");
    match std::fs::read_to_string(&p) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| e.to_string()),
        Err(_) => Ok(Vec::new()),
    }
}

fn write_manifest(app: &tauri::AppHandle, entries: &[TrashEntry]) -> Result<(), String> {
    let p = trash_dir(app)?.join("index.json");
    let s = serde_json::to_string_pretty(entries).map_err(|e| e.to_string())?;
    std::fs::write(&p, s).map_err(|e| e.to_string())
}

fn prefs_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("prefs.json"))
}

#[tauri::command]
fn load_prefs(app: tauri::AppHandle) -> Result<Option<String>, String> {
    match std::fs::read_to_string(prefs_path(&app)?) {
        Ok(s) => Ok(Some(s)),
        Err(_) => Ok(None),
    }
}

#[tauri::command]
fn save_prefs(app: tauri::AppHandle, data: String) -> Result<(), String> {
    std::fs::write(prefs_path(&app)?, data).map_err(|e| e.to_string())
}

#[tauri::command]
fn trash_image(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !p.is_file() {
        return Err("File not found".into());
    }
    let name = p
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();
    let size = p.metadata().map(|m| m.len()).unwrap_or(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let id = nanos.to_string();
    let dir = trash_dir(&app)?;
    let dest = match p.extension().and_then(|e| e.to_str()) {
        Some(ext) => dir.join(format!("{id}.{ext}")),
        None => dir.join(&id),
    };
    move_file(p, &dest).map_err(|e| e.to_string())?;
    let mut entries = read_manifest(&app)?;
    entries.push(TrashEntry {
        id,
        original_path: path,
        name,
        deleted_ms: (nanos / 1_000_000) as u64,
        size,
        trashed_path: dest.to_string_lossy().into_owned(),
    });
    write_manifest(&app, &entries)
}

#[tauri::command]
fn list_trash(app: tauri::AppHandle) -> Result<Vec<TrashEntry>, String> {
    let mut entries = read_manifest(&app)?;
    let before = entries.len();
    entries.retain(|e| Path::new(&e.trashed_path).is_file());
    if entries.len() != before {
        write_manifest(&app, &entries)?;
    }
    entries.sort_by(|a, b| b.deleted_ms.cmp(&a.deleted_ms));
    Ok(entries)
}

#[tauri::command]
fn restore_trash(app: tauri::AppHandle, id: String) -> Result<String, String> {
    let mut entries = read_manifest(&app)?;
    let pos = entries
        .iter()
        .position(|e| e.id == id)
        .ok_or("Item not found")?;
    let entry = entries.remove(pos);
    let dest = unique_path(Path::new(&entry.original_path));
    if let Some(parent) = dest.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    move_file(Path::new(&entry.trashed_path), &dest).map_err(|e| e.to_string())?;
    write_manifest(&app, &entries)?;
    Ok(dest.to_string_lossy().into_owned())
}

#[tauri::command]
fn delete_trash_item(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let mut entries = read_manifest(&app)?;
    if let Some(pos) = entries.iter().position(|e| e.id == id) {
        let entry = entries.remove(pos);
        let _ = std::fs::remove_file(&entry.trashed_path);
        write_manifest(&app, &entries)?;
    }
    Ok(())
}

#[tauri::command]
fn empty_trash(app: tauri::AppHandle) -> Result<(), String> {
    let entries = read_manifest(&app)?;
    for e in &entries {
        let _ = std::fs::remove_file(&e.trashed_path);
    }
    write_manifest(&app, &[])
}

#[tauri::command]
fn get_cli_file() -> Option<String> {
    std::env::args().nth(1).filter(|a| Path::new(a).is_file())
}

#[tauri::command]
fn rename_file(path: String, new_name: String) -> Result<String, String> {
    let p = Path::new(&path);
    if new_name.trim().is_empty() || new_name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|']) {
        return Err("Invalid file name".into());
    }
    let new_path = p.with_file_name(new_name.trim());
    if new_path.exists() {
        return Err("A file with that name already exists".into());
    }
    std::fs::rename(p, &new_path).map_err(|e| e.to_string())?;
    Ok(new_path.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_with_dialog(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    std::process::Command::new("rundll32.exe")
        .arg("shell32.dll,OpenAs_RunDLL")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    let _ = path;
    Ok(())
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    std::process::Command::new("explorer")
        .arg("/select,")
        .arg(&path)
        .spawn()
        .map_err(|e| e.to_string())?;
    let _ = path;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());

    // Persist size, position, and maximized state across sessions. Restoring
    // VISIBLE/FULLSCREEN/DECORATIONS (part of the default flags) risks bringing
    // the window back hidden or in a stale mode, so we opt into just these three.
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(
        tauri_plugin_window_state::Builder::default()
            .with_state_flags(
                tauri_plugin_window_state::StateFlags::SIZE
                    | tauri_plugin_window_state::StateFlags::POSITION
                    | tauri_plugin_window_state::StateFlags::MAXIMIZED,
            )
            .build(),
    );

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        use tauri::{Emitter, Manager};
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
        if let Some(f) = args.get(1) {
            let p = Path::new(f);
            let abs = if p.is_absolute() {
                p.to_path_buf()
            } else {
                Path::new(&cwd).join(p)
            };
            if abs.is_file() {
                let _ = app.emit("open-file", abs.to_string_lossy().into_owned());
            }
        }
    }));

    builder
        .invoke_handler(tauri::generate_handler![
            list_images,
            save_image,
            get_cli_file,
            reveal_in_explorer,
            rename_file,
            open_with_dialog,
            load_prefs,
            save_prefs,
            trash_image,
            list_trash,
            restore_trash,
            delete_trash_item,
            empty_trash
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

mod files;

use files::{is_image, move_file, unique_path};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::Manager;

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

// Async so the 2s folder poll runs on the thread pool. A blocking command runs on the
// main thread, which owns the window message queue -- a 4k-file folder took ~73ms there
// and every poll tick swallowed that much mouse and key input.
#[tauri::command(async)]
fn list_images(dir: String) -> Result<Vec<ImageFile>, String> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        // file_type() reads what the directory scan already returned; is_file() would stat
        // every entry again. Symlinks stay in, as they did before.
        if entry.file_type().map(|t| t.is_dir()).unwrap_or(true) {
            continue;
        }
        if !is_image(&path) {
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

// Bump whenever how a thumbnail is produced changes, or entries written by an older build
// keep being served at whatever quality they were made with.
const THUMB_REV: u32 = 2;

// Decoding a 4000px screenshot to paint a 64px filmstrip cell costs ~30MB of bitmap and a
// few hundred ms of decode; a strip of them janked the window for whole frames at a time.
// Downscale once here, cache on disk, and let the webview decode the small copy instead.
// ponytail: the cache is never pruned. Entries run ~20-60KB, so it only matters for someone
// who scrolls a five-figure library; add an age or size sweep on startup if that shows up.
fn thumb_cache_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("thumbs");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Limits how many photos are decoded at once. A grid asks for a whole screen of thumbnails
/// together: one at a time left a cold folder blank for seconds, and no limit would pin every
/// core and hold dozens of full-size photos in memory on a phone.
struct DecodeSlot;
static DECODING: std::sync::Mutex<usize> = std::sync::Mutex::new(0);
static DECODE_FREED: std::sync::Condvar = std::sync::Condvar::new();

impl DecodeSlot {
    fn take() -> Self {
        let cores = std::thread::available_parallelism().map_or(4, |n| n.get());
        let max = (cores / 4).clamp(1, 6);
        let count = DECODING.lock().unwrap_or_else(|e| e.into_inner());
        let mut count = DECODE_FREED
            .wait_while(count, |n| *n >= max)
            .unwrap_or_else(|e| e.into_inner());
        *count += 1;
        DecodeSlot
    }
}

// Released on drop so a panicking decoder still gives its slot back.
impl Drop for DecodeSlot {
    fn drop(&mut self) {
        *DECODING.lock().unwrap_or_else(|e| e.into_inner()) -= 1;
        DECODE_FREED.notify_one();
    }
}

#[tauri::command(async)]
fn thumbnail(app: tauri::AppHandle, path: String, size: u32) -> Result<String, String> {
    use std::hash::{Hash, Hasher};

    let src = Path::new(&path);
    let meta = std::fs::metadata(src).map_err(|e| e.to_string())?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis())
        .unwrap_or(0);

    // Keying on mtime and length means an edited image gets a new cache entry for free.
    // DefaultHasher is not stable across Rust releases, which only costs a regeneration.
    let mut h = std::collections::hash_map::DefaultHasher::new();
    path.hash(&mut h);
    mtime.hash(&mut h);
    meta.len().hash(&mut h);
    size.hash(&mut h);
    THUMB_REV.hash(&mut h);
    let stem = thumb_cache_dir(&app)?.join(format!("{:016x}", h.finish()));
    // The extension depends on the source: opaque images become JPEG, anything with
    // transparency stays PNG, and which one it was is only known after a decode.
    let (jpg, png) = (stem.with_extension("jpg"), stem.with_extension("png"));
    if let Some(hit) = [&jpg, &png].into_iter().find(|p| p.is_file()) {
        return Ok(hit.to_string_lossy().into_owned());
    }

    let _slot = DecodeSlot::take();
    if let Some(hit) = [&jpg, &png].into_iter().find(|p| p.is_file()) {
        return Ok(hit.to_string_lossy().into_owned());
    }

    // Sniff the content rather than trust the extension: image::open() maps the extension to
    // a decoder, and .jfif is not in that map even though the bytes are ordinary JPEG.
    let img = image::ImageReader::open(src)
        .map_err(|e| e.to_string())?
        .with_guessed_format()
        .map_err(|e| e.to_string())?
        .decode()
        .map_err(|e| e.to_string())?;

    let (w, h) = (img.width(), img.height());
    let has_alpha = img.color().has_alpha();
    // Every caller paints these with object-cover into a square cell, so it is the *short*
    // edge that has to reach the requested size. Fitting the long edge inside it, which is
    // what thumbnail() does, leaves a 4:3 photo covering only three quarters of the cell and
    // the webview upscaling the difference. The second term is the panorama guard: sizing a
    // 8000x300 strip off its short edge would leave it full width, and a square cell only
    // ever shows the middle of it anyway.
    let (short, long) = (w.min(h), w.max(h));
    let scale = (size as f32 / short as f32).min(size as f32 * 3.0 / long as f32);
    let shrinking = scale < 1.0;
    let small = if !shrinking {
        img
    } else {
        let tw = ((w as f32 * scale).round() as u32).max(1);
        let th = ((h as f32 * scale).round() as u32).max(1);
        // Lanczos3 straight from a 4000px photo runs ~100ms. A cheap box pass down to twice
        // the target first cuts that to ~65ms for the same result; prescaling closer than 2x
        // is where the fast filter would start showing.
        let pre = if w > tw * 2 { img.thumbnail(tw * 2, th * 2) } else { img };
        pre.resize_exact(tw, th, image::imageops::FilterType::Lanczos3)
    };
    // Any downscale softens edges. A light unsharp pass is what keeps a thumbnail looking as
    // crisp as the full-size photo next to it; much more than this and hard edges halo.
    let out_img = if shrinking {
        image::DynamicImage::ImageRgba8(image::imageops::unsharpen(&small, 0.7, 3))
    } else {
        small
    };

    // Write to a temp name first so a reader never picks up a half-written file. Numbered,
    // because two cells can ask for the same photo at once and must not share the temp file.
    static PART: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    let n = PART.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let tmp = stem.with_extension(format!("{n}.part"));
    let out = if has_alpha {
        out_img
            .save_with_format(&tmp, image::ImageFormat::Png)
            .map_err(|e| e.to_string())?;
        png
    } else {
        // PNG at these sizes runs 10-20x the bytes of a JPEG and costs the webview a slower
        // decode per cell, which is the whole thing this cache exists to avoid.
        let file = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
        let mut buf = std::io::BufWriter::new(file);
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 90)
            .encode_image(&out_img.to_rgb8())
            .map_err(|e| e.to_string())?;
        buf.into_inner().map_err(|e| e.to_string())?;
        jpg
    };
    if let Err(e) = std::fs::rename(&tmp, &out) {
        let _ = std::fs::remove_file(&tmp);
        // Windows refuses to replace a file the webview is reading. Someone else having made
        // the same thumbnail first is fine: use theirs.
        if !out.is_file() {
            return Err(e.to_string());
        }
    }
    Ok(out.to_string_lossy().into_owned())
}

#[tauri::command]
fn save_image(path: String, base64_data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data)
        .map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| e.to_string())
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

// Android hands every app the same shared-storage root; nothing under it is readable
// without the "All files access" grant, so a plain read_dir doubles as the permission
// probe and saves a JNI round trip just to call Environment.isExternalStorageManager().
#[cfg(target_os = "android")]
const ANDROID_STORAGE_ROOT: &str = "/storage/emulated/0";

#[derive(Serialize)]
struct PlatformInfo {
    os: String,
    storage_granted: bool,
}

#[tauri::command(async)]
fn platform_info() -> PlatformInfo {
    #[cfg(target_os = "android")]
    let storage_granted = std::fs::read_dir(ANDROID_STORAGE_ROOT).is_ok();
    #[cfg(not(target_os = "android"))]
    let storage_granted = true;

    PlatformInfo {
        os: std::env::consts::OS.to_string(),
        storage_granted,
    }
}

#[derive(Serialize)]
struct FolderEntry {
    path: String,
    name: String,
    count: usize,
}

// Android has no folder picker that yields a real path -- the system picker returns
// content:// URIs, which none of the path-based commands here can consume. So the
// Folders tab is populated by walking shared storage instead of by asking the user.
#[cfg(target_os = "android")]
fn walk_image_folders(dir: &Path, depth: u32, out: &mut Vec<FolderEntry>) {
    // Deep app-private trees under Android/ hold caches and thumbnails, never a user's
    // photos, and walking them costs seconds on a full device.
    const SKIP: &[&str] = &["Android", "LOST.DIR"];
    const MAX_DEPTH: u32 = 5;
    const MAX_FOLDERS: usize = 500;

    if depth > MAX_DEPTH || out.len() >= MAX_FOLDERS {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };

    let mut count = 0usize;
    let mut subdirs = Vec::new();
    for entry in entries.flatten() {
        let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        if is_dir {
            if !SKIP.contains(&name.as_str()) {
                subdirs.push(entry.path());
            }
            continue;
        }
        if is_image(&entry.path()) {
            count += 1;
        }
    }

    if count > 0 {
        out.push(FolderEntry {
            path: dir.to_string_lossy().into_owned(),
            name: dir
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| dir.to_string_lossy().into_owned()),
            count,
        });
    }
    for sub in subdirs {
        walk_image_folders(&sub, depth + 1, out);
    }
}

#[tauri::command(async)]
fn scan_image_folders() -> Result<Vec<FolderEntry>, String> {
    #[cfg(target_os = "android")]
    {
        let root = Path::new(ANDROID_STORAGE_ROOT);
        std::fs::read_dir(root).map_err(|_| "Storage permission not granted".to_string())?;
        let mut out = Vec::new();
        walk_image_folders(root, 0, &mut out);
        out.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.name.cmp(&b.name)));
        Ok(out)
    }
    #[cfg(not(target_os = "android"))]
    Ok(Vec::new())
}

// VISIBLE/FULLSCREEN/DECORATIONS are left out: restoring stale values of those
// can bring the window back hidden or in an odd mode.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn window_state_flags() -> tauri_plugin_window_state::StateFlags {
    use tauri_plugin_window_state::StateFlags;
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn restore_main_window(app: &tauri::App) {
    use tauri::Manager;
    use tauri_plugin_window_state::WindowExt;

    let Some(w) = app.get_webview_window("main") else {
        return;
    };

    // When Explorer launches us (opening a photo), Windows replaces the process's
    // first ShowWindow call with the launcher's show command, SW_SHOWNORMAL. Left to
    // the plugin, that first call was its maximize, so the window came up at its
    // small restore size instead. Spend the first call here so the maximize sticks.
    #[cfg(windows)]
    if let Ok(hwnd) = w.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWDEFAULT};
        unsafe {
            ShowWindow(hwnd.0, SW_SHOWDEFAULT);
        }
    }

    use tauri_plugin_window_state::StateFlags;
    let _ = w.restore_state(window_state_flags() - StateFlags::MAXIMIZED);
    if let Some(at) = saved_maximized_at(app) {
        let _ = move_to_monitor_at(&w, at);
        let _ = w.maximize();
    }
}

/// Where the window was when it was last saved, if it was maximized.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn saved_maximized_at(app: &tauri::App) -> Option<(i32, i32)> {
    use tauri_plugin_window_state::AppHandleExt;

    let file = app.path().app_config_dir().ok()?.join(app.handle().filename());
    let all: serde_json::Value = serde_json::from_slice(&std::fs::read(file).ok()?).ok()?;
    let main = all.get("main")?;
    if !main.get("maximized")?.as_bool()? {
        return None;
    }
    let at = |key: &str| main.get(key)?.as_i64().map(|v| v as i32);
    Some((at("x")?, at("y")?))
}

/// The plugin puts a maximized window back where it was before its last move. After
/// Win+Shift+arrow that is the other monitor, so it would maximize on the wrong one.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn move_to_monitor_at(w: &tauri::WebviewWindow, (x, y): (i32, i32)) -> tauri::Result<()> {
    // A maximized window starts a few pixels outside its monitor.
    const INSIDE: i32 = 50;
    let contains = |m: &tauri::Monitor, x: i32, y: i32| {
        let (p, s) = (m.position(), m.size());
        (p.x..p.x + s.width as i32).contains(&x) && (p.y..p.y + s.height as i32).contains(&y)
    };
    let pos = w.outer_position()?;
    for m in w.available_monitors()? {
        if contains(&m, x + INSIDE, y + INSIDE) && !contains(&m, pos.x + INSIDE, pos.y + INSIDE) {
            let p = m.position();
            return w.set_position(tauri::PhysicalPosition::new(p.x + INSIDE, p.y + INSIDE));
        }
    }
    Ok(())
}

// The updater ends the process without the exit event the window-state plugin saves on, so the
// window came back wherever it was the last time Gallery was closed normally.
#[tauri::command]
fn save_window(app: tauri::AppHandle) {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        use tauri_plugin_window_state::AppHandleExt;
        let _ = app.save_window_state(window_state_flags());
    }
    let _ = app;
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        );

    // The main window is restored in setup, not by the plugin; see restore_main_window.
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_state_flags())
                .skip_initial_state("main")
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            restore_main_window(app);
            Ok(())
        });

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
            thumbnail,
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
            empty_trash,
            platform_info,
            save_window,
            scan_image_folders
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

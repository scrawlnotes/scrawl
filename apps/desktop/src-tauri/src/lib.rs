//! The desktop shell: a window around the web app, plus file access to the vault folder,
//! opening attached files, reading the titles of web pages, and what signing in to a cloud
//! drive needs (`cloud`), the app's own updates (`update`), running on in the tray with the
//! window closed (`background`), watching the spaces' folders (`watch`), and the links the
//! system opens it with (`links`).
//!
//! The commands mirror the `VaultFs` interface of `packages/core`. Every path is relative to
//! the vault root that the user chose, and may not leave it.

use std::fs;
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::Manager;
use tauri_plugin_opener::OpenerExt;

#[cfg(desktop)]
mod alerts;
#[cfg(desktop)]
mod background;
mod clipboard;
mod cloud;
mod links;
#[cfg(target_os = "ios")]
mod mobile;
#[cfg(desktop)]
mod update;
#[cfg(desktop)]
mod watch;

#[derive(Serialize)]
struct Entry {
    name: String,
    path: String,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    size: Option<u64>,
    /// When a file was last written, in milliseconds since 1970; sync reads a file again only
    /// when this or its size changed.
    #[serde(skip_serializing_if = "Option::is_none")]
    modified: Option<u64>,
}

fn message(error: std::io::Error) -> String {
    error.to_string()
}

/// Joins a vault-relative path onto the root, refusing anything but plain names (`..`, drive
/// letters and absolute paths would reach outside the vault).
fn resolve(root: &str, path: &str) -> Result<PathBuf, String> {
    let relative = Path::new(path);
    if relative
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
    {
        return Err(format!("Path leaves the vault: {path}"));
    }
    Ok(Path::new(root).join(relative))
}

fn create_parent(target: &Path) -> Result<(), String> {
    match target.parent() {
        Some(parent) => fs::create_dir_all(parent).map_err(message),
        None => Ok(()),
    }
}

/// Writes through a temporary file so that a crash or a sync client reading the folder never
/// sees a half-written note.
fn write_atomic(target: &Path, data: &[u8]) -> Result<(), String> {
    create_parent(target)?;
    let name = target.file_name().unwrap_or_default().to_string_lossy();
    let temporary = target.with_file_name(format!(".{name}.tmp"));
    fs::write(&temporary, data).map_err(message)?;
    fs::rename(&temporary, target).map_err(message)
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

/// Entries directly inside `dir`. A missing directory lists as empty.
#[tauri::command]
async fn fs_list(root: String, dir: String) -> Result<Vec<Entry>, String> {
    let target = resolve(&root, &dir)?;
    blocking(move || {
        let entries = match fs::read_dir(target) {
            Ok(entries) => entries,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(message(error)),
        };
        let mut out = Vec::new();
        for entry in entries {
            let entry = entry.map_err(message)?;
            let name = entry.file_name().to_string_lossy().into_owned();
            let is_dir = entry.file_type().map_err(message)?.is_dir();
            let metadata = if is_dir { None } else { entry.metadata().ok() };
            let path = if dir.is_empty() {
                name.clone()
            } else {
                format!("{dir}/{name}")
            };
            out.push(entry_of(name, path, is_dir, metadata.as_ref()));
        }
        Ok(out)
    })
    .await
}

fn entry_of(name: String, path: String, is_dir: bool, metadata: Option<&fs::Metadata>) -> Entry {
    let modified = metadata
        .and_then(|m| m.modified().ok())
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|since| since.as_millis() as u64);
    Entry {
        name,
        path,
        kind: if is_dir { "dir" } else { "file" },
        size: metadata.map(|m| m.len()),
        modified,
    }
}

/// A file's entry as `fs_list` gives it, or nothing when there is no file there.
#[tauri::command]
async fn fs_stat(root: String, path: String) -> Result<Option<Entry>, String> {
    let target = resolve(&root, &path)?;
    blocking(move || match fs::metadata(target) {
        Ok(metadata) if metadata.is_file() => {
            let name = path.rsplit('/').next().unwrap_or_default().to_string();
            Ok(Some(entry_of(name, path, false, Some(&metadata))))
        }
        Ok(_) => Ok(None),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(message(error)),
    })
    .await
}

#[tauri::command]
async fn fs_read(root: String, path: String) -> Result<Response, String> {
    let target = resolve(&root, &path)?;
    let bytes = blocking(move || fs::read(target).map_err(message)).await?;
    Ok(Response::new(bytes))
}

#[tauri::command]
async fn fs_write_text(root: String, path: String, text: String) -> Result<(), String> {
    let target = resolve(&root, &path)?;
    blocking(move || write_atomic(&target, text.as_bytes())).await
}

/// Undoes the percent-encoding that lets a path travel in a header, which must be ASCII.
fn percent_decode(text: &str) -> Result<String, String> {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = text.get(i + 1..i + 3).ok_or("Broken escape in a path")?;
            out.push(u8::from_str_radix(hex, 16).map_err(|e| e.to_string())?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|e| e.to_string())
}

fn header(request: &Request<'_>, name: &str) -> Result<String, String> {
    let value = request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| format!("Missing header {name}"))?;
    percent_decode(value)
}

/// Writes a file sent as raw bytes, with the vault and the path in the `x-root` and `x-path`
/// headers. Raw, because a large attachment would not survive being sent as a JSON array.
#[tauri::command]
async fn fs_write_bytes(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Expected the file's bytes".into());
    };
    let root = header(&request, "x-root")?;
    let path = header(&request, "x-path")?;
    let target = resolve(&root, &path)?;
    let data = data.to_vec();
    blocking(move || write_atomic(&target, &data)).await
}

/// Writes one part of a large file, sent as raw bytes: the vault, the path and where the part
/// starts go in the `x-root`, `x-path` and `x-offset` headers. The first part starts the file,
/// each later one must continue exactly where the file ends.
#[tauri::command]
async fn fs_write_part(request: Request<'_>) -> Result<(), String> {
    use std::io::Write;
    let InvokeBody::Raw(data) = request.body() else {
        return Err("Expected the part's bytes".into());
    };
    let root = header(&request, "x-root")?;
    let path = header(&request, "x-path")?;
    let offset: u64 = header(&request, "x-offset")?
        .parse()
        .map_err(|_| "Broken part offset".to_string())?;
    let target = resolve(&root, &path)?;
    let data = data.to_vec();
    blocking(move || {
        let mut file = if offset == 0 {
            create_parent(&target)?;
            fs::File::create(&target).map_err(message)?
        } else {
            let file = fs::OpenOptions::new().append(true).open(&target).map_err(message)?;
            if file.metadata().map_err(message)?.len() != offset {
                return Err("A part arrived out of order".into());
            }
            file
        };
        file.write_all(&data).map_err(message)
    })
    .await
}

/// Opens a file in the vault with the program the system uses for its kind.
#[tauri::command]
async fn open_file(app: tauri::AppHandle, root: String, path: String) -> Result<(), String> {
    let target = resolve(&root, &path)?;
    app.opener()
        .open_path(target.to_string_lossy(), None::<&str>)
        .map_err(|e| e.to_string())
}

/// Shows a file of the vault selected in its folder, in the system's file manager.
#[tauri::command]
async fn reveal_file(app: tauri::AppHandle, root: String, path: String) -> Result<(), String> {
    let target = resolve(&root, &path)?;
    app.opener()
        .reveal_item_in_dir(target)
        .map_err(|e| e.to_string())
}

/// Opens a link of a note in the default browser, a mail address in the mail program, or a
/// phone number in what the system calls with.
/// The web view itself ignores links that would open a new window.
#[tauri::command]
async fn open_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !is_openable(&url) {
        return Err("Only web and mail addresses and phone numbers can be opened.".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

fn is_openable(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    ["http://", "https://", "mailto:", "tel:"]
        .iter()
        .any(|scheme| lower.starts_with(scheme))
}

#[tauri::command]
async fn fs_move(root: String, from: String, to: String) -> Result<(), String> {
    let source = resolve(&root, &from)?;
    let target = resolve(&root, &to)?;
    blocking(move || {
        create_parent(&target)?;
        fs::rename(source, target).map_err(message)
    })
    .await
}

#[tauri::command]
async fn fs_remove(root: String, path: String) -> Result<(), String> {
    let target = resolve(&root, &path)?;
    blocking(move || {
        if target.is_dir() {
            fs::remove_dir_all(target).map_err(message)
        } else {
            fs::remove_file(target).map_err(message)
        }
    })
    .await
}

#[tauri::command]
async fn fs_mkdir(root: String, path: String) -> Result<(), String> {
    let target = resolve(&root, &path)?;
    blocking(move || fs::create_dir_all(target).map_err(message)).await
}

/// A space beside the personal one: its id, the folder of its copy on this device, and what the
/// web app keeps beside them (its name, where it lives in the cloud), passed through as it is.
#[derive(Clone, Serialize, Deserialize)]
struct SpaceEntry {
    id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    folder: Option<String>,
    #[serde(flatten)]
    rest: serde_json::Map<String, serde_json::Value>,
}

/// What the app remembers between runs. Kept in the app's own config folder, not in the vault.
#[derive(Clone, Default, Serialize, Deserialize)]
struct Settings {
    /// The folder the notes are in.
    vault: Option<String>,
    /// The other spaces, in the order the sidebar shows them.
    #[serde(default)]
    spaces: Vec<SpaceEntry>,
}

/// The folder of the app's own settings.
fn config_home(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "ios")]
    return mobile::home(app);
    #[cfg(not(target_os = "ios"))]
    app.path().app_config_dir().map_err(|e| e.to_string())
}

/// The folder the spaces are in unless another is chosen. On iOS a folder of its own beside the settings.
fn data_home(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "ios")]
    return Ok(mobile::home(app)?.join("Spaces"));
    #[cfg(not(target_os = "ios"))]
    app.path().app_data_dir().map_err(|e| e.to_string())
}

fn settings_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(config_home(app)?.join("settings.json"))
}

/// What the folders in the settings are kept relative to. iOS moves the app's folder with an
/// update or a restore, so a whole path kept there would be of a folder that is gone; elsewhere none.
fn moving_base(app: &tauri::AppHandle) -> Result<Option<PathBuf>, String> {
    if cfg!(target_os = "ios") { data_home(app).map(Some) } else { Ok(None) }
}

impl Settings {
    /// As read from the file; a missing or broken one reads as none kept.
    fn read(text: &str, base: Option<&Path>) -> Settings {
        let settings: Settings = serde_json::from_str(text).unwrap_or_default();
        settings.with_folders(|folder| match base {
            Some(base) => base.join(folder).to_string_lossy().into_owned(),
            None => folder,
        })
    }

    /// As the file keeps it.
    fn text(self, base: Option<&Path>) -> Result<String, String> {
        let kept = self.with_folders(|folder| match base.and_then(|base| Path::new(&folder).strip_prefix(base).ok()) {
            Some(inside) => inside.to_string_lossy().into_owned(),
            None => folder,
        });
        serde_json::to_string_pretty(&kept).map_err(|e| e.to_string())
    }

    fn with_folders(mut self, change: impl Fn(String) -> String) -> Settings {
        self.vault = self.vault.map(&change);
        for space in &mut self.spaces {
            space.folder = space.folder.take().map(&change);
        }
        self
    }
}

/// Lets the web view show files of the notes folder straight from disk (images, without
/// reading them into the page first). Nothing outside the folder is allowed.
fn allow_vault(app: &tauri::AppHandle, settings: &Settings) -> Result<(), String> {
    let scope = app.asset_protocol_scope();
    for folder in settings.vault.iter().chain(settings.spaces.iter().filter_map(|s| s.folder.as_ref())) {
        scope.allow_directory(folder, true).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// A folder's name made of a space's name: letters, digits, spaces, `-` and `_`, and never one
/// of the names Windows keeps for devices.
fn space_folder_name(name: &str) -> Option<String> {
    let clean: String = name
        .trim()
        .chars()
        .map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' { c } else { '-' })
        .collect();
    let clean = clean.trim().to_string();
    if clean.is_empty() {
        return None;
    }
    let upper = clean.to_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"].contains(&upper.as_str())
        || ((upper.starts_with("COM") || upper.starts_with("LPT")) && upper.len() == 4 && upper.as_bytes()[3].is_ascii_digit());
    Some(if reserved { format!("{clean} space") } else { clean })
}

/// A folder of its own for a new space, named after it in the app's data folder; a name already
/// taken there gets a number.
#[tauri::command]
async fn space_folder_new(app: tauri::AppHandle, name: String) -> Result<String, String> {
    let base = data_home(&app)?;
    let clean = space_folder_name(&name).ok_or("A space needs a name")?;
    blocking(move || {
        let mut dir = base.join(&clean);
        let mut n = 2;
        while dir.exists() {
            dir = base.join(format!("{clean} {n}"));
            n += 1;
        }
        fs::create_dir_all(&dir).map_err(message)?;
        Ok(dir.to_string_lossy().into_owned())
    })
    .await
}

/// The id a folder's `.scrawl/space.json` gives it, if it has one.
fn space_id_in(folder: &Path) -> Option<String> {
    let text = fs::read_to_string(folder.join(".scrawl").join("space.json")).ok()?;
    let value: serde_json::Value = serde_json::from_str(&text).ok()?;
    value.get("id")?.as_str().map(str::to_owned)
}

/// Whether a folder is the copy of space `id` that the app made: right inside the app's data
/// folder, or moved by the app into a folder chosen for it, and so holding that space's id. Never
/// the personal space's folder, nor one around it.
fn space_copy_folder(folder: &Path, data: &Path, vault: Option<&str>, id: &str) -> bool {
    let (Ok(folder), Ok(data)) = (folder.canonicalize(), data.canonicalize()) else {
        return false;
    };
    let inside = folder.parent().is_some_and(|parent| parent == data);
    let around_personal = vault.and_then(|vault| Path::new(vault).canonicalize().ok()).is_some_and(|vault| vault.starts_with(&folder));
    (inside || space_id_in(&folder).as_deref() == Some(id)) && !around_personal
}

/// Deletes the copy of a space on this device with everything in it: only a folder the settings
/// list as a space and the app made for it, never another folder of the computer.
#[tauri::command]
async fn space_folder_delete(app: tauri::AppHandle, folder: String) -> Result<(), String> {
    let settings_path = settings_file(&app)?;
    let data = data_home(&app)?;
    let base = moving_base(&app)?;
    blocking(move || {
        let text = fs::read_to_string(settings_path).unwrap_or_default();
        let settings = Settings::read(&text, base.as_deref());
        let Some(space) = settings.spaces.iter().find(|s| s.folder.as_deref() == Some(folder.as_str())) else {
            return Err("Not a space of this device".into());
        };
        let path = Path::new(&folder);
        if !path.is_dir() {
            return Ok(());
        }
        if !space_copy_folder(path, &data, settings.vault.as_deref(), &space.id) {
            return Err("Only a space's copy that Scrawl made can be deleted".into());
        }
        fs::remove_dir_all(path).map_err(message)
    })
    .await
}

fn copy_folder(from: &Path, to: &Path) -> Result<(), String> {
    fs::create_dir_all(to).map_err(message)?;
    for entry in fs::read_dir(from).map_err(message)? {
        let entry = entry.map_err(message)?;
        let target = to.join(entry.file_name());
        if entry.file_type().map_err(message)?.is_dir() {
            copy_folder(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), &target).map_err(message)?;
        }
    }
    Ok(())
}

/// Moves a folder whole into an empty one, or to where none is yet: renamed on the same drive,
/// copied and then deleted across drives. A copy that fails halfway is taken back, the chosen
/// folder left empty as it was.
fn move_folder(from: &Path, to: &Path) -> Result<(), String> {
    if !from.is_dir() {
        return Err("The space's folder is not there".into());
    }
    let (Ok(source), Some(parent)) = (from.canonicalize(), to.parent()) else {
        return Err("The space's folder is not there".into());
    };
    let target = parent.canonicalize().map_err(message)?.join(to.file_name().ok_or("Choose a folder")?);
    if target.starts_with(&source) || source.starts_with(&target) {
        return Err("A space's folder cannot move into itself".into());
    }
    if to.exists() {
        if fs::read_dir(to).map_err(message)?.next().is_some() {
            return Err("Choose an empty folder".into());
        }
        fs::remove_dir(to).map_err(message)?;
    }
    if fs::rename(from, to).is_ok() {
        return Ok(());
    }
    if let Err(error) = copy_folder(from, to) {
        let _ = fs::remove_dir_all(to);
        let _ = fs::create_dir_all(to);
        return Err(error);
    }
    fs::remove_dir_all(from).map_err(message)
}

/// Moves the copy of space `id` on this device into a folder chosen for it, which is empty: what
/// the settings list as its folder, and nothing else. The settings are saved by the app after.
#[tauri::command]
async fn space_folder_move(app: tauri::AppHandle, id: String, to: String) -> Result<(), String> {
    let settings_path = settings_file(&app)?;
    let base = moving_base(&app)?;
    blocking(move || {
        let text = fs::read_to_string(settings_path).unwrap_or_default();
        let settings = Settings::read(&text, base.as_deref());
        let from = settings.spaces.iter().find(|s| s.id == id).and_then(|s| s.folder.clone()).ok_or("Not a space of this device")?;
        move_folder(Path::new(&from), Path::new(&to))
    })
    .await
}

/// Whether a folder is there: a space whose folder is gone is skipped, not made again.
#[tauri::command]
async fn folder_exists(folder: String) -> bool {
    tokio::task::spawn_blocking(move || Path::new(&folder).is_dir())
        .await
        .unwrap_or(false)
}

/// Where the notes go unless another folder is chosen: `Personal` in the app's own data folder
/// (`AppDataRoaming` on Windows, `Library/Application Support` on macOS, `.local/share` on Linux).
fn default_vault(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(data_home(app)?.join("Personal"))
}

#[tauri::command]
async fn default_vault_folder(app: tauri::AppHandle) -> Result<String, String> {
    Ok(default_vault(&app)?.to_string_lossy().into_owned())
}

/// A missing or unreadable settings file, or one without a folder, means the default folder: it
/// is made and remembered, so that nothing is asked at the first start.
#[tauri::command]
async fn settings_load(app: tauri::AppHandle) -> Result<Settings, String> {
    let settings_path = settings_file(&app)?;
    let fallback_dir = default_vault(&app)?;
    let base = moving_base(&app)?;
    let settings = blocking(move || {
        let text = fs::read_to_string(&settings_path).unwrap_or_default();
        let mut settings = Settings::read(&text, base.as_deref());
        if settings.vault.is_none() {
            fs::create_dir_all(&fallback_dir).map_err(message)?;
            settings.vault = Some(fallback_dir.to_string_lossy().into_owned());
            let text = settings.clone().text(base.as_deref())?;
            write_atomic(&settings_path, text.as_bytes())?;
        }
        Ok(settings)
    })
    .await?;
    allow_vault(&app, &settings)?;
    Ok(settings)
}

#[tauri::command]
async fn settings_save(app: tauri::AppHandle, settings: Settings) -> Result<(), String> {
    let settings_path = settings_file(&app)?;
    let text = settings.clone().text(moving_base(&app)?.as_deref())?;
    blocking(move || write_atomic(&settings_path, text.as_bytes())).await?;
    allow_vault(&app, &settings)
}

/// The colour the app's page was last drawn on, which the window opens in next time.
#[derive(Serialize, Deserialize)]
struct Boot {
    bg: String,
}

fn boot_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(config_home(app)?.join("boot.json"))
}

/// `#1e2229` as a colour; None for anything else.
fn hex_color(text: &str) -> Option<tauri::window::Color> {
    let hex = text.strip_prefix('#').filter(|hex| hex.len() == 6 && hex.is_ascii())?;
    let channel = |at: usize| u8::from_str_radix(&hex[at..at + 2], 16).ok();
    Some(tauri::window::Color(channel(0)?, channel(2)?, channel(4)?, 255))
}

/// Keeps the colour the app's page is drawn on, the theme's, for the window to open in.
#[tauri::command]
async fn boot_color(app: tauri::AppHandle, bg: String) -> Result<(), String> {
    if hex_color(&bg).is_none() {
        return Err(format!("not a colour: {bg}"));
    }
    let file = boot_file(&app)?;
    let text = serde_json::to_string(&Boot { bg }).map_err(|e| e.to_string())?;
    blocking(move || {
        if fs::read_to_string(&file).is_ok_and(|kept| kept == text) {
            return Ok(());
        }
        write_atomic(&file, text.as_bytes())
    })
    .await
}

/// The page is drawn: a window that waited for it is shown, unless Scrawl started without one.
#[tauri::command]
fn window_ready(window: tauri::WebviewWindow) {
    #[cfg(desktop)]
    if background::keeps_hidden(window.app_handle()) {
        return;
    }
    if !window.is_visible().unwrap_or(true) {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// The window, made here rather than from tauri.conf.json alone: it opens in the colour the app
/// was last drawn on, never the web view's white while it starts. On macOS the web view's own
/// colour cannot be set, so there the window is hidden until the page is drawn (`window_ready`),
/// three seconds at most. Started by the computer, it opens hidden, and stays so until the tray
/// shows it (`background`).
fn open_window(app: &tauri::App, hidden: bool) -> Result<(), Box<dyn std::error::Error>> {
    let config = app.config().app.windows.first().cloned().ok_or("no window in tauri.conf.json")?;
    let bg = boot_file(app.handle())
        .ok()
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|text| serde_json::from_str::<Boot>(&text).ok())
        .and_then(|boot| hex_color(&boot.bg))
        // The page's own colour before a theme is kept: the dark one.
        .unwrap_or(tauri::window::Color(0x1e, 0x22, 0x29, 255));
    let wait = cfg!(target_os = "macos") && !hidden;
    let builder = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
        .background_color(bg)
        .visible(!wait && !hidden);
    // No bar of ^ v and Done over the keyboard (design/mobile.md 2.5).
    #[cfg(target_os = "ios")]
    let builder = builder.with_input_accessory_view_builder(|_| None);
    let window = builder.build()?;
    // Opened by the installer after an update, Windows would keep it behind the window in front.
    if !wait && !hidden {
        let _ = window.set_focus();
    }
    if wait {
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(3));
            window_ready(window);
        });
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init()).plugin(tauri_plugin_opener::init()).manage(cloud::Listeners::default());
    #[cfg(desktop)]
    let builder = builder
        // First: Scrawl started again while it runs brings its window back instead, unless it is
        // the computer starting it.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if !background::asks_hidden(&args) {
                background::show(app);
            }
            links::opened(app, links::in_args(args));
        }))
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec![background::BACKGROUND_ARG])))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(update::Updates::default())
        .manage(background::Background::default())
        .manage(watch::Watches::default())
        .setup(|app| {
            links::keep(links::in_args(std::env::args()));
            background::load(app.handle());
            // Started by the computer, or the new version of an app updated with its window closed.
            let hidden = background::opens_hidden(app.handle(), &std::env::args().collect::<Vec<_>>());
            if hidden {
                background::start_hidden(app.handle());
            }
            open_window(app, hidden)?;
            background::autostart_once(app.handle());
            alerts::listen(app.handle());
            update::start(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                background::on_close(window, api);
            }
        });
    #[cfg(mobile)]
    let builder = builder.setup(|app| open_window(app, false));
    let app = builder
        .invoke_handler(tauri::generate_handler![
            boot_color,
            window_ready,
            fs_list,
            fs_read,
            fs_write_text,
            fs_write_bytes,
            fs_move,
            fs_remove,
            fs_mkdir,
            fs_stat,
            settings_load,
            settings_save,
            default_vault_folder,
            space_folder_new,
            space_folder_delete,
            space_folder_move,
            folder_exists,
            open_file,
            reveal_file,
            open_url,
            fs_write_part,
            clipboard::clipboard_files,
            clipboard::clipboard_file,
            clipboard::copy_file,
            cloud::oauth_listen,
            cloud::oauth_wait,
            #[cfg(target_os = "ios")]
            mobile::sign_in,
            links::links_take,
            #[cfg(target_os = "ios")]
            mobile::haptic,
            #[cfg(target_os = "ios")]
            mobile::notifications_ask,
            #[cfg(target_os = "ios")]
            mobile::calls_ask,
            cloud::token_request,
            cloud::secret_get,
            cloud::secret_set,
            cloud::secret_delete,
            cloud::device_name,
            #[cfg(desktop)]
            update::update_state,
            #[cfg(desktop)]
            update::update_check,
            #[cfg(desktop)]
            update::update_download,
            #[cfg(desktop)]
            update::update_restart,
            #[cfg(desktop)]
            update::update_wait,
            #[cfg(desktop)]
            background::tray_start,
            #[cfg(desktop)]
            alerts::chat_notify,
            #[cfg(desktop)]
            alerts::chat_unnotify,
            #[cfg(desktop)]
            alerts::alerts_refused,
            #[cfg(desktop)]
            alerts::alerts_settings,
            #[cfg(desktop)]
            background::tray_status,
            #[cfg(desktop)]
            background::background_get,
            #[cfg(desktop)]
            background::background_set,
            #[cfg(desktop)]
            background::autostart_get,
            #[cfg(desktop)]
            background::autostart_set,
            #[cfg(desktop)]
            background::quit_now,
            #[cfg(desktop)]
            watch::watch_folders
        ])
        .build(tauri::generate_context!())
        .expect("error while running Scrawl");
    #[cfg(target_os = "ios")]
    mobile::keep_starting_link();
    #[cfg(target_os = "ios")]
    mobile::start_notifications(app.handle());
    #[cfg(target_os = "ios")]
    mobile::start_calls(app.handle());
    app.run(|_app, event| match event {
            #[cfg(desktop)]
            tauri::RunEvent::ExitRequested { .. } => update::on_exit(_app),
            // The Dock's icon clicked with the window hidden or closed brings it back.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen { has_visible_windows: false, .. } => background::show(_app),
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            tauri::RunEvent::Opened { urls } => {
                #[cfg(desktop)]
                background::show(_app);
                links::opened(_app, urls.iter().map(|url| url.to_string()));
            }
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_keeps_paths_inside_the_vault() {
        assert!(resolve("C:/vault", "Inbox/note.md").is_ok());
        assert!(resolve("C:/vault", "").is_ok());
        assert!(resolve("C:/vault", "../outside.md").is_err());
        assert!(resolve("C:/vault", "Inbox/../../outside.md").is_err());
        assert!(resolve("C:/vault", "/etc/passwd").is_err());
        assert!(resolve("C:/vault", "C:/Windows/system.ini").is_err());
    }

    #[test]
    fn a_space_folder_is_named_after_the_space_and_never_a_device() {
        assert_eq!(space_folder_name(" Acme / Sales ").as_deref(), Some("Acme - Sales"));
        assert_eq!(space_folder_name("con").as_deref(), Some("con space"));
        assert_eq!(space_folder_name("COM3").as_deref(), Some("COM3 space"));
        assert_eq!(space_folder_name("Comet").as_deref(), Some("Comet"));
        assert_eq!(space_folder_name("  "), None);
    }

    #[test]
    fn only_a_space_copy_the_app_made_is_deleted() {
        let data = std::env::temp_dir().join(format!("scrawl-space-test-{}", std::process::id()));
        let copy = data.join("Acme");
        let personal = data.join("Personal");
        let elsewhere = data.join("Clients").join("Northwind");
        let moved = data.join("Clients").join("Globex");
        for dir in [&copy, &personal, &elsewhere, &moved.join(".scrawl")] {
            fs::create_dir_all(dir).unwrap();
        }
        fs::write(moved.join(".scrawl").join("space.json"), r#"{"id":"sp-k7f3m2qa","name":"Globex"}"#).unwrap();
        let vault = personal.to_string_lossy().into_owned();
        assert!(space_copy_folder(&copy, &data, Some(&vault), "sp-aaaaaaaa"));
        assert!(!space_copy_folder(&personal, &data, Some(&vault), "sp-aaaaaaaa"));
        assert!(!space_copy_folder(&elsewhere, &data, Some(&vault), "sp-aaaaaaaa"));
        assert!(!space_copy_folder(&data, &data, Some(&vault), "sp-aaaaaaaa"));
        // Moved by the app out of its data folder: it holds the space's id.
        assert!(space_copy_folder(&moved, &data, Some(&vault), "sp-k7f3m2qa"));
        assert!(!space_copy_folder(&moved, &data, Some(&vault), "sp-aaaaaaaa"));
        fs::remove_dir_all(&data).unwrap();
    }

    #[test]
    fn a_space_copy_moves_whole_into_an_empty_folder() {
        let base = std::env::temp_dir().join(format!("scrawl-space-move-{}", std::process::id()));
        let from = base.join("Acme");
        fs::create_dir_all(from.join("Sales")).unwrap();
        fs::write(from.join("Sales").join("Plan.md"), "# Plan").unwrap();
        let full = base.join("Full");
        fs::create_dir_all(&full).unwrap();
        fs::write(full.join("keep.txt"), "mine").unwrap();
        assert!(move_folder(&from, &full).is_err());
        assert!(move_folder(&from, &from.join("Sales")).is_err());
        assert!(full.join("keep.txt").is_file());
        let empty = base.join("Elsewhere");
        fs::create_dir_all(&empty).unwrap();
        move_folder(&from, &empty).unwrap();
        assert!(!from.exists());
        assert_eq!(fs::read_to_string(empty.join("Sales").join("Plan.md")).unwrap(), "# Plan");
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn folders_follow_an_app_folder_that_moves() {
        let text = r#"{"vault":"/old/Spaces/Personal","spaces":[{"id":"sp-k7f3m2qa","folder":"/old/Spaces/Acme","name":"Acme"}]}"#;
        let kept = Settings::read(text, None).text(Some(Path::new("/old/Spaces"))).unwrap();
        assert!(!kept.contains("/old"));
        let read = Settings::read(&kept, Some(Path::new("/new/Spaces")));
        assert_eq!(read.vault.as_deref().map(Path::new), Some(Path::new("/new/Spaces/Personal")));
        assert_eq!(read.spaces[0].folder.as_deref().map(Path::new), Some(Path::new("/new/Spaces/Acme")));
        // On a computer a folder stays the whole path it was chosen as.
        assert!(Settings::read(text, None).text(None).unwrap().contains("/old/Spaces/Acme"));
    }

    #[test]
    fn a_space_keeps_what_the_web_app_wrote_beside_it() {
        let text = r#"{"vault":"C:/v","spaces":[{"id":"sp-k7f3m2qa","folder":"C:/d/Acme","name":"Acme","source":{"provider":"onedrive","place":{"item":"i1"}}}]}"#;
        let settings: Settings = serde_json::from_str(text).unwrap();
        let back: serde_json::Value = serde_json::to_value(&settings).unwrap();
        assert_eq!(back["spaces"][0]["name"], "Acme");
        assert_eq!(back["spaces"][0]["source"]["place"]["item"], "i1");
        assert_eq!(back["spaces"][0]["folder"], "C:/d/Acme");
    }

    #[test]
    fn percent_decode_reads_what_encode_uri_component_wrote() {
        assert_eq!(
            percent_decode("_attachments%2FScope%20v3%20%C4%9F.pdf").unwrap(),
            "_attachments/Scope v3 ğ.pdf"
        );
        assert!(percent_decode("broken%2").is_err());
    }

    #[test]
    fn only_web_and_mail_addresses_and_phone_numbers_open() {
        assert!(is_openable("https://github.com/tauri-apps/tauri"));
        assert!(is_openable("HTTP://example.com"));
        assert!(is_openable("mailto:someone@example.com"));
        assert!(is_openable("tel:+493012345"));
        assert!(!is_openable("file:///C:/Windows/system32/calc.exe"));
        assert!(!is_openable("C:/Windows/notepad.exe"));
        assert!(!is_openable("javascript:alert(1)"));
    }

    #[test]
    fn write_then_list_read_move_and_remove() {
        let root = std::env::temp_dir().join(format!("scrawl-test-{}", std::process::id()));
        let root_str = root.to_string_lossy().into_owned();
        let _ = fs::remove_dir_all(&root);

        write_atomic(&resolve(&root_str, "Inbox/a.md").unwrap(), b"hello").unwrap();
        assert_eq!(fs::read(root.join("Inbox/a.md")).unwrap(), b"hello");
        // The temporary file does not stay behind.
        assert_eq!(fs::read_dir(root.join("Inbox")).unwrap().count(), 1);

        let target = resolve(&root_str, "Work/b.md").unwrap();
        create_parent(&target).unwrap();
        fs::rename(resolve(&root_str, "Inbox/a.md").unwrap(), &target).unwrap();
        assert_eq!(fs::read(root.join("Work/b.md")).unwrap(), b"hello");

        fs::remove_dir_all(&root).unwrap();
    }
}

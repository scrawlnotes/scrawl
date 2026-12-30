//! What is the iPhone's own (design/mobile.md): the folder the app shares with its extensions.

use std::path::PathBuf;

use objc2_foundation::{NSFileManager, NSString};

/// The App Group, as in the app's and its extensions' entitlements.
const GROUP: &str = "group.app.scrawlnotes";

/// The App Group's folder: the widgets, the share sheet and the notifications are programs of their
/// own and read only what is in it. Never another folder instead: notes written there would be lost to them.
pub fn home(_app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let url = NSFileManager::defaultManager().containerURLForSecurityApplicationGroupIdentifier(&NSString::from_str(GROUP));
    let path = url.and_then(|url| url.path()).ok_or("The app has no App Group")?;
    Ok(PathBuf::from(path.to_string()))
}

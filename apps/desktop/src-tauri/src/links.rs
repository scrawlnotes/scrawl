//! The links the system opens Scrawl with: its web address on an iPhone (design/mobile.md 2.4),
//! `scrawl://open` on a computer (design/join-once.md). The scheme is the installer's to register
//! (tauri.conf.json, plugins.deep-link).

use std::sync::Mutex;

use tauri::Emitter;

/// Kept until the page asks: the one that starts the app comes before the page does.
static LINKS: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub fn keep(links: impl IntoIterator<Item = String>) {
    LINKS.lock().unwrap().extend(links);
}

pub fn opened(app: &tauri::AppHandle, links: impl IntoIterator<Item = String>) {
    keep(links);
    let _ = app.emit("links-opened", ());
}

/// The links among what the app was started with, where Windows gives them.
#[cfg(desktop)]
pub fn in_args(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter().filter(|arg| arg.starts_with("scrawl://")).collect()
}

/// The links not opened yet, once: the page opens what is Scrawl's own (links.ts).
#[tauri::command]
pub fn links_take() -> Vec<String> {
    std::mem::take(&mut *LINKS.lock().unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_scrawls_own_links_are_taken_from_the_arguments() {
        let args = ["scrawl.exe", "--background", "scrawl://open#device=a.test/x", "https://a.test"].map(String::from);
        assert_eq!(in_args(args), ["scrawl://open#device=a.test/x"]);
    }
}

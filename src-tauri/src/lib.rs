//! VoxelOverlays desktop app.
//!
//! A thin native shell around the existing Studio. It adds one thing a web page cannot do safely: keep
//! the OBS WebSocket password in Windows Credential Manager, so it is typed once instead of every launch.
//!
//! Nothing else is exposed to the page. There is no file, shell or network access, and no code path for
//! reading any secret other than the ones listed in [`ALLOWED_KEYS`].

pub mod signin;
pub mod update;

use keyring::Entry;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder, WindowEvent};

/// Name the secrets are filed under in Windows Credential Manager.
const SERVICE: &str = "VoxelOverlays";

/// The only secrets the Studio may keep. Anything else is refused, whatever the page asks for.
const ALLOWED_KEYS: &[&str] = &["obs-password"];

/// Windows limits a stored credential to 2560 bytes. This stays well under that for any text.
const MAX_SECRET_CHARS: usize = 512;

/// Accepts only the secret names in [`ALLOWED_KEYS`].
pub fn check_key(key: &str) -> Result<&str, String> {
    if ALLOWED_KEYS.contains(&key) {
        Ok(key)
    } else {
        Err("That secret name is not allowed.".to_string())
    }
}

/// Rejects empty and oversized values. The message never repeats the value.
pub fn check_value(value: &str) -> Result<(), String> {
    if value.is_empty() {
        Err("There is nothing to save.".to_string())
    } else if value.chars().count() > MAX_SECRET_CHARS {
        Err("That value is too long to save.".to_string())
    } else {
        Ok(())
    }
}

/// True only for the app's own pages. Anything else, such as a link that tries to take over the window, is refused.
pub fn allow_navigation(url: &Url) -> bool {
    match (url.scheme(), url.host_str()) {
        // The bundled Studio, served by the app itself.
        ("https", Some("tauri.localhost")) => true,
        // The development server, in debug builds only.
        ("http", Some("localhost")) => cfg!(debug_assertions) && url.port() == Some(5173),
        ("about", _) => url.as_str() == "about:blank",
        _ => false,
    }
}

fn get_from(entry: &Entry) -> Result<Option<String>, String> {
    match entry.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn set_into(entry: &Entry, value: &str) -> Result<(), String> {
    check_value(value)?;
    entry.set_password(value).map_err(|e| e.to_string())
}

fn delete_from(entry: &Entry) -> Result<(), String> {
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

fn entry_for(key: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, check_key(key)?).map_err(|e| e.to_string())
}

/// The saved secret, or nothing if none is saved.
#[tauri::command]
fn secret_get(key: String) -> Result<Option<String>, String> {
    get_from(&entry_for(&key)?)
}

#[tauri::command]
fn secret_set(key: String, value: String) -> Result<(), String> {
    set_into(&entry_for(&key)?, &value)
}

/// Forgets the secret. Succeeds if there was none.
#[tauri::command]
fn secret_delete(key: String) -> Result<(), String> {
    delete_from(&entry_for(&key)?)
}

/// Opens the Google sign-in page in the default browser. Development builds can write the link to a file instead,
/// which is how the tests drive a sign-in without a browser.
fn show_sign_in_page(link: &str) -> Result<(), String> {
    #[cfg(debug_assertions)]
    if let Ok(path) = std::env::var("VOXELOVERLAYS_SIGNIN_URL_FILE") {
        return std::fs::write(path, link).map_err(|_| "Could not write the sign-in link.".to_string());
    }
    signin::open_in_browser(link)
}

/// Signs in with Google in the default browser and returns the access token. The token goes to the page
/// that asked, and nowhere else.
#[tauri::command]
async fn google_sign_in() -> Result<signin::SignInResult, String> {
    tauri::async_runtime::spawn_blocking(|| signin::run(signin::SIGN_IN_PAGE, &show_sign_in_page, signin::WAIT))
        .await
        .map_err(|_| "The sign-in stopped unexpectedly.".to_string())?
}

/// Stops a sign-in that is waiting for the browser.
#[tauri::command]
fn google_sign_in_cancel() {
    signin::cancel();
}

#[tauri::command]
fn app_version() -> &'static str {
    update::CURRENT_VERSION
}

/// The newest release above this one, if any. Only the version and the release page are shared with the page.
#[tauri::command]
async fn check_for_update() -> Result<Option<update::UpdateInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| update::check(update::CURRENT_VERSION, &update::Source::production()))
        .await
        .map_err(|_| "The update check stopped unexpectedly.".to_string())?
}

/// Opens one of this project's GitHub pages (such as a release's notes) in the default browser.
#[tauri::command]
fn open_project_page(link: String) -> Result<(), String> {
    if !update::is_project_link(&link) {
        return Err("That link cannot be opened from here.".to_string());
    }
    signin::open_in_browser(&link)
}

/// Downloads the newest release, checks its signature, swaps it in and starts it. The app asks GitHub again
/// itself, so the page cannot point it at a different file.
#[tauri::command]
async fn install_update(app: tauri::AppHandle) -> Result<(), String> {
    if cfg!(debug_assertions) {
        return Err("Updates are turned off in development builds.".to_string());
    }
    let exe = tauri::async_runtime::spawn_blocking(|| -> Result<std::path::PathBuf, String> {
        let source = update::Source::production();
        let info = update::check(update::CURRENT_VERSION, &source)?.ok_or_else(|| "The app is already up to date.".to_string())?;
        let program = update::download_verified(&info, &source)?;
        let exe = std::env::current_exe().map_err(|_| "The app could not find itself.".to_string())?;
        update::swap_in(&exe, &program)?;
        Ok(exe)
    })
    .await
    .map_err(|_| "The update stopped unexpectedly.".to_string())??;
    std::process::Command::new(exe).spawn().map_err(|_| "The update is installed. Start the app again to use it.".to_string())?;
    app.exit(0);
    Ok(())
}

/// What a tray menu entry does. Only the two ids below are ever acted on.
#[derive(Debug, PartialEq, Eq)]
pub enum TrayChoice {
    Open,
    Quit,
}

/// Maps a tray menu id to its action. Anything unknown does nothing.
pub fn tray_choice(id: &str) -> Option<TrayChoice> {
    match id {
        "open" => Some(TrayChoice::Open),
        "quit" => Some(TrayChoice::Quit),
        _ => None,
    }
}

/// The Studio window hides to the tray instead of quitting, so OBS alerts keep running. Quit is in the tray menu.
pub fn hides_to_tray(window_label: &str) -> bool {
    window_label == "main"
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn add_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open VoxelOverlays", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut tray = TrayIconBuilder::with_id("voxeloverlays")
        .tooltip("VoxelOverlays")
        .menu(&menu)
        // Left click opens the window; the menu is on right click.
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match tray_choice(event.id().as_ref()) {
            Some(TrayChoice::Open) => show_main_window(app),
            Some(TrayChoice::Quit) => app.exit(0),
            None => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            secret_get,
            secret_set,
            secret_delete,
            google_sign_in,
            google_sign_in_cancel,
            app_version,
            check_for_update,
            install_update,
            open_project_page
        ])
        .setup(|app| {
            // Tidy up the previous version left behind by the last update.
            if let Ok(exe) = std::env::current_exe() {
                update::clean_up(&exe);
            }
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("studio.html".into()))
                .title("VoxelOverlays Studio")
                .inner_size(1440.0, 900.0)
                .min_inner_size(900.0, 600.0)
                // A secure origin, so the page can use Web Crypto for the OBS login.
                .use_https_scheme(true)
                .on_navigation(allow_navigation)
                .build()?;
            add_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if hides_to_tray(window.label()) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("VoxelOverlays could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tray_menu_ids_map_to_actions() {
        assert_eq!(tray_choice("open"), Some(TrayChoice::Open));
        assert_eq!(tray_choice("quit"), Some(TrayChoice::Quit));
        for other in ["", "OPEN", "open ", "exit", "quit;"] {
            assert_eq!(tray_choice(other), None, "{other:?} must do nothing");
        }
    }

    #[test]
    fn only_the_main_window_hides_to_the_tray() {
        assert!(hides_to_tray("main"));
        assert!(!hides_to_tray("other"));
        assert!(!hides_to_tray(""));
    }

    use keyring::{mock, set_default_credential_builder};

    fn mock_entry(name: &str) -> Entry {
        set_default_credential_builder(mock::default_credential_builder());
        Entry::new(SERVICE, name).unwrap()
    }

    fn url(text: &str) -> Url {
        Url::parse(text).unwrap()
    }

    #[test]
    fn only_the_obs_password_may_be_kept() {
        assert_eq!(check_key("obs-password"), Ok("obs-password"));
        for bad in ["", "OBS-PASSWORD", "obs-password ", "../obs-password", "google-token", "youtube-token", "*"] {
            assert!(check_key(bad).is_err(), "{bad:?} should be refused");
        }
    }

    #[test]
    fn values_must_be_present_and_bounded() {
        assert!(check_value("x").is_ok());
        assert!(check_value(&"x".repeat(MAX_SECRET_CHARS)).is_ok());
        assert!(check_value("").is_err());
        assert!(check_value(&"x".repeat(MAX_SECRET_CHARS + 1)).is_err());
        // Counted in characters, not bytes, so non-Latin passwords are not cut short.
        assert!(check_value(&"é".repeat(MAX_SECRET_CHARS)).is_ok());
    }

    #[test]
    fn errors_never_repeat_the_value() {
        let secret = "correct horse battery staple".repeat(40);
        let message = check_value(&secret).unwrap_err();
        assert!(!message.contains("correct horse"));
    }

    #[test]
    fn a_saved_secret_can_be_read_back_and_forgotten() {
        let entry = mock_entry("round-trip");
        assert_eq!(get_from(&entry), Ok(None));
        set_into(&entry, "dummy-value").unwrap();
        assert_eq!(get_from(&entry), Ok(Some("dummy-value".to_string())));
        delete_from(&entry).unwrap();
        assert_eq!(get_from(&entry), Ok(None));
    }

    #[test]
    fn forgetting_a_secret_that_is_not_there_succeeds() {
        assert_eq!(delete_from(&mock_entry("never-saved")), Ok(()));
    }

    #[test]
    fn an_empty_value_is_not_saved() {
        let entry = mock_entry("empty");
        assert!(set_into(&entry, "").is_err());
        assert_eq!(get_from(&entry), Ok(None));
    }

    #[test]
    fn navigation_stays_on_the_apps_own_pages() {
        assert!(allow_navigation(&url("https://tauri.localhost/studio.html")));
        assert!(allow_navigation(&url("https://tauri.localhost/widget.html?v=1&d=abc")));
        assert!(allow_navigation(&url("about:blank")));
        for bad in [
            "https://studio.voxelport.in/studio.html",
            "https://evil.example/",
            "https://tauri.localhost.evil.example/",
            "http://tauri.localhost/studio.html",
            "https://accounts.google.com/o/oauth2/v2/auth",
            "file:///C:/Windows/win.ini",
            "javascript:alert(1)",
            "about:srcdoc",
        ] {
            assert!(!allow_navigation(&url(bad)), "{bad} should be refused");
        }
    }

    #[test]
    fn the_dev_server_is_allowed_only_in_debug_builds_and_only_on_its_port() {
        assert_eq!(allow_navigation(&url("http://localhost:5173/studio.html")), cfg!(debug_assertions));
        assert!(!allow_navigation(&url("http://localhost:8080/")));
        assert!(!allow_navigation(&url("http://localhost/")));
    }
}

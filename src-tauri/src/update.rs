//! Updating the app from its own GitHub releases.
//!
//! Replacing a program is only safe if the new file can be proven to come from the author. So an update
//! is installed only when its **ed25519 signature** checks out against the public key built into this app
//! (`update-public-key.txt`). The signature is made when a release is built, with a private key that is
//! never in this repository. A file that is unsigned, altered, or signed by another key is refused.
//!
//! The rest is defence in depth:
//! - releases are read only from this project's releases, and a download link must point back into them;
//! - the update is downloaded with a size limit, and the app asks again for the newest release itself
//!   instead of trusting a link handed to it by the page;
//! - the old program is kept beside the new one until the next start, and put back if the swap fails.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// The repository whose releases are used.
pub const REPO: &str = "trazhub/stream-overlay-studio";

/// This build's version.
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");

/// The public half of the signing key, as base64. Only the matching private key can sign an update.
pub const PUBLIC_KEY: &str = include_str!("../update-public-key.txt");

/// An update is a small program. Anything bigger than this is not one.
const MAX_EXE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_SIG_BYTES: u64 = 1024;
const MAX_LIST_BYTES: u64 = 2 * 1024 * 1024;

/// Where to look and what to trust. The real values come from [`Source::production`].
pub struct Source {
    pub api_url: String,
    /// Every download link must start with this.
    pub asset_prefix: String,
    pub public_key: String,
}

impl Source {
    pub fn production() -> Self {
        Source {
            api_url: format!("https://api.github.com/repos/{REPO}/releases?per_page=20"),
            asset_prefix: format!("https://github.com/{REPO}/releases/download/"),
            public_key: PUBLIC_KEY.trim().to_string(),
        }
    }
}

#[derive(Debug, PartialEq, Clone, Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub notes_url: String,
    pub size: u64,
    #[serde(skip)]
    pub asset_url: String,
    #[serde(skip)]
    pub sig_url: String,
}

/// Parses `1.2.3`. Anything else, including a pre-release suffix, is not a version this app accepts.
pub fn parse_version(text: &str) -> Option<semver::Version> {
    let version = semver::Version::parse(text).ok()?;
    version.pre.is_empty().then_some(version)
}

/// True if `candidate` is a higher version than `current`.
pub fn is_newer(current: &str, candidate: &str) -> bool {
    match (parse_version(current), parse_version(candidate)) {
        (Some(current), Some(candidate)) => candidate > current,
        _ => false,
    }
}

/// From a GitHub release list, picks the highest version above `current` that has both the program and its
/// signature, or none.
pub fn pick_update(json: &str, current: &str, asset_prefix: &str) -> Result<Option<UpdateInfo>, String> {
    let list: serde_json::Value = serde_json::from_str(json).map_err(|_| "GitHub sent an answer that could not be read.".to_string())?;
    let releases = list.as_array().ok_or_else(|| "GitHub sent an unexpected answer.".to_string())?;
    let mut best: Option<(semver::Version, UpdateInfo)> = None;
    for release in releases {
        if release["draft"].as_bool().unwrap_or(true) {
            continue;
        }
        let Some(tag) = release["tag_name"].as_str() else { continue };
        let Some(version_text) = tag.strip_prefix("desktop-v") else { continue };
        let Some(version) = parse_version(version_text) else { continue };
        if !is_newer(current, version_text) {
            continue;
        }
        let exe_name = format!("VoxelOverlays-{version_text}-windows-x64.exe");
        let sig_name = format!("{exe_name}.sig");
        let find = |name: &str| {
            release["assets"].as_array().and_then(|assets| {
                assets.iter().find(|a| a["name"].as_str() == Some(name)).and_then(|a| {
                    let url = a["browser_download_url"].as_str()?;
                    url.starts_with(asset_prefix).then(|| (url.to_string(), a["size"].as_u64().unwrap_or(0)))
                })
            })
        };
        let (Some((asset_url, size)), Some((sig_url, _))) = (find(&exe_name), find(&sig_name)) else { continue };
        let notes_url = release["html_url"].as_str().filter(|u| u.starts_with("https://github.com/")).unwrap_or("").to_string();
        if best.as_ref().is_none_or(|(v, _)| &version > v) {
            best = Some((version, UpdateInfo { version: version_text.to_string(), notes_url, size, asset_url, sig_url }));
        }
    }
    Ok(best.map(|(_, info)| info))
}

/// True only for a page of this project on GitHub, such as a release's notes. The window may ask for
/// these to be opened in the browser, and for nothing else.
pub fn is_project_link(link: &str) -> bool {
    let Ok(url) = url::Url::parse(link) else { return false };
    url.scheme() == "https"
        && url.host_str() == Some("github.com")
        && url.username().is_empty()
        && url.password().is_none()
        && (url.path() == format!("/{REPO}") || url.path().starts_with(&format!("/{REPO}/")))
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(120)))
        .user_agent(format!("VoxelOverlays-desktop/{CURRENT_VERSION}"))
        .build()
        .into()
}

/// Says what went wrong in words a person can act on.
fn explain(error: ureq::Error) -> String {
    match error {
        // GitHub answers 403 or 429 when one network address has asked too often. It is common on shared connections.
        ureq::Error::StatusCode(403 | 429) => "GitHub is limiting requests from your network right now. Try again in a while.".to_string(),
        ureq::Error::StatusCode(404) => "That release was not found.".to_string(),
        ureq::Error::StatusCode(code) => format!("GitHub answered with an error ({code})."),
        _ => "Could not reach GitHub.".to_string(),
    }
}

fn get_bytes(url: &str, max: u64) -> Result<Vec<u8>, String> {
    let mut response = agent().get(url).call().map_err(explain)?;
    response
        .body_mut()
        .with_config()
        .limit(max)
        .read_to_vec()
        .map_err(|_| "The download failed or was too large.".to_string())
}

/// Looks for a newer release.
pub fn check(current: &str, source: &Source) -> Result<Option<UpdateInfo>, String> {
    let body = get_bytes(&source.api_url, MAX_LIST_BYTES)?;
    let text = String::from_utf8(body).map_err(|_| "GitHub sent an answer that could not be read.".to_string())?;
    pick_update(&text, current, &source.asset_prefix)
}

/// Succeeds only if `signature` (base64) is a valid signature of `data` by the key `public_key` (base64).
pub fn verify(public_key: &str, data: &[u8], signature: &str) -> Result<(), String> {
    let refuse = || "The update's signature is not valid, so it was not installed.".to_string();
    let key_bytes: [u8; 32] = B64.decode(public_key.trim()).ok().and_then(|b| b.try_into().ok()).ok_or_else(refuse)?;
    let sig_bytes: [u8; 64] = B64.decode(signature.trim()).ok().and_then(|b| b.try_into().ok()).ok_or_else(refuse)?;
    let key = VerifyingKey::from_bytes(&key_bytes).map_err(|_| refuse())?;
    key.verify(data, &Signature::from_bytes(&sig_bytes)).map_err(|_| refuse())
}

/// Signs `data` with a private seed (base64). Used by the release tool and tests.
pub fn sign(private_seed: &str, data: &[u8]) -> Result<String, String> {
    let seed: [u8; 32] = B64
        .decode(private_seed.trim())
        .ok()
        .and_then(|b| b.try_into().ok())
        .ok_or_else(|| "The signing key is not valid.".to_string())?;
    Ok(B64.encode(SigningKey::from_bytes(&seed).sign(data).to_bytes()))
}

/// The base64 public key for a private seed.
pub fn public_key_for(private_seed: &str) -> Result<String, String> {
    let seed: [u8; 32] = B64
        .decode(private_seed.trim())
        .ok()
        .and_then(|b| b.try_into().ok())
        .ok_or_else(|| "The signing key is not valid.".to_string())?;
    Ok(B64.encode(SigningKey::from_bytes(&seed).verifying_key().to_bytes()))
}

/// Downloads an update and returns the program's bytes, but only if its signature is valid.
pub fn download_verified(info: &UpdateInfo, source: &Source) -> Result<Vec<u8>, String> {
    if !info.asset_url.starts_with(&source.asset_prefix) || !info.sig_url.starts_with(&source.asset_prefix) {
        return Err("The update's address is not one of this project's releases.".to_string());
    }
    let signature = get_bytes(&info.sig_url, MAX_SIG_BYTES)?;
    let signature = String::from_utf8(signature).map_err(|_| "The update's signature could not be read.".to_string())?;
    let program = get_bytes(&info.asset_url, MAX_EXE_BYTES)?;
    // The MZ mark every Windows program starts with. A cheap check that this is a program at all.
    if !program.starts_with(b"MZ") {
        return Err("The download is not a Windows program, so it was not installed.".to_string());
    }
    verify(&source.public_key, &program, &signature)?;
    Ok(program)
}

fn side_file(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(suffix);
    path.with_file_name(name)
}

/// Puts `bytes` in place of the program at `current`. Windows will not overwrite a program that is running,
/// but it will let it be renamed, so the old one is moved aside and the new one takes its name.
/// If anything goes wrong the old program is put back.
pub fn swap_in(current: &Path, bytes: &[u8]) -> Result<(), String> {
    let new = side_file(current, ".new");
    let old = side_file(current, ".old");
    std::fs::write(&new, bytes).map_err(|_| {
        "The app could not write next to itself. Move it to a folder you can change, such as your Documents, and try again.".to_string()
    })?;
    let _ = std::fs::remove_file(&old);
    if std::fs::rename(current, &old).is_err() {
        let _ = std::fs::remove_file(&new);
        return Err("The app could not move itself aside to update.".to_string());
    }
    if std::fs::rename(&new, current).is_err() {
        // Put things back so the app still works.
        let _ = std::fs::rename(&old, current);
        let _ = std::fs::remove_file(&new);
        return Err("The update could not be put in place. Nothing was changed.".to_string());
    }
    Ok(())
}

/// Removes the previous version left by the last update. Safe to call at every start.
pub fn clean_up(current: &Path) {
    let _ = std::fs::remove_file(side_file(current, ".old"));
    let _ = std::fs::remove_file(side_file(current, ".new"));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::io::{Read, Write};
    use std::net::{Ipv4Addr, TcpListener};
    use std::thread;

    const SEED: &str = "AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE="; // 32 bytes of 0x01, a test key only
    const OTHER_SEED: &str = "AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgI="; // 32 bytes of 0x02

    fn program(tag: &str) -> Vec<u8> {
        let mut bytes = b"MZ".to_vec();
        bytes.extend_from_slice(tag.as_bytes());
        bytes
    }

    #[test]
    fn the_embedded_public_key_is_a_real_ed25519_key() {
        let key = B64.decode(PUBLIC_KEY.trim()).expect("update-public-key.txt must hold base64");
        assert_eq!(key.len(), 32);
        assert!(VerifyingKey::from_bytes(&key.try_into().unwrap()).is_ok());
    }

    #[test]
    fn only_this_projects_github_pages_may_be_opened() {
        assert!(is_project_link("https://github.com/trazhub/stream-overlay-studio/releases/tag/desktop-v0.2.0"));
        assert!(is_project_link("https://github.com/trazhub/stream-overlay-studio"));
        for bad in [
            "http://github.com/trazhub/stream-overlay-studio/releases",
            "https://github.com/someone-else/stream-overlay-studio/releases",
            "https://github.com/trazhub/stream-overlay-studio-evil/releases",
            "https://github.com.evil.example/trazhub/stream-overlay-studio/",
            "https://user@github.com/trazhub/stream-overlay-studio/",
            "https://evil.example/https://github.com/trazhub/stream-overlay-studio/",
            "javascript:alert(1)",
            "file:///C:/Windows/win.ini",
            "not a link",
            "",
        ] {
            assert!(!is_project_link(bad), "{bad:?} must not be opened");
        }
    }

    #[test]
    fn versions_compare_by_number_not_by_text() {
        assert!(is_newer("0.1.0", "0.2.0"));
        assert!(is_newer("0.9.0", "0.10.0"));
        assert!(is_newer("1.0.0", "1.0.1"));
        assert!(!is_newer("0.2.0", "0.2.0"));
        assert!(!is_newer("0.2.0", "0.1.9"));
        assert!(!is_newer("0.2.0", "0.3.0-beta.1"));
        assert!(!is_newer("0.2.0", "latest"));
        assert!(!is_newer("junk", "0.3.0"));
    }

    fn release(tag: &str, draft: bool, assets: &[(&str, &str)]) -> serde_json::Value {
        serde_json::json!({
            "tag_name": tag, "draft": draft, "prerelease": true,
            "html_url": format!("https://github.com/{REPO}/releases/tag/{tag}"),
            "assets": assets.iter().map(|(name, url)| serde_json::json!({"name": name, "size": 123, "browser_download_url": url})).collect::<Vec<_>>()
        })
    }

    fn assets(version: &str) -> Vec<(String, String)> {
        let exe = format!("VoxelOverlays-{version}-windows-x64.exe");
        vec![
            (exe.clone(), format!("https://github.com/{REPO}/releases/download/desktop-v{version}/{exe}")),
            (format!("{exe}.sig"), format!("https://github.com/{REPO}/releases/download/desktop-v{version}/{exe}.sig")),
        ]
    }

    fn pick(releases: Vec<serde_json::Value>, current: &str) -> Option<UpdateInfo> {
        let prefix = format!("https://github.com/{REPO}/releases/download/");
        pick_update(&serde_json::Value::Array(releases).to_string(), current, &prefix).unwrap()
    }

    fn full(version: &str) -> serde_json::Value {
        let a = assets(version);
        let refs: Vec<(&str, &str)> = a.iter().map(|(n, u)| (n.as_str(), u.as_str())).collect();
        release(&format!("desktop-v{version}"), false, &refs)
    }

    #[test]
    fn it_offers_the_newest_signed_release() {
        let found = pick(vec![full("0.2.0"), full("0.3.0"), full("0.1.0")], "0.1.0").unwrap();
        assert_eq!(found.version, "0.3.0");
        assert!(found.asset_url.ends_with("VoxelOverlays-0.3.0-windows-x64.exe"));
        assert!(found.sig_url.ends_with("VoxelOverlays-0.3.0-windows-x64.exe.sig"));
        assert!(found.notes_url.starts_with("https://github.com/"));
    }

    #[test]
    fn it_offers_nothing_when_up_to_date() {
        assert_eq!(pick(vec![full("0.1.0"), full("0.2.0")], "0.2.0"), None);
        assert_eq!(pick(vec![], "0.1.0"), None);
    }

    #[test]
    fn a_release_without_a_signature_is_not_offered() {
        let a = assets("0.2.0");
        let exe_only = release("desktop-v0.2.0", false, &[(a[0].0.as_str(), a[0].1.as_str())]);
        assert_eq!(pick(vec![exe_only], "0.1.0"), None);
    }

    #[test]
    fn drafts_other_tags_and_other_hosts_are_ignored() {
        let a = assets("0.2.0");
        let refs: Vec<(&str, &str)> = a.iter().map(|(n, u)| (n.as_str(), u.as_str())).collect();
        let draft = release("desktop-v0.2.0", true, &refs);
        let site_tag = release("v9.9.9", false, &refs);
        let wrong_name = release("desktop-v0.2.0", false, &[("evil.exe", &a[0].1), ("evil.exe.sig", &a[1].1)]);
        let elsewhere = release(
            "desktop-v0.2.0",
            false,
            &[(a[0].0.as_str(), "https://evil.example/a.exe"), (a[1].0.as_str(), "https://evil.example/a.sig")],
        );
        assert_eq!(pick(vec![draft, site_tag, wrong_name, elsewhere], "0.1.0"), None);
    }

    #[test]
    fn a_pre_release_version_number_is_not_offered() {
        assert_eq!(pick(vec![full("0.2.0-beta.1")], "0.1.0"), None);
    }

    #[test]
    fn an_unreadable_answer_is_an_error_not_a_crash() {
        assert!(pick_update("not json", "0.1.0", "x").is_err());
        assert!(pick_update("{\"message\":\"rate limited\"}", "0.1.0", "x").is_err());
    }

    #[test]
    fn a_signature_made_with_the_key_is_accepted_and_nothing_else_is() {
        let data = program("one");
        let public = public_key_for(SEED).unwrap();
        let signature = sign(SEED, &data).unwrap();
        assert!(verify(&public, &data, &signature).is_ok());
        // Altered file, other signer, and garbage are all refused.
        assert!(verify(&public, &program("two"), &signature).is_err());
        assert!(verify(&public, &data, &sign(OTHER_SEED, &data).unwrap()).is_err());
        assert!(verify(&public_key_for(OTHER_SEED).unwrap(), &data, &signature).is_err());
        assert!(verify(&public, &data, "not base64!!").is_err());
        assert!(verify(&public, &data, "").is_err());
        assert!(verify("nonsense", &data, &signature).is_err());
        assert!(verify(&public, &[], &signature).is_err());
    }

    #[test]
    fn the_signing_key_must_be_a_valid_seed() {
        assert!(sign("short", b"x").is_err());
        assert!(public_key_for("").is_err());
    }

    fn source(port: u16) -> Source {
        Source {
            api_url: format!("http://127.0.0.1:{port}/releases"),
            asset_prefix: format!("http://127.0.0.1:{port}/download/"),
            public_key: public_key_for(SEED).unwrap(),
        }
    }

    fn list_for(port: u16, version: &str) -> Vec<u8> {
        let exe = format!("VoxelOverlays-{version}-windows-x64.exe");
        serde_json::json!([{
            "tag_name": format!("desktop-v{version}"), "draft": false, "prerelease": true,
            "html_url": format!("https://github.com/{REPO}/releases/tag/desktop-v{version}"),
            "assets": [
                {"name": exe, "size": 10, "browser_download_url": format!("http://127.0.0.1:{port}/download/{exe}")},
                {"name": format!("{exe}.sig"), "size": 88, "browser_download_url": format!("http://127.0.0.1:{port}/download/{exe}.sig")}
            ]
        }])
        .to_string()
        .into_bytes()
    }

    /// Stands in for GitHub on this computer and runs the whole path: find an update, download it, check it.
    /// The program is signed with `signing_seed`. Returns what was found and what was accepted.
    fn run_update(signing_seed: &str, exe: &[u8]) -> (Result<Option<UpdateInfo>, String>, Result<Vec<u8>, String>) {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let exe_name = "VoxelOverlays-0.2.0-windows-x64.exe";
        let mut routes: HashMap<String, Vec<u8>> = HashMap::new();
        routes.insert("/releases".to_string(), list_for(port, "0.2.0"));
        routes.insert(format!("/download/{exe_name}"), exe.to_vec());
        routes.insert(format!("/download/{exe_name}.sig"), sign(signing_seed, exe).unwrap().into_bytes());
        // One request for the list, then the signature and the program.
        let server = thread::spawn(move || {
            for _ in 0..3 {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buffer = [0u8; 4096];
                let n = stream.read(&mut buffer).unwrap_or(0);
                let request = String::from_utf8_lossy(&buffer[..n]).to_string();
                let path = request.split_whitespace().nth(1).unwrap_or("/").to_string();
                let (status, body) = match routes.get(&path) {
                    Some(body) => ("200 OK", body.clone()),
                    None => ("404 Not Found", b"missing".to_vec()),
                };
                let head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.write_all(&body);
            }
        });
        let src = source(port);
        let found = check("0.1.0", &src);
        let downloaded = match &found {
            Ok(Some(info)) => download_verified(info, &src),
            _ => Err("nothing to download".to_string()),
        };
        server.join().unwrap();
        (found, downloaded)
    }

    #[test]
    fn the_whole_update_path_works_against_a_stand_in_for_github() {
        let exe = program("new build");
        let (found, downloaded) = run_update(SEED, &exe);
        let info = found.unwrap().expect("an update should be found");
        assert_eq!(info.version, "0.2.0");
        assert_eq!(downloaded.unwrap(), exe);
    }

    /// Answers every request with one status, then stops.
    fn always(status: &'static str) -> u16 {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let mut buffer = [0u8; 2048];
                let _ = stream.read(&mut buffer);
                let _ = stream.write_all(format!("HTTP/1.1 {status}\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}").as_bytes());
            }
        });
        port
    }

    #[test]
    fn being_rate_limited_is_reported_as_that_not_as_a_lost_connection() {
        for status in ["403 Forbidden", "429 Too Many Requests"] {
            let error = check("0.1.0", &source(always(status))).unwrap_err();
            assert!(error.contains("limiting requests"), "{status}: {error}");
            assert!(!error.contains("Could not reach"), "{status}: {error}");
        }
    }

    #[test]
    fn other_failures_are_told_apart_too() {
        assert!(check("0.1.0", &source(always("404 Not Found"))).unwrap_err().contains("not found"));
        assert!(check("0.1.0", &source(always("500 Internal Server Error"))).unwrap_err().contains("500"));
        // Nothing listening at all is a real connection problem.
        let closed = { let l = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap(); l.local_addr().unwrap().port() };
        assert!(check("0.1.0", &source(closed)).unwrap_err().contains("Could not reach"));
    }

    #[test]
    fn an_update_signed_by_someone_else_is_downloaded_but_never_accepted() {
        let exe = program("tampered");
        let (found, downloaded) = run_update(OTHER_SEED, &exe);
        assert!(found.unwrap().is_some());
        let error = downloaded.unwrap_err();
        assert!(error.contains("signature"), "{error}");
    }

    #[test]
    fn a_download_that_is_not_a_program_is_refused_even_if_signed() {
        let (_, downloaded) = run_update(SEED, b"<html>not a program</html>");
        assert!(downloaded.unwrap_err().contains("not a Windows program"));
    }

    #[test]
    fn a_link_outside_this_projects_releases_is_never_followed() {
        let info = UpdateInfo {
            version: "0.2.0".into(),
            notes_url: String::new(),
            size: 1,
            asset_url: "https://evil.example/a.exe".into(),
            sig_url: "https://evil.example/a.sig".into(),
        };
        let src = Source::production();
        assert!(download_verified(&info, &src).unwrap_err().contains("not one of this project"));
    }

    #[test]
    fn production_settings_point_at_this_projects_releases_over_https() {
        let src = Source::production();
        assert!(src.api_url.starts_with("https://api.github.com/repos/trazhub/stream-overlay-studio/"));
        assert!(src.asset_prefix.starts_with("https://github.com/trazhub/stream-overlay-studio/releases/download/"));
    }

    #[test]
    fn swapping_replaces_the_program_and_keeps_the_old_one_aside() {
        let dir = tempfile::tempdir().unwrap();
        let current = dir.path().join("app.exe");
        std::fs::write(&current, b"MZ old").unwrap();
        swap_in(&current, b"MZ new").unwrap();
        assert_eq!(std::fs::read(&current).unwrap(), b"MZ new");
        assert_eq!(std::fs::read(dir.path().join("app.exe.old")).unwrap(), b"MZ old");
        assert!(!dir.path().join("app.exe.new").exists());
        clean_up(&current);
        assert!(!dir.path().join("app.exe.old").exists());
        assert_eq!(std::fs::read(&current).unwrap(), b"MZ new");
    }

    #[test]
    fn a_failed_swap_leaves_the_working_program_alone() {
        let dir = tempfile::tempdir().unwrap();
        let missing = dir.path().join("nope").join("app.exe");
        assert!(swap_in(&missing, b"MZ new").is_err());
        let current = dir.path().join("app.exe");
        std::fs::write(&current, b"MZ old").unwrap();
        // A folder where the new file should go makes the write fail.
        std::fs::create_dir(dir.path().join("app.exe.new")).unwrap();
        assert!(swap_in(&current, b"MZ new").is_err());
        assert_eq!(std::fs::read(&current).unwrap(), b"MZ old");
    }
}

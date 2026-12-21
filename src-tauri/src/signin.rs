//! Google sign-in through the computer's default browser.
//!
//! Google often refuses sign-in inside an embedded window, and a browser is where people already are
//! signed in. So the app opens the default browser on a small page of the public site. The page does the
//! normal Google sign-in, then posts the result back to this app on `127.0.0.1`, which never leaves the
//! computer.
//!
//! What keeps this safe:
//! - the app listens only on the loopback address, on a random port, for one sign-in;
//! - a one-time random code travels in the opened link and must come back with the token. It is not a
//!   Google secret, and without it nothing is accepted;
//! - the token travels in the body of a form post, never in a link, so it is not in browser history;
//! - the request must name this exact listener (`Host`) and come from the site's own page (`Origin`);
//! - the first valid post wins, the listener then closes, and it gives up after a few minutes.

use serde::Serialize;
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};
use url::Url;

/// The page that does the Google sign-in. It lives on the public site, which is the authorized origin of the
/// Google client ID.
pub const SIGN_IN_PAGE: &str = "https://studio.voxelport.in/desktop-signin.html";

/// The one permission the app may receive.
const REQUIRED_SCOPE: &str = "https://www.googleapis.com/auth/youtube.readonly";

/// How long to wait for the person to finish signing in.
pub const WAIT: Duration = Duration::from_secs(180);

const MAX_HEAD: usize = 8 * 1024;
const MAX_BODY: usize = 16 * 1024;
const MAX_TOKEN_CHARS: usize = 4096;
/// A Google access token lasts about an hour. Anything longer is not one.
const MAX_EXPIRES_IN: u64 = 86_400;
const MAX_BAD_ATTEMPTS: u32 = 20;

/// Each sign-in gets a number. Starting a new one, or cancelling, retires the old one.
static CURRENT: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, PartialEq, Serialize)]
pub struct SignInResult {
    pub access_token: String,
    pub expires_in: u64,
    pub scope: String,
}

/// Why a request was turned away. Never carries the request's contents.
#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Refusal {
    NotFound,
    Method,
    Host,
    Origin,
    ContentType,
    TooLarge,
    Malformed,
    Code,
    Token,
    Scope,
}

impl Refusal {
    fn status(self) -> (u16, &'static str) {
        match self {
            Refusal::NotFound => (404, "Not Found"),
            Refusal::Method => (405, "Method Not Allowed"),
            Refusal::TooLarge => (413, "Payload Too Large"),
            Refusal::Host | Refusal::Origin | Refusal::Code => (403, "Forbidden"),
            Refusal::ContentType | Refusal::Malformed | Refusal::Token | Refusal::Scope => (400, "Bad Request"),
        }
    }
}

/// What a valid hand-off must match.
pub struct Expected<'a> {
    pub port: u16,
    pub code: &'a str,
    pub origin: &'a str,
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// 32 random bytes as 64 hex characters.
pub fn new_code() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| "Could not make a random code for sign-in.".to_string())?;
    Ok(hex(&bytes))
}

/// Compares without stopping at the first difference.
pub fn same(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |diff, (x, y)| diff | (x ^ y)) == 0
}

/// `https://host[:port]` of a page address.
pub fn origin_of(page: &str) -> Result<String, String> {
    let url = Url::parse(page).map_err(|_| "The sign-in page address is not valid.".to_string())?;
    if url.scheme() != "https" && !(cfg!(test) && url.scheme() == "http") {
        return Err("The sign-in page must use https.".to_string());
    }
    Ok(url.origin().ascii_serialization())
}

/// Reads the part of a request before the body, and returns the headers.
fn parse_head(head: &str, expected: &Expected) -> Result<usize, Refusal> {
    let mut lines = head.split("\r\n");
    let request_line = lines.next().ok_or(Refusal::Malformed)?;
    let mut parts = request_line.split(' ');
    let (method, target, version) = (parts.next(), parts.next(), parts.next());
    let (Some(method), Some(target), Some(version)) = (method, target, version) else {
        return Err(Refusal::Malformed);
    };
    if !version.starts_with("HTTP/1.") {
        return Err(Refusal::Malformed);
    }
    if target != "/" {
        return Err(Refusal::NotFound);
    }
    if method != "POST" {
        return Err(if method == "GET" || method == "HEAD" { Refusal::NotFound } else { Refusal::Method });
    }
    let (mut host, mut origin, mut kind, mut length) = (None, None, None, None);
    for line in lines {
        let Some((name, value)) = line.split_once(':') else { continue };
        let value = value.trim();
        match name.trim().to_ascii_lowercase().as_str() {
            "host" => host = Some(value),
            "origin" => origin = Some(value),
            "content-type" => kind = Some(value),
            "content-length" => length = value.parse::<usize>().ok(),
            _ => {}
        }
    }
    // The request must name this listener, which also stops a web page from reaching it by another name.
    if host != Some(format!("127.0.0.1:{}", expected.port).as_str()) {
        return Err(Refusal::Host);
    }
    if origin != Some(expected.origin) {
        return Err(Refusal::Origin);
    }
    if !kind.is_some_and(|k| k.to_ascii_lowercase().starts_with("application/x-www-form-urlencoded")) {
        return Err(Refusal::ContentType);
    }
    let length = length.ok_or(Refusal::Malformed)?;
    if length > MAX_BODY {
        return Err(Refusal::TooLarge);
    }
    Ok(length)
}

/// Checks the form fields and returns the token.
fn parse_form(body: &[u8], expected: &Expected) -> Result<SignInResult, Refusal> {
    let (mut code, mut token, mut expires, mut scope) = (None, None, None, None);
    for (key, value) in url::form_urlencoded::parse(body) {
        match key.as_ref() {
            "code" => code = Some(value.into_owned()),
            "access_token" => token = Some(value.into_owned()),
            "expires_in" => expires = value.parse::<u64>().ok(),
            "scope" => scope = Some(value.into_owned()),
            _ => {}
        }
    }
    if !code.is_some_and(|c| same(c.as_bytes(), expected.code.as_bytes())) {
        return Err(Refusal::Code);
    }
    let token = token.ok_or(Refusal::Token)?;
    let looks_like_a_token = !token.is_empty()
        && token.chars().count() <= MAX_TOKEN_CHARS
        && token.chars().all(|c| c.is_ascii_graphic());
    if !looks_like_a_token {
        return Err(Refusal::Token);
    }
    let expires_in = expires.filter(|e| (1..=MAX_EXPIRES_IN).contains(e)).ok_or(Refusal::Token)?;
    let scope = scope.unwrap_or_default();
    if !scope.split(' ').any(|s| s == REQUIRED_SCOPE) {
        return Err(Refusal::Scope);
    }
    Ok(SignInResult { access_token: token, expires_in, scope })
}

/// Reads one request from the connection and decides whether it is the hand-off.
pub fn read_handoff(stream: &mut TcpStream, expected: &Expected) -> Result<SignInResult, Refusal> {
    stream.set_read_timeout(Some(Duration::from_secs(5))).map_err(|_| Refusal::Malformed)?;
    let mut buffer: Vec<u8> = Vec::new();
    let mut chunk = [0u8; 2048];
    let head_end = loop {
        if let Some(position) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
            break position;
        }
        if buffer.len() > MAX_HEAD {
            return Err(Refusal::TooLarge);
        }
        match stream.read(&mut chunk) {
            Ok(0) => return Err(Refusal::Malformed),
            Ok(n) => buffer.extend_from_slice(&chunk[..n]),
            Err(_) => return Err(Refusal::Malformed),
        }
    };
    let head = std::str::from_utf8(&buffer[..head_end]).map_err(|_| Refusal::Malformed)?;
    let length = parse_head(head, expected)?;
    let mut body: Vec<u8> = buffer[head_end + 4..].to_vec();
    while body.len() < length {
        match stream.read(&mut chunk) {
            Ok(0) => return Err(Refusal::Malformed),
            Ok(n) => body.extend_from_slice(&chunk[..n]),
            Err(_) => return Err(Refusal::Malformed),
        }
        if body.len() > MAX_BODY {
            return Err(Refusal::TooLarge);
        }
    }
    body.truncate(length);
    parse_form(&body, expected)
}

fn respond(stream: &mut TcpStream, status: (u16, &str), body: &str) {
    let text = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n{}",
        status.0,
        status.1,
        body.len(),
        body
    );
    let _ = stream.write_all(text.as_bytes());
    let _ = stream.flush();
    let _ = stream.shutdown(std::net::Shutdown::Both);
}

const DONE_PAGE: &str = "<!doctype html><meta charset=\"utf-8\"><title>Signed in</title><body style=\"font-family:system-ui;background:#171717;color:#f5f5f5;display:grid;place-items:center;height:100vh;margin:0\"><main style=\"text-align:center\"><h1>You are signed in</h1><p>You can close this tab and go back to VoxelOverlays.</p></main>";
const REFUSED_PAGE: &str = "<!doctype html><meta charset=\"utf-8\"><title>Not accepted</title><p>This request was not accepted.</p>";

/// Waits for the hand-off. Gives up when the time is up, when the sign-in is replaced or cancelled, or after
/// too many bad requests.
pub fn wait_for_handoff(
    listener: &TcpListener,
    expected: &Expected,
    generation: u64,
    deadline: Instant,
) -> Result<SignInResult, String> {
    listener.set_nonblocking(true).map_err(|_| "Could not wait for the sign-in.".to_string())?;
    let mut bad = 0;
    loop {
        if CURRENT.load(Ordering::SeqCst) != generation {
            return Err("The sign-in was cancelled.".to_string());
        }
        if Instant::now() >= deadline {
            return Err("The sign-in took too long. Try again.".to_string());
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_nonblocking(false);
                match read_handoff(&mut stream, expected) {
                    Ok(result) => {
                        respond(&mut stream, (200, "OK"), DONE_PAGE);
                        return Ok(result);
                    }
                    Err(refusal) => {
                        respond(&mut stream, refusal.status(), REFUSED_PAGE);
                        bad += 1;
                        if bad >= MAX_BAD_ATTEMPTS {
                            return Err("Too many invalid sign-in attempts.".to_string());
                        }
                    }
                }
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(40)),
            Err(_) => return Err("Could not wait for the sign-in.".to_string()),
        }
    }
}

/// Opens the browser on the sign-in page and waits for the token.
/// `open` is how the link is shown to the person. It is a parameter so tests can stand in for a browser.
pub fn run(page: &str, open: &dyn Fn(&str) -> Result<(), String>, wait: Duration) -> Result<SignInResult, String> {
    let origin = origin_of(page)?;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|_| "Could not start the sign-in.".to_string())?;
    let port = listener.local_addr().map_err(|_| "Could not start the sign-in.".to_string())?.port();
    let code = new_code()?;
    let generation = CURRENT.fetch_add(1, Ordering::SeqCst) + 1;
    open(&format!("{page}?port={port}&code={code}"))?;
    wait_for_handoff(&listener, &Expected { port, code: &code, origin: &origin }, generation, Instant::now() + wait)
}

/// Stops any sign-in that is waiting.
pub fn cancel() {
    CURRENT.fetch_add(1, Ordering::SeqCst);
}

/// Opens a link in the default browser. Only https links are ever opened.
pub fn open_in_browser(link: &str) -> Result<(), String> {
    if !link.starts_with("https://") {
        return Err("Only secure links can be opened.".to_string());
    }
    open::that(link).map_err(|_| "Could not open your browser.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use std::thread;

    // Sign-ins share one counter, so the tests that run a whole sign-in take turns.
    static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

    const ORIGIN: &str = "https://studio.example.test";

    fn expected(port: u16, code: &str) -> Expected<'_> {
        Expected { port, code, origin: ORIGIN }
    }

    fn form(code: &str, token: &str, expires: &str, scope: &str) -> String {
        format!(
            "code={code}&access_token={token}&expires_in={expires}&scope={}",
            url::form_urlencoded::byte_serialize(scope.as_bytes()).collect::<String>()
        )
    }

    fn request(port: u16, origin: &str, body: &str) -> String {
        format!(
            "POST / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: {origin}\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: {}\r\n\r\n{body}",
            body.len()
        )
    }

    /// Sends raw bytes to a listener and returns what the app made of them.
    fn send(raw: String, code: &str) -> Result<SignInResult, Refusal> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let raw = raw.replace("{port}", &port.to_string());
        let client = thread::spawn(move || {
            let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
            s.write_all(raw.as_bytes()).unwrap();
            let mut ignored = Vec::new();
            let _ = s.read_to_end(&mut ignored);
        });
        let (mut stream, _) = listener.accept().unwrap();
        let result = read_handoff(&mut stream, &expected(port, code));
        let _ = stream.shutdown(std::net::Shutdown::Both);
        client.join().unwrap();
        result
    }

    const CODE: &str = "c0de";

    fn good_body() -> String {
        form(CODE, "ya29.token_value-1", "3599", REQUIRED_SCOPE)
    }

    fn post(origin: &str, body: &str) -> String {
        request(0, origin, body).replace("127.0.0.1:0", "127.0.0.1:{port}")
    }

    #[test]
    fn codes_are_long_random_and_different_each_time() {
        let a = new_code().unwrap();
        let b = new_code().unwrap();
        assert_eq!(a.len(), 64);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
    }

    #[test]
    fn same_compares_every_byte() {
        assert!(same(b"abc", b"abc"));
        assert!(!same(b"abc", b"abd"));
        assert!(!same(b"abc", b"ab"));
        assert!(!same(b"", b"a"));
    }

    #[test]
    fn the_origin_comes_from_the_page_address() {
        assert_eq!(origin_of("https://studio.voxelport.in/desktop-signin.html").unwrap(), "https://studio.voxelport.in");
        assert!(origin_of("not a url").is_err());
        assert!(origin_of("ftp://x.example/").is_err());
    }

    #[test]
    fn the_real_sign_in_page_is_on_the_public_site_over_https() {
        assert!(SIGN_IN_PAGE.starts_with("https://studio.voxelport.in/"));
    }

    #[test]
    fn a_correct_hand_off_is_accepted() {
        let result = send(post(ORIGIN, &good_body()), CODE).unwrap();
        assert_eq!(result.access_token, "ya29.token_value-1");
        assert_eq!(result.expires_in, 3599);
        assert_eq!(result.scope, REQUIRED_SCOPE);
    }

    #[test]
    fn a_wrong_code_is_refused() {
        let body = form("wrong", "tok", "3599", REQUIRED_SCOPE);
        assert_eq!(send(post(ORIGIN, &body), CODE), Err(Refusal::Code));
        let body = "access_token=tok&expires_in=3599".to_string();
        assert_eq!(send(post(ORIGIN, &body), CODE), Err(Refusal::Code));
    }

    #[test]
    fn a_request_from_another_website_is_refused() {
        assert_eq!(send(post("https://evil.example", &good_body()), CODE), Err(Refusal::Origin));
        assert_eq!(send(post("null", &good_body()), CODE), Err(Refusal::Origin));
    }

    #[test]
    fn a_request_that_names_another_host_is_refused() {
        let raw = post(ORIGIN, &good_body()).replace("Host: 127.0.0.1:{port}", "Host: evil.example");
        assert_eq!(send(raw, CODE), Err(Refusal::Host));
        let raw = post(ORIGIN, &good_body()).replace("Host: 127.0.0.1:{port}", "Host: localhost:{port}");
        assert_eq!(send(raw, CODE), Err(Refusal::Host));
    }

    #[test]
    fn only_a_form_post_to_the_root_is_considered() {
        let get = "GET / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n".to_string();
        assert_eq!(send(get, CODE), Err(Refusal::NotFound));
        let elsewhere = post(ORIGIN, &good_body()).replace("POST /", "POST /token");
        assert_eq!(send(elsewhere, CODE), Err(Refusal::NotFound));
        let put = post(ORIGIN, &good_body()).replace("POST", "PUT");
        assert_eq!(send(put, CODE), Err(Refusal::Method));
        let json = post(ORIGIN, &good_body()).replace("application/x-www-form-urlencoded", "application/json");
        assert_eq!(send(json, CODE), Err(Refusal::ContentType));
    }

    #[test]
    fn oversized_bodies_are_refused_before_they_are_read() {
        let huge = format!("code={CODE}&access_token={}", "a".repeat(MAX_BODY + 10));
        assert_eq!(send(post(ORIGIN, &huge), CODE), Err(Refusal::TooLarge));
    }

    #[test]
    fn a_missing_length_or_a_cut_off_request_is_refused() {
        let no_length = "POST / HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: https://studio.example.test\r\nContent-Type: application/x-www-form-urlencoded\r\n\r\n".to_string();
        assert_eq!(send(no_length, CODE), Err(Refusal::Malformed));
        let short = post(ORIGIN, &good_body()).replace(&format!("Content-Length: {}", good_body().len()), "Content-Length: 5000");
        assert_eq!(send(short, CODE), Err(Refusal::Malformed));
    }

    #[test]
    fn odd_tokens_lifetimes_and_scopes_are_refused() {
        for (token, expires, scope, want) in [
            ("", "3599", REQUIRED_SCOPE, Refusal::Token),
            ("has space", "3599", REQUIRED_SCOPE, Refusal::Token),
            ("tok", "0", REQUIRED_SCOPE, Refusal::Token),
            ("tok", "99999999", REQUIRED_SCOPE, Refusal::Token),
            ("tok", "abc", REQUIRED_SCOPE, Refusal::Token),
            ("tok", "3599", "", Refusal::Scope),
            ("tok", "3599", "email profile", Refusal::Scope),
            ("tok", "3599", "https://www.googleapis.com/auth/youtube", Refusal::Scope),
        ] {
            let body = form(CODE, token, expires, scope);
            assert_eq!(send(post(ORIGIN, &body), CODE), Err(want), "{token:?} {expires:?} {scope:?}");
        }
    }

    #[test]
    fn extra_scopes_are_fine_as_long_as_the_needed_one_is_there() {
        let scope = format!("openid {REQUIRED_SCOPE}");
        let result = send(post(ORIGIN, &form(CODE, "tok", "100", &scope)), CODE).unwrap();
        assert_eq!(result.scope, scope);
    }

    #[test]
    fn refusals_never_contain_the_request() {
        // The error type holds no text at all, so there is nothing that could repeat a token.
        assert_eq!(std::mem::size_of::<Refusal>(), 1);
    }

    #[test]
    fn a_whole_sign_in_finishes_when_the_page_posts_back() {
        let _turn = ONE_AT_A_TIME.lock().unwrap();
        let open = |link: &str| -> Result<(), String> {
            let url = Url::parse(link).unwrap();
            let query: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
            assert_eq!(query["port"].parse::<u16>().is_ok(), true);
            assert_eq!(query["code"].len(), 64);
            assert!(!link.contains("access_token"));
            let (port, code) = (query["port"].parse::<u16>().unwrap(), query["code"].clone());
            // The page, signing in and posting back.
            thread::spawn(move || {
                let body = form(&code, "ya29.abc", "3500", REQUIRED_SCOPE);
                let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
                s.write_all(request(port, "http://studio.example.test", &body).as_bytes()).unwrap();
                let mut answer = String::new();
                let _ = s.read_to_string(&mut answer);
                assert!(answer.starts_with("HTTP/1.1 200"), "{answer}");
                assert!(!answer.contains("ya29"), "the answer must not repeat the token");
            });
            Ok(())
        };
        let result = run("http://studio.example.test/desktop-signin.html", &open, Duration::from_secs(10)).unwrap();
        assert_eq!(result.access_token, "ya29.abc");
        assert_eq!(result.expires_in, 3500);
    }

    #[test]
    fn a_stranger_cannot_use_up_the_sign_in() {
        let _turn = ONE_AT_A_TIME.lock().unwrap();
        let open = |link: &str| -> Result<(), String> {
            let url = Url::parse(link).unwrap();
            let query: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
            let (port, code) = (query["port"].parse::<u16>().unwrap(), query["code"].clone());
            thread::spawn(move || {
                // First a request with a guessed code, then the real one.
                for body in [form("guess", "evil", "3500", REQUIRED_SCOPE), form(&code, "good", "3500", REQUIRED_SCOPE)] {
                    let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
                    s.write_all(request(port, "http://studio.example.test", &body).as_bytes()).unwrap();
                    let mut ignored = String::new();
                    let _ = s.read_to_string(&mut ignored);
                }
            });
            Ok(())
        };
        let result = run("http://studio.example.test/desktop-signin.html", &open, Duration::from_secs(10)).unwrap();
        assert_eq!(result.access_token, "good");
    }

    #[test]
    fn it_gives_up_when_nobody_signs_in() {
        let _turn = ONE_AT_A_TIME.lock().unwrap();
        let error = run("http://studio.example.test/desktop-signin.html", &|_| Ok(()), Duration::from_millis(300)).unwrap_err();
        assert!(error.contains("too long"), "{error}");
    }

    #[test]
    fn cancelling_stops_a_waiting_sign_in() {
        let _turn = ONE_AT_A_TIME.lock().unwrap();
        let canceller = thread::spawn(|| {
            thread::sleep(Duration::from_millis(250));
            cancel();
        });
        let error = run("http://studio.example.test/desktop-signin.html", &|_| Ok(()), Duration::from_secs(10)).unwrap_err();
        canceller.join().unwrap();
        assert!(error.contains("cancelled"), "{error}");
    }

    #[test]
    fn starting_a_new_sign_in_retires_the_old_one() {
        let _turn = ONE_AT_A_TIME.lock().unwrap();
        let first = thread::spawn(|| run("http://studio.example.test/desktop-signin.html", &|_| Ok(()), Duration::from_secs(10)));
        thread::sleep(Duration::from_millis(250));
        let second = run("http://studio.example.test/desktop-signin.html", &|_| Ok(()), Duration::from_millis(200));
        assert!(second.is_err());
        let error = first.join().unwrap().unwrap_err();
        assert!(error.contains("cancelled"), "{error}");
    }

    #[test]
    fn the_browser_is_never_asked_to_open_an_insecure_link() {
        assert!(open_in_browser("http://example.com").is_err());
        assert!(open_in_browser("javascript:alert(1)").is_err());
        assert!(open_in_browser("file:///C:/Windows/win.ini").is_err());
    }
}

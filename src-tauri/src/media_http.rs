//! Videos for the page over HTTP, on Linux and macOS (paw-vdb3; PawPlayer's media.rs, for paths). WebKit plays media over http, https and
//! blob only, never from a custom scheme such as asset: (WebKit bug 146351, tauri#3725). WebView2 needs none of this: Windows keeps asset:.
//!
//! A small server on 127.0.0.1, a free port: GET or HEAD /<token>/<the file's path, percent encoded>. The page may read any file already
//! (the asset protocol's scope is "**"), so the path itself is the address. Any other program or web page can reach the port, so a request
//! is answered only when its path starts with this launch's 128 bit token, its Host is the server's own address (a DNS rebinding page
//! sends its own name) and its Origin, if it has one, is the app's page.
use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

const HEAD_MAX: u64 = 32 << 10; // a request's line and headers (a path is up to 4096 bytes, three times that encoded)
const CONNECTIONS_MAX: usize = 64;
const IDLE: Duration = Duration::from_secs(60); // a kept connection with no request
const CHUNK: usize = 256 << 10;
/// Where the page is served from: the app's own scheme, and Vite in a dev run.
const ORIGINS: [&str; 2] = ["tauri://localhost", "http://localhost:5173"];

pub struct Media {
  /// "127.0.0.1:<port>", the only Host answered
  host: String,
  token: String,
}

impl Media {
  /// The server, listening until the process ends.
  pub fn start() -> io::Result<Arc<Media>> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
    let mut secret = [0u8; 16];
    File::open("/dev/urandom")?.read_exact(&mut secret)?;
    let token = secret.iter().map(|b| format!("{b:02x}")).collect();
    let me = Arc::new(Media { host: listener.local_addr()?.to_string(), token });
    let m = me.clone();
    std::thread::Builder::new().name("media".into()).spawn(move || {
      let slots = Arc::new(()); // one more count per open connection
      for s in listener.incoming() {
        let Ok(s) = s else {
          std::thread::sleep(Duration::from_millis(50)); // out of handles, say: not a busy loop
          continue;
        };
        if Arc::strong_count(&slots) > CONNECTIONS_MAX {
          continue;
        }
        let (m, slot) = (m.clone(), slots.clone());
        let _ = std::thread::Builder::new().name("media connection".into()).spawn(move || {
          let _slot = slot;
          let _ = m.serve(s); // an error is the page letting go of the connection
        });
      }
    })?;
    Ok(me)
  }

  /// "http://127.0.0.1:<port>/<token>/": the page adds encodeURIComponent(path) (src/app/backend.js mediaUrl).
  pub fn base(&self) -> String {
    format!("http://{}/{}/", self.host, self.token)
  }

  /// One connection: its requests, one after the other, until it closes, idles or is refused.
  fn serve(&self, mut w: TcpStream) -> io::Result<()> {
    w.set_nodelay(true)?;
    w.set_read_timeout(Some(IDLE))?; // no write timeout: a paused video leaves its response unread for as long as it is paused
    let mut r = BufReader::new(w.try_clone()?);
    loop {
      let mut head = String::new();
      let mut lines = r.by_ref().take(HEAD_MAX);
      while !head.ends_with("\r\n\r\n") {
        if lines.read_line(&mut head)? == 0 {
          return Ok(()); // closed, or a head over HEAD_MAX
        }
      }
      if !self.answer(&head, &mut w)? {
        return Ok(());
      }
    }
  }

  /// Answers one request. -> whether the connection takes another.
  fn answer(&self, head: &str, w: &mut impl Write) -> io::Result<bool> {
    let mut lines = head.split("\r\n");
    let mut line = lines.next().unwrap_or("").split(' ');
    let (method, target, version) = (line.next().unwrap_or(""), line.next().unwrap_or(""), line.next().unwrap_or(""));
    let headers: Vec<(&str, &str)> = lines.filter_map(|l| l.split_once(':')).map(|(k, v)| (k, v.trim())).collect();
    let all = |name: &str| headers.iter().filter(|h| h.0.eq_ignore_ascii_case(name)).map(|h| h.1).collect::<Vec<_>>();
    let mut deny = |status: &str| write!(w, "HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").map(|_| false);
    let origins = all("origin");
    if all("host") != [self.host.as_str()] || origins.iter().any(|o| !ORIGINS.contains(o)) {
      return deny("403 Forbidden");
    }
    if method == "OPTIONS" {
      // a page's fetch with a Range header may ask first (scrub.js)
      let o = origins.first().copied().unwrap_or(ORIGINS[0]);
      write!(w, "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: {o}\r\nAccess-Control-Allow-Methods: GET, HEAD\r\nAccess-Control-Allow-Headers: Range\r\nAccess-Control-Max-Age: 600\r\n\r\n")?;
      return Ok(true);
    }
    if method != "GET" && method != "HEAD" {
      return deny("405 Method Not Allowed\r\nAllow: GET, HEAD");
    }
    if !all("transfer-encoding").is_empty() || all("content-length").iter().any(|n| *n != "0") {
      return deny("400 Bad Request"); // a body would be read as the next request
    }
    let Some(path) = self.route(target) else { return deny("404 Not Found") };
    let Ok(mut f) = File::open(&path) else { return deny("404 Not Found") };
    let m = f.metadata()?;
    if !m.is_file() {
      return deny("404 Not Found");
    }
    let len = m.len();
    let (status, a, b) = match range(all("range").first().copied(), len) {
      None => ("200 OK".to_string(), 0, len),
      Some(None) => return deny(&format!("416 Range Not Satisfiable\r\nContent-Range: bytes */{len}")),
      Some(Some((a, b))) => (format!("206 Partial Content\r\nContent-Range: bytes {a}-{}/{len}", b - 1), a, b),
    };
    let keep = version == "HTTP/1.1" && !all("connection").iter().any(|c| c.eq_ignore_ascii_case("close"));
    // no-store: the browser engine would copy a multi-gigabyte video into its disk cache
    write!(
      w,
      "HTTP/1.1 {status}\r\nContent-Type: {}\r\nContent-Length: {}\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nAccess-Control-Allow-Origin: {}\r\nAccess-Control-Expose-Headers: Content-Range, Content-Length\r\nConnection: {}\r\n\r\n",
      kind(&path),
      b - a,
      origins.first().copied().unwrap_or(ORIGINS[0]),
      if keep { "keep-alive" } else { "close" }
    )?;
    if method == "HEAD" {
      return Ok(keep);
    }
    f.seek(SeekFrom::Start(a))?;
    let sent = io::copy(&mut BufReader::with_capacity(CHUNK, f.take(b - a)), w)?;
    Ok(keep && sent == b - a) // a file cut short meanwhile: the response cannot be finished, so the connection ends
  }

  /// "/<token>/<path, percent encoded>" -> the path, absolute.
  fn route(&self, target: &str) -> Option<PathBuf> {
    use std::os::unix::ffi::OsStringExt;
    let (token, path) = target.split('?').next()?.strip_prefix('/')?.split_once('/')?;
    // compared whole, so the time it takes says nothing about how much of a guess is right
    let same = token.len() == self.token.len() && token.bytes().zip(self.token.bytes()).fold(0, |d, (a, b)| d | (a ^ b)) == 0;
    let p = PathBuf::from(std::ffi::OsString::from_vec(decode(path)?));
    (same && p.is_absolute()).then_some(p)
  }
}

/// Percent encoding undone; None when a % is not followed by two hex digits.
fn decode(s: &str) -> Option<Vec<u8>> {
  let (b, mut out, mut i) = (s.as_bytes(), Vec::with_capacity(s.len()), 0);
  while i < b.len() {
    if b[i] == b'%' {
      let h = b.get(i + 1..i + 3).filter(|h| h.iter().all(u8::is_ascii_hexdigit))?;
      out.push(u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok()?);
      i += 3;
    } else {
      out.push(b[i]);
      i += 1;
    }
  }
  Some(out)
}

fn kind(p: &std::path::Path) -> &'static str {
  match p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).as_deref() {
    Some("mp4" | "m4v") => "video/mp4",
    Some("mov") => "video/quicktime",
    Some("webm") => "video/webm",
    Some("mkv") => "video/x-matroska",
    _ => "application/octet-stream",
  }
}

/// A Range header against len bytes. None: send all of it (no header, one that is not valid, or several ranges at once, which RFC 9110
/// lets a server ignore). Some(None): none of it is there (416). Else first..last+1.
fn range(header: Option<&str>, len: u64) -> Option<Option<(u64, u64)>> {
  let (a, b) = header?.strip_prefix("bytes=")?.split_once('-')?;
  // digits only; a number over 64 bits is past any end
  let num = |s: &str| (!s.is_empty() && s.bytes().all(|c| c.is_ascii_digit())).then(|| s.parse().unwrap_or(u64::MAX));
  let (from, to) = if a.is_empty() {
    (len.saturating_sub(num(b)?), len) // the last b bytes
  } else {
    let from = num(a)?;
    let last = if b.is_empty() { u64::MAX } else { num(b)? };
    if last < from {
      return None;
    }
    (from, last.saturating_add(1).min(len))
  };
  Some((from < to).then_some((from, to)))
}

#[cfg(test)]
mod tests {
  use super::*;

  fn ask(m: &Media, head: &str) -> (String, Vec<u8>) {
    let mut out = vec![];
    m.answer(head, &mut out).unwrap();
    let at = out.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
    (String::from_utf8(out[..at].to_vec()).unwrap(), out[at..].to_vec())
  }

  #[test]
  fn a_file_by_its_path_whole_and_in_parts_and_nothing_without_the_token() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("a clip #1 100%.mp4");
    let bytes: Vec<u8> = (0..100_000u32).map(|i| (i * 7 % 251) as u8).collect();
    std::fs::write(&p, &bytes).unwrap();
    let m = Media::start().unwrap();
    let enc: String = p.to_str().unwrap().bytes().map(|b| if b.is_ascii_alphanumeric() { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
    let (host, token) = (m.host.clone(), m.token.clone());
    let req = |method: &str, token: &str, more: &str| format!("{method} /{token}/{enc} HTTP/1.1\r\nHost: {host}\r\n{more}\r\n");

    let (h, b) = ask(&m, &req("GET", &token, "Origin: tauri://localhost\r\n"));
    assert!(h.starts_with("HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\n") && h.contains("Allow-Origin: tauri://localhost\r\n"), "{h}");
    assert_eq!(b, bytes);
    let (h, b) = ask(&m, &req("GET", &token, "Range: bytes=500-999\r\n"));
    assert!(h.starts_with("HTTP/1.1 206") && h.contains("Content-Range: bytes 500-999/100000\r\n"), "{h}");
    assert_eq!(b, bytes[500..1000]);
    assert_eq!(ask(&m, &req("GET", &token, "Range: bytes=-10\r\n")).1, bytes[99_990..]);
    assert!(ask(&m, &req("GET", &token, "Range: bytes=100000-\r\n")).0.starts_with("HTTP/1.1 416"));
    assert_eq!(ask(&m, &req("HEAD", &token, "")).1, b"");
    assert!(ask(&m, &req("OPTIONS", &token, "Origin: tauri://localhost\r\n")).0.starts_with("HTTP/1.1 204"));

    let bad = "0".repeat(32);
    for r in [req("GET", &bad, ""), req("GET", "", ""), format!("GET /{token}/etc%2Fpasswd HTTP/1.1\r\nHost: {host}\r\n\r\n"), format!("GET /{token}/%2Fnot%2Fthere HTTP/1.1\r\nHost: {host}\r\n\r\n")] {
      assert!(ask(&m, &r).0.starts_with("HTTP/1.1 404"), "{r}");
    }
    for r in [req("GET", &token, "Origin: https://example.com\r\n"), req("GET", &token, "").replace(&host, "example.com")] {
      assert!(ask(&m, &r).0.starts_with("HTTP/1.1 403"), "{r}");
    }
    assert!(ask(&m, &req("POST", &token, "")).0.starts_with("HTTP/1.1 405"));
  }
}

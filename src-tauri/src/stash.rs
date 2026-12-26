//! Library mode's Stash client (docs/superpowers/specs/2026-12-16-library-mode-design.md): GraphQL, a scene's screenshot
//! and funscript, and a scene's file downloaded into a library project's `media\`. Network access, each call started by
//! the user (connecting in Settings, the Projects page's Stash view, opening a Stash scene).
//!
//! The server is the address the owner typed: http or https on any host, because a Stash usually runs on the LAN. The API
//! key is kept in Windows Credential Manager (generic credential `Pawscript/Stash`), never in settings.json, and it is
//! never handed back to the webview; requests carry it as the `ApiKey` header. Redirects are not followed: Stash answers a
//! request without a valid key with a 302 to `/login`, which is `unauthorized`.
//!
//! A download goes to `<dest>.part` and resumes with `Range: bytes=<n>-`. Stash serves a transcode in place of the
//! original when it has one, so the served file name and size are checked against the scene's primary file (`transcode`)
//! and the finished file's oshash against Stash's (`hash_mismatch`); either one deletes the part.

use crate::error::{At, Error, Result};
use crate::ffmpeg::Job;
use crate::media::{Event, Throttle};
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// The Credential Manager entry the API key is kept under.
#[cfg_attr(test, allow(dead_code))]
pub const KEY_TARGET: &str = "Pawscript/Stash";

// ---------------------------------------------------------------- the key

/// Tests keep the key in memory, so no test run writes the owner's Credential Manager. So does a test instance
/// (dev/test-app.mjs sets PAWSCRIPT_STASH_KEY=memory): it never reads or writes the owner's key, and it works in the rig's
/// ssh logon, which has no credential store (Credential Manager answers 1312 there).
mod store {
  use crate::error::Result;
  static KEY: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
  fn memory() -> bool {
    cfg!(test) || std::env::var("PAWSCRIPT_STASH_KEY").as_deref() == Ok("memory")
  }
  pub fn read() -> Result<Option<String>> {
    if memory() {
      return Ok(KEY.lock().unwrap().clone());
    }
    super::cred::read(super::KEY_TARGET)
  }
  pub fn write(k: &str) -> Result<()> {
    if memory() {
      *KEY.lock().unwrap() = Some(k.to_string());
      return Ok(());
    }
    super::cred::write(super::KEY_TARGET, k)
  }
  pub fn delete() -> Result<()> {
    if memory() {
      *KEY.lock().unwrap() = None;
      return Ok(());
    }
    super::cred::delete(super::KEY_TARGET)
  }
}
/// A generic credential in Windows Credential Manager (persisted for this user on this PC).
#[cfg(windows)]
#[cfg_attr(test, allow(dead_code))] // tests use the in-memory store above
mod cred {
  use crate::error::{Error, Result};
  use windows_sys::Win32::Security::Credentials::{CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC};
  const ERROR_NOT_FOUND: i32 = 1168;

  fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
  }
  fn failed(what: &str) -> Error {
    Error::new("io", format!("Credential Manager couldn't {what} the Stash API key: {}", std::io::Error::last_os_error()))
  }
  fn not_found() -> bool {
    std::io::Error::last_os_error().raw_os_error() == Some(ERROR_NOT_FOUND)
  }

  pub fn write(target: &str, secret: &str) -> Result<()> {
    let (mut t, mut blob) = (wide(target), secret.as_bytes().to_vec());
    let c = CREDENTIALW {
      Type: CRED_TYPE_GENERIC,
      TargetName: t.as_mut_ptr(),
      CredentialBlobSize: blob.len() as u32,
      CredentialBlob: blob.as_mut_ptr(),
      Persist: CRED_PERSIST_LOCAL_MACHINE,
      ..Default::default()
    };
    // SAFETY: c and the buffers it points into live until the call returns.
    if unsafe { CredWriteW(&c, 0) } == 0 {
      return Err(failed("save"));
    }
    Ok(())
  }

  pub fn read(target: &str) -> Result<Option<String>> {
    let t = wide(target);
    let mut p: *mut CREDENTIALW = std::ptr::null_mut();
    // SAFETY: on success p points at a CREDENTIALW the system allocated, freed with CredFree below.
    if unsafe { CredReadW(t.as_ptr(), CRED_TYPE_GENERIC, 0, &mut p) } == 0 {
      return if not_found() { Ok(None) } else { Err(failed("read")) };
    }
    let bytes = unsafe {
      let c = &*p;
      let b = if c.CredentialBlob.is_null() { Vec::new() } else { std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize).to_vec() };
      CredFree(p as *const _);
      b
    };
    String::from_utf8(bytes).map(Some).map_err(|_| Error::new("io", "The Stash API key in Credential Manager is not text: set it again"))
  }

  /// Deletes it; one that is not there is fine.
  pub fn delete(target: &str) -> Result<()> {
    let t = wide(target);
    // SAFETY: t is a NUL-terminated UTF-16 string.
    if unsafe { CredDeleteW(t.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0 && !not_found() {
      return Err(failed("remove"));
    }
    Ok(())
  }
}
/// The desktop's password store on Linux (the Secret Service: GNOME Keyring, KWallet), over the session bus.
#[cfg(target_os = "linux")]
#[cfg_attr(test, allow(dead_code))]
mod cred {
  use crate::error::{Error, Result};
  use gio::glib::{variant::ObjectPath, Variant};
  use gio::prelude::*;
  use std::collections::HashMap;
  use std::time::{Duration, Instant};

  const ROOT: &str = "/org/freedesktop/secrets";
  const NONE: Option<&gio::Cancellable> = None;
  type Secret = (ObjectPath, Vec<u8>, Vec<u8>, String);

  struct Store {
    bus: gio::DBusConnection,
    session: ObjectPath,
  }
  fn bad(what: &str) -> Error {
    Error::new("io", format!("The desktop's password store couldn't {what} the Stash API key"))
  }
  impl Store {
    fn open() -> Result<Self> {
      let bus = gio::bus_get_sync(gio::BusType::Session, NONE).map_err(|e| Error::new("io", e.to_string()))?;
      let mut s = Store { bus, session: ObjectPath::try_from(ROOT).unwrap() };
      let missing = || Error::new("unsupported", "The Stash API key is kept in the desktop's password store, and none is running. KDE Wallet and GNOME Keyring are two of them");
      let (_, session) = s.ask(ROOT, "Service.OpenSession", &("plain", "".to_variant()).to_variant()).ok().and_then(|v| v.get::<(Variant, ObjectPath)>()).ok_or_else(missing)?;
      s.session = session;
      Ok(s)
    }
    fn ask(&self, path: &str, method: &str, args: &Variant) -> std::result::Result<Variant, gio::glib::Error> {
      let (iface, name) = method.split_once('.').unwrap();
      self.bus.call_sync(Some("org.freedesktop.secrets"), path, &format!("org.freedesktop.Secret.{iface}"), name, Some(args), None, gio::DBusCallFlags::NONE, 60_000, NONE)
    }
    /// The store asks the person itself (its own window) when it is locked: up to a minute for the answer.
    fn unlock(&self, what: &[ObjectPath]) -> Result<()> {
      let (_, prompt) = self.ask(ROOT, "Service.Unlock", &(what.to_vec(),).to_variant()).ok().and_then(|v| v.get::<(Vec<ObjectPath>, ObjectPath)>()).ok_or_else(|| bad("unlock"))?;
      if prompt.as_str() == "/" {
        return Ok(());
      }
      self.ask(prompt.as_str(), "Prompt.Prompt", &("",).to_variant()).map_err(|_| bad("unlock"))?;
      let t = Instant::now();
      while t.elapsed() < Duration::from_secs(60) {
        let locked = what.iter().any(|p| {
          let q = ("org.freedesktop.Secret.Collection", "Locked").to_variant();
          let v = self.bus.call_sync(Some("org.freedesktop.secrets"), p.as_str(), "org.freedesktop.DBus.Properties", "Get", Some(&q), None, gio::DBusCallFlags::NONE, 5_000, NONE);
          v.ok().and_then(|v| v.get::<(Variant,)>()).and_then(|v| v.0.get::<bool>()).unwrap_or(true)
        });
        if !locked {
          return Ok(());
        }
        std::thread::sleep(Duration::from_millis(300));
      }
      Err(Error::new("io", "The desktop's password store stayed locked, so the Stash API key was not reached"))
    }
    fn keyring(&self) -> Result<ObjectPath> {
      let (c,) = self.ask(ROOT, "Service.ReadAlias", &("default",).to_variant()).ok().and_then(|v| v.get::<(ObjectPath,)>()).filter(|c| c.0.as_str() != "/").ok_or_else(|| bad("find a place for"))?;
      Ok(c)
    }
    fn items(&self, target: &str) -> Result<Vec<ObjectPath>> {
      let find = || self.ask(ROOT, "Service.SearchItems", &(named(target),).to_variant()).ok().and_then(|v| v.get::<(Vec<ObjectPath>, Vec<ObjectPath>)>()).ok_or_else(|| bad("look for"));
      let (open, locked) = find()?;
      if open.is_empty() && !locked.is_empty() {
        self.unlock(&[self.keyring()?])?;
        return Ok(find()?.0);
      }
      Ok(open)
    }
  }
  fn named(target: &str) -> HashMap<String, String> {
    HashMap::from([("application".into(), "app.pawscript".into()), ("target".into(), target.into())])
  }

  pub fn write(target: &str, secret: &str) -> Result<()> {
    let s = Store::open()?;
    let c = s.keyring()?;
    s.unlock(std::slice::from_ref(&c))?;
    let props = HashMap::from([
      ("org.freedesktop.Secret.Item.Label".to_string(), "Pawscript: Stash API key".to_variant()),
      ("org.freedesktop.Secret.Item.Attributes".to_string(), named(target).to_variant()),
    ]);
    let value: Secret = (s.session.clone(), Vec::new(), secret.as_bytes().to_vec(), "text/plain; charset=utf8".into());
    s.ask(c.as_str(), "Collection.CreateItem", &(props, value, true).to_variant()).map(drop).map_err(|_| bad("save"))
  }

  pub fn read(target: &str) -> Result<Option<String>> {
    let s = Store::open()?;
    let Some(item) = s.items(target)?.into_iter().next() else { return Ok(None) };
    let (v,) = s.ask(item.as_str(), "Item.GetSecret", &(s.session.clone(),).to_variant()).ok().and_then(|v| v.get::<(Secret,)>()).ok_or_else(|| bad("read"))?;
    String::from_utf8(v.2).map(Some).map_err(|_| Error::new("io", "The Stash API key in the password store is not text: set it again"))
  }

  /// Deletes it; one that is not there is fine.
  pub fn delete(target: &str) -> Result<()> {
    let s = Store::open()?;
    for item in s.items(target)? {
      s.ask(item.as_str(), "Item.Delete", &().to_variant()).map_err(|_| bad("remove"))?;
    }
    Ok(())
  }

  /// By hand, in a session with a password store: <test binary> --ignored password_store
  #[cfg(test)]
  #[test]
  #[ignore]
  fn password_store() {
    let t = "Pawscript test";
    delete(t).unwrap();
    assert_eq!(read(t).unwrap(), None);
    write(t, "one").unwrap();
    write(t, "two é").unwrap();
    assert_eq!(read(t).unwrap().as_deref(), Some("two é"));
    delete(t).unwrap();
    assert_eq!(read(t).unwrap(), None);
  }
}
#[cfg(not(any(windows, target_os = "linux")))]
#[cfg_attr(test, allow(dead_code))]
mod cred {
  use crate::error::{Error, Result};
  fn none() -> Error {
    Error::new("unsupported", "There is no place to keep the Stash API key on this system yet")
  }
  pub fn write(_: &str, _: &str) -> Result<()> {
    Err(none())
  }
  pub fn read(_: &str) -> Result<Option<String>> {
    Err(none())
  }
  pub fn delete(_: &str) -> Result<()> {
    Err(none())
  }
}

pub fn key_set(key: &str) -> Result<()> {
  let key = key.trim();
  if key.is_empty() {
    return Err(Error::invalid("The Stash API key is empty"));
  }
  if !key.bytes().all(|b| b.is_ascii_graphic()) {
    return Err(Error::invalid("That is not a Stash API key: it has a space, a line break or a special character in it. Copy the key from Stash again"));
  }
  store::write(key)
}
pub fn key_clear() -> Result<()> {
  store::delete()
}
pub fn key_present() -> Result<bool> {
  Ok(store::read()?.is_some())
}

// ---------------------------------------------------------------- HTTP

/// `<server>/<path>`: the server must be an http or https address (any host: a Stash on the LAN).
fn route(server: &str, path: &str) -> Result<reqwest::Url> {
  let bad = || Error::invalid(format!("Stash address {server:?}: use http:// or https:// and the server's address, like http://127.0.0.1:9999"));
  let mut u = reqwest::Url::parse(server.trim()).map_err(|_| bad())?;
  if !matches!(u.scheme(), "http" | "https") || u.host_str().is_none_or(str::is_empty) || u.query().is_some() {
    return Err(bad());
  }
  let p = format!("{}/{path}", u.path().trim_end_matches('/'));
  u.set_path(&p);
  Ok(u)
}

/// A scene id or a screenshot time as it goes into a URL and a file name: letters, digits, `-` and `_` only.
fn plain(what: &str, s: &str) -> Result<String> {
  if s.is_empty() || s.len() > 64 || !s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
    return Err(Error::invalid(format!("{what} {s:?}: not a Stash id")));
  }
  Ok(s.to_string())
}

fn client() -> Result<reqwest::Client> {
  // as models.rs: whichever of the updater and this installs the ring provider first wins, the other is a no-op
  #[allow(deprecated)]
  let _ = rustls::crypto::ring::default_provider().install_default();
  reqwest::Client::builder()
    .redirect(reqwest::redirect::Policy::none())
    .connect_timeout(Duration::from_secs(20))
    .read_timeout(Duration::from_secs(60))
    .user_agent(concat!("Pawscript/", env!("CARGO_PKG_VERSION")))
    .build()
    .map_err(|e| Error::new("internal", format!("HTTP client: {e}")))
}

fn host(u: &reqwest::Url) -> String {
  match u.port() {
    Some(p) => format!("{}:{p}", u.host_str().unwrap_or("")),
    None => u.host_str().unwrap_or("").to_string(),
  }
}

fn net(e: reqwest::Error, u: &reqwest::Url) -> Error {
  // not the HTTP library's own text: "error sending request for url (...)" tells nobody more
  if e.is_connect() || e.is_timeout() {
    Error::new("offline", format!("No connection to Stash at {}: check that it's running and the network is up", host(u)))
  } else {
    Error::new("network", format!("The connection to Stash at {} broke off: try again", host(u)))
  }
}

/// Sends `req` with the stored key; a 401, a 403 or a redirect to `/login` is `unauthorized`.
async fn send(req: reqwest::RequestBuilder, u: &reqwest::Url) -> Result<reqwest::Response> {
  let req = match store::read()? {
    Some(k) => req.header("ApiKey", k),
    None => req,
  };
  let r = req.send().await.map_err(|e| net(e, u))?;
  let s = r.status();
  let login = s.is_redirection() && r.headers().get(reqwest::header::LOCATION).and_then(|v| v.to_str().ok()).is_some_and(|l| l.contains("/login"));
  if s == reqwest::StatusCode::UNAUTHORIZED || s == reqwest::StatusCode::FORBIDDEN || login {
    return Err(Error::new("unauthorized", format!("Stash at {} refused the API key ({s}): check the key in Settings", host(u))));
  }
  Ok(r)
}

fn status_error(s: reqwest::StatusCode, u: &reqwest::Url) -> Error {
  Error::new("http", format!("Stash answered {s} for {}", u.path()))
}

/// POST `<server>/graphql`. -> the response's `data`; GraphQL errors are `stash`, their messages joined with "; ".
pub async fn graphql(server: &str, query: &str, variables: Value) -> Result<Value> {
  let u = route(server, "graphql")?;
  let body = serde_json::to_vec(&serde_json::json!({ "query": query, "variables": variables })).map_err(|e| Error::new("internal", e.to_string()))?;
  let req = client()?.post(u.clone()).header(reqwest::header::CONTENT_TYPE, "application/json").body(body);
  let r = send(req, &u).await?;
  let s = r.status();
  let bytes = r.bytes().await.map_err(|e| net(e, &u))?;
  let v: Option<Value> = serde_json::from_slice(&bytes).ok();
  if let Some(errs) = v.as_ref().and_then(|v| v.get("errors")?.as_array()).filter(|a| !a.is_empty()) {
    let msg: Vec<&str> = errs.iter().map(|e| e.get("message").and_then(Value::as_str).unwrap_or("an error with no message")).collect();
    return Err(Error::new("stash", msg.join("; ")));
  }
  if !s.is_success() {
    return Err(status_error(s, &u));
  }
  v.and_then(|mut v| v.get_mut("data").map(Value::take))
    .filter(|d| !d.is_null())
    .ok_or_else(|| Error::new("stash", format!("{} answered with no data: is it a Stash server?", host(&u))))
}

/// A scene's screenshot at `<dir>\<id>-<t>.jpg`, fetched once (`t`: Stash's cache key for it, the scene's update time).
pub async fn thumb(server: &str, scene_id: &str, t: &str, dir: &Path) -> Result<PathBuf> {
  let (id, t) = (plain("scene", scene_id)?, plain("screenshot time", t)?);
  let dest = dir.join(format!("{id}-{t}.jpg"));
  if dest.is_file() {
    return Ok(dest);
  }
  let mut u = route(server, &format!("scene/{id}/screenshot"))?;
  u.query_pairs_mut().append_pair("t", &t);
  let r = send(client()?.get(u.clone()), &u).await?;
  if !r.status().is_success() {
    return Err(status_error(r.status(), &u));
  }
  let b = r.bytes().await.map_err(|e| net(e, &u))?;
  fs::create_dir_all(dir).at(dir)?;
  crate::files::write_atomic(&dest, &b)?;
  Ok(dest)
}

/// A scene's `<stem>.funscript` as Stash serves it; None when it has none (404).
pub async fn funscript(server: &str, scene_id: &str) -> Result<Option<String>> {
  let id = plain("scene", scene_id)?;
  let u = route(server, &format!("scene/{id}/funscript"))?;
  let r = send(client()?.get(u.clone()), &u).await?;
  if r.status() == reqwest::StatusCode::NOT_FOUND {
    return Ok(None);
  }
  if !r.status().is_success() {
    return Err(status_error(r.status(), &u));
  }
  let b = r.bytes().await.map_err(|e| net(e, &u))?;
  String::from_utf8(b.to_vec()).map(Some).map_err(|_| Error::invalid(format!("Stash's funscript for scene {id} is not text")))
}

/// The oshash of what `/scene/{id}/stream` serves now, from its two ends (Range): whether a download can be fetched again,
/// asked of the file itself. Stash's own list may still name a file that is gone.
pub async fn oshash(server: &str, scene_id: &str) -> Result<String> {
  let id = plain("scene", scene_id)?;
  let u = route(server, &format!("scene/{id}/stream"))?;
  let odd = || Error::new("http", format!("Stash at {} didn't serve the part of scene {id} it was asked for", host(&u)));
  let part = |from: u64, len: u64| {
    let (u, odd) = (&u, &odd);
    async move {
      let r = send(client()?.get(u.clone()).header(reqwest::header::RANGE, format!("bytes={from}-{}", from + len - 1)), u).await?;
      if !r.status().is_success() {
        return Err(status_error(r.status(), u));
      }
      // Content-Range: bytes <from>-<to>/<size>
      let cr = r.headers().get(reqwest::header::CONTENT_RANGE).and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("bytes ")?.split_once('/'));
      let size: u64 = cr.filter(|(at, _)| at.split('-').next() == Some(from.to_string().as_str())).and_then(|(_, n)| n.parse().ok()).ok_or_else(odd)?;
      if r.content_length().is_none_or(|n| n > len) {
        return Err(odd());
      }
      Ok((r.bytes().await.map_err(|e| net(e, u))?, size))
    }
  };
  let (head, size) = part(0, 65536).await?;
  let n = crate::ident::oshash_chunk(size);
  if n == 0 {
    return Err(Error::new("too_small", format!("Stash's scene {id}: {size} bytes is too small to identify")));
  }
  let (tail, again) = part(size - n, n).await?;
  if again != size || (head.len() as u64) < n || tail.len() as u64 != n {
    return Err(odd());
  }
  Ok(format!("{:016x}", crate::ident::oshash_add(crate::ident::oshash_add(size, &head[..n as usize]), &tail)))
}

/// The scene's primary file, as Stash lists it: what a download must turn out to be.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct Want {
  pub size: u64,
  pub basename: String,
  pub oshash: String,
}

#[derive(Debug, serde::Serialize)]
pub struct Downloaded {
  pub path: String,
  pub size: u64,
}

fn part_of(p: &Path) -> PathBuf {
  let mut s = p.as_os_str().to_owned();
  s.push(".part");
  PathBuf::from(s)
}

/// The file name in a Content-Disposition header, when it has one. Stash writes it as Go does: bare, or in quotes with a
/// backslash before a quote or a backslash; `filename*` (other alphabets) is not read, the size and the oshash still are.
fn served_name(r: &reqwest::Response) -> Option<String> {
  let cd = r.headers().get(reqwest::header::CONTENT_DISPOSITION)?.to_str().ok()?;
  let v = cd.split_once("filename=")?.1;
  let Some(quoted) = v.strip_prefix('"') else {
    return Some(v.split(';').next().unwrap_or(v).trim().to_string());
  };
  let (mut name, mut c) = (String::new(), quoted.chars());
  while let Some(x) = c.next().filter(|&x| x != '"') {
    name.extend(if x == '\\' { c.next() } else { Some(x) });
  }
  Some(name)
}

/// `/scene/{id}/stream` into `dest` (see the top of this file). `job`: canceled between chunks, the part kept for a
/// resume. `dest` must not exist: a download never replaces a file.
pub async fn download(server: &str, scene_id: &str, dest: &Path, want: &Want, job: &Job, emit: &(dyn Fn(Event) + Sync)) -> Result<Downloaded> {
  let id = plain("scene", scene_id)?;
  let u = route(server, &format!("scene/{id}/stream"))?;
  if fs::symlink_metadata(dest).is_ok() {
    return Err(Error::new("exists", format!("{}: already there, so nothing was downloaded", dest.display())));
  }
  let part = part_of(dest);
  let dir = dest.parent().ok_or_else(|| Error::invalid(format!("{}: not a file path", dest.display())))?;
  fs::create_dir_all(dir).at(dir)?;
  let transcode = |why: String| {
    let _ = fs::remove_file(&part);
    Error::new("transcode", format!("Stash sent {why} in place of {} ({} bytes), likely a transcode; it was not kept", want.basename, want.size))
  };
  let mut have = fs::metadata(&part).map_or(0, |m| m.len());
  if have > want.size {
    fs::remove_file(&part).at(&part)?;
    have = 0;
  }
  if let Some(free) = crate::models::free_near(dir).filter(|&f| f < want.size - have) {
    let gb = |b: u64| b as f64 / 1e9;
    return Err(Error::new("disk_full", format!("{} needs {:.1} GB more and the drive of {} has {:.1} GB free", want.basename, gb(want.size - have), dir.display(), gb(free))));
  }
  let mut th = Throttle::new();
  if have < want.size {
    let mut req = client()?.get(u.clone());
    if have > 0 {
      req = req.header(reqwest::header::RANGE, format!("bytes={have}-"));
    }
    let mut r = send(req, &u).await?;
    let s = r.status();
    if !s.is_success() {
      return Err(status_error(s, &u));
    }
    if let Some(name) = served_name(&r).filter(|n| n != &want.basename) {
      return Err(transcode(format!("a file named {name}")));
    }
    let mut out = if s == reqwest::StatusCode::PARTIAL_CONTENT && have > 0 {
      fs::OpenOptions::new().append(true).open(&part).at(&part)?
    } else {
      have = 0; // the whole file came: start again
      if let Some(n) = r.content_length().filter(|&n| n != want.size) {
        return Err(transcode(format!("{n} bytes")));
      }
      fs::File::create(&part).at(&part)?
    };
    loop {
      if job.is_canceled() {
        return Err(Error::canceled());
      }
      let Some(chunk) = r.chunk().await.map_err(|e| net(e, &u))? else { break };
      if have + chunk.len() as u64 > want.size {
        drop(out);
        return Err(transcode("more bytes".into()));
      }
      out.write_all(&chunk).at(&part)?;
      have += chunk.len() as u64;
      th.emit(emit, "download", have as f64 / want.size as f64);
    }
    out.sync_all().at(&part)?;
    drop(out);
    if have != want.size {
      return Err(transcode(format!("{have} bytes")));
    }
  }
  let got = crate::ident::oshash(&part)?;
  if !got.eq_ignore_ascii_case(&want.oshash) {
    let _ = fs::remove_file(&part);
    return Err(Error::new("hash_mismatch", format!("{} came out as oshash {got}, and Stash lists {}; it was not kept", want.basename, want.oshash)));
  }
  fs::rename(&part, dest).at(dest)?;
  th.emit(emit, "download", 1.0);
  Ok(Downloaded { path: crate::files::path_str(dest), size: have })
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::ffmpeg::Job;
  use crate::media::Event;
  use std::fs;
  use std::io::{BufRead, Read, Write};
  use std::net::TcpListener;
  use std::sync::{Arc, Mutex};

  /// One request the fake saw: its request line and its headers (names lower case).
  #[derive(Debug, Clone)]
  struct Seen {
    line: String,
    headers: Vec<(String, String)>,
  }
  impl Seen {
    fn header(&self, k: &str) -> Option<&str> {
      self.headers.iter().find(|(n, _)| n == k).map(|(_, v)| v.as_str())
    }
  }

  /// A Stash stand-in on 127.0.0.1 (random port): `answer` gets each request and returns (status line, extra headers,
  /// body). -> its URL and the requests it saw.
  fn fake(answer: impl Fn(&Seen) -> (&'static str, String, Vec<u8>) + Send + 'static) -> (String, Arc<Mutex<Vec<Seen>>>) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://127.0.0.1:{}", l.local_addr().unwrap().port());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let s2 = seen.clone();
    std::thread::spawn(move || {
      for c in l.incoming().flatten() {
        let mut r = std::io::BufReader::new(c.try_clone().unwrap());
        let (mut line, mut headers) = (String::new(), Vec::new());
        r.read_line(&mut line).unwrap();
        loop {
          let mut h = String::new();
          if r.read_line(&mut h).unwrap_or(0) == 0 || h == "\r\n" {
            break;
          }
          if let Some((k, v)) = h.split_once(':') {
            headers.push((k.trim().to_ascii_lowercase(), v.trim().to_string()));
          }
        }
        let req = Seen { line: line.trim().to_string(), headers };
        let len: usize = req.header("content-length").and_then(|n| n.parse().ok()).unwrap_or(0);
        let mut body = vec![0u8; len];
        let _ = r.read_exact(&mut body);
        s2.lock().unwrap().push(req.clone());
        let (status, extra, out) = answer(&req);
        let mut c = c;
        let _ = write!(c, "HTTP/1.1 {status}\r\n{extra}Content-Length: {}\r\nConnection: close\r\n\r\n", out.len());
        for ch in out.chunks(64 << 10) {
          if c.write_all(ch).is_err() {
            break;
          }
        }
      }
    });
    (url, seen)
  }

  /// The 200003-byte test video (ident.rs's vectors: its oshash is 003f7fc000436d43).
  fn video(n: usize) -> Vec<u8> {
    (0..n).map(|i| ((i * 31 + 7) & 0xff) as u8).collect()
  }
  const OSHASH: &str = "003f7fc000436d43";

  /// `/scene/7/stream` with Range support, as Stash serves an original file.
  fn stream(body: Vec<u8>, disposition: &'static str) -> impl Fn(&Seen) -> (&'static str, String, Vec<u8>) {
    move |r: &Seen| {
      if !r.line.starts_with("GET /scene/7/stream") {
        return ("404 Not Found", String::new(), Vec::new());
      }
      let cd = if disposition.is_empty() { String::new() } else { format!("Content-Disposition: {disposition}\r\n") };
      match r.header("range").and_then(|v| v.strip_prefix("bytes=")).and_then(|v| v.trim_end_matches('-').parse::<usize>().ok()) {
        Some(from) if from > 0 => ("206 Partial Content", format!("{cd}Content-Range: bytes {from}-{}/{}\r\n", body.len() - 1, body.len()), body[from..].to_vec()),
        _ => ("200 OK", cd, body.clone()),
      }
    }
  }

  fn want(size: u64) -> Want {
    Want { size, basename: "clip.mp4".into(), oshash: OSHASH.into() }
  }
  fn run<T>(f: impl std::future::Future<Output = T>) -> T {
    tauri::async_runtime::block_on(f)
  }

  #[test]
  fn a_stash_that_is_not_running_is_said_without_the_http_librarys_text() {
    let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port(); // free again: nobody answers there
    let e = run(graphql(&format!("http://127.0.0.1:{port}"), "{ version { version } }", Value::Null)).unwrap_err();
    assert_eq!((e.code, e.message), ("offline", format!("No connection to Stash at 127.0.0.1:{port}: check that it's running and the network is up")));
  }
  fn part(dest: &std::path::Path) -> std::path::PathBuf {
    let mut s = dest.as_os_str().to_owned();
    s.push(".part");
    s.into()
  }
  fn quiet(_: Event) {}

  #[test]
  fn graphql_sends_key_and_reads_data() {
    key_set("k1").unwrap();
    let (url, seen) = fake(|_| ("200 OK", "Content-Type: application/json\r\n".into(), br#"{"data": {"version": {"version": "v0.32.1"}}}"#.to_vec()));
    let data = run(graphql(&url, "{ version { version } }", serde_json::json!({}))).unwrap();
    assert_eq!(data["version"]["version"], "v0.32.1");
    let seen = seen.lock().unwrap();
    assert!(seen[0].line.starts_with("POST /graphql "), "{:?}", seen[0].line);
    assert_eq!(seen[0].header("apikey"), Some("k1"));
    assert!(key_present().unwrap());
  }

  #[test]
  fn graphql_errors_joined() {
    let (url, _) = fake(|_| ("422 Unprocessable Entity", String::new(), br#"{"errors": [{"message": "a"}, {"message": "b"}], "data": null}"#.to_vec()));
    let e = run(graphql(&url, "{ x }", serde_json::Value::Null)).unwrap_err();
    assert_eq!((e.code, e.message.as_str()), ("stash", "a; b"));
  }

  #[test]
  fn login_redirect_is_unauthorized() {
    let (url, seen) = fake(|_| ("302 Found", "Location: /login?returnURL=%2Fgraphql\r\n".into(), Vec::new()));
    assert_eq!(run(graphql(&url, "{ x }", serde_json::Value::Null)).unwrap_err().code, "unauthorized");
    assert_eq!(seen.lock().unwrap().len(), 1, "the redirect is not followed");
    let (url, _) = fake(|_| ("401 Unauthorized", String::new(), Vec::new()));
    assert_eq!(run(graphql(&url, "{ x }", serde_json::Value::Null)).unwrap_err().code, "unauthorized");
    let (url, _) = fake(|_| ("302 Found", "Location: /elsewhere\r\n".into(), Vec::new()));
    assert_eq!(run(graphql(&url, "{ x }", serde_json::Value::Null)).unwrap_err().code, "http");
  }

  #[test]
  fn only_http_addresses() {
    for bad in ["ftp://127.0.0.1/", "127.0.0.1:9999", "file:///C:/x", ""] {
      assert_eq!(run(graphql(bad, "{ x }", serde_json::Value::Null)).unwrap_err().code, "invalid_input", "{bad}");
    }
  }

  #[test]
  fn download_resumes() {
    let body = video(200_003);
    let (url, seen) = fake(stream(body.clone(), "inline; filename=\"clip.mp4\""));
    let t = tempfile::tempdir().unwrap();
    let dest = t.path().join("media").join("clip.mp4");
    fs::create_dir_all(dest.parent().unwrap()).unwrap();
    fs::write(part(&dest), &body[..100_000]).unwrap();
    let got = run(download(&url, "7", &dest, &want(200_003), &Job::default(), &quiet)).unwrap();
    assert_eq!(got.size, 200_003);
    assert_eq!(fs::read(&dest).unwrap(), body);
    assert_eq!(crate::ident::oshash(&dest).unwrap(), OSHASH);
    assert!(!part(&dest).exists());
    let seen = seen.lock().unwrap();
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].header("range"), Some("bytes=100000-"));
  }

  /// `/scene/7/stream` answering bounded ranges, as Stash's http.ServeContent does.
  fn ends(body: Vec<u8>) -> impl Fn(&Seen) -> (&'static str, String, Vec<u8>) {
    move |r: &Seen| {
      let range = r.header("range").and_then(|v| v.strip_prefix("bytes=")).and_then(|v| v.split_once('-')).and_then(|(a, b)| Some((a.parse::<usize>().ok()?, b.parse::<usize>().ok()?)));
      match range {
        Some((a, b)) if r.line.starts_with("GET /scene/7/stream") && a < body.len() => {
          let b = b.min(body.len() - 1);
          ("206 Partial Content", format!("Content-Range: bytes {a}-{b}/{}\r\n", body.len()), body[a..=b].to_vec())
        }
        _ => ("404 Not Found", String::new(), Vec::new()),
      }
    }
  }

  /// paw-7b5ux: read from the file Stash serves, two small ranges, never its whole length or Stash's own list.
  #[test]
  fn oshash_of_what_stash_serves() {
    let t = tempfile::tempdir().unwrap();
    for n in [200_003usize, 65_536, 1_003, 9] {
      let (url, seen) = fake(ends(video(n)));
      let f = t.path().join(format!("{n}.mp4"));
      fs::write(&f, video(n)).unwrap();
      assert_eq!(run(oshash(&url, "7")).unwrap(), crate::ident::oshash(&f).unwrap(), "{n}");
      assert_eq!(seen.lock().unwrap().len(), 2);
    }
    let (url, _) = fake(ends(video(200_003)));
    assert_eq!(run(oshash(&url, "7")).unwrap(), OSHASH);
    assert_eq!(run(oshash(&url, "8")).unwrap_err().code, "http"); // the file is gone
    let (url, _) = fake(stream(video(200_003), "")); // no ranges: the whole file is not read
    assert_eq!(run(oshash(&url, "7")).unwrap_err().code, "http");
    assert_eq!(run(oshash(&url, "../x")).unwrap_err().code, "invalid_input");
  }

  #[test]
  fn download_refuses_transcode() {
    let (url, _) = fake(stream(video(150_000), "inline; filename=\"003f7fc000436d43.mp4\""));
    let t = tempfile::tempdir().unwrap();
    let dest = t.path().join("media").join("clip.mp4");
    let e = run(download(&url, "7", &dest, &want(200_003), &Job::default(), &quiet)).unwrap_err();
    assert_eq!(e.code, "transcode", "{e}");
    assert!(!dest.exists() && !part(&dest).exists());
    // no file name, but the wrong size: a transcode too
    let (url, _) = fake(stream(video(150_000), ""));
    assert_eq!(run(download(&url, "7", &dest, &want(200_003), &Job::default(), &quiet)).unwrap_err().code, "transcode");
    assert!(!dest.exists() && !part(&dest).exists());
  }

  /// Go's mime.FormatMediaType, which Stash names the file with: plain, quoted (a `;` may be inside), quotes escaped, or
  /// `filename*` for other alphabets.
  #[test]
  fn download_takes_every_name_stash_serves() {
    let t = tempfile::tempdir().unwrap();
    for (i, (name, cd)) in [
      ("clip.mp4", "inline; filename=clip.mp4"),
      ("a; b.mp4", "inline; filename=\"a; b.mp4\""),
      ("say \"hi\" \\o.mp4", "inline; filename=\"say \\\"hi\\\" \\\\o.mp4\""),
      ("\u{732b}.mp4", "inline; filename*=utf-8''%E7%8C%AB.mp4"),
    ]
    .into_iter()
    .enumerate()
    {
      let (url, _) = fake(stream(video(200_003), cd));
      let dest = t.path().join(format!("{i}.mp4"));
      let w = Want { basename: name.into(), ..want(200_003) };
      let got = run(download(&url, "7", &dest, &w, &Job::default(), &quiet));
      assert!(got.is_ok(), "{name}: {got:?}");
    }
  }

  #[test]
  fn a_key_no_header_can_carry_is_refused_before_it_is_saved() {
    for bad in ["k1\nk2", "k\u{2026}1"] {
      assert_eq!(key_set(bad).unwrap_err().code, "invalid_input", "{bad:?}");
    }
  }

  #[test]
  fn download_hash_mismatch() {
    let (url, _) = fake(stream(vec![0u8; 200_003], "inline; filename=\"clip.mp4\""));
    let t = tempfile::tempdir().unwrap();
    let dest = t.path().join("clip.mp4");
    let e = run(download(&url, "7", &dest, &want(200_003), &Job::default(), &quiet)).unwrap_err();
    assert_eq!(e.code, "hash_mismatch", "{e}");
    assert!(!dest.exists() && !part(&dest).exists());
  }

  #[test]
  fn download_cancel_keeps_part() {
    let body = video(4_000_000);
    let (url, _) = fake(stream(body.clone(), ""));
    let t = tempfile::tempdir().unwrap();
    let dest = t.path().join("clip.mp4");
    let job = Job::default();
    let e = run(download(&url, "7", &dest, &want(4_000_000), &job, &|_| job.cancel())).unwrap_err();
    assert_eq!(e.code, "canceled");
    let kept = fs::metadata(part(&dest)).unwrap().len();
    assert!(!dest.exists() && kept > 0 && kept < body.len() as u64, "kept {kept}");
  }

  #[test]
  fn download_refuses_an_existing_file() {
    let t = tempfile::tempdir().unwrap();
    let dest = t.path().join("clip.mp4");
    fs::write(&dest, b"mine").unwrap();
    let e = run(download("http://127.0.0.1:9", "7", &dest, &want(200_003), &Job::default(), &quiet)).unwrap_err();
    assert_eq!(e.code, "exists");
    assert_eq!(fs::read(&dest).unwrap(), b"mine");
  }

  #[test]
  fn funscript_404_is_none() {
    let (url, _) = fake(|r| if r.line.starts_with("GET /scene/7/funscript") { ("200 OK", String::new(), b"{\"actions\":[]}".to_vec()) } else { ("404 Not Found", String::new(), Vec::new()) });
    assert_eq!(run(funscript(&url, "7")).unwrap().as_deref(), Some("{\"actions\":[]}"));
    assert_eq!(run(funscript(&url, "8")).unwrap(), None);
  }

  #[test]
  fn thumb_is_cached() {
    let (url, seen) = fake(|r| if r.line.starts_with("GET /scene/7/screenshot?t=1700000000 ") { ("200 OK", String::new(), b"jpeg".to_vec()) } else { ("404 Not Found", String::new(), Vec::new()) });
    let t = tempfile::tempdir().unwrap();
    let p = run(thumb(&url, "7", "1700000000", t.path())).unwrap();
    assert_eq!(p, t.path().join("7-1700000000.jpg"));
    assert_eq!(fs::read(&p).unwrap(), b"jpeg");
    run(thumb(&url, "7", "1700000000", t.path())).unwrap();
    assert_eq!(seen.lock().unwrap().len(), 1, "the second is the cached file");
    assert_eq!(run(thumb(&url, "../x", "1", t.path())).unwrap_err().code, "invalid_input");
  }

  /// Writes the owner's Credential Manager (under a test name): run by hand with --ignored.
  #[cfg(windows)]
  #[test]
  #[ignore]
  fn credential_round_trip() {
    let t = "Pawscript/Stash.test";
    cred::write(t, "k-test").unwrap();
    assert_eq!(cred::read(t).unwrap().as_deref(), Some("k-test"));
    cred::delete(t).unwrap();
    assert_eq!(cred::read(t).unwrap(), None);
    cred::delete(t).unwrap(); // gone already: fine
  }
}

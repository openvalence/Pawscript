//! Safe file IO. Every write the app makes goes through `write_atomic`: a temp
//! file in the target's own directory, fsync, rename over the target. A crash or
//! full disk leaves either the old file or the new one, never a truncated one.
//!
//! `write_with_backup` adds the funscript safety net (outline §11): content the
//! app did not write itself is copied to `<name>.bak` before the first overwrite,
//! and the app's own previous versions roll into the backups folder in the app
//! data dir (keep last N).

use crate::error::{At, Error, Result};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

/// Reading a "text" file larger than this is almost certainly a wrong pick (a video).
const MAX_TEXT: u64 = 256 << 20;

pub fn now_ms() -> i64 {
  SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

pub fn hex(bytes: &[u8]) -> String {
  bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn sha256_hex(bytes: &[u8]) -> String {
  hex(&Sha256::digest(bytes))
}

pub fn mtime_ms(meta: &fs::Metadata) -> Option<i64> {
  meta.modified().ok()?.duration_since(UNIX_EPOCH).ok().map(|d| d.as_millis() as i64)
}

/// Paths cross the IPC boundary as strings; a non-UTF-8 name cannot round-trip.
pub fn path_str(p: &Path) -> String {
  p.to_string_lossy().into_owned()
}

/// What a drop handed over, as paths a program can open. A Linux desktop gives a file on a network share as an address (smb://nas/...,
/// percent-decoded by wry); it has the same file as a real one too: GNOME under gvfs, KDE under kio-fuse. One it has none for stays as it came.
pub fn local_paths(paths: Vec<String>) -> Vec<String> {
  #[cfg(target_os = "linux")]
  return paths.into_iter().map(|p| desktop_path(&p).unwrap_or(p)).collect();
  #[cfg(not(target_os = "linux"))]
  paths
}

/// The address as a uri again, or None for a path and for a web page.
#[cfg(target_os = "linux")]
fn share_uri(address: &str) -> Option<String> {
  let (scheme, _) = address.split_once("://")?;
  let web = scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https");
  if web || scheme.is_empty() || !scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)) {
    return None;
  }
  Some(gio::glib::Uri::escape_string(address, Some(":/@!$&'()*+,;=[]"), false).into())
}

#[cfg(target_os = "linux")]
fn desktop_path(address: &str) -> Option<String> {
  use gio::prelude::*;
  let uri = share_uri(address)?;
  let there = |p: &Path| p.exists().then(|| path_str(p));
  if let Some(p) = gio::File::for_uri(&uri).path().and_then(|p| there(&p)) {
    return Some(p);
  }
  let none = None::<&gio::Cancellable>;
  let asked = (uri.as_str(),).to_variant();
  let bus = gio::bus_get_sync(gio::BusType::Session, none).ok()?;
  let kde = bus.call_sync(Some("org.kde.KIOFuse"), "/org/kde/KIOFuse", "org.kde.KIOFuse.VFS", "mountUrl", Some(&asked), None, gio::DBusCallFlags::NONE, 20_000, none);
  there(Path::new(&kde.ok()?.get::<(String,)>()?.0))
}

#[cfg(all(test, target_os = "linux"))]
mod share_tests {
  use super::*;

  #[test]
  fn an_address_is_a_uri_again_and_a_path_stays_a_path() {
    assert_eq!(share_uri("smb://me@nas/a b/100% #1 é.mp4").as_deref(), Some("smb://me@nas/a%20b/100%25%20%231%20%C3%A9.mp4"));
    for p in ["/home/me/a.mp4", "/home/me/x://y.mp4", "https://example.com/a.mp4", "://a"] {
      assert_eq!(share_uri(p), None, "{p}");
      assert_eq!(local_paths(vec![p.into()]), [p]);
    }
  }

  /// By hand, on a desktop with a share: PAW_ADDRESS=smb://... <test binary> --ignored share_path --nocapture
  #[test]
  #[ignore]
  fn share_path() {
    println!("{:?}", local_paths(vec![std::env::var("PAW_ADDRESS").unwrap()]));
  }
}

/// A stable key for "the same file": absolute, symlinks resolved when it exists,
/// case-folded where the file system usually ignores case. A file that does not
/// exist yet is keyed by its canonical folder: canonicalize turns a mapped network
/// drive (`W:\x`) or a UNC path into `\\?\UNC\server\share\x`, so keying the absent
/// file by its plain absolute path gave another key before the first write than
/// after it (every second save then made a needless `.bak`).
pub fn path_key(p: &Path) -> String {
  let abs = fs::canonicalize(p)
    .or_else(|e| match (p.parent(), p.file_name()) {
      (Some(d), Some(n)) if !d.as_os_str().is_empty() => fs::canonicalize(d).map(|d| d.join(n)),
      _ => Err(e),
    })
    .unwrap_or_else(|_| std::path::absolute(p).unwrap_or_else(|_| p.to_path_buf()));
  let mut s = path_str(&abs);
  if let Some(rest) = s.strip_prefix(r"\\?\") {
    s = rest.to_string();
  }
  if cfg!(any(windows, target_os = "macos")) {
    s = s.to_lowercase();
  }
  s
}

/// Pawscript's own files: a scripter keeps them next to the video, so they are
/// writable everywhere (the project, its runs, the scripts, and their `.bak` copies).
const OWN_EXT: &[&str] = &["funscript", "pawproj", "pawruns", "bak"];

/// Refuses `path` when its folder lies under one of `roots` (folders Pawscript
/// never writes into or deletes from). Reads stay open. Pawscript's own files
/// (`OWN_EXT`) are allowed everywhere: they belong next to the video.
/// The read-only roots: the setting `files.readOnlyRoots` (an array of folders) when present, else the folders in
/// PAWSCRIPT_READ_ONLY_ROOTS (separated by ';'), else none, plus the checkout's Reference folder always (an empty
/// setting clears the others, never that one).
/// No user folder is compiled in (paw-59g1): a machine that keeps a library read-only says so in that setting or variable.
pub fn read_only_roots_from(settings: Option<&serde_json::Value>, env: Option<&str>, checkout: &Path) -> Vec<PathBuf> {
  let mut v: Vec<PathBuf> = match settings.and_then(|v| v.get("files.readOnlyRoots")).and_then(serde_json::Value::as_array) {
    Some(a) => a.iter().filter_map(serde_json::Value::as_str).map(PathBuf::from).collect(),
    None => env.unwrap_or("").split(';').map(str::trim).filter(|s| !s.is_empty()).map(PathBuf::from).collect(),
  };
  v.push(checkout.join("Reference"));
  v
}
pub fn check_writable(path: &Path, roots: &[PathBuf]) -> Result<()> {
  if path.extension().and_then(|e| e.to_str()).is_some_and(|e| OWN_EXT.iter().any(|o| e.eq_ignore_ascii_case(o))) {
    return Ok(());
  }
  let dir = path_key(path.parent().unwrap_or(path));
  let sep = std::path::MAIN_SEPARATOR;
  for root in roots {
    let r = path_key(root);
    let r = r.trim_end_matches(sep);
    if dir == r || dir.starts_with(&format!("{r}{sep}")) {
      return Err(Error::new("protected", format!("{}: {} is read-only for Pawscript", path.display(), root.display())));
    }
  }
  Ok(())
}

// ---------------------------------------------------------------- read / stat

#[derive(Debug, serde::Serialize)]
pub struct TextFile {
  pub text: String,
  /// SHA-256 of the bytes on disk: pass back as `expected_sha256` to detect
  /// an outside change before overwriting.
  pub sha256: String,
  pub size: u64,
  pub mtime_ms: Option<i64>,
}

pub fn read_text(path: &Path) -> Result<TextFile> {
  let meta = fs::metadata(path).at(path)?;
  if meta.is_dir() {
    return Err(Error::invalid(format!("{}: is a folder", path.display())));
  }
  if meta.len() > MAX_TEXT {
    return Err(Error::new("too_large", format!("{}: {} MB is too large for a text file", path.display(), meta.len() >> 20)));
  }
  let bytes = fs::read(path).at(path)?;
  let sha256 = sha256_hex(&bytes);
  // A UTF-8 BOM (some Windows tools write one) would break JSON.parse.
  let body = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes);
  let text = String::from_utf8(body.to_vec()).map_err(|_| Error::new("not_utf8", format!("{}: not UTF-8 text", path.display())))?;
  Ok(TextFile { text, sha256, size: bytes.len() as u64, mtime_ms: mtime_ms(&meta) })
}

/// A binary file larger than this is not one of ours (the biggest, a `.pawruns`, is a few MB per run).
const MAX_BYTES: u64 = 1 << 30;

/// The raw bytes of a file the app wrote (`.pawruns`); refuses folders and anything over 1 GiB.
pub fn read_bytes(path: &Path) -> Result<Vec<u8>> {
  let meta = fs::metadata(path).at(path)?;
  if meta.is_dir() {
    return Err(Error::invalid(format!("{}: is a folder", path.display())));
  }
  if meta.len() > MAX_BYTES {
    return Err(Error::new("too_large", format!("{}: {} MB is too large", path.display(), meta.len() >> 20)));
  }
  fs::read(path).at(path)
}

/// `%XX` escapes (encodeURIComponent) -> the UTF-8 string; None on a bad escape or invalid UTF-8.
/// Used for a path sent in an IPC header (headers carry ASCII only).
pub fn percent_decode(s: &str) -> Option<String> {
  let b = s.as_bytes();
  let mut out = Vec::with_capacity(b.len());
  let mut i = 0;
  while i < b.len() {
    if b[i] == b'%' {
      let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
      out.push(u8::from_str_radix(hex, 16).ok()?);
      i += 3;
    } else {
      out.push(b[i]);
      i += 1;
    }
  }
  String::from_utf8(out).ok()
}

#[derive(Debug, serde::Serialize)]
pub struct Stat {
  pub exists: bool,
  pub is_file: bool,
  pub is_dir: bool,
  pub size: u64,
  pub mtime_ms: Option<i64>,
  pub readonly: bool,
}

pub fn stat(path: &Path) -> Result<Stat> {
  match fs::metadata(path) {
    Ok(m) => Ok(Stat { exists: true, is_file: m.is_file(), is_dir: m.is_dir(), size: m.len(), mtime_ms: mtime_ms(&m), readonly: m.permissions().readonly() }),
    Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Stat { exists: false, is_file: false, is_dir: false, size: 0, mtime_ms: None, readonly: false }),
    Err(e) => Err(Error::io(e, path)),
  }
}

#[derive(Debug, serde::Serialize, PartialEq)]
pub struct Entry {
  pub name: String,
  pub path: String,
  pub is_dir: bool,
  pub size: u64,
  pub mtime_ms: Option<i64>,
}

/// Does `name` belong to `stem` with extension `ext`? `stem + ext` or
/// `stem + "." + anything + ext` (so `video.roll.funscript` matches stem `video`,
/// ext `.funscript`). Case-insensitive, Unicode-aware.
pub fn matches_stem(name: &str, stem: Option<&str>, ext: Option<&str>) -> bool {
  let n = name.to_lowercase();
  let ext = ext.map(|e| e.to_lowercase());
  if let Some(e) = &ext {
    if !n.ends_with(e.as_str()) || n.len() == e.len() {
      return false;
    }
  }
  match stem.map(|s| s.to_lowercase()) {
    None => true,
    Some(s) => {
      let body = &n[..n.len() - ext.as_ref().map_or(0, |e| e.len())];
      body == s || body.starts_with(&format!("{s}."))
    }
  }
}

/// Lists a folder (not recursive), optionally only names matching stem/ext;
/// sorted by name. Entries whose names are not valid UTF-8 are skipped.
pub fn list_dir(dir: &Path, stem: Option<&str>, ext: Option<&str>) -> Result<Vec<Entry>> {
  let mut out = Vec::new();
  for e in fs::read_dir(dir).at(dir)? {
    let e = e.at(dir)?;
    let Ok(name) = e.file_name().into_string() else { continue };
    if !matches_stem(&name, stem, ext) {
      continue;
    }
    let Ok(m) = e.metadata() else { continue };
    out.push(Entry { path: path_str(&e.path()), name, is_dir: m.is_dir(), size: m.len(), mtime_ms: mtime_ms(&m) });
  }
  out.sort_by(|a, b| a.name.cmp(&b.name));
  Ok(out)
}

/// Lists a folder in batches: `emit` gets up to 250 entries (files only, name ending in one of `exts`, lower-case with the
/// dot; empty = all) at a time, at least every 150 ms, so a slow share shows its first names at once. Unsorted (the
/// share's own order). -> the count.
pub fn list_dir_each(dir: &Path, exts: &[String], emit: &mut dyn FnMut(Vec<Entry>)) -> Result<usize> {
  let (mut batch, mut total, mut last) = (Vec::new(), 0, std::time::Instant::now());
  for e in fs::read_dir(dir).at(dir)? {
    let e = e.at(dir)?;
    let Ok(name) = e.file_name().into_string() else { continue };
    if !exts.is_empty() {
      let l = name.to_lowercase();
      if !exts.iter().any(|x| l.ends_with(x.as_str())) {
        continue;
      }
    }
    let Ok(m) = e.metadata() else { continue };
    if m.is_dir() {
      continue;
    }
    batch.push(Entry { path: path_str(&e.path()), name, is_dir: false, size: m.len(), mtime_ms: mtime_ms(&m) });
    total += 1;
    if batch.len() >= 250 || last.elapsed() >= Duration::from_millis(150) {
      emit(std::mem::take(&mut batch));
      last = std::time::Instant::now();
    }
  }
  if !batch.is_empty() {
    emit(batch);
  }
  Ok(total)
}

/// Creates a folder and its parents (the app's own state folders: the seeder's image labels). An existing folder is fine.
pub fn make_dir(path: &Path) -> Result<()> {
  fs::create_dir_all(path).at(path)
}

/// Deletes one file. Folders are refused: nothing in the editor needs a
/// recursive delete of a user path.
pub fn remove_file(path: &Path) -> Result<()> {
  let m = fs::symlink_metadata(path).at(path)?;
  if m.is_dir() {
    return Err(Error::invalid(format!("{}: is a folder; only files can be removed", path.display())));
  }
  fs::remove_file(path).at(path)
}

/// paw-zkvc: removes one file so it can be got back. On a local fixed drive it goes to the Recycle Bin (Windows); anywhere
/// else (a network or removable drive has no Recycle Bin, and Windows would delete it for good) it is moved into
/// `aside` as `<ms>-<name>`. owner: the window (HWND) Windows' too-large-for-the-Recycle-Bin question sits over, 0 for none.
/// -> "recycle-bin" | the path it was moved to.
pub fn remove_recoverably(path: &Path, aside: &Path, owner: isize) -> Result<String> {
  let m = fs::symlink_metadata(path).at(path)?;
  if !m.is_file() {
    return Err(Error::invalid(format!("{}: only a file can be removed", path.display())));
  }
  // a network or removable drive has none: the file goes aside
  if bin(path, owner)? {
    return Ok("recycle-bin".into());
  }
  fs::create_dir_all(aside).at(aside)?;
  let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
  let dest = aside.join(stamped(now_ms(), &name));
  if fs::rename(path, &dest).is_err() {
    // another volume: copy, then remove the original only once the copy is whole
    // a copy that failed partway (a full disk) is removed: no part of it stays in app data
    if let Err(e) = fs::copy(path, &dest).at(&dest) {
      let _ = fs::remove_file(&dest);
      return Err(e);
    }
    if fs::metadata(&dest).map(|d| d.len()).ok() != Some(m.len()) {
      let _ = fs::remove_file(&dest);
      return Err(Error::new("io", format!("{}: the copy aside came out short; nothing was removed", path.display())));
    }
    if let Err(e) = fs::remove_file(path) {
      match fs::symlink_metadata(path) {
        // the original stays: no second, unseen copy of it in the backups folder
        Ok(_) => {
          let _ = fs::remove_file(&dest);
          return Err(Error::io(e, path));
        }
        // gone anyway (a share's delete that did apply, or another program): the copy is the only one, kept
        Err(g) if g.kind() == io::ErrorKind::NotFound => {}
        Err(_) => return Err(Error::new("io", format!("{}: could not be removed ({e}); its copy is kept at {}", path.display(), dest.display()))),
      }
    }
  }
  Ok(path_str(&dest))
}

#[derive(Debug, serde::Serialize)]
pub struct Moved {
  pub path: String,
  /// true: another volume, so it was copied, checked and the source removed
  pub copied: bool,
  /// the source, renamed aside, when it could not be deleted after the copy (the move itself is whole)
  pub left: Option<String>,
}

/// Moves a file or a folder to `to` (which must not exist; read-only roots apply at both ends): a rename, else (another
/// volume) a copy whose every file's size is checked before the source is removed. Any failure removes what it copied
/// and keeps the source whole.
pub fn move_path(from: &Path, to: &Path, ro: &[PathBuf]) -> Result<Moved> {
  move_with(from, to, ro, None)
}

/// move_path, but the old one can be got back: always a checked copy, then the source goes to the Recycle Bin or the desktop's trash.
/// A drive without one (network, removable): the source is removed as move_path does. owner: as remove_recoverably's.
pub fn move_path_recoverably(from: &Path, to: &Path, ro: &[PathBuf], owner: isize) -> Result<Moved> {
  move_with(from, to, ro, Some(&|p| bin(p, owner)))
}

/// To the Recycle Bin or the desktop's trash. -> false when there is none for this drive.
fn bin(path: &Path, owner: isize) -> Result<bool> {
  #[cfg(windows)]
  return recycle(path, owner);
  #[cfg(not(windows))]
  let _ = owner;
  #[cfg(target_os = "linux")]
  return Ok(gio::prelude::FileExt::trash(&gio::File::for_path(path), None::<&gio::Cancellable>).is_ok());
  #[cfg(not(any(windows, target_os = "linux")))]
  return Ok(false);
}

type Bin<'a> = &'a dyn Fn(&Path) -> Result<bool>;
fn move_with(from: &Path, to: &Path, ro: &[PathBuf], bin: Option<Bin>) -> Result<Moved> {
  check_writable(from, ro)?;
  check_writable(to, ro)?;
  let m = fs::symlink_metadata(from).at(from)?;
  if fs::symlink_metadata(to).is_ok() {
    return Err(Error::new("exists", format!("{}: already exists; nothing was moved", to.display())));
  }
  if bin.is_none() {
    match fs::rename(from, to) {
      Ok(()) => return Ok(Moved { path: path_str(to), copied: false, left: None }),
      Err(e) if e.kind() == io::ErrorKind::CrossesDevices => {}
      Err(e) => return Err(Error::io(e, from)),
    }
  }
  let rm = |p: &Path| if m.is_dir() { fs::remove_dir_all(p) } else { fs::remove_file(p) };
  if let Err(e) = copy_checked(from, to) {
    let _ = rm(to);
    return Err(e);
  }
  match bin.map(|b| b(from)) {
    Some(Ok(true)) => return Ok(Moved { path: path_str(to), copied: true, left: None }),
    Some(Err(e)) => {
      // still there: its copy goes. Gone all the same, or in part: the copy may be the only whole one, and stays
      if same_size(from, to) {
        let _ = rm(to);
      }
      return Err(e);
    }
    _ => {}
  }
  let left = drop_source(from, to, rm)?;
  Ok(Moved { path: path_str(to), copied: true, left })
}

/// The source of a whole copy at `to` goes: renamed aside in one step first (same volume), so a file in it held open stops
/// the move with the source whole and the copy removed, never a delete that stopped halfway. -> the aside path when it
/// could not be deleted after that.
fn drop_source(from: &Path, to: &Path, rm: impl Fn(&Path) -> io::Result<()>) -> Result<Option<String>> {
  let name: String = from.file_name().map(|n| n.to_string_lossy().chars().take(100).collect()).unwrap_or_default(); // (255 is the most a name may be)
  let aside = from.with_file_name(format!("{name}.moved-{}", now_ms()));
  if let Err(e) = fs::rename(from, &aside) {
    if fs::symlink_metadata(from).is_ok() {
      let _ = rm(to); // the source is whole: its copy goes. Else the copy may be the only one, and stays
    }
    return Err(Error::io(e, from));
  }
  Ok(rm(&aside).err().map(|_| path_str(&aside)))
}

/// Is everything in the copy `b` still in `a`, at the same size?
fn same_size(a: &Path, b: &Path) -> bool {
  match (fs::symlink_metadata(a), fs::symlink_metadata(b)) {
    (Ok(x), Ok(y)) if y.is_dir() => x.is_dir() && fs::read_dir(b).is_ok_and(|mut l| l.all(|e| e.is_ok_and(|e| same_size(&a.join(e.file_name()), &e.path())))),
    (Ok(x), Ok(y)) => x.len() == y.len(),
    _ => false,
  }
}

fn copy_checked(from: &Path, to: &Path) -> Result<()> {
  if fs::symlink_metadata(from).at(from)?.is_dir() {
    fs::create_dir(to).at(to)?;
    for e in fs::read_dir(from).at(from)? {
      let e = e.at(from)?;
      copy_checked(&e.path(), &to.join(e.file_name()))?;
    }
    return Ok(());
  }
  let n = fs::copy(from, to).at(to)?;
  let want = fs::metadata(from).at(from)?.len();
  if n != want || fs::metadata(to).at(to)?.len() != want {
    return Err(Error::new("changed", format!("{}: the copy came out a different size; nothing was moved", from.display())));
  }
  Ok(())
}

/// SHFileOperationW's flags for recycle: no prompts, except Windows' own warning when a file is too large for the Recycle
/// Bin and would be deleted for good (FOF_WANTNUKEWARNING; without it that happens silently). No there: nothing removed.
#[cfg(windows)]
const RECYCLE_FLAGS: u32 = {
  use windows_sys::Win32::UI::Shell::{FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FOF_WANTNUKEWARNING};
  FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT | FOF_WANTNUKEWARNING
};

/// To the Recycle Bin when `path` is on a fixed local drive. -> false when there is no Recycle Bin to use.
#[cfg(windows)]
fn recycle(path: &Path, owner: isize) -> Result<bool> {
  use std::os::windows::ffi::OsStrExt;
  use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
  use windows_sys::Win32::UI::Shell::{SHFileOperationW, FO_DELETE, SHFILEOPSTRUCTW};
  let abs = std::path::absolute(path).at(path)?;
  let wide = |p: &Path| p.as_os_str().encode_wide().chain([0, 0]).collect::<Vec<u16>>();
  let root = abs.ancestors().last().unwrap_or(&abs).to_path_buf();
  const DRIVE_FIXED: u32 = 3;
  // SAFETY: a NUL-terminated wide string that outlives the call
  if unsafe { GetDriveTypeW(wide(&root).as_ptr()) } != DRIVE_FIXED {
    return Ok(false);
  }
  let from = wide(&abs); // double NUL-terminated: a list of one
  // SAFETY: an all-zero SHFILEOPSTRUCTW is valid (no window, no title, no mappings); pFrom lives through the call
  let mut op: SHFILEOPSTRUCTW = unsafe { std::mem::zeroed() };
  op.hwnd = owner as _; // the question shows over the app, not behind it
  op.wFunc = FO_DELETE;
  op.pFrom = from.as_ptr();
  op.fFlags = RECYCLE_FLAGS as _;
  let r = unsafe { SHFileOperationW(&mut op) };
  if r != 0 || op.fAnyOperationsAborted != 0 || abs.exists() {
    return Err(Error::new("io", format!("{}: could not be moved to the Recycle Bin (code {r}), nothing was removed", path.display())));
  }
  Ok(true)
}

/// Extensions `open_path` refuses and a pack may not hold: opening them runs code, or (a library, a theme, a desktop.ini) showing
/// their folder makes Windows fetch what they name.
const EXECUTABLE: &[&str] = &[
  "exe", "com", "bat", "cmd", "msi", "msp", "ps1", "psm1", "vbs", "vbe", "js", "jse", "wsf", "wsh", "scr", "pif", "cpl", "lnk", "url", "reg", "hta",
  "jar", "sh", "bash", "zsh", "command", "app", "appimage", "run", "py", "pyw", "pl", "rb", "desktop", "scf", "msc", "dll", "sys", "inf",
  "msix", "msixbundle", "appx", "appxbundle", "appinstaller", "application", "appref-ms", "library-ms", "searchconnector-ms", "search-ms", "settingcontent-ms",
  "website", "theme", "themepack", "deskthemepack", "ini", "chm", "sct", "wsc", "xll", "ocx", "drv", "gadget", "rdp", "jnlp", "iso", "img", "vhd", "vhdx",
];

pub fn is_executable(path: &Path) -> bool {
  path.extension().and_then(|e| e.to_str()).is_some_and(|e| EXECUTABLE.contains(&e.to_lowercase().as_str()))
}

// ---------------------------------------------------------------- atomic write

#[derive(Debug, serde::Serialize, PartialEq)]
pub struct Written {
  pub path: String,
  pub sha256: String,
  pub size: u64,
  pub mtime_ms: Option<i64>,
}

/// Writes through a symlink to its target (renaming over a link would replace the link).
pub(crate) fn resolve_target(path: &Path) -> PathBuf {
  match fs::symlink_metadata(path) {
    Ok(m) if m.file_type().is_symlink() => fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf()),
    _ => path.to_path_buf(),
  }
}

/// A temp file in `path`'s folder, plus the folder and the target as
/// canonical paths: on Windows those are `\?\` verbatim paths, which the
/// rename (MoveFileExW inside tempfile) needs for paths over 260 characters.
pub(crate) fn temp_beside(path: &Path) -> Result<(tempfile::NamedTempFile, PathBuf, PathBuf)> {
  let name = path.file_name().ok_or_else(|| Error::invalid(format!("{}: no file name", path.display())))?;
  let dir = match path.parent() {
    Some(d) if !d.as_os_str().is_empty() => d.to_path_buf(),
    _ => PathBuf::from("."),
  };
  let dir = match fs::canonicalize(&dir) {
    Ok(d) if d.is_dir() => d,
    _ => return Err(Error::new("not_found", format!("{}: folder does not exist", dir.display()))),
  };
  // the name cut short: with the rest of the temp name it must stay under the 255 a name may be, or a file named near that
  // could never be written
  let tmp = tempfile::Builder::new()
    .prefix(&format!(".{}.", name.to_string_lossy().chars().take(60).collect::<String>()))
    .suffix(".tmp")
    .tempfile_in(&dir)
    .at(&dir)?;
  let target = dir.join(name);
  Ok((tmp, dir, target))
}

#[cfg(unix)]
fn sync_dir(dir: &Path) {
  // Makes the rename itself durable. Best effort: some file systems refuse.
  if let Ok(d) = File::open(dir) {
    let _ = d.sync_all();
  }
}
#[cfg(not(unix))]
fn sync_dir(_: &Path) {}

/// Windows: antivirus and indexers open new files for a moment, which makes the
/// replace fail with access denied / sharing violation. Retry briefly.
fn transient(e: &io::Error) -> bool {
  cfg!(windows) && (e.kind() == io::ErrorKind::PermissionDenied || matches!(e.raw_os_error(), Some(5 | 32 | 33)))
}

/// Does another program hold `path` open so that it cannot be replaced? Windows calls a refused replace "access denied" (5), as
/// it calls a folder without rights; opening the file for DELETE, which the replace needs, tells them apart (32).
#[cfg(windows)]
fn held(path: &Path) -> bool {
  use std::os::windows::fs::OpenOptionsExt;
  const DELETE: u32 = 0x0001_0000;
  let e = fs::OpenOptions::new().access_mode(DELETE).share_mode(0).open(path);
  matches!(e.err().and_then(|e| e.raw_os_error()), Some(32 | 33))
}
#[cfg(not(windows))]
fn held(_: &Path) -> bool {
  false
}

/// The core: `fill` writes the content into the temp file; any error from it, the
/// fsync or the rename leaves the target untouched and removes the temp file.
pub fn write_atomic_with(path: &Path, fill: impl FnOnce(&mut File) -> io::Result<()>) -> Result<()> {
  let path = resolve_target(path);
  if path.is_dir() {
    return Err(Error::invalid(format!("{}: is a folder", path.display())));
  }
  let (mut tmp, dir, target) = temp_beside(&path)?;
  fill(tmp.as_file_mut()).at(&path)?;
  persist(tmp, &dir, &target, &path)
}

/// fsync a filled temp file and rename it onto `target` (retried on Windows' transient refusals); an error removes it.
pub(crate) fn persist(tmp: tempfile::NamedTempFile, dir: &Path, target: &Path, path: &Path) -> Result<()> {
  persist_as(tmp, dir, target, path, true)
}

/// `persist`; replace false: a file already at `target` is an error (`exists`) and stays.
pub(crate) fn persist_as(mut tmp: tempfile::NamedTempFile, dir: &Path, target: &Path, path: &Path, replace: bool) -> Result<()> {
  tmp.as_file().sync_all().at(path)?;
  #[cfg(unix)]
  {
    // tempfile creates 0600; keep the target's mode, or the usual 0644 for a new file.
    use std::os::unix::fs::PermissionsExt;
    let mode = fs::metadata(path).map(|m| m.permissions().mode()).unwrap_or(0o644);
    let _ = tmp.as_file().set_permissions(fs::Permissions::from_mode(mode));
  }
  let mut attempt = 0;
  loop {
    match if replace { tmp.persist(target) } else { tmp.persist_noclobber(target) } {
      Ok(_) => break,
      Err(e) if attempt < 10 && transient(&e.error) => {
        attempt += 1;
        tmp = e.file;
        std::thread::sleep(Duration::from_millis(30 * attempt));
      }
      Err(_) if held(target) => return Err(Error::io(io::Error::from_raw_os_error(32), path)),
      Err(e) => return Err(Error::io(e.error, path)), // e.file drops: temp removed
    }
  }
  sync_dir(dir);
  Ok(())
}

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<Written> {
  write_atomic_with(path, |f| f.write_all(bytes))?;
  let meta = fs::metadata(path).ok();
  Ok(Written { path: path_str(path), sha256: sha256_hex(bytes), size: bytes.len() as u64, mtime_ms: meta.as_ref().and_then(mtime_ms) })
}

/// Creates `path` with `bytes` only if nothing exists there (atomic: no window
/// where a half-written file is visible, and never replaces an existing file).
pub fn write_new(path: &Path, bytes: &[u8]) -> Result<()> {
  let (mut tmp, dir, target) = temp_beside(path)?;
  tmp.write_all(bytes).at(path)?;
  persist_as(tmp, &dir, &target, path, false)
}

// ---------------------------------------------------------------- backups

/// path key -> sha256 of the content the app last wrote there. Lives in
/// `<app local data>/written.json`; bounded to the most recent entries.
#[derive(Default, serde::Serialize, serde::Deserialize)]
struct WrittenLog {
  files: HashMap<String, (String, i64)>,
}
const LOG_CAP: usize = 2000;

/// Serializes read-modify-write of the log and backup creation across commands.
static BACKUP_LOCK: Mutex<()> = Mutex::new(());

impl WrittenLog {
  fn load(p: &Path) -> Self {
    fs::read(p).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
  }
  fn save(mut self, p: &Path) -> Result<()> {
    if self.files.len() > LOG_CAP {
      let mut v: Vec<_> = self.files.into_iter().collect();
      v.sort_by_key(|(_, (_, at))| std::cmp::Reverse(*at));
      v.truncate(LOG_CAP);
      self.files = v.into_iter().collect();
    }
    if let Some(d) = p.parent() {
      fs::create_dir_all(d).at(d)?;
    }
    write_atomic(p, &serde_json::to_vec(&self).unwrap_or_default()).map(|_| ())
  }
}

/// Where the app keeps its state for backups: the log file and the rolling folder.
pub struct BackupPlaces {
  pub log: PathBuf,
  pub root: PathBuf,
}

#[derive(Debug, serde::Serialize, PartialEq)]
pub struct SaveResult {
  #[serde(flatten)]
  pub written: Written,
  /// Set when the content on disk was not written by the app and was copied
  /// aside before the overwrite (`name.bak`, or `name.2.bak`... when an older
  /// `.bak` with different content already exists).
  pub first_backup: Option<String>,
  /// Set when the app's own previous version went to the rolling backups.
  pub rolling_backup: Option<String>,
  /// The file already held exactly this content: nothing was written.
  pub unchanged: bool,
}

/// `video.funscript` -> `video.funscript.bak`, then `video.funscript.2.bak`, ... (the name's end cut where both together would
/// be over the 255 a file name may be: without a backup the save itself is refused).
pub fn bak_name(name: &str, n: u32) -> String {
  let end = if n <= 1 { ".bak".to_string() } else { format!(".{n}.bak") };
  let mut len = end.len();
  let name: String = name
    .chars()
    .take_while(|c| {
      len += c.len_utf16();
      len <= 255
    })
    .collect();
  name + &end
}

/// Copies `current` (the bytes now at `path`) to the first free `.bak` name, or
/// returns the existing `.bak` that already holds exactly those bytes.
fn first_backup(path: &Path, current: &[u8]) -> Result<PathBuf> {
  let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
  let dir = path.parent().unwrap_or(Path::new("."));
  for n in 1..=999 {
    let cand = dir.join(bak_name(&name, n));
    match fs::read(&cand) {
      Ok(old) if old == current => return Ok(cand),
      Ok(_) => continue,
      Err(e) if e.kind() == io::ErrorKind::NotFound => match write_new(&cand, current) {
        Ok(()) => return Ok(cand),
        Err(e) if e.code == "exists" => continue, // raced with another writer
        Err(e) => return Err(e),
      },
      Err(e) => return Err(Error::io(e, &cand)),
    }
  }
  Err(Error::new("io", format!("{}: too many .bak files", path.display())))
}

/// The rolling folder for one target: `<root>/<16 hex of path key>/`.
pub fn rolling_dir(root: &Path, path: &Path) -> PathBuf {
  root.join(&sha256_hex(path_key(path).as_bytes())[..16])
}

/// `name` behind a `<ms>-`: its start cut where both together would be over the 255 a file name may be (the end keeps the
/// extension; what the file was is known by its folder or shown to the user).
pub(crate) fn stamped(ms: i64, name: &str) -> String {
  let mut over = name.encode_utf16().count().saturating_sub(240);
  let rest = name.trim_start_matches(|c: char| {
    let cut = over > 0;
    over = over.saturating_sub(c.len_utf16());
    cut
  });
  format!("{ms:013}-{rest}")
}

/// Saves `current` as `<ms>-<name>` in the target's rolling folder and keeps the newest `keep`.
fn rolling_backup(root: &Path, path: &Path, current: &[u8], keep: usize) -> Result<PathBuf> {
  let dir = rolling_dir(root, path);
  fs::create_dir_all(&dir).at(&dir)?;
  let origin = dir.join("source.txt");
  if !origin.exists() {
    write_atomic(&origin, path_str(path).as_bytes())?;
  }
  let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
  let mut ms = now_ms();
  let mut file = dir.join(stamped(ms, &name));
  while file.exists() {
    ms += 1;
    file = dir.join(stamped(ms, &name));
  }
  write_atomic(&file, current)?;
  prune(&dir, keep.max(1))?;
  Ok(file)
}

fn snapshots(dir: &Path) -> Result<Vec<PathBuf>> {
  let mut v: Vec<PathBuf> = fs::read_dir(dir)
    .at(dir)?
    .filter_map(|e| e.ok().map(|e| e.path()))
    .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.len() > 14 && n.as_bytes()[..13].iter().all(u8::is_ascii_digit)))
    .collect();
  v.sort();
  Ok(v)
}

/// Deletes the oldest timestamp-named files in `dir` beyond `keep`.
pub fn prune(dir: &Path, keep: usize) -> Result<()> {
  let v = snapshots(dir)?;
  for old in v.iter().take(v.len().saturating_sub(keep)) {
    fs::remove_file(old).at(old)?;
  }
  Ok(())
}

pub fn write_with_backup(places: &BackupPlaces, path: &Path, bytes: &[u8], keep: usize, expected_sha256: Option<&str>) -> Result<SaveResult> {
  let _guard = BACKUP_LOCK.lock().unwrap_or_else(|e| e.into_inner());
  let target = resolve_target(path);
  let current = match fs::read(&target) {
    Ok(b) => Some(b),
    Err(e) if e.kind() == io::ErrorKind::NotFound => None,
    Err(e) => return Err(Error::io(e, &target)),
  };
  let new_sha = sha256_hex(bytes);
  let mut log = WrittenLog::load(&places.log);
  let key = path_key(&target);
  let (mut first, mut rolling) = (None, None);
  if let Some(cur) = &current {
    let cur_sha = sha256_hex(cur);
    if let Some(exp) = expected_sha256 {
      if !exp.eq_ignore_ascii_case(&cur_sha) {
        return Err(Error::new("conflict", format!("{}: changed on disk since it was opened", target.display())));
      }
    }
    if cur_sha == new_sha {
      log.files.insert(key, (new_sha.clone(), now_ms()));
      let _ = log.save(&places.log);
      let meta = fs::metadata(&target).ok();
      let written = Written { path: path_str(path), sha256: new_sha, size: bytes.len() as u64, mtime_ms: meta.as_ref().and_then(mtime_ms) };
      return Ok(SaveResult { written, first_backup: None, rolling_backup: None, unchanged: true });
    }
    let ours = log.files.get(&key).is_some_and(|(sha, _)| *sha == cur_sha);
    if ours {
      rolling = Some(path_str(&rolling_backup(&places.root, &target, cur, keep)?));
    } else {
      first = Some(path_str(&first_backup(&target, cur)?));
    }
  }
  let mut written = write_atomic(&target, bytes)?;
  written.path = path_str(path);
  log.files.insert(key, (new_sha, now_ms()));
  // A lost log entry only means one extra .bak next time: safe direction, so not fatal.
  let _ = log.save(&places.log);
  Ok(SaveResult { written, first_backup: first, rolling_backup: rolling, unchanged: false })
}

/// paw-goia: files the app itself just created by other means (a pack's unpack) count as its own writes, so the first
/// write_with_backup over one rolls instead of leaving a `.bak` beside it. `files`: (path, sha256 of what was written).
pub fn note_written(log: &Path, files: &[(PathBuf, String)]) -> Result<()> {
  let _guard = BACKUP_LOCK.lock().unwrap_or_else(|e| e.into_inner());
  let mut l = WrittenLog::load(log);
  for (p, sha) in files {
    l.files.insert(path_key(&resolve_target(p)), (sha.to_ascii_lowercase(), now_ms()));
  }
  l.save(log)
}

#[cfg(test)]
#[derive(Debug)]
pub struct Backup {
  pub path: String,
  /// "rolling" (app's own earlier versions) or "first" (`.bak` beside the file).
  pub kind: &'static str,
}

/// Every backup of `path`, newest first: rolling ones, then `.bak` siblings (the tests read them back).
#[cfg(test)]
pub fn list_backups(root: &Path, path: &Path) -> Result<Vec<Backup>> {
  let mut out = Vec::new();
  let dir = rolling_dir(root, path);
  if dir.is_dir() {
    for p in snapshots(&dir)?.into_iter().rev() {
      out.push(Backup { path: path_str(&p), kind: "rolling" });
    }
  }
  if let (Some(dir), Some(name)) = (path.parent(), path.file_name().and_then(|n| n.to_str())) {
    let dir = if dir.as_os_str().is_empty() { Path::new(".") } else { dir };
    if let Ok(entries) = list_dir(dir, Some(name), Some(".bak")) {
      for e in entries.into_iter().filter(|e| !e.is_dir) {
        out.push(Backup { path: e.path, kind: "first" });
      }
    }
  }
  Ok(out)
}

#[cfg(test)]
mod tests {
  use super::*;

  /// paw-zkvc: where there is no Recycle Bin (here: the same folder reached as a network path) the file is moved aside
  /// whole, never deleted; a folder is refused. (The Recycle Bin branch is exercised end to end, not here: it would
  /// litter the machine's bin on every run.)
  #[test]
  fn removed_recoverably_aside() {
    let t = tempfile::tempdir().unwrap();
    let f = t.path().join("p.pawruns");
    fs::write(&f, b"PAWRUNS1 runs").unwrap();
    #[allow(unused_mut, unused_assignments)]
    let mut target = f.clone();
    #[cfg(windows)]
    {
      let s = path_str(&f);
      match s.strip_prefix(r"C:\").or_else(|| s.strip_prefix(r"c:\")).map(|r| PathBuf::from(format!(r"\\localhost\C$\{r}"))) {
        Some(unc) if unc.is_file() => target = unc,
        _ => return, // no admin share here: only the Recycle Bin branch would run
      }
    }
    let aside = t.path().join("aside");
    let got = remove_recoverably(&target, &aside, 0).unwrap();
    assert!(!f.exists());
    if cfg!(target_os = "linux") && got == "recycle-bin" {
      return; // the desktop's trash took it
    }
    assert!(got.ends_with("-p.pawruns"), "{got}");
    assert_eq!(fs::read(&got).unwrap(), b"PAWRUNS1 runs");
    assert_eq!(remove_recoverably(&aside, &aside, 0).unwrap_err().code, "invalid_input");
  }

  /// A script whose name leaves no room for `.bak` can still be saved over, and what it held is kept.
  #[test]
  fn a_name_with_no_room_for_bak_still_gets_its_backup() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join(format!("{}.funscript", "n".repeat(245)));
    fs::write(&p, b"foreign").unwrap();
    let r = write_with_backup(&places(t.path()), &p, b"ours", 3, None).unwrap();
    assert_eq!(fs::read(r.first_backup.unwrap()).unwrap(), b"foreign");
    fs::write(&p, b"foreign again").unwrap();
    let r = write_with_backup(&places(t.path()), &p, b"ours again", 3, None).unwrap();
    assert_eq!(fs::read(r.first_backup.unwrap()).unwrap(), b"foreign again");
  }

  /// Names a scripter's files really have, one near the 255 a file name may be, a folder past the old 260 limit, and all of it
  /// again over a network path: each write, backup, listing and move of ours takes them.
  #[test]
  fn odd_and_long_names_work_everywhere() {
    let t = tempfile::tempdir().unwrap();
    let deep = t.path().join("a".repeat(120)).join("b".repeat(120)).join("c…♥ it's 🐾");
    fs::create_dir_all(&deep).unwrap();
    #[allow(unused_mut)]
    let mut dirs = vec![t.path().to_path_buf(), deep.clone()];
    #[cfg(windows)]
    if let Some(r) = path_str(&deep).strip_prefix(r"C:\") {
      dirs.extend(Some(PathBuf::from(format!(r"\\localhost\C$\{r}"))).filter(|p| p.is_dir()));
    }
    let bp = BackupPlaces { log: t.path().join("written.json"), root: t.path().join("backups") };
    for dir in dirs {
      for stem in ["it's ♥ mine…", "🐾 夏 100% #1 [x] {y} & co", "Ünï é e\u{301}", &"n".repeat(235)] {
        let p = dir.join(format!("{stem}.funscript"));
        let at = |e: Error| panic!("{}: {e}", p.display());
        write_atomic(&p, b"one").map_err(at).unwrap();
        let r = write_with_backup(&bp, &p, b"two", 3, None).map_err(at).unwrap();
        assert_eq!(fs::read(r.first_backup.unwrap()).unwrap(), b"one");
        write_with_backup(&bp, &p, b"three", 3, None).map_err(at).unwrap().rolling_backup.expect("rolled");
        assert!(list_dir(&dir, Some(stem), Some(".funscript")).unwrap().iter().any(|e| e.path == path_str(&p)));
        #[cfg(windows)]
        if path_str(&p).starts_with(r"\\localhost") {
          // no Recycle Bin on a network path: moved aside
          assert_eq!(fs::read(remove_recoverably(&p, &t.path().join("aside"), 0).map_err(at).unwrap()).unwrap(), b"three");
          write_atomic(&p, b"three").map_err(at).unwrap();
        }
        let to = dir.join(format!("{stem}.pawproj"));
        move_path(&p, &to, &[]).map_err(at).unwrap();
        assert_eq!(read_text(&to).unwrap().text, "three");
        // to another drive: copied, then the source goes
        copy_checked(&to, &p).map_err(at).unwrap();
        assert_eq!(drop_source(&to, &p, |f: &Path| fs::remove_file(f)).map_err(at).unwrap(), None);
        fs::remove_file(&p).unwrap();
        fs::remove_file(dir.join(format!("{stem}.funscript.bak"))).unwrap();
      }
    }
  }

  #[test]
  fn move_file_and_folder() {
    let t = tempfile::tempdir().unwrap();
    let f = t.path().join("a.pawproj");
    fs::write(&f, b"proj").unwrap();
    let to = t.path().join("lib").join("b.pawproj");
    fs::create_dir_all(to.parent().unwrap()).unwrap();
    let m = move_path(&f, &to, &[]).unwrap();
    assert_eq!((m.path, m.copied), (path_str(&to), false));
    assert!(!f.exists());
    assert_eq!(fs::read(&to).unwrap(), b"proj");
    let d = t.path().join("a.pawhistory");
    fs::create_dir_all(d.join("n")).unwrap();
    fs::write(d.join("n").join("index.json"), b"{}").unwrap();
    let dto = t.path().join("lib").join("a.pawhistory");
    move_path(&d, &dto, &[]).unwrap();
    assert!(!d.exists());
    assert_eq!(fs::read(dto.join("n").join("index.json")).unwrap(), b"{}");
  }

  #[test]
  fn move_refuses_existing() {
    let t = tempfile::tempdir().unwrap();
    let (a, b) = (t.path().join("a.pawruns"), t.path().join("b.pawruns"));
    fs::write(&a, b"a").unwrap();
    fs::write(&b, b"b").unwrap();
    assert_eq!(move_path(&a, &b, &[]).unwrap_err().code, "exists");
    assert_eq!((fs::read(&a).unwrap(), fs::read(&b).unwrap()), (b"a".to_vec(), b"b".to_vec()));
  }

  /// Another volume (here: the same folder reached through the admin share): copied whole, then the source removed.
  #[test]
  fn move_across_volumes_copies() {
    let t = tempfile::tempdir().unwrap();
    let src = t.path().join("h.pawhistory");
    fs::create_dir_all(src.join("n")).unwrap();
    fs::write(src.join("n").join("a.bin"), vec![7u8; 70000]).unwrap();
    fs::write(src.join("top.json"), b"{}").unwrap();
    let s = path_str(t.path());
    let Some(unc) = s.strip_prefix(r"C:\").or_else(|| s.strip_prefix(r"c:\")).map(|r| PathBuf::from(format!(r"\\localhost\C$\{r}"))) else { return };
    if !unc.is_dir() {
      return; // no admin share here
    }
    let to = unc.join("moved.pawhistory");
    let m = move_path(&src, &to, &[]).unwrap();
    assert!(m.copied);
    assert!(!src.exists());
    assert_eq!(fs::metadata(to.join("n").join("a.bin")).unwrap().len(), 70000);
    assert_eq!(fs::read(to.join("top.json")).unwrap(), b"{}");
  }

  /// bughunt: a file in the source held open (no share-delete: AV, an indexer, another SMB client) after the copy: the
  /// source stays whole and the copy goes, never a half-deleted source.
  #[cfg(windows)]
  #[test]
  fn move_source_held_open_stays_whole() {
    use std::os::windows::fs::OpenOptionsExt;
    let t = tempfile::tempdir().unwrap();
    let src = t.path().join("h.pawhistory");
    fs::create_dir_all(&src).unwrap();
    for n in ["a.json", "b.ckpt", "m_locked.ckpt", "x.ckpt", "z_undo.json"] {
      fs::write(src.join(n), n).unwrap();
    }
    let to = t.path().join("lib").join("h.pawhistory");
    fs::create_dir_all(to.parent().unwrap()).unwrap();
    copy_checked(&src, &to).unwrap();
    let held = fs::OpenOptions::new().read(true).share_mode(1 /* FILE_SHARE_READ */).open(src.join("m_locked.ckpt")).unwrap();
    assert!(drop_source(&src, &to, |p: &Path| fs::remove_dir_all(p)).is_err());
    drop(held);
    for n in ["a.json", "b.ckpt", "m_locked.ckpt", "x.ckpt", "z_undo.json"] {
      assert_eq!(fs::read(src.join(n)).unwrap(), n.as_bytes(), "{n}");
    }
    assert!(!to.exists(), "the copy is removed");
    assert_eq!(fs::read_dir(t.path()).unwrap().count(), 2, "nothing left aside");
    // free again: the source goes, nothing left
    copy_checked(&src, &to).unwrap();
    assert_eq!(drop_source(&src, &to, |p: &Path| fs::remove_dir_all(p)).unwrap(), None);
    assert!(!src.exists());
    assert_eq!(fs::read(to.join("x.ckpt")).unwrap(), b"x.ckpt");
  }

  /// review: the aside copy that can't be deleted comes back as `left`; the move is whole
  #[test]
  fn move_source_aside_not_deleted_is_left() {
    let t = tempfile::tempdir().unwrap();
    let src = t.path().join("h.pawhistory");
    fs::create_dir_all(&src).unwrap();
    fs::write(src.join("a.json"), b"a").unwrap();
    let to = t.path().join("lib").join("h.pawhistory");
    fs::create_dir_all(to.parent().unwrap()).unwrap();
    copy_checked(&src, &to).unwrap();
    let left = drop_source(&src, &to, |p: &Path| if p.starts_with(t.path().join("lib")) { fs::remove_dir_all(p) } else { Err(io::Error::other("held")) }).unwrap();
    let left = PathBuf::from(left.expect("the aside is said"));
    assert!(!src.exists());
    assert!(left.file_name().unwrap().to_string_lossy().starts_with("h.pawhistory.moved-"), "{}", left.display());
    assert_eq!(fs::read(left.join("a.json")).unwrap(), b"a");
    assert_eq!(fs::read(to.join("a.json")).unwrap(), b"a");
  }

  /// review: the source gone by the time it is renamed aside: the copy may be the only one, so it stays
  #[test]
  fn move_source_gone_keeps_the_copy() {
    let t = tempfile::tempdir().unwrap();
    let src = t.path().join("h.pawhistory");
    fs::create_dir_all(&src).unwrap();
    fs::write(src.join("a.json"), b"a").unwrap();
    let to = t.path().join("lib").join("h.pawhistory");
    fs::create_dir_all(to.parent().unwrap()).unwrap();
    copy_checked(&src, &to).unwrap();
    fs::remove_dir_all(&src).unwrap();
    assert!(drop_source(&src, &to, |p: &Path| fs::remove_dir_all(p)).is_err());
    assert_eq!(fs::read(to.join("a.json")).unwrap(), b"a");
  }

  /// A player holds the script open: the write fails as `busy`, in words, not as a rights problem; a read-only file stays one
  #[cfg(windows)]
  #[test]
  fn a_file_held_open_is_in_use_not_access_denied() {
    use std::os::windows::fs::OpenOptionsExt;
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("clip.funscript");
    fs::write(&p, b"old").unwrap();
    for share in [1 /* FILE_SHARE_READ */, 3 /* and write */] {
      let held = fs::OpenOptions::new().read(true).share_mode(share).open(&p).unwrap();
      let e = write_atomic(&p, b"new").unwrap_err();
      drop(held);
      assert_eq!((e.code, e.message), ("busy", format!("{}: the file is in use by another program", p.display())));
    }
    let mut ro = fs::metadata(&p).unwrap().permissions();
    ro.set_readonly(true);
    fs::set_permissions(&p, ro.clone()).unwrap();
    assert_eq!(write_atomic(&p, b"new").unwrap_err().code, "permission_denied");
    #[allow(clippy::permissions_set_readonly_false)]
    ro.set_readonly(false);
    fs::set_permissions(&p, ro).unwrap();
    assert_eq!(fs::read(&p).unwrap(), b"old");
    write_atomic(&p, b"new").unwrap();
  }

  /// bughunt: a file too large for the Recycle Bin is deleted for good without a word unless Windows is asked to warn
  #[cfg(windows)]
  #[test]
  fn recycle_warns_before_a_permanent_delete() {
    use windows_sys::Win32::UI::Shell::{FOF_ALLOWUNDO, FOF_WANTNUKEWARNING};
    assert_ne!(RECYCLE_FLAGS & FOF_WANTNUKEWARNING, 0);
    assert_ne!(RECYCLE_FLAGS & FOF_ALLOWUNDO, 0);
  }

  /// the library's move: a checked copy, then the bin; no bin: removed; a bin that refuses: nothing moved; one that took half: the copy stays
  #[test]
  fn move_recoverably_never_loses_a_file() {
    let t = tempfile::tempdir().unwrap();
    let make = |n: &str| {
      let d = t.path().join(n);
      fs::create_dir_all(d.join("sub")).unwrap();
      fs::write(d.join("a #1 % '\u{1F43E}'.pawproj"), b"one").unwrap();
      fs::write(d.join("sub").join("b"), b"two").unwrap();
      d
    };
    let whole = |d: &Path| fs::read(d.join("a #1 % '\u{1F43E}'.pawproj")).is_ok_and(|b| b == b"one") && fs::read(d.join("sub").join("b")).is_ok_and(|b| b == b"two");
    let (a, to, held) = (make("a"), t.path().join("to"), t.path().join("bin"));
    let m = move_with(&a, &to, &[], Some(&|p| fs::rename(p, &held).map(|_| true).at(p))).unwrap();
    assert!(m.copied && whole(&to) && whole(&held) && !a.exists());
    let (b, to) = (make("b"), t.path().join("to2"));
    assert!(move_with(&b, &to, &[], Some(&|_| Ok(false))).unwrap().left.is_none());
    assert!(whole(&to) && !b.exists());
    let (c, to) = (make("c"), t.path().join("to3"));
    assert!(move_with(&c, &to, &[], Some(&|_| Err(Error::new("io", "held")))).is_err());
    assert!(whole(&c) && !to.exists());
    let (d, to) = (make("d"), t.path().join("to4"));
    assert!(move_with(&d, &to, &[], Some(&|p| fs::remove_file(p.join("sub").join("b")).at(p).and(Err(Error::new("io", "held"))))).is_err());
    assert!(whole(&to));
    let e = make("e");
    assert_eq!(move_with(&e, &to, &[], Some(&|_| Ok(true))).unwrap_err().code, "exists");
    assert!(whole(&e));
  }

  /// bughunt: off a fixed drive the file is copied aside; when the original can't then be removed, the copy goes too
  #[cfg(windows)]
  #[test]
  fn backup_aside_original_held_leaves_no_copy() {
    use std::os::windows::fs::OpenOptionsExt;
    let t = tempfile::tempdir().unwrap();
    let s = path_str(t.path());
    let Some(unc) = s.strip_prefix(r"C:\").or_else(|| s.strip_prefix(r"c:\")).map(|r| PathBuf::from(format!(r"\\localhost\C$\{r}"))) else { return };
    if !unc.is_dir() {
      eprintln!("backup_aside_original_held_leaves_no_copy: skipped, no admin share at {}", unc.display());
      return;
    }
    fs::write(t.path().join("clip.mp4"), vec![5u8; 70000]).unwrap();
    let aside = t.path().join("aside");
    let held = fs::OpenOptions::new().read(true).share_mode(1 /* FILE_SHARE_READ */).open(t.path().join("clip.mp4")).unwrap();
    assert!(remove_recoverably(&unc.join("clip.mp4"), &aside, 0).is_err());
    drop(held);
    assert_eq!(fs::metadata(t.path().join("clip.mp4")).unwrap().len(), 70000);
    assert_eq!(fs::read_dir(&aside).map(|d| d.count()).unwrap_or(0), 0, "no copy left aside");
  }

  #[test]
  fn move_protected() {
    let t = tempfile::tempdir().unwrap();
    let root = t.path().join("Videos");
    fs::create_dir_all(&root).unwrap();
    let d = t.path().join("x.pawhistory");
    fs::create_dir_all(&d).unwrap();
    assert_eq!(move_path(&d, &root.join("x.pawhistory"), &[root.clone()]).unwrap_err().code, "protected");
    assert!(d.is_dir());
  }

  #[test]
  fn path_key_is_the_same_before_and_after_the_file_exists() {
    let t = tempfile::tempdir().unwrap();
    let mut dirs = vec![t.path().to_path_buf()];
    // a UNC path (what a mapped network drive like W: canonicalizes to), when the admin share is reachable
    #[cfg(windows)]
    {
      let s = path_str(t.path());
      if let Some(rest) = s.strip_prefix(r"C:\").or_else(|| s.strip_prefix(r"c:\")) {
        let unc = PathBuf::from(format!(r"\\localhost\C$\{rest}"));
        if unc.is_dir() {
          dirs.push(unc);
        }
      }
    }
    for (i, d) in dirs.iter().enumerate() {
      let p = d.join(format!("new{i}.pawproj"));
      let before = path_key(&p);
      fs::write(&p, b"x").unwrap();
      assert_eq!(before, path_key(&p), "{}", p.display());
    }
  }

  #[test]
  fn read_only_roots_come_from_the_setting_or_the_variable_never_a_built_in_folder() {
    let co = Path::new("co");
    let set = serde_json::json!({"files.readOnlyRoots": ["X:\\Lib"]});
    assert_eq!(read_only_roots_from(Some(&set), Some("Y:\\A"), co), vec![PathBuf::from("X:\\Lib"), co.join("Reference")]); // the setting wins
    // an empty setting clears the others, never the checkout's Reference folder
    assert_eq!(read_only_roots_from(Some(&serde_json::json!({"files.readOnlyRoots": []})), None, co), vec![co.join("Reference")]);
    assert_eq!(read_only_roots_from(Some(&serde_json::json!({"other": 1})), Some(" Y:\\A ; ;Z:\\B"), co),
      vec![PathBuf::from("Y:\\A"), PathBuf::from("Z:\\B"), co.join("Reference")]);
    assert_eq!(read_only_roots_from(None, None, co), vec![co.join("Reference")]); // unset: nothing of anyone's
    assert_eq!(read_only_roots_from(None, Some(""), co), vec![co.join("Reference")]);
  }
  #[test]
  fn read_only_roots_refuse_writes_inside_only() {
    let t = tempfile::tempdir().unwrap();
    let root = t.path().join("Videos");
    fs::create_dir_all(root.join("sub")).unwrap();
    fs::create_dir_all(t.path().join("Videos2")).unwrap();
    let roots = [root.clone()];
    assert_eq!(check_writable(&root.join("sub").join("b.png"), &roots).unwrap_err().code, "protected");
    assert_eq!(check_writable(&root.join("a.mp4"), &roots).unwrap_err().code, "protected");
    // the project and its companions live next to the video too (owner, paw-xeb)
    for f in ["a.pawproj", "A.PAWPROJ", "a.pawruns", "a.pawruns.1700000000000.bak", "a.funscript.bak"] {
      assert!(check_writable(&root.join(f), &roots).is_ok(), "{f}");
    }
    assert!(check_writable(&root.join("a.funscript"), &roots).is_ok()); // the export next to a protected video is the point
    assert!(check_writable(&root.join("sub").join("B.FUNSCRIPT"), &roots).is_ok());
    assert!(check_writable(&t.path().join("Videos2").join("a.funscript"), &roots).is_ok());
    assert!(check_writable(&t.path().join("a.funscript"), &roots).is_ok());
  }

  fn places(t: &Path) -> BackupPlaces {
    BackupPlaces { log: t.join("state/written.json"), root: t.join("state/backups") }
  }
  fn names(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
    v.sort();
    v
  }

  #[test]
  fn atomic_write_replaces_and_leaves_no_temp() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("a.funscript");
    write_atomic(&p, b"one").unwrap();
    let w = write_atomic(&p, b"two").unwrap();
    assert_eq!(fs::read(&p).unwrap(), b"two");
    assert_eq!(w.sha256, sha256_hex(b"two"));
    assert_eq!(names(t.path()), vec!["a.funscript"]);
  }

  #[test]
  fn failed_fill_keeps_old_content_and_cleans_temp() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("a.funscript");
    fs::write(&p, b"original").unwrap();
    let r = write_atomic_with(&p, |f| {
      f.write_all(b"half")?;
      Err(io::Error::other("disk full (simulated)"))
    });
    assert!(r.is_err());
    assert_eq!(fs::read(&p).unwrap(), b"original");
    assert_eq!(names(t.path()), vec!["a.funscript"]);
  }

  #[test]
  fn failed_rename_cleans_temp() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("dir");
    fs::create_dir(&p).unwrap();
    assert_eq!(write_atomic(&p, b"x").unwrap_err().code, "invalid_input");
    assert_eq!(write_atomic(&t.path().join("missing/a.txt"), b"x").unwrap_err().code, "not_found");
    assert_eq!(names(t.path()), vec!["dir"]);
  }

  #[test]
  fn make_dir_makes_parents_and_is_idempotent() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("seeder").join("labels");
    make_dir(&p).unwrap();
    make_dir(&p).unwrap();
    assert!(p.is_dir());
    write_atomic(&p.join("k.json"), b"{}").unwrap();
    assert_eq!(names(&p), vec!["k.json"]);
    assert!(make_dir(&p.join("k.json")).is_err()); // a file in the way
  }

  #[test]
  fn write_new_never_clobbers() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("x.bak");
    write_new(&p, b"1").unwrap();
    assert_eq!(write_new(&p, b"2").unwrap_err().code, "exists");
    assert_eq!(fs::read(&p).unwrap(), b"1");
    assert_eq!(names(t.path()), vec!["x.bak"]);
  }

  #[test]
  fn foreign_file_gets_bak_then_ours_rolls() {
    let t = tempfile::tempdir().unwrap();
    let pl = places(t.path());
    let p = t.path().join("video.funscript");
    fs::write(&p, b"theirs").unwrap();

    let r = write_with_backup(&pl, &p, b"v1", 3, None).unwrap();
    let bak = t.path().join("video.funscript.bak");
    assert_eq!(r.first_backup.as_deref(), Some(path_str(&bak).as_str()));
    assert_eq!(fs::read(&bak).unwrap(), b"theirs");
    assert!(r.rolling_backup.is_none());

    // Our own content now: further saves roll, the .bak is untouched.
    for v in [b"v2", b"v3", b"v4", b"v5"] {
      let r = write_with_backup(&pl, &p, v, 3, None).unwrap();
      assert!(r.first_backup.is_none());
      assert!(r.rolling_backup.is_some());
    }
    assert_eq!(fs::read(&p).unwrap(), b"v5");
    assert_eq!(fs::read(&bak).unwrap(), b"theirs");
    let list = list_backups(&pl.root, &p).unwrap();
    let rolling: Vec<_> = list.iter().filter(|b| b.kind == "rolling").map(|b| fs::read(&b.path).unwrap()).collect();
    assert_eq!(rolling, vec![b"v4".to_vec(), b"v3".to_vec(), b"v2".to_vec()]); // newest first, keep 3
    assert_eq!(list.iter().filter(|b| b.kind == "first").count(), 1);
  }

  #[test]
  fn outside_edit_after_our_save_gets_a_new_bak_not_an_overwrite() {
    let t = tempfile::tempdir().unwrap();
    let pl = places(t.path());
    let p = t.path().join("v.funscript");
    fs::write(&p, b"theirs-1").unwrap();
    write_with_backup(&pl, &p, b"ours-1", 10, None).unwrap();
    fs::write(&p, b"theirs-2").unwrap(); // another tool edits it
    let r = write_with_backup(&pl, &p, b"ours-2", 10, None).unwrap();
    assert_eq!(r.first_backup.as_deref(), Some(path_str(&t.path().join("v.funscript.2.bak")).as_str()));
    assert_eq!(fs::read(t.path().join("v.funscript.bak")).unwrap(), b"theirs-1");
    assert_eq!(fs::read(t.path().join("v.funscript.2.bak")).unwrap(), b"theirs-2");
  }

  #[test]
  fn existing_identical_bak_is_reused() {
    let t = tempfile::tempdir().unwrap();
    let pl = places(t.path());
    let p = t.path().join("v.funscript");
    fs::write(&p, b"theirs").unwrap();
    fs::write(t.path().join("v.funscript.bak"), b"theirs").unwrap();
    let r = write_with_backup(&pl, &p, b"ours", 10, None).unwrap();
    assert!(r.first_backup.unwrap().ends_with("v.funscript.bak"));
    assert!(!t.path().join("v.funscript.2.bak").exists());
  }

  #[test]
  fn conflict_and_unchanged() {
    let t = tempfile::tempdir().unwrap();
    let pl = places(t.path());
    let p = t.path().join("v.funscript");
    fs::write(&p, b"disk").unwrap();
    let e = write_with_backup(&pl, &p, b"new", 10, Some(&sha256_hex(b"what I loaded"))).unwrap_err();
    assert_eq!(e.code, "conflict");
    assert_eq!(fs::read(&p).unwrap(), b"disk");
    let r = write_with_backup(&pl, &p, b"new", 10, Some(&sha256_hex(b"disk"))).unwrap();
    assert!(r.first_backup.is_some());
    let r = write_with_backup(&pl, &p, b"new", 10, None).unwrap();
    assert!(r.unchanged);
  }

  /// paw-goia: a file the app noted as its own (an unpacked pack) rolls on its first write, no `.bak`; once it is changed
  /// outside, the next write keeps a `.bak` again.
  #[test]
  fn noted_file_rolls_and_an_outside_change_still_gets_a_bak() {
    let t = tempfile::tempdir().unwrap();
    let pl = places(t.path());
    let p = t.path().join("clip.pawproj");
    fs::write(&p, b"unpacked").unwrap();
    note_written(&pl.log, &[(p.clone(), sha256_hex(b"unpacked").to_uppercase())]).unwrap();
    let r = write_with_backup(&pl, &p, b"ours-1", 10, Some(&sha256_hex(b"unpacked"))).unwrap();
    assert!(r.first_backup.is_none() && r.rolling_backup.is_some(), "{r:?}");
    assert_eq!(names(t.path()), vec!["clip.pawproj", "state"]);
    fs::write(&p, b"theirs").unwrap();
    let r = write_with_backup(&pl, &p, b"ours-2", 10, None).unwrap();
    assert!(r.first_backup.unwrap().ends_with("clip.pawproj.bak"));
  }

  #[test]
  fn new_file_needs_no_backup() {
    let t = tempfile::tempdir().unwrap();
    let pl = places(t.path());
    let p = t.path().join("fresh.funscript");
    let r = write_with_backup(&pl, &p, b"x", 10, None).unwrap();
    assert!(r.first_backup.is_none() && r.rolling_backup.is_none() && !r.unchanged);
  }

  #[test]
  fn stem_matching() {
    let m = |n, s, e| matches_stem(n, s, e);
    assert!(m("video.funscript", Some("video"), Some(".funscript")));
    assert!(m("Video.ROLL.funscript", Some("video"), Some(".funscript")));
    assert!(!m("video2.funscript", Some("video"), Some(".funscript")));
    assert!(!m("video.mp4", Some("video"), Some(".funscript")));
    assert!(m("My.Clip.twist.funscript", Some("My.Clip"), Some(".funscript")));
    assert!(m("ÉTÉ 夏.pitch.funscript", Some("été 夏"), Some(".funscript")));
    assert!(m("video.mp4", Some("video"), None));
    assert!(!m(".funscript", None, Some(".funscript")));
    assert!(m("anything.funscript", None, Some(".funscript")));
  }

  #[test]
  fn list_dir_each_batches_and_filters() {
    let t = tempfile::tempdir().unwrap();
    for i in 0..600 {
      fs::write(t.path().join(format!("p{i}.JPG")), b"x").unwrap();
    }
    fs::write(t.path().join("n.txt"), b"x").unwrap();
    fs::create_dir(t.path().join("d.jpg")).unwrap();
    let mut sizes = Vec::new();
    let n = list_dir_each(t.path(), &[".jpg".to_string()], &mut |b| sizes.push(b.len())).unwrap();
    assert_eq!(n, 600);
    assert!(sizes.len() >= 3 && sizes.iter().all(|s| *s <= 250), "{sizes:?}");
  }

  #[test]
  fn list_dir_finds_unicode_siblings() {
    let t = tempfile::tempdir().unwrap();
    for n in ["夏 clip.mp4", "夏 clip.funscript", "夏 clip.roll.funscript", "夏 clip2.funscript", "other.funscript"] {
      fs::write(t.path().join(n), b"").unwrap();
    }
    let got: Vec<_> = list_dir(t.path(), Some("夏 clip"), Some(".funscript")).unwrap().into_iter().map(|e| e.name).collect();
    assert_eq!(got, vec!["夏 clip.funscript", "夏 clip.roll.funscript"]);
  }

  #[test]
  fn long_paths_work() {
    let t = tempfile::tempdir().unwrap();
    let mut dir = t.path().to_path_buf();
    for i in 0..6 {
      dir = dir.join(format!("{i}-{}", "長い名前".repeat(12)));
    }
    fs::create_dir_all(&dir).unwrap();
    let p = dir.join("video.funscript");
    assert!(path_str(&p).len() > 300);
    let pl = places(t.path());
    write_with_backup(&pl, &p, b"a", 10, None).unwrap();
    write_with_backup(&pl, &p, b"b", 10, None).unwrap();
    assert_eq!(read_text(&p).unwrap().text, "b");
    assert_eq!(list_dir(&dir, Some("video"), Some(".funscript")).unwrap().len(), 1);
    assert_eq!(list_backups(&pl.root, &p).unwrap().len(), 1);
  }

  #[test]
  fn read_text_strips_bom_and_rejects_binary() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("a.json");
    fs::write(&p, b"\xEF\xBB\xBF{}").unwrap();
    let r = read_text(&p).unwrap();
    assert_eq!(r.text, "{}");
    assert_eq!(r.sha256, sha256_hex(b"\xEF\xBB\xBF{}"));
    fs::write(&p, [0xff, 0xfe, 0x00]).unwrap();
    assert_eq!(read_text(&p).unwrap_err().code, "not_utf8");
    assert_eq!(read_text(&t.path().join("nope")).unwrap_err().code, "not_found");
  }

  #[test]
  fn bytes_read_back_and_pawruns_follow_the_project() {
    let t = tempfile::tempdir().unwrap();
    let p = t.path().join("a.pawruns");
    let bytes: Vec<u8> = (0..=255u8).cycle().take(70_000).collect();
    write_atomic(&p, &bytes).unwrap();
    assert_eq!(read_bytes(&p).unwrap(), bytes);
    assert_eq!(read_bytes(t.path()).unwrap_err().code, "invalid_input");
    assert_eq!(read_bytes(&t.path().join("nope")).unwrap_err().code, "not_found");
    // a runs file goes where its project goes: beside the video, read-only root or not
    let root = t.path().join("Videos");
    assert!(check_writable(&root.join("a.pawruns"), &[root.clone()]).is_ok());
    assert!(check_writable(&p, &[root]).is_ok());
  }

  #[test]
  fn percent_decode_round_trips_encode_uri_component() {
    assert_eq!(percent_decode("C%3A%5CV%C3%ADdeos%5Cclip%20(1).pawruns").as_deref(), Some(r"C:\Vídeos\clip (1).pawruns"));
    assert_eq!(percent_decode("plain").as_deref(), Some("plain"));
    assert_eq!(percent_decode("bad%zz"), None);
    assert_eq!(percent_decode("cut%4"), None);
    assert_eq!(percent_decode("%ff"), None); // not UTF-8
  }

  #[test]
  fn remove_refuses_folders_and_executables_are_flagged() {
    let t = tempfile::tempdir().unwrap();
    assert_eq!(remove_file(t.path()).unwrap_err().code, "invalid_input");
    assert!(is_executable(Path::new("x.EXE")) && is_executable(Path::new("a.lnk")));
    assert!(!is_executable(Path::new("x.mp4")) && !is_executable(Path::new("folder")));
  }
}

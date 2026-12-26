//! paw-cdot: Help > Check for updates (and Settings > Updates): tauri-plugin-updater against latest.json of the newest
//! release on the public openvalence/Pawscript (tauri.conf.json plugins.updater.endpoints), only
//! when the user runs it (or turned on "Check for updates at start"). The other network connection besides models.rs;
//! it sends nothing but the request (GitHub sees the address and the user agent).
//!
//! Signed: the plugin checks the download against the public key in tauri.conf.json (plugins.updater.pubkey) before
//! anything is written, and requireSignedVersion refuses a signature not bound to the announced version (no downgrade by
//! an edited latest.json). A build whose key is still the placeholder says "updates are not configured in this build"
//! and fetches nothing. build-nas.ps1 -Release signs and
//! publish-release.ps1 publishes (docs/BUILDING.md, "Updates").
//!
//! Four kinds of build:
//! - The installed app (MSIX, paw-mwqm2): not this updater at all; Windows installs the new package (msix.rs).
//! - The shared (portable) build: a folder with Pawscript.exe, code.zip, python\ ... (no installer). Its release entry
//!   is `windows-x86_64-portable`: a small zip of Pawscript.exe + code.zip. Applied in place: the zip is listed first
//!   (only those two names, nothing else is accepted), unpacked into `.setup\update\`, the running exe renamed to
//!   `.setup\Pawscript.old.exe` (Windows allows renaming a running exe, not overwriting it) and the new one put where it
//!   was, code.zip replaced; any failure puts the old exe back. The next start unpacks the new code.zip (portable.rs, its
//!   stamp changed) and deletes the old exe. The runtime (Python, PyTorch, ffmpeg) is not in the update: the new exe's
//!   manifest names the runtime it needs, and its first-start screen downloads that one only when it differs from the
//!   unpacked one (src/features/models).
//! - Linux (paw-vdb3): the desktop's package manager owns the files. The check is the same (its entry in latest.json is
//!   `linux-x86_64-page`, there when the release has Linux packages); the page then opens pawscript.app, nothing is fetched.
//! - An installer (NSIS) build: the plugin's own path; the installer runs when the user restarts.
//!
//! Restart: asked first by the front end, which writes every open project (writing.svelte.js closeApp); refused here while
//! a shell write is still in flight.

use crate::error::{At, Error, Result};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

/// The marker in a public key that was never set (tauri.conf.json).
pub const PLACEHOLDER: &str = "PLACEHOLDER";
/// latest.json's platform key for the shared build.
pub const PORTABLE_TARGET: &str = "windows-x86_64-portable";
/// Its key for Linux: a release with packages for it. Never downloaded from here.
pub const LINUX_TARGET: &str = "linux-x86_64-page";
/// The only names a portable update zip may hold.
pub const UPDATE_FILES: [&str; 2] = ["Pawscript.exe", "code.zip"];
/// Where the swap sets the running exe aside: the second name is for an update put in again before the restart (the page
/// was loaded anew), when the first is the exe that still runs.
const OLD_EXES: [&str; 2] = ["Pawscript.old.exe", "Pawscript.old2.exe"];

/// How this copy takes an update.
#[derive(Debug, PartialEq)]
enum Way {
  /// the installed app: Windows' PackageManager (msix.rs)
  Package,
  /// the shared build in this folder: its files are swapped
  Portable(PathBuf),
  /// an installer build: the plugin runs the installer
  Installer,
  /// Linux: whoever installed the package installs the next one
  ByHand,
}

fn way() -> Way {
  if cfg!(target_os = "linux") {
    return Way::ByHand;
  }
  way_of(crate::place::packaged(), crate::place::app_dir())
}

/// The package holds a code.zip beside the exe too, so it is asked first.
fn way_of(packaged: bool, app: PathBuf) -> Way {
  match app.join("code.zip").is_file() {
    _ if packaged => Way::Package,
    true => Way::Portable(app),
    false => Way::Installer,
  }
}

/// What a check found, and what has been fetched since.
#[derive(Default)]
pub struct Pending {
  package: Mutex<Option<crate::msix::Offer>>,
  update: Mutex<Option<tauri_plugin_updater::Update>>,
  /// an installer build's verified installer, run on restart
  installer: Mutex<Option<Vec<u8>>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
  pub configured: bool,
  pub current: String,
  pub version: Option<String>,
  pub notes: Option<String>,
  pub date: Option<String>,
  pub portable: bool,
  /// the installed app: Windows puts the update in and restarts it
  pub packaged: bool,
  /// Linux: the new package is on pawscript.app
  pub by_hand: bool,
}

/// The public key in tauri.conf.json is a real one (not the placeholder, not empty).
pub fn key_configured(pubkey: Option<&str>) -> bool {
  pubkey.is_some_and(|k| !k.trim().is_empty() && !k.contains(PLACEHOLDER))
}

fn configured(app: &AppHandle) -> bool {
  key_configured(app.config().plugins.0.get("updater").and_then(|v| v.get("pubkey")).and_then(|v| v.as_str()))
}

/// The updater's requests give up on a server that stopped answering, as every other download does (models.rs client):
/// without it a check or a download on a dead connection never ended, and Updates stayed busy until Pawscript was closed.
fn patient(b: reqwest::ClientBuilder, quiet: Duration) -> reqwest::ClientBuilder {
  b.connect_timeout(Duration::from_secs(20)).read_timeout(quiet)
}

fn plugin_error(e: tauri_plugin_updater::Error) -> Error {
  match e {
    tauri_plugin_updater::Error::Reqwest(_) => Error::new("offline", "No connection to GitHub: check the network, then try again"),
    e => Error::new("update", e.to_string()),
  }
}

#[tauri::command]
pub async fn update_check(app: AppHandle, pending: tauri::State<'_, Pending>) -> Result<Found> {
  let way = way();
  let mut found = Found { configured: configured(&app), current: app.package_info().version.to_string(), version: None, notes: None, date: None, portable: matches!(way, Way::Portable(_)), packaged: way == Way::Package, by_hand: way == Way::ByHand };
  if found.packaged {
    let (have, offer) = crate::msix::check().await?;
    found.configured = true;
    found.current = crate::msix::words(have);
    found.version = offer.as_ref().map(|o| crate::msix::words(o.version));
    *pending.package.lock().unwrap_or_else(|e| e.into_inner()) = offer;
    return Ok(found);
  }
  if !found.configured {
    return Ok(found);
  }
  let mut b = app.updater_builder().configure_client(|c| patient(c, Duration::from_secs(60)));
  if found.portable {
    b = b.target(PORTABLE_TARGET);
  }
  if found.by_hand {
    b = b.target(LINUX_TARGET);
  }
  let up = match b.build().map_err(plugin_error)?.check().await {
    Err(tauri_plugin_updater::Error::TargetNotFound(_)) if found.by_hand => None, // a release for Windows alone
    r => r.map_err(plugin_error)?,
  };
  if let Some(u) = &up {
    found.version = Some(u.version.clone());
    found.notes = u.body.clone();
    found.date = u.date.map(|d| d.to_string());
  }
  *pending.update.lock().unwrap_or_else(|e| e.into_inner()) = up;
  Ok(found)
}

#[derive(Debug, Clone, Serialize)]
pub struct Got {
  pub done: u64,
  pub total: Option<u64>,
}

/// Downloads the update found by the last check (the plugin verifies its signature), and for the shared build applies it
/// in place. Afterwards a restart runs the new version.
#[tauri::command]
pub async fn update_download(pending: tauri::State<'_, Pending>, on_event: Channel<Got>) -> Result<()> {
  if cfg!(debug_assertions) {
    return Err(Error::new("refused", "A development build is not updated: build it again from the source"));
  }
  let way = way();
  if way == Way::ByHand {
    return Err(Error::new("refused", "The new version is on pawscript.app: install its package over this one"));
  }
  if way == Way::Package {
    let offer = pending.package.lock().unwrap_or_else(|e| e.into_inner()).clone().ok_or_else(|| Error::invalid("Check for updates first"))?;
    return crate::msix::stage(offer, move |percent| {
      let _ = on_event.send(Got { done: percent.into(), total: Some(100) });
    })
    .await;
  }
  let up = pending.update.lock().unwrap_or_else(|e| e.into_inner()).clone().ok_or_else(|| Error::invalid("Check for updates first"))?;
  let mut done = 0u64;
  let bytes = up
    .download(
      |n, total| {
        done += n as u64;
        let _ = on_event.send(Got { done, total });
      },
      || {},
    )
    .await
    .map_err(plugin_error)?;
  match way {
    Way::Portable(dir) => {
      let exe = std::env::current_exe().map_err(|e| Error::new("internal", e.to_string()))?;
      crate::error::blocking(move || apply_portable(&dir, &exe, &bytes)).await
    }
    _ => {
      *pending.installer.lock().unwrap_or_else(|e| e.into_inner()) = Some(bytes);
      Ok(())
    }
  }
}

/// The verified update zip, applied to the shared build's folder (see the top of this file). Any failure leaves the
/// folder as it was.
pub fn apply_portable(dir: &Path, exe: &Path, zip: &[u8]) -> Result<()> {
  let setup = dir.join(".setup");
  let stage = setup.join("update");
  crate::portable::remove(&stage, std::time::Duration::from_secs(10)).map_err(|m| Error::new("io", m))?;
  fs::create_dir_all(&stage).at(&stage)?;
  let file = stage.join("update.zip");
  fs::write(&file, zip).at(&file)?;
  let tar = |args: [&str; 2]| -> Result<String> {
    let out = crate::portable::tar(&stage).args(args).output().map_err(|e| Error::new("io", format!("tar.exe: {e}")))?;
    if !out.status.success() {
      return Err(Error::new("update", format!("the update could not be read: {}", String::from_utf8_lossy(&out.stderr).trim())));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
  };
  let listing = tar(["-tf", "update.zip"])?;
  let names: Vec<&str> = listing.lines().map(str::trim).filter(|l| !l.is_empty()).collect();
  if let Some(bad) = names.iter().find(|n| !UPDATE_FILES.contains(n)) {
    return Err(Error::new("update", format!("the update holds {bad:?}, which an update may not: nothing was changed")));
  }
  if !names.contains(&"Pawscript.exe") {
    return Err(Error::new("update", "the update holds no Pawscript.exe: nothing was changed"));
  }
  tar(["-xf", "update.zip"])?;

  // the swap: the running exe aside, the new one in its place; back again on any failure
  let free = |p: &PathBuf| fs::remove_file(p).map_or_else(|e| e.kind() == std::io::ErrorKind::NotFound, |_| true);
  let [first, second] = OLD_EXES.map(|n| setup.join(n));
  let old = if free(&first) { first } else { let _ = free(&second); second };
  fs::rename(exe, &old).at(exe)?;
  if let Err(e) = fs::rename(stage.join("Pawscript.exe"), exe) {
    let _ = fs::rename(&old, exe);
    return Err(Error::io(e, exe));
  }
  if stage.join("code.zip").is_file() {
    if let Err(e) = fs::rename(stage.join("code.zip"), dir.join("code.zip")) {
      let _ = fs::rename(exe, stage.join("Pawscript.exe"));
      let _ = fs::rename(&old, exe);
      return Err(Error::io(e, &dir.join("code.zip")));
    }
  }
  let _ = crate::portable::remove(&stage, std::time::Duration::from_secs(10));
  Ok(())
}

/// At start: the exe an earlier update set aside (it ran then; nothing runs it now).
pub fn clean_after_update() {
  if let Way::Portable(dir) = way() {
    for n in OLD_EXES {
      let _ = fs::remove_file(dir.join(".setup").join(n));
    }
  }
}

/// Restarts into the new version (an installer build: runs the verified installer, which closes the app; the installed app:
/// Windows closes and restarts it). The front end has asked and written every project; a shell write still in flight refuses.
#[tauri::command]
pub async fn update_restart(app: AppHandle, pending: tauri::State<'_, Pending>, guard: tauri::State<'_, crate::app::CloseGuard>) -> Result<()> {
  if guard.4.load(std::sync::atomic::Ordering::SeqCst) > 0 {
    return Err(Error::new("busy", "A project is still being written: try again in a moment"));
  }
  let _open = guard.disarm(); // until the app is gone, or this returns: then a close writes the projects again
  let package = pending.package.lock().unwrap_or_else(|e| e.into_inner()).clone();
  if let Some(offer) = package {
    app.state::<crate::sidecar::Running>().shutdown();
    crate::msix::switch(offer).await?;
  }
  let installer = pending.installer.lock().unwrap_or_else(|e| e.into_inner()).take();
  if let Some(bytes) = installer {
    let up = pending.update.lock().unwrap_or_else(|e| e.into_inner()).clone().ok_or_else(|| Error::invalid("Check for updates first"))?;
    app.state::<crate::sidecar::Running>().shutdown();
    up.install(bytes).map_err(plugin_error)?;
  }
  app.state::<crate::sidecar::Running>().shutdown();
  // on the main thread, where a restart is immediate (elsewhere it asks the event loop, which a window may hold)
  let a = app.clone();
  app.run_on_main_thread(move || a.restart()).map_err(|e| Error::new("internal", e.to_string()))?;
  std::future::pending().await
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn each_kind_of_copy_updates_its_own_way() {
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().to_path_buf();
    assert_eq!(way_of(false, dir.clone()), Way::Installer);
    fs::write(dir.join("code.zip"), b"x").unwrap();
    assert_eq!(way_of(false, dir.clone()), Way::Portable(dir.clone()));
    assert_eq!(way_of(true, dir), Way::Package); // the package ships code.zip too: never the portable updater
  }

  #[test]
  fn the_placeholder_key_is_not_a_key() {
    assert!(!key_configured(None));
    assert!(!key_configured(Some("  ")));
    assert!(!key_configured(Some("PAWSCRIPT-UPDATER-PUBKEY-PLACEHOLDER: run `npm run tauri signer generate` (docs/BUILDING.md)")));
    assert!(key_configured(Some("dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6")));
  }

  /// A zip made the way build-nas.ps1 makes the update (tar.exe --format zip) from `files` (name, bytes).
  #[cfg(windows)]
  fn zip_of(dir: &Path, files: &[(&str, &[u8])]) -> Vec<u8> {
    let src = dir.join("zip-src");
    fs::create_dir_all(&src).unwrap();
    for (n, b) in files {
      fs::write(src.join(n), b).unwrap();
    }
    let out = dir.join("u.zip");
    let names: Vec<&str> = files.iter().map(|(n, _)| *n).collect();
    let ok = crate::portable::tar(&src).arg("--format").arg("zip").arg("-cf").arg("../u.zip").args(&names).status().unwrap().success();
    assert!(ok, "tar could not make the zip");
    fs::remove_dir_all(&src).unwrap();
    fs::read(out).unwrap()
  }

  fn folder() -> (tempfile::TempDir, PathBuf, PathBuf) {
    let t = tempfile::tempdir().unwrap();
    let dir = t.path().join("Юзер 山田 🐾 é's").join("Pawscript"); // no code page holds this name (a Windows user's folder)
    fs::create_dir_all(dir.join(".setup")).unwrap();
    let exe = dir.join("Pawscript.exe");
    fs::write(&exe, b"old exe").unwrap();
    fs::write(dir.join("code.zip"), b"old code").unwrap();
    (t, dir, exe)
  }

  #[cfg(windows)] // the portable build is Windows only, and so is its tar that writes zips
  #[test]
  fn a_portable_update_swaps_the_exe_and_code_zip() {
    let (t, dir, exe) = folder();
    let zip = zip_of(t.path(), &[("Pawscript.exe", b"new exe"), ("code.zip", b"new code")]);
    apply_portable(&dir, &exe, &zip).unwrap();
    assert_eq!(fs::read(&exe).unwrap(), b"new exe");
    assert_eq!(fs::read(dir.join("code.zip")).unwrap(), b"new code");
    assert_eq!(fs::read(dir.join(".setup").join(OLD_EXES[0])).unwrap(), b"old exe");
    assert!(!dir.join(".setup").join("update").exists());
  }

  /// The page was loaded anew after the update went in: the check offers it again, while the exe set aside still runs.
  #[cfg(windows)]
  #[test]
  fn an_update_put_in_twice_before_the_restart_goes_in() {
    let (t, dir, exe) = folder();
    fs::copy(Path::new(&std::env::var("SystemRoot").unwrap()).join(r"System32\ping.exe"), &exe).unwrap();
    let mut running = std::process::Command::new(&exe).args(["-n", "60", "127.0.0.1"]).stdout(std::process::Stdio::null()).spawn().unwrap();
    let zip = zip_of(t.path(), &[("Pawscript.exe", b"new exe"), ("code.zip", b"new code")]);
    let got = [apply_portable(&dir, &exe, &zip), apply_portable(&dir, &exe, &zip)];
    let _ = running.kill();
    let _ = running.wait();
    assert!(got.iter().all(|r| r.is_ok()), "{got:?}");
    assert_eq!((fs::read(&exe).unwrap(), fs::read(dir.join("code.zip")).unwrap()), (b"new exe".to_vec(), b"new code".to_vec()));
  }

  /// A server that takes the request and then says nothing, or stops halfway through the file.
  #[test]
  fn a_silent_server_ends_the_request() {
    use std::io::{Read, Write};
    crate::models::client().unwrap(); // installs the TLS provider
    for said in ["", "HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\nhalf"] {
      let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
      let url = format!("http://{}/latest.json", server.local_addr().unwrap());
      std::thread::spawn(move || {
        let (mut s, _) = server.accept().unwrap();
        let _ = s.read(&mut [0; 1024]);
        let _ = s.write_all(said.as_bytes());
        std::thread::sleep(Duration::from_secs(20));
      });
      let client = patient(reqwest::Client::builder(), Duration::from_millis(300)).build().unwrap();
      let t = std::time::Instant::now();
      let got = tauri::async_runtime::block_on(async { client.get(url).send().await?.bytes().await });
      assert!(got.is_err() && t.elapsed() < Duration::from_secs(10), "{said:?}: {got:?} after {:?}", t.elapsed());
    }
  }

  #[cfg(windows)] // the portable build is Windows only, and so is its tar that writes zips
  #[test]
  fn an_update_with_other_files_changes_nothing() {
    let (t, dir, exe) = folder();
    let evil = zip_of(t.path(), &[("Pawscript.exe", b"new exe"), ("python.dll", b"x")]);
    assert_eq!(apply_portable(&dir, &exe, &evil).unwrap_err().code, "update");
    let no_exe = zip_of(t.path(), &[("code.zip", b"no exe")]);
    assert_eq!(apply_portable(&dir, &exe, &no_exe).unwrap_err().code, "update");
    assert_eq!(fs::read(&exe).unwrap(), b"old exe");
    assert_eq!(fs::read(dir.join("code.zip")).unwrap(), b"old code");
  }
}

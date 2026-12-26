//! paw-mwqm2: where this copy of Pawscript keeps what it unpacks and downloads (the runtime, ffmpeg, the tracker code, the
//! models). The one place that asks where the exe is.
//!
//! - Packaged (the MSIX: the process has a package identity): the package's own cache,
//!   `%LOCALAPPDATA%\Packages\<family>\LocalCache`. The package folder is read-only; Windows deletes the cache on uninstall.
//! - Portable (code.zip or trackers\ beside the exe): the exe's folder.
//! - Installed on Linux (an AppImage, a .deb: code.tar.gz in the package's own folder, read-only): the user's data folder,
//!   `~/.local/share/app.pawscript/program`. Taking the package away leaves it, as it leaves the settings.
//! - Neither (a dev build): the zips' place is still the exe's folder (there are none), the trackers run from the checkout.
//!
//! Settings, autosaves, the media cache and the library are not here (commands.rs places): they are the same folders for
//! every kind, and stay after an uninstall (tools/msix/AppxManifest.xml turns write virtualization off).

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// The package family name ("OpenValence.Pawscript_<hash>") when this process runs from an installed package.
fn family() -> Option<&'static str> {
  static F: OnceLock<Option<String>> = OnceLock::new();
  F.get_or_init(read_family).as_deref()
}

#[cfg(windows)]
fn read_family() -> Option<String> {
  use windows_sys::Win32::Storage::Packaging::Appx::GetCurrentPackageFamilyName;
  let mut buf = [0u16; 256]; // PACKAGE_FAMILY_NAME_MAX_LENGTH is 64
  let mut n = buf.len() as u32;
  // SAFETY: `n` is the buffer's length in; out, the length written with its NUL. No identity: APPMODEL_ERROR_NO_PACKAGE.
  let err = unsafe { GetCurrentPackageFamilyName(&mut n, buf.as_mut_ptr()) };
  (err == 0 && n > 1).then(|| String::from_utf16_lossy(&buf[..n as usize - 1]))
}

#[cfg(not(windows))]
fn read_family() -> Option<String> {
  app_dir().join(crate::portable::archive("code")).is_file().then(|| "app.pawscript".into())
}

/// For every Command this app makes. Under an AppImage the launcher has pointed this process, through its environment, at the image's own
/// libraries, plugins and Python home. That is right for WebKit's helper programs and wrong for any other: the system's ffprobe loaded
/// the image's libraries and could not start. Out of a variable goes what lies in the image; a variable with nothing left goes too.
pub fn outside(c: &mut std::process::Command) -> &mut std::process::Command {
  #[cfg(target_os = "linux")]
  if let Some(image) = std::env::var("APPDIR").ok().filter(|v| !v.is_empty()) {
    for (k, v) in std::env::vars_os() {
      match without(&v.to_string_lossy(), &image) {
        Some(s) if s.is_empty() => c.env_remove(k),
        Some(s) => c.env(k, s),
        None => continue,
      };
    }
  }
  c
}

/// A ':' list without the entries under `image`; None: it has none.
#[cfg(any(target_os = "linux", test))]
fn without(list: &str, image: &str) -> Option<String> {
  list.contains(image).then(|| list.split(':').filter(|p| !p.starts_with(image) && !p.is_empty()).collect::<Vec<_>>().join(":"))
}

/// Opens a file, a folder or an address with what the desktop uses for it.
pub fn open_with_desktop(what: &str) -> Result<(), String> {
  #[cfg(target_os = "linux")]
  return outside(std::process::Command::new("xdg-open").arg(what)).spawn().map(|_| ()).map_err(|e| format!("xdg-open: {e}"));
  #[cfg(not(target_os = "linux"))]
  tauri_plugin_opener::open_path(what, None::<&str>).map_err(|e| e.to_string())
}

pub fn packaged() -> bool {
  family().is_some()
}

/// The exe's folder: what shipped with the app (read-only when packaged). Off Windows the exe is in bin/, the rest in ../lib/Pawscript.
pub fn app_dir() -> PathBuf {
  let exe = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)).unwrap_or_default();
  let lib = exe.join("../lib/Pawscript");
  if cfg!(not(windows)) && lib.is_dir() {
    return lib;
  }
  exe
}

/// The folder the app was called from, for a file named beside it. An AppImage's launcher starts the app in the image instead, and it has to
/// stay there (the bundled WebKit finds its helper programs from it): the caller's folder is in OWD, or still in PWD.
pub fn started_in() -> PathBuf {
  let called = std::env::var_os("APPDIR").and_then(|_| std::env::var_os("OWD").or_else(|| std::env::var_os("PWD"))).map(PathBuf::from);
  called.filter(|p| p.is_absolute()).or_else(|| std::env::current_dir().ok()).unwrap_or_default()
}

/// Where the zips are unpacked and the runtime is downloaded to: writable, and this copy's own.
pub fn dir() -> PathBuf {
  #[cfg(not(windows))]
  if let Some(f) = family() {
    let home = || std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share"));
    let data = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).filter(|p| p.is_absolute()).or_else(home);
    return data.unwrap_or_default().join(f).join("program");
  }
  data_dir(app_dir(), family(), std::env::var_os("LOCALAPPDATA").map(PathBuf::from))
}

fn data_dir(app: PathBuf, family: Option<&str>, local: Option<PathBuf>) -> PathBuf {
  match (family, local) {
    (Some(f), Some(l)) => l.join("Packages").join(f).join("LocalCache"),
    _ => app,
  }
}

/// The folder that holds `trackers\` (the sidecar's working folder, the models' default place): dir(), or in a debug build
/// without trackers there the checkout (compile-time path). A release exe carries no build-machine path (paw-59g1).
pub fn root() -> PathBuf {
  root_of(dir(), if cfg!(debug_assertions) { checkout() } else { None })
}

fn root_of(dir: PathBuf, checkout: Option<PathBuf>) -> PathBuf {
  if dir.join("trackers").is_dir() {
    return dir;
  }
  checkout.unwrap_or(dir)
}

#[cfg(debug_assertions)]
fn checkout() -> Option<PathBuf> {
  Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(".."))
}

#[cfg(not(debug_assertions))]
fn checkout() -> Option<PathBuf> {
  None
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn what_an_appimage_adds_to_the_environment_comes_out_again() {
    let i = "/tmp/.mount_PawsXy";
    assert_eq!(without("/tmp/.mount_PawsXy/usr/", i).as_deref(), Some(""));
    assert_eq!(without("/tmp/.mount_PawsXy/usr/lib/:/opt/x/lib:", i).as_deref(), Some("/opt/x/lib"));
    assert_eq!(without("/usr/bin:/bin", i), None);
  }

  #[test]
  fn each_kind_of_copy_has_its_own_place() {
    let t = tempfile::tempdir().unwrap();
    let (app, local, repo) = (t.path().join("app"), t.path().join("Local"), t.path().join("repo"));
    std::fs::create_dir_all(&app).unwrap();
    let place = |family, checkout| {
      let d = data_dir(app.clone(), family, Some(local.clone()));
      (d.clone(), root_of(d, checkout))
    };
    // packaged: the package's cache, before anything is unpacked there too; never the read-only package folder
    let cache = local.join("Packages").join("OpenValence.Pawscript_abc").join("LocalCache");
    assert_eq!(place(Some("OpenValence.Pawscript_abc"), None), (cache.clone(), cache));
    // dev: nothing beside the exe, so the checkout's trackers
    assert_eq!(place(None, Some(repo.clone())), (app.clone(), repo.clone()));
    // portable: beside the exe, on its first start (a release exe knows no checkout) and once code.zip is unpacked
    assert_eq!(place(None, None), (app.clone(), app.clone()));
    std::fs::create_dir_all(app.join("trackers")).unwrap();
    assert_eq!(place(None, Some(repo)), (app.clone(), app.clone()));
  }

  #[test]
  fn a_test_run_is_not_packaged() {
    assert!(!packaged());
  }
}

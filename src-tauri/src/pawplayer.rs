//! paw-fjpp3: Open in PawPlayer. The front end hands over the script as the bean a publish would write; it goes into a
//! preview folder of our own (never beside the video, never in the library) and PawPlayer is started with the video and
//! that bean. The next click writes the same file again, and PawPlayer (one instance) comes to the front with it.
//!
//! Finding PawPlayer is `find`; each platform's own part is its `os` module. Windows: the installed package, then the exe the
//! person chose (setting pawplayer.path), then App Paths, then PATH. macOS and Linux: untested.

use crate::error::{At, Error, Result};
use crate::files;
use crate::msix::Version;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};

/// The first PawPlayer that knows `--preview --at=<ms> <video> <bean>`. An older one takes every argument for a file and
/// reports the options as missing files, so it gets the two paths alone.
const PREVIEW_SINCE: Version = [0, 2, 0, 0];

/// A preview left in the folder this long is removed.
const STALE: Duration = Duration::from_secs(86_400);

#[derive(Debug, Clone, PartialEq)]
enum Place {
  /// the installed MSIX, started by its app id
  Package,
  Exe(PathBuf),
}

#[derive(Debug, Clone, PartialEq)]
struct Found {
  place: Place,
  version: Option<Version>,
}

/// Where PawPlayer is, the first of: the installed package, the exe the person chose, what the system knows.
fn find(package: Option<Version>, chosen: Option<&Path>, system: impl FnOnce() -> Option<PathBuf>, version_of: impl Fn(&Path) -> Option<Version>) -> Option<Found> {
  if package.is_some() {
    return Some(Found { place: Place::Package, version: package });
  }
  let exe = chosen.and_then(chosen_exe).or_else(system)?;
  Some(Found { version: version_of(&exe), place: Place::Exe(exe) })
}

/// The program at a chosen path, when it is one named pawplayer: the front end can't start just any program through this.
fn chosen_exe(p: &Path) -> Option<PathBuf> {
  let named = p.file_stem()?.to_string_lossy().to_lowercase().starts_with("pawplayer");
  let exe = if cfg!(target_os = "macos") && p.extension().is_some_and(|e| e == "app") { p.join("Contents/MacOS/pawplayer") } else { p.to_path_buf() };
  let runs = !cfg!(windows) || exe.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"));
  (named && runs && exe.is_absolute() && exe.is_file()).then_some(exe)
}

/// The first `name` in the folders of a PATH value.
fn on_path(path: Option<OsString>, name: &str) -> Option<PathBuf> {
  std::env::split_paths(&path?).filter(|d| d.is_absolute()).map(|d| d.join(name)).find(|p| p.is_file())
}

fn args(version: Option<Version>, at_ms: u64, video: &Path, bean: &Path) -> Vec<OsString> {
  let mut out: Vec<OsString> = vec![];
  if version.is_some_and(|v| v >= PREVIEW_SINCE) {
    out.extend(["--preview".into(), format!("--at={at_ms}").into()]);
  }
  out.extend([video.into(), bean.into()]);
  out
}

/// Writes the bean and starts PawPlayer with it. Nothing is written when PawPlayer or the video is not there. -> the bean
fn open(folder: &Path, found: Option<Found>, video: &Path, bean: &str, at_ms: u64, start: impl FnOnce(&Place, &[OsString]) -> Result<()>) -> Result<PathBuf> {
  let found = found.ok_or_else(|| Error::new("not_installed", "PawPlayer was not found on this PC"))?;
  let stem = video.file_stem().filter(|_| video.is_absolute() && video.is_file()).ok_or_else(|| Error::new("not_found", format!("{}: does not exist", video.display())))?;
  let mut name = stem.to_os_string();
  name.push(".bean");
  let file = folder.join(name);
  files::make_dir(folder)?;
  os::hide(folder);
  tidy(folder, Some(&file), STALE);
  files::write_atomic(&file, bean.as_bytes())?;
  start(&found.place, &args(found.version, at_ms, video, &file))?;
  Ok(file)
}

/// Removes our beans older than `age`, all but `keep`, and the folder once nothing is in it.
fn tidy(folder: &Path, keep: Option<&Path>, age: Duration) {
  for e in std::fs::read_dir(folder).into_iter().flatten().flatten() {
    let p = e.path();
    let old = e.metadata().ok().filter(|m| m.is_file()).and_then(|m| m.modified().ok()?.elapsed().ok()).is_some_and(|a| a >= age);
    if old && Some(p.as_path()) != keep && p.extension().is_some_and(|x| x == "bean") {
      let _ = std::fs::remove_file(p);
    }
  }
  if keep.is_none() {
    let _ = std::fs::remove_dir(folder); // refused while a file is in it
  }
}

/// PAWSCRIPT_PREVIEW_DIR (test windows), else on Windows a hidden folder in the user profile: PawPlayer's page may not read
/// a file under AppData (WebView2 refuses it, in both our cache folder and %TEMP%). Elsewhere the app's cache folder.
fn folder(app: &AppHandle) -> Result<PathBuf> {
  if let Some(d) = std::env::var_os("PAWSCRIPT_PREVIEW_DIR").filter(|d| !d.is_empty()) {
    return Ok(d.into());
  }
  let p = if cfg!(windows) { app.path().home_dir().map(|h| h.join("Pawscript Preview")) } else { app.path().app_cache_dir().map(|c| c.join("preview")) };
  p.map_err(|e| Error::new("internal", format!("no folder for the preview: {e}")))
}

/// At start: the previews of the days before.
pub fn clean_at_start(app: &AppHandle) {
  if let Ok(d) = folder(app) {
    std::thread::spawn(move || tidy(&d, None, STALE));
  }
}

/// API.md pawplayer_open.
#[tauri::command]
pub async fn pawplayer_open(app: AppHandle, video: PathBuf, bean: String, at_ms: u64, exe: Option<PathBuf>) -> Result<String> {
  let folder = folder(&app)?;
  crate::error::blocking(move || {
    let found = find(os::package(), exe.as_deref(), os::system, os::version_of);
    open(&folder, found, &video, &bean, at_ms, start).map(|p| files::path_str(&p))
  })
  .await
}

fn start(place: &Place, args: &[OsString]) -> Result<()> {
  os::let_it_come_to_the_front();
  match place {
    Place::Package => os::start_package(args),
    Place::Exe(exe) => {
      use std::process::{Command, Stdio};
      let mut child = crate::place::outside(&mut Command::new(exe)).args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().at(exe)?;
      std::thread::spawn(move || child.wait()); // no zombie on macOS and Linux
      Ok(())
    }
  }
}

#[cfg(windows)]
mod os {
  use super::*;
  use std::os::windows::ffi::{OsStrExt, OsStringExt};
  use windows::core::HSTRING;
  use windows::Management::Deployment::PackageManager;
  use windows::Win32::System::Com::{CoAllowSetForegroundWindow, CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_LOCAL_SERVER, COINIT_MULTITHREADED};
  use windows::Win32::UI::Shell::{ApplicationActivationManager, IApplicationActivationManager, AO_NONE};
  use windows_sys::Win32::Storage::FileSystem::{GetFileAttributesW, GetFileVersionInfoSizeW, GetFileVersionInfoW, SetFileAttributesW, VerQueryValueW, FILE_ATTRIBUTE_HIDDEN, INVALID_FILE_ATTRIBUTES, VS_FIXEDFILEINFO};
  use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ};
  use windows_sys::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};

  // PawPlayer's package families: its name and a hash of its publisher (src-tauri/msix/AppxManifest.xml). Signed with
  // OpenValence's certificate first, then the packages before that (a test certificate): both may be installed.
  const FAMILIES: [&str; 2] = ["OpenValence.PawPlayer_c3sm5x5837m9g", "OpenValence.PawPlayer_tdbgarf26mbq2"];

  fn wide(s: impl AsRef<std::ffi::OsStr>) -> Vec<u16> {
    s.as_ref().encode_wide().chain([0]).collect()
  }

  /// The package installed for this user: its family and version.
  fn installed() -> Option<(&'static str, Version)> {
    let m = PackageManager::new().ok()?;
    FAMILIES.into_iter().find_map(|f| {
      let all = m.FindPackagesByUserSecurityIdPackageFamilyName(&HSTRING::new(), &HSTRING::from(f)).ok()?;
      all.into_iter().filter_map(|p| p.Id().and_then(|i| i.Version()).ok()).map(|v| [v.Major, v.Minor, v.Build, v.Revision]).max().map(|v| (f, v))
    })
  }

  /// The version of the package installed for this user.
  pub fn package() -> Option<Version> {
    installed().map(|(_, v)| v)
  }

  pub fn system() -> Option<PathBuf> {
    app_paths().or_else(|| on_path(std::env::var_os("PATH"), "pawplayer.exe"))
  }

  fn app_paths() -> Option<PathBuf> {
    let key = wide(r"Software\Microsoft\Windows\CurrentVersion\App Paths\pawplayer.exe");
    [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE].into_iter().find_map(|root| {
      let mut buf = [0u16; 1024];
      let mut bytes = std::mem::size_of_val(&buf) as u32;
      // SAFETY: `bytes` is the buffer's size in; the API ends the text with a NUL
      let err = unsafe { RegGetValueW(root, key.as_ptr(), std::ptr::null(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut bytes) };
      let len = buf.iter().position(|&c| c == 0)?;
      let p = PathBuf::from(OsString::from_wide(&buf[..len]).to_string_lossy().trim_matches('"'));
      (err == 0 && p.is_absolute() && p.is_file()).then_some(p)
    })
  }

  /// The file version in an exe's resources.
  pub fn version_of(exe: &Path) -> Option<Version> {
    let (name, root) = (wide(exe), wide("\\"));
    // SAFETY: the buffer is as large as the size asked for; `info` points into it and is read before it goes
    unsafe {
      let size = GetFileVersionInfoSizeW(name.as_ptr(), std::ptr::null_mut());
      let mut buf = vec![0u8; size as usize];
      let (mut info, mut n) = (std::ptr::null_mut(), 0u32);
      if size == 0 || GetFileVersionInfoW(name.as_ptr(), 0, size, buf.as_mut_ptr().cast()) == 0 || VerQueryValueW(buf.as_ptr().cast(), root.as_ptr(), &mut info, &mut n) == 0 {
        return None;
      }
      if (n as usize) < std::mem::size_of::<VS_FIXEDFILEINFO>() {
        return None;
      }
      let i = std::ptr::read_unaligned(info.cast::<VS_FIXEDFILEINFO>());
      Some([(i.dwFileVersionMS >> 16) as u16, i.dwFileVersionMS as u16, (i.dwFileVersionLS >> 16) as u16, i.dwFileVersionLS as u16])
    }
  }

  /// The profile shows no new folder.
  pub fn hide(folder: &Path) {
    let w = wide(folder);
    // SAFETY: a NUL-ended path
    unsafe {
      let a = GetFileAttributesW(w.as_ptr());
      if a != INVALID_FILE_ATTRIBUTES && a & FILE_ATTRIBUTE_HIDDEN == 0 {
        SetFileAttributesW(w.as_ptr(), a | FILE_ATTRIBUTE_HIDDEN);
      }
    }
  }

  /// Windows lets only the program in front hand the front over; the PawPlayer that runs is not the process started here.
  pub fn let_it_come_to_the_front() {
    // SAFETY: no pointers
    unsafe { AllowSetForegroundWindow(ASFW_ANY) };
  }

  /// A package is started with one string, so the arguments are quoted here by the rules CommandLineToArgvW and Rust's own
  /// std::env::args read them back with (test: every_argument_survives_the_command_line).
  pub fn command_line(args: &[OsString]) -> Vec<u16> {
    const QUOTE: u16 = b'"' as u16;
    const SLASH: u16 = b'\\' as u16;
    let mut out = vec![];
    for a in args {
      if !out.is_empty() {
        out.push(b' ' as u16);
      }
      out.push(QUOTE);
      let mut slashes = 0;
      for c in a.encode_wide() {
        if c == QUOTE {
          out.extend(std::iter::repeat_n(SLASH, slashes + 1)); // the slashes before a quote doubled, and the quote's own
        }
        slashes = if c == SLASH { slashes + 1 } else { 0 };
        out.push(c);
      }
      out.extend(std::iter::repeat_n(SLASH, slashes));
      out.push(QUOTE);
    }
    out
  }

  pub fn start_package(args: &[OsString]) -> Result<()> {
    let family = installed().map_or(FAMILIES[0], |(f, _)| f);
    activate(&format!("{family}!App"), args).map_err(|e| Error::new("start_failed", format!("Windows could not start PawPlayer: {} ({:#010x})", e.message(), e.code().0)))
  }

  pub(super) fn activate(app_id: &str, args: &[OsString]) -> windows::core::Result<()> {
    // SAFETY: COM is let go only if this call took it, after the last use of `m`
    unsafe {
      let com = CoInitializeEx(None, COINIT_MULTITHREADED);
      let done = CoCreateInstance::<_, IApplicationActivationManager>(&ApplicationActivationManager, None, CLSCTX_LOCAL_SERVER).and_then(|m| {
        let _ = CoAllowSetForegroundWindow(&m, None);
        m.ActivateApplication(&HSTRING::from(app_id), &HSTRING::from_wide(&command_line(args)), AO_NONE)
      });
      if com.is_ok() {
        CoUninitialize();
      }
      done.map(|_| ())
    }
  }
}

// untested: no PawPlayer was ever run on macOS or Linux
#[cfg(not(windows))]
mod os {
  use super::*;

  pub fn package() -> Option<Version> {
    None
  }
  pub fn start_package(_: &[OsString]) -> Result<()> {
    Err(Error::new("start_failed", "packages are Windows only"))
  }
  pub fn version_of(_: &Path) -> Option<Version> {
    None // ponytail: no version read here, so the options are never sent; ask `pawplayer --version` once it answers
  }
  pub fn hide(_: &Path) {}
  pub fn let_it_come_to_the_front() {}

  pub fn system() -> Option<PathBuf> {
    on_path(std::env::var_os("PATH"), "pawplayer").or_else(installed)
  }

  #[cfg(target_os = "macos")]
  fn installed() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(|h| Path::new(&h).join("Applications"));
    [Some(PathBuf::from("/Applications")), home].into_iter().flatten().find_map(|d| chosen_exe(&d.join("PawPlayer.app")))
  }

  /// The program a pawplayer*.desktop entry starts.
  #[cfg(not(target_os = "macos"))]
  fn installed() -> Option<PathBuf> {
    let home = std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).or_else(|| Some(Path::new(&std::env::var_os("HOME")?).join(".local/share")));
    let shared = std::env::var_os("XDG_DATA_DIRS").unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    home.into_iter().chain(std::env::split_paths(&shared)).find_map(|d| {
      let all = std::fs::read_dir(d.join("applications")).ok()?.flatten().map(|e| e.path());
      let ours = |p: &PathBuf| p.extension().is_some_and(|e| e == "desktop") && p.file_stem().is_some_and(|s| s.to_string_lossy().to_lowercase().contains("pawplayer"));
      all.filter(ours).find_map(|p| chosen_exe(&desktop_exec(&std::fs::read_to_string(p).ok()?)?))
    })
  }
}

/// The program of a .desktop entry's Exec line.
#[cfg(any(test, not(any(windows, target_os = "macos"))))]
fn desktop_exec(entry: &str) -> Option<PathBuf> {
  let line = entry.lines().find_map(|l| l.strip_prefix("Exec="))?.trim();
  // ponytail: a quoted program or the first word; no escapes, and a wrapper (flatpak run ...) is not followed
  let exe = match line.strip_prefix('"') {
    Some(rest) => rest.split('"').next()?,
    None => line.split_whitespace().next()?,
  };
  Some(exe.into())
}

#[cfg(test)]
mod tests {
  use super::*;

  const V: Version = [0, 2, 0, 0];

  fn exe_in(d: &Path) -> PathBuf {
    let p = d.join(if cfg!(windows) { "pawplayer.exe" } else { "pawplayer" });
    std::fs::write(&p, "stub").unwrap();
    p
  }

  #[test]
  fn the_package_first_then_the_chosen_exe_then_the_system() {
    let t = tempfile::tempdir().unwrap();
    let (exe, none) = (exe_in(t.path()), |_: &Path| None);
    let package = find(Some(V), Some(&exe), || panic!("not asked"), none);
    assert_eq!(package, Some(Found { place: Place::Package, version: Some(V) }));
    let chosen = find(None, Some(&exe), || panic!("not asked"), |_| Some(V));
    assert_eq!(chosen, Some(Found { place: Place::Exe(exe.clone()), version: Some(V) }));
    // a chosen exe that is gone, or is another program: what the system knows
    let other = t.path().join("notepad.exe");
    std::fs::write(&other, "x").unwrap();
    for bad in [t.path().join("gone").join("pawplayer.exe"), other, PathBuf::from("pawplayer.exe"), t.path().to_path_buf()] {
      assert_eq!(find(None, Some(&bad), || None, none), None, "{}", bad.display());
      assert_eq!(find(None, Some(&bad), || Some(exe.clone()), none).unwrap().place, Place::Exe(exe.clone()));
    }
    assert_eq!(on_path(Some(std::env::join_paths([t.path().join("no"), t.path().into()]).unwrap()), exe.file_name().unwrap().to_str().unwrap()), Some(exe));
    assert_eq!(on_path(None, "pawplayer"), None);
  }

  #[test]
  fn the_options_go_only_to_a_version_that_knows_them() {
    let (v, b) = (Path::new("v.mp4"), Path::new("v.bean"));
    let plain: Vec<OsString> = vec!["v.mp4".into(), "v.bean".into()];
    assert_eq!(args(Some([0, 1, 10, 0]), 1500, v, b), plain);
    assert_eq!(args(None, 1500, v, b), plain);
    let full: Vec<OsString> = ["--preview", "--at=1500", "v.mp4", "v.bean"].map(Into::into).into();
    assert_eq!(args(Some(V), 1500, v, b), full);
    assert_eq!(args(Some([0, 2, 214, 0]), 1500, v, b), full);
  }

  #[test]
  fn the_bean_goes_into_our_folder_and_the_same_file_is_written_again() {
    let t = tempfile::tempdir().unwrap();
    let (clips, folder) = (t.path().join("clips"), t.path().join("preview"));
    std::fs::create_dir_all(&clips).unwrap();
    let video = clips.join("Tom's \u{2665} \u{1f43e} 100% & more.mp4");
    std::fs::write(&video, "v").unwrap();
    let found = || Some(Found { place: Place::Package, version: None });
    let mut seen = vec![];
    for text in ["one", "two"] {
      let file = open(&folder, found(), &video, text, 0, |p, a| {
        seen.push((p.clone(), a.to_vec()));
        Ok(())
      })
      .unwrap();
      assert_eq!(file, folder.join("Tom's \u{2665} \u{1f43e} 100% & more.bean"));
      assert_eq!(std::fs::read_to_string(&file).unwrap(), text);
      assert_eq!(seen.last().unwrap(), &(Place::Package, vec![video.clone().into(), file.into()]));
    }
    assert_eq!(std::fs::read_dir(&folder).unwrap().count(), 1);
    assert_eq!(std::fs::read_dir(&clips).unwrap().count(), 1, "nothing beside the video");
    // the preview of another video goes once it is old, this one's never does; the folder goes with the last
    std::fs::write(folder.join("other.bean"), "x").unwrap();
    std::fs::write(folder.join("notes.txt"), "not ours").unwrap();
    let keep = folder.join(video.with_extension("bean").file_name().unwrap());
    tidy(&folder, Some(&keep), STALE);
    assert!(folder.join("other.bean").exists(), "a fresh one stays");
    tidy(&folder, Some(&keep), Duration::ZERO);
    assert!(keep.exists() && !folder.join("other.bean").exists() && folder.join("notes.txt").exists());
    std::fs::remove_file(folder.join("notes.txt")).unwrap();
    tidy(&folder, None, Duration::ZERO);
    assert!(!folder.exists());
  }

  #[test]
  fn nothing_is_written_or_started_without_pawplayer_or_the_video() {
    let t = tempfile::tempdir().unwrap();
    let (video, folder) = (t.path().join("a.mp4"), t.path().join("preview"));
    let never = |_: &Place, _: &[OsString]| -> Result<()> { panic!("started") };
    let found = Some(Found { place: Place::Package, version: None });
    assert_eq!(open(&folder, found, &video, "b", 0, never).unwrap_err().code, "not_found");
    std::fs::write(&video, "v").unwrap();
    assert_eq!(open(&folder, None, &video, "b", 0, never).unwrap_err().code, "not_installed");
    assert!(!folder.exists());
  }

  #[test]
  fn a_desktop_entry_names_its_program() {
    assert_eq!(desktop_exec("[Desktop Entry]\nName=PawPlayer\nExec=/usr/bin/pawplayer %F\n"), Some("/usr/bin/pawplayer".into()));
    assert_eq!(desktop_exec("Exec=\"/opt/Paw Player/pawplayer\" %F"), Some("/opt/Paw Player/pawplayer".into()));
    assert_eq!(desktop_exec("Name=x"), None);
  }

  #[cfg(windows)]
  #[test]
  fn every_argument_survives_the_command_line() {
    use std::os::windows::ffi::OsStringExt;
    let odd: Vec<OsString> = ["--at=1500", r"C:\a b\Tom's ♥ 🐾 (1) 100% & ^caret; `x` $y.mp4", r"\\nas\share\ends in a slash\", r#"a "quoted" \" one \\"#, "", "tab\there", "日本語"].map(Into::into).into();
    // SAFETY: the text ends in a NUL; the array holds `n` NUL-ended strings (never freed: a test)
    let read = |line: &[OsString]| unsafe {
      let mut w: Vec<u16> = "app.exe ".encode_utf16().collect();
      w.extend(os::command_line(line));
      w.push(0);
      let mut n = 0;
      let list = windows_sys::Win32::UI::Shell::CommandLineToArgvW(w.as_ptr(), &mut n);
      (1..n as usize).map(|i| { let p = *list.add(i); OsString::from_wide(std::slice::from_raw_parts(p, (0..).take_while(|&k| *p.add(k) != 0).count())) }).collect::<Vec<_>>()
    };
    assert_eq!(read(&odd), odd);
  }

  /// The COM call itself, with an app id nobody has: Windows answers, and nothing starts.
  #[cfg(windows)]
  #[test]
  fn an_unknown_package_is_an_error_not_a_crash() {
    assert!(os::activate("OpenValence.NoSuchApp_tdbgarf26mbq2!App", &["x".into()]).is_err());
  }

  #[cfg(windows)]
  #[test]
  fn an_exe_says_its_version() {
    let cmd = Path::new(&std::env::var_os("SystemRoot").unwrap()).join(r"System32\cmd.exe");
    // Windows tells a program with no manifest (this test's exe) 6.2 for its own files, whatever they are
    let v = os::version_of(&cmd);
    assert!(v.is_some_and(|v| v[0] >= 6), "{v:?}");
    assert_eq!(os::version_of(Path::new(r"C:\no\such.exe")), None);
  }
}

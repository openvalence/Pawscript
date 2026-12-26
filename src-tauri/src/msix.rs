//! paw-mwqm2: updates of the installed app (the MSIX). Windows keeps the address of the `.appinstaller` file the app was
//! installed from; Help > Check for updates and the check at start read that file, and the new package goes in through
//! Windows' PackageManager, only after a yes (the file has no update settings, so Windows does not check by itself). Never through the `ms-appinstaller:` link scheme (Microsoft
//! turned it off in December 2023). Windows installs a package only when its signature is valid and its publisher is the
//! installed app's, so neither the file nor the server is trusted beyond "there is a newer version".

use crate::error::{Error, Result};

/// Where the site keeps the file (dev/share/build-nas.ps1 writes the same address into it). Used when Windows has none: the
/// .msix was opened by itself, not through the .appinstaller.
pub const APPINSTALLER: &str = "https://pawscript.app/Pawscript.appinstaller";

/// a.b.c.d, as Windows compares them.
pub type Version = [u16; 4];

/// The MainPackage of an .appinstaller file: its version and the .msix' address.
#[derive(Clone, Debug, PartialEq)]
pub struct Offer {
  /// the .appinstaller itself
  pub file: String,
  pub version: Version,
  pub package: String,
}

pub fn version(s: &str) -> Option<Version> {
  let n: Vec<u16> = s.split('.').map(|p| p.parse().ok()).collect::<Option<_>>()?;
  n.try_into().ok()
}

/// The version as Pawscript writes it: the MSIX's fourth number is always 0.
pub fn words(v: Version) -> String {
  format!("{}.{}.{}", v[0], v[1], v[2])
}

/// ponytail: reads the two attributes, not XML in general; build-nas.ps1 is the only writer of the file.
pub fn parse(file: &str, xml: &str) -> Option<Offer> {
  let tag = xml.split_once("<MainPackage")?.1.split_once('>')?.0;
  let attr = |name: &str| tag.split_once(&format!(" {name}=\"")).or_else(|| tag.split_once(&format!("\n{name}=\""))).and_then(|(_, r)| r.split_once('"')).map(|(v, _)| v.replace("&amp;", "&"));
  Some(Offer { file: file.into(), version: version(&attr("Version")?)?, package: attr("Uri")? })
}

/// Reads the .appinstaller. -> (the installed version, the offer when it is newer)
pub async fn check() -> Result<(Version, Option<Offer>)> {
  let (have, from) = crate::error::blocking(windows_api::installed).await?;
  let url = from.unwrap_or_else(|| APPINSTALLER.into());
  let offline = |_: reqwest::Error| Error::new("offline", format!("No connection to {}: check the network, then try again", url.split('/').nth(2).unwrap_or(&url)));
  let resp = crate::models::client()?.get(&url).send().await.map_err(offline)?;
  if !resp.status().is_success() {
    return Err(Error::new("http", format!("{url} answered {}", resp.status())));
  }
  let xml = resp.bytes().await.map_err(offline)?;
  let offer = parse(&url, &String::from_utf8_lossy(&xml)).ok_or_else(|| Error::new("update", format!("{url} is not an .appinstaller file")))?;
  Ok((have, (offer.version > have).then_some(offer)))
}

/// Downloads the new package and unpacks it beside the running one (Windows does both); the app keeps running.
pub async fn stage(offer: Offer, on: impl Fn(u32) + Send + 'static) -> Result<()> {
  crate::error::blocking(move || windows_api::stage(&offer.package, on)).await
}

/// Switches to the new version: Windows closes this app, registers the new package and starts it again. Returns only when
/// that failed, or when Windows had put the version in already.
pub async fn switch(offer: Offer) -> Result<()> {
  crate::error::blocking(move || windows_api::switch(&offer.file)).await
}

#[cfg(windows)]
mod windows_api {
  use super::{Error, Result, Version};
  use windows::core::HSTRING;
  use windows::ApplicationModel::Package;
  use windows::Foundation::Uri;
  use windows::Management::Deployment::{AddPackageByAppInstallerOptions, DeploymentProgress, DeploymentResult, PackageManager};
  use windows_future::AsyncOperationProgressHandler;

  fn err(e: windows::core::Error) -> Error {
    Error::new("update", format!("Windows could not install the update: {} ({:#010x})", e.message(), e.code().0))
  }

  /// The installed version, and the .appinstaller Windows checks for it (None: installed from the .msix itself).
  pub fn installed() -> Result<(Version, Option<String>)> {
    let p = Package::Current().map_err(err)?;
    let v = p.Id().and_then(|i| i.Version()).map_err(err)?;
    let from = p.GetAppInstallerInfo().and_then(|i| i.Uri()).and_then(|u| u.AbsoluteUri()).ok().map(|u| u.to_string());
    Ok(([v.Major, v.Minor, v.Build, v.Revision], from.filter(|u| u.starts_with("http"))))
  }

  /// A finished deployment's own error text (more exact than the code's), when it has one.
  fn outcome(r: windows::core::Result<DeploymentResult>) -> Result<()> {
    let r = r.map_err(err)?;
    let code = r.ExtendedErrorCode().map_err(err)?;
    if code.is_ok() {
      return Ok(());
    }
    let text = r.ErrorText().map(|t| t.to_string()).unwrap_or_default();
    Err(Error::new("update", format!("Windows could not install the update: {} ({:#010x})", text.trim(), code.0)))
  }

  pub fn stage(package: &str, on: impl Fn(u32) + Send + 'static) -> Result<()> {
    let uri = Uri::CreateUri(&HSTRING::from(package)).map_err(err)?;
    let op = PackageManager::new().and_then(|m| m.StagePackageAsync(&uri, None)).map_err(err)?;
    let _ = op.SetProgress(&AsyncOperationProgressHandler::<DeploymentResult, DeploymentProgress>::new(move |_, p| {
      on(p.percentage);
      Ok(())
    }));
    outcome(op.join())
  }

  pub fn switch(file: &str) -> Result<()> {
    use windows_sys::Win32::System::Recovery::{RegisterApplicationRestart, RESTART_NO_CRASH, RESTART_NO_HANG, RESTART_NO_REBOOT};
    let uri = Uri::CreateUri(&HSTRING::from(file)).map_err(err)?;
    let m = PackageManager::new().map_err(err)?;
    let volume = m.GetDefaultPackageVolume().map_err(err)?;
    // SAFETY: no command line; only an update restarts the app, not a crash, a hang or a reboot
    unsafe { RegisterApplicationRestart(std::ptr::null(), RESTART_NO_CRASH | RESTART_NO_HANG | RESTART_NO_REBOOT) };
    outcome(m.AddPackageByAppInstallerFileAsync(&uri, AddPackageByAppInstallerOptions::ForceTargetAppShutdown, &volume).and_then(|op| op.join()))
  }
}

#[cfg(not(windows))]
mod windows_api {
  use super::{Error, Result, Version};
  fn no<T>() -> Result<T> {
    Err(Error::new("update", "only the Windows package updates this way"))
  }
  pub fn installed() -> Result<(Version, Option<String>)> {
    no()
  }
  pub fn stage(_: &str, _: impl Fn(u32) + Send + 'static) -> Result<()> {
    no()
  }
  pub fn switch(_: &str) -> Result<()> {
    no()
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn the_appinstaller_names_its_version_and_package() {
    // as tools/msix/pack.mjs writes it (test/msix.test.mjs holds the template to this shape)
    let xml = r#"<?xml version="1.0" encoding="utf-8"?>
<AppInstaller xmlns="http://schemas.microsoft.com/appx/appinstaller/2018" Version="0.3.1.0" Uri="https://pawscript.app/Pawscript.appinstaller">
  <MainPackage Name="OpenValence.Pawscript" Publisher="CN=A &quot;B&quot;" Version="0.3.1.0" ProcessorArchitecture="x64"
    Uri="https://example.com/a.msix?x=1&amp;y=2" />
</AppInstaller>"#;
    let o = parse("https://pawscript.app/Pawscript.appinstaller", xml).unwrap();
    assert_eq!((o.version, o.package.as_str(), words(o.version).as_str()), ([0, 3, 1, 0], "https://example.com/a.msix?x=1&y=2", "0.3.1"));
    assert!(o.version > version("0.3.0.0").unwrap() && version("0.10.0.0") > version("0.9.9.0"));
    assert_eq!(parse("x", "<html>not found</html>"), None);
    assert_eq!(version("0.3.0"), None);
  }
}

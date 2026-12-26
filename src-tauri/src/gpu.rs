//! paw-vdb3.3: which runtime fits this PC, decided before anything is downloaded (Python is not installed yet). DXGI lists
//! the display adapters (vendor id, name, dedicated video memory); a discrete NVIDIA card picks the CUDA runtime, an AMD
//! card the ROCm runtime is built for picks that one, anything else the CUDA runtime (its CPU path runs anywhere). The setting
//! `models.runtime` (Settings > Models) overrides the pick; the sidecar starts from the chosen runtime's folder.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

pub const CUDA: &str = "runtime";
pub const ROCM: &str = "runtime-rocm";
const NVIDIA: u32 = 0x10DE;
const AMD: u32 = 0x1002;
const BASIC_RENDER: u32 = 0x1414;
/// A card with less dedicated memory than this is an iGPU (UMA frame buffers: 0.5 - 2 GB, measured 1.95 GB on a Ryzen 9
/// 9950X3D) or a software adapter. Not 4 GiB: a card sold as 4 GB reports less (a GTX 1650: 3.87 GiB), and it runs the trackers.
/// ponytail: a size heuristic; an iGPU given a 3 GiB+ frame buffer in the BIOS would count as discrete.
const DISCRETE_MIN: u64 = 3 << 30;

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Adapter {
  pub vendor: u32,
  pub name: String,
  pub vram: u64,
  /// the driver's file version, e.g. 32.0.15.6636 (NVIDIA 566.36); empty: not known
  pub driver: String,
  /// the software rasterizer (Microsoft Basic Render Driver, WARP)
  pub software: bool,
}

impl Adapter {
  fn discrete(&self) -> bool {
    !self.software && self.vendor != BASIC_RENDER && self.vram >= DISCRETE_MIN
  }
}

/// The ROCm runtime holds code for these alone (manifest.json `archs`: gfx1100 to 1103, 1200, 1201): Radeon RX 7000 and 9000, PRO
/// W7000, AI PRO R9000, 740M / 760M / 780M. On any other AMD card its 3.6 GB could not run a tracker. The first start's list of
/// cards is src/features/models/setup.js.
fn rocm_runs(name: &str) -> bool {
  let up = name.to_ascii_uppercase();
  let words = || up.split(|c: char| !c.is_ascii_alphanumeric());
  // older lines with the same numbers: Radeon HD 7970, FirePro W7100, Radeon Pro WX 9100
  !words().any(|w| matches!(w, "HD" | "WX" | "FIREPRO"))
    && words().any(|w| {
      let n = w.trim_start_matches(|c: char| c.is_ascii_alphabetic());
      matches!(n, "740M" | "760M" | "780M") || (n.bytes().take_while(u8::is_ascii_digit).count() == 4 && n.starts_with(['7', '9']))
    })
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Probe {
  pub adapters: Vec<Adapter>,
  /// the runtime id to use when the user has not chosen: `runtime` or `runtime-rocm`
  pub runtime: &'static str,
  /// the discrete card that decided it (None: none found, the CPU path)
  pub name: Option<String>,
  pub vram: u64,
  pub driver: String,
}

/// NVIDIA first (the shipped, tested runtime), then AMD; the biggest card of that vendor. An AMD card the ROCm runtime cannot use is
/// still named, so the app can say what it runs.
pub fn pick(adapters: Vec<Adapter>) -> Probe {
  let best = |v: u32| adapters.iter().filter(|a| a.discrete() && a.vendor == v).max_by_key(|a| a.vram).cloned();
  let (runtime, card) = match (best(NVIDIA), best(AMD)) {
    (Some(c), _) => (CUDA, Some(c)),
    (None, Some(c)) => (if rocm_runs(&c.name) { ROCM } else { CUDA }, Some(c)),
    _ => (CUDA, None),
  };
  Probe {
    runtime,
    name: card.as_ref().map(|c| c.name.clone()),
    vram: card.as_ref().map_or(0, |c| c.vram),
    driver: card.map(|c| c.driver).unwrap_or_default(),
    adapters,
  }
}

#[cfg(windows)]
fn adapters() -> Vec<Adapter> {
  use std::ffi::c_void;
  use windows_sys::core::GUID;
  // windows-sys has no DXGI: the one entry point and the one struct (dxgi.h) declared here
  #[repr(C)]
  struct Desc1 {
    description: [u16; 128],
    vendor_id: u32,
    device_id: u32,
    sub_sys_id: u32,
    revision: u32,
    dedicated_video_memory: usize,
    dedicated_system_memory: usize,
    shared_system_memory: usize,
    luid: [u32; 2],
    flags: u32,
  }
  #[link(name = "dxgi")]
  extern "system" {
    fn CreateDXGIFactory1(riid: *const GUID, factory: *mut *mut c_void) -> i32;
  }
  type Fun = unsafe extern "system" fn();
  type Enum = unsafe extern "system" fn(*mut c_void, u32, *mut *mut c_void) -> i32;
  type GetDesc = unsafe extern "system" fn(*mut c_void, *mut Desc1) -> i32;
  type Support = unsafe extern "system" fn(*mut c_void, *const GUID, *mut u64) -> i32;
  type Release = unsafe extern "system" fn(*mut c_void) -> u32;
  // COM by vtable slot: IUnknown 0-2 (Release = 2); IDXGIFactory1::EnumAdapters1 = 12;
  // IDXGIAdapter::CheckInterfaceSupport = 9 (the driver's version); IDXGIAdapter1::GetDesc1 = 10.
  unsafe fn slot(o: *mut c_void, i: usize) -> Fun {
    unsafe { *(*(o as *mut *const Fun)).add(i) }
  }
  let mut out = Vec::new();
  unsafe {
    const IID_FACTORY1: GUID = GUID::from_u128(0x770aae78_f26f_4dba_a829_253c83d1b387);
    const IID_DEVICE: GUID = GUID::from_u128(0x54ec77fa_1377_44e6_8c32_88fd5f44c84c);
    let mut f: *mut c_void = std::ptr::null_mut();
    if CreateDXGIFactory1(&IID_FACTORY1, &mut f) < 0 || f.is_null() {
      return out;
    }
    let enum1: Enum = std::mem::transmute(slot(f, 12));
    for i in 0..64 {
      let mut a: *mut c_void = std::ptr::null_mut();
      if enum1(f, i, &mut a) < 0 || a.is_null() {
        break;
      }
      let mut d: Desc1 = std::mem::zeroed();
      let desc: GetDesc = std::mem::transmute(slot(a, 10));
      if desc(a, &mut d) >= 0 {
        let n = d.description.iter().position(|&c| c == 0).unwrap_or(128);
        let support: Support = std::mem::transmute(slot(a, 9));
        let mut v = 0u64;
        let driver = if support(a, &IID_DEVICE, &mut v) >= 0 { format!("{}.{}.{}.{}", v >> 48, v >> 32 & 0xffff, v >> 16 & 0xffff, v & 0xffff) } else { String::new() };
        out.push(Adapter {
          vendor: d.vendor_id,
          name: String::from_utf16_lossy(&d.description[..n]),
          vram: d.dedicated_video_memory as u64,
          driver,
          software: d.flags & 2 != 0,
        });
      }
      let release: Release = std::mem::transmute(slot(a, 2));
      release(a);
    }
    let release: Release = std::mem::transmute(slot(f, 2));
    release(f);
  }
  out
}

/// NVIDIA's cards from nvidia-smi, which comes with the driver (sysfs does not say how much memory they have); AMD's from the kernel.
/// ponytail: an AMD card is named only where the board says so (product_name), and Linux has no ROCm runtime yet, so nothing hangs on it.
#[cfg(target_os = "linux")]
fn adapters() -> Vec<Adapter> {
  let smi = crate::place::outside(&mut std::process::Command::new("nvidia-smi")).args(["--query-gpu=name,memory.total,driver_version", "--format=csv,noheader,nounits"]).output();
  let mut out: Vec<Adapter> = smi.map(|o| String::from_utf8_lossy(&o.stdout).lines().filter_map(smi_line).collect()).unwrap_or_default();
  let read = |p: PathBuf| std::fs::read_to_string(p).map(|s| s.trim().to_string()).unwrap_or_default();
  for d in std::fs::read_dir("/sys/class/drm").into_iter().flatten().flatten() {
    let card = d.file_name().to_string_lossy().strip_prefix("card").is_some_and(|n| n.bytes().all(|b| b.is_ascii_digit()));
    let dev = d.path().join("device");
    if card && read(dev.join("vendor")) == "0x1002" {
      let name = Some(read(dev.join("product_name"))).filter(|n| !n.is_empty()).unwrap_or_else(|| "AMD graphics card".into());
      out.push(Adapter { vendor: AMD, name, vram: read(dev.join("mem_info_vram_total")).parse().unwrap_or(0), driver: String::new(), software: false });
    }
  }
  out
}

/// "Quadro RTX 5000, 16384, 615.78.08" (MiB); None for anything else, such as nvidia-smi's own error text.
#[cfg(target_os = "linux")]
fn smi_line(l: &str) -> Option<Adapter> {
  let mut p = l.rsplitn(3, ", ");
  let (driver, mib, name) = (p.next()?.trim(), p.next()?.trim().parse::<u64>().ok()?, p.next()?.trim());
  Some(Adapter { vendor: NVIDIA, name: name.into(), vram: mib << 20, driver: driver.into(), software: false })
}

#[cfg(not(any(windows, target_os = "linux")))]
fn adapters() -> Vec<Adapter> {
  Vec::new()
}

fn probed() -> &'static Probe {
  static P: OnceLock<Probe> = OnceLock::new();
  P.get_or_init(|| pick(adapters()))
}

/// The front end asks before it downloads anything.
#[tauri::command]
pub fn gpu_probe() -> Probe {
  probed().clone()
}

pub fn is_runtime(id: &str) -> bool {
  id == CUDA || id == ROCM
}

/// The runtime's folder beside the exe.
pub fn folder_of(id: &str) -> &'static str {
  if id == ROCM {
    "python-rocm"
  } else {
    "python"
  }
}

/// The Python in an unpacked runtime's folder.
pub fn python_in(folder: &Path) -> PathBuf {
  folder.join(if cfg!(windows) { "python.exe" } else { "bin/python3" })
}

/// The Python the sidecar starts: the chosen runtime's (setting `models.runtime`, else the probe's pick), else the
/// other one when only that is unpacked, else the chosen path (not there: the caller falls back to uv).
pub fn python_exe(root: &Path) -> PathBuf {
  let set = crate::models::setting("models.runtime").unwrap_or_default();
  let want = if is_runtime(&set) { set } else { probed().runtime.to_string() };
  choose_exe(root, &want)
}

fn choose_exe(root: &Path, want: &str) -> PathBuf {
  let exe = |id: &str| python_in(&root.join(folder_of(id)));
  let other = if want == ROCM { CUDA } else { ROCM };
  if !exe(want).is_file() && exe(other).is_file() {
    exe(other)
  } else {
    exe(want)
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  fn a(vendor: u32, name: &str, gb: u64) -> Adapter {
    Adapter { vendor, name: name.into(), vram: gb << 30, driver: "32.0.15.6636".into(), software: false }
  }

  #[test]
  fn nvidia_only_is_cuda() {
    let p = pick(vec![a(NVIDIA, "NVIDIA GeForce RTX 4090", 24), a(BASIC_RENDER, "Microsoft Basic Render Driver", 0)]);
    assert_eq!((p.runtime, p.name.as_deref(), p.driver.as_str()), (CUDA, Some("NVIDIA GeForce RTX 4090"), "32.0.15.6636"));
  }

  #[test]
  fn amd_card_with_an_igpu_is_rocm_and_names_the_card() {
    let p = pick(vec![a(AMD, "AMD Radeon(TM) Graphics", 2), a(AMD, "AMD Radeon RX 9070 XT", 16)]);
    assert_eq!((p.runtime, p.name.as_deref(), p.vram), (ROCM, Some("AMD Radeon RX 9070 XT"), 16 << 30));
  }

  #[test]
  fn a_card_sold_as_4_gb_counts() {
    let c = Adapter { vram: 4_156_555_264, ..a(NVIDIA, "NVIDIA GeForce GTX 1650", 0) };
    assert_eq!(pick(vec![a(0x8086, "Intel(R) UHD Graphics 630", 0), c]).name.as_deref(), Some("NVIDIA GeForce GTX 1650"));
  }

  #[test]
  fn only_an_amd_card_the_rocm_runtime_is_built_for_picks_it_and_every_card_is_named() {
    for n in ["AMD Radeon RX 7600 XT", "AMD Radeon RX 7900M", "AMD Radeon RX 9060 XT", "AMD Radeon RX7800S", "AMD Radeon PRO W7800", "AMD Radeon AI PRO R9700", "AMD Radeon 780M Graphics", "AMD Radeon(TM) 760M"] {
      assert_eq!((pick(vec![a(AMD, n, 8)]).runtime, pick(vec![a(AMD, n, 8)]).name.as_deref()), (ROCM, Some(n)));
    }
    for n in ["AMD Radeon RX 6800 XT", "AMD Radeon RX 580 Series", "AMD Radeon RX 590", "Radeon RX 5700 XT", "AMD Radeon RX Vega", "AMD Radeon VII", "AMD Radeon R9 390", "AMD Radeon PRO W6800", "AMD Radeon(TM) 890M Graphics", "AMD Radeon(TM) 8060S Graphics", "AMD Radeon(TM) Graphics", "AMD Radeon HD 7970", "AMD FirePro W7100", "Radeon (TM) Pro WX 7100"] {
      assert_eq!((pick(vec![a(AMD, n, 8)]).runtime, pick(vec![a(AMD, n, 8)]).name.as_deref()), (CUDA, Some(n)));
    }
  }

  #[test]
  fn an_amd_igpu_alone_and_intel_only_and_none_are_cuda_cpu() {
    for list in [vec![a(AMD, "AMD Radeon(TM) Graphics", 2)], vec![a(0x8086, "Intel(R) Arc(TM) A770", 16), a(0x8086, "Intel UHD", 0)], vec![]] {
      let p = pick(list);
      assert_eq!((p.runtime, p.name), (CUDA, None));
    }
  }

  #[test]
  fn both_vendors_prefer_nvidia_and_a_software_adapter_never_counts() {
    assert_eq!(pick(vec![a(AMD, "AMD Radeon RX 9070 XT", 16), a(NVIDIA, "NVIDIA GeForce RTX 3060", 12)]).runtime, CUDA);
    let soft = Adapter { software: true, ..a(AMD, "WARP", 16) };
    assert_eq!(pick(vec![soft]).name, None);
  }

  #[test]
  fn the_real_probe_runs_and_lists_this_pcs_adapters() {
    let p = pick(adapters());
    println!("{p:?}");
    #[cfg(windows)]
    assert!(!p.adapters.is_empty());
    let parts = if cfg!(windows) { 4..=4 } else { 0..=3 }; // 32.0.15.6636; 615.78.08, or an AMD card's nothing
    assert!(p.name.is_none() || parts.contains(&p.driver.split('.').filter(|s| !s.is_empty()).count()), "a real card's driver has a version");
  }

  #[cfg(target_os = "linux")]
  #[test]
  fn a_line_of_nvidia_smi_is_a_card_and_its_error_text_is_not() {
    let c = smi_line("Quadro RTX 5000, 16384, 615.78.08").unwrap();
    assert_eq!((c.name.as_str(), c.vram, c.driver.as_str()), ("Quadro RTX 5000", 16 << 30, "615.78.08"));
    assert_eq!(smi_line("NVIDIA-SMI has failed because it couldn't communicate with the NVIDIA driver."), None);
  }

  #[test]
  fn the_launcher_uses_the_chosen_folder_else_the_one_that_exists() {
    let t = tempfile::tempdir().unwrap();
    let r = t.path();
    assert_eq!(choose_exe(r, ROCM), python_in(&r.join("python-rocm"))); // none unpacked: the chosen path, uv follows
    std::fs::create_dir_all(python_in(&r.join("python")).parent().unwrap()).unwrap();
    std::fs::write(python_in(&r.join("python")), "").unwrap();
    assert_eq!(choose_exe(r, ROCM), python_in(&r.join("python")), "only the other is there");
    std::fs::create_dir_all(python_in(&r.join("python-rocm")).parent().unwrap()).unwrap();
    std::fs::write(python_in(&r.join("python-rocm")), "").unwrap();
    assert_eq!(choose_exe(r, ROCM), python_in(&r.join("python-rocm")));
    assert_eq!(choose_exe(r, CUDA), python_in(&r.join("python")));
  }
}

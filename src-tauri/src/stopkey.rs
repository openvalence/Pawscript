//! The device's stop key for the whole PC (paw-wjpsx): while device playback is on, Pause stops the device whatever window
//! is in front (people watch on a second screen). The page turns it on and off with the switch (`stop_key`); Shift+Esc stays
//! inside the app, other programs use it.
//!
//! RegisterHotKey, on a thread of its own: a press stops every toy from here, so also with a page that hangs, and tells the
//! page (STOP_KEY), whose panic does the rest (a Valence hub, the video, the switch). Windows lets one program hold a key: when
//! another has it the page is told (false), and the key still works inside the app (boot.js).

use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

pub const STOP_KEY: &str = "pawscript://stop-key";

#[derive(Default)]
pub struct StopKey(Mutex<Option<hotkey::Held>>);

/// Holds the key (on) or lets it go; true when it is held now. Sync, so an off never overtakes its on; it waits only for the
/// key's thread to answer, which does nothing else.
#[tauri::command]
pub fn stop_key(on: bool, app: AppHandle, key: State<'_, StopKey>) -> bool {
  let mut held = key.0.lock().unwrap();
  if on && held.is_none() {
    *held = hotkey::hold(hotkey::PAUSE, move || {
      let _ = app.emit(STOP_KEY, ());
      let app = app.clone();
      tauri::async_runtime::spawn(async move {
        let _ = app.state::<crate::buttplug::Buttplug>().stop_all().await;
      });
    });
  } else if !on {
    *held = None;
  }
  held.is_some()
}

#[cfg(windows)]
mod hotkey {
  use std::sync::mpsc::channel;
  use std::thread::JoinHandle;
  use windows_sys::Win32::System::Threading::GetCurrentThreadId;
  use windows_sys::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey, MOD_NOREPEAT, VK_PAUSE};
  use windows_sys::Win32::UI::WindowsAndMessaging::{GetMessageW, PostThreadMessageW, MSG, WM_HOTKEY, WM_QUIT};

  pub const PAUSE: u32 = VK_PAUSE as u32;
  const ID: i32 = 1;

  /// A key held for this program; dropped, it is free again.
  pub struct Held {
    pub thread: u32,
    run: Option<JoinHandle<()>>,
  }

  impl Drop for Held {
    fn drop(&mut self) {
      unsafe { PostThreadMessageW(self.thread, WM_QUIT, 0, 0) };
      let _ = self.run.take().map(JoinHandle::join);
    }
  }

  /// `press` runs on the key's thread and must not wait for anything. None: another program holds the key.
  pub fn hold(key: u32, press: impl Fn() + Send + 'static) -> Option<Held> {
    let (tx, rx) = channel();
    let run = std::thread::spawn(move || unsafe {
      // no window: the key's messages come to this thread's queue, which this call makes
      let ok = RegisterHotKey(std::ptr::null_mut(), ID, MOD_NOREPEAT, key) != 0;
      let _ = tx.send(ok.then(|| GetCurrentThreadId()));
      if !ok {
        return;
      }
      let mut m: MSG = std::mem::zeroed();
      while GetMessageW(&mut m, std::ptr::null_mut(), 0, 0) > 0 {
        if m.message == WM_HOTKEY {
          press();
        }
      }
      UnregisterHotKey(std::ptr::null_mut(), ID);
    });
    let thread = rx.recv().ok()??;
    Some(Held { thread, run: Some(run) })
  }

  #[cfg(test)]
  mod tests {
    use super::*;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::VK_F24;

    // F24, never Pause: the tests must not take a key anybody presses; and no key is pressed, the message is posted
    #[test]
    fn a_press_is_told_a_second_holder_is_refused_and_a_dropped_key_is_free() {
      unsafe {
        if RegisterHotKey(std::ptr::null_mut(), ID, MOD_NOREPEAT, VK_F24 as u32) == 0 {
          let e = std::io::Error::last_os_error();
          assert_eq!(e.raw_os_error(), Some(1459), "{e}"); // no desktop (a run over ssh): Windows has no hot keys there
          eprintln!("skipped: {e}");
          return;
        }
        UnregisterHotKey(std::ptr::null_mut(), ID);
      }
      let (tx, rx) = channel();
      let held = hold(VK_F24 as u32, move || tx.send(()).unwrap()).expect("F24 is free");
      assert!(hold(VK_F24 as u32, || ()).is_none(), "one holder at a time");
      unsafe { PostThreadMessageW(held.thread, WM_HOTKEY, ID as usize, 0) };
      rx.recv_timeout(std::time::Duration::from_secs(2)).expect("the press");
      drop(held);
      assert!(hold(VK_F24 as u32, || ()).is_some(), "free again");
    }
  }
}

#[cfg(not(windows))]
mod hotkey {
  pub const PAUSE: u32 = 0;
  pub struct Held;
  pub fn hold(_: u32, _: impl Fn() + Send + 'static) -> Option<Held> {
    None
  }
}

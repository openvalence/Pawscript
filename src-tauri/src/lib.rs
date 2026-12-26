//! The Rust side. This file: the app setup. The tracker sidecar is in
//! sidecar.rs (protocol and state live in JS); editor commands (safe file IO,
//! autosave, settings, media helpers, fingerprints) are in the modules below;
//! API in ../API.md.

mod app;
// the embedded buttplug server: packages/device/buttplug, shared with PawPlayer
use paw_buttplug as buttplug;
mod cache;
mod commands;
mod cow;
mod datasets;
mod error;
mod ffmpeg;
mod files;
mod gpu;
mod ident;
mod media;
#[cfg(unix)]
mod media_http;
#[cfg(test)]
mod media_it;
mod models;
mod msix;
mod pack;
mod pawplayer;
mod place;
mod portable;
mod repeats;
mod sidecar;
mod stash;
mod stopkey;
mod store;
mod transitions;
mod update;

/// Window size/position/maximized (tauri-plugin-window-state), in the app config dir.
pub const WINDOW_STATE_FILE: &str = "window-state.json";

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  use tauri_plugin_window_state::StateFlags;
  // NVIDIA's own driver and WebKitGTK's DMABUF renderer, measured on a Quadro RTX 5000 (driver 615, WebKitGTK 2.54). X11: the window stays
  // blank with it, so off. Wayland: protocol error 71 through the driver's explicit sync, so that off and the renderer on: without it the
  // page is painted on the processor, 22 frames a second in a 4K window against 59. Before GTK starts, so no other thread reads the
  // environment yet; a value the user set wins.
  #[cfg(target_os = "linux")]
  gio::glib::set_prgname(Some("Pawscript")); // the window's app id on Wayland: with Pawscript.desktop's name, it has its icon there
  #[cfg(target_os = "linux")]
  if std::path::Path::new("/proc/driver/nvidia").exists() {
    let set = |k: &str| std::env::var(k).is_ok_and(|v| !v.is_empty());
    let wayland = set("WAYLAND_DISPLAY") && !std::env::var("GDK_BACKEND").is_ok_and(|v| v.starts_with("x11"));
    let off = if wayland { "__NV_DISABLE_EXPLICIT_SYNC" } else { "WEBKIT_DISABLE_DMABUF_RENDERER" };
    if !set(off) {
      std::env::set_var(off, "1");
    }
  }
  let context = tauri::generate_context!();
  #[cfg(windows)]
  app::name_other_copy(&context.config().identifier, env!("CARGO_PKG_VERSION"));
  let builder = tauri::Builder::default()
    // First: a second launch hands its arguments over and exits before anything else starts.
    .plugin(tauri_plugin_single_instance::init(app::second_instance))
    .plugin(
      tauri_plugin_window_state::Builder::new()
        .with_filename(WINDOW_STATE_FILE)
        .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
        .build(),
    )
    .plugin(tauri_plugin_dialog::init())
    // paw-cdot: Help > Check for updates (update.rs); its Rust API only, no webview permission is granted
    .plugin(tauri_plugin_updater::Builder::new().build())
    .manage(update::Pending::default())
    .manage(buttplug::Buttplug::default())
    .manage(stopkey::StopKey::default())
    .manage(sidecar::Running::default())
    .manage(app::Launch::default())
    .manage(app::CloseGuard::default())
    // paw-855t: the seeder's old flat label layout becomes dataset v1 once, and v2 is the new default (datasets.rs; nothing is deleted)
    .setup(|app| {
      app::look_for(app.handle(), std::env::args().collect(), place::started_in());
      portable::start(); // the shared build unpacks runtime.zip / code.zip beside the exe once (paw-i7s); a dev build has none
      update::clean_after_update();
      pawplayer::clean_at_start(app.handle());
      // not commands::places: it makes the media cache folder, and on a share that is gone the window waited 21 s for it
      if let (Ok(config), Ok(data)) = (app.path().app_config_dir(), app.path().app_local_data_dir()) {
        models::remember_settings(config.join("settings.json")); // the sidecar's models folder (setting models.dir, paw-cdot)
        datasets::run(&data.join("seeder"));
      }
      Ok(())
    })
    .on_window_event(|w, e| match e {
      // closing the window must not leave a sidecar (and python) running: asked here, waited for in RunEvent::Exit
      tauri::WindowEvent::Destroyed => w.state::<sidecar::Running>().ask_exit(),
      // a document is open: hold the close and let the front end write it (paw-up1r); held once, and for at most
      // app::CLOSE_WAIT, so a hung or dead renderer cannot keep the window open (paw-a82t)
      tauri::WindowEvent::CloseRequested { api, .. } if app::guard_armed(w.app_handle()) && app::hold_close(w) => {
        api.prevent_close();
        let _ = tauri::Emitter::emit(w, app::CLOSE_REQUESTED, ());
      }
      _ => {}
    })
    .invoke_handler(tauri::generate_handler![
      sidecar::sidecar_run,
      sidecar::sidecar_cancel,
      sidecar::sidecar_keep,
      portable::portable_status,
      app::launch_paths,
      app::close_guard,
      app::window_close_now,
      app::close_heartbeat,
      app::close_cancel,
      app::system_info,
      commands::read_text,
      commands::write_text_atomic,
      commands::write_with_backup,
      commands::read_bytes,
      commands::write_bytes_atomic,
      commands::runs_append,
      commands::runs_stage_write,
      commands::runs_stage_copy,
      commands::runs_stage_commit,
      commands::runs_stage_drop,
      commands::file_stat,
      commands::local_paths,
      commands::write_refusal,
      commands::list_dir,
      commands::list_dir_stream,
      commands::image_thumbnail,
      commands::make_dir,
      commands::remove_file,
      commands::move_path,
      commands::reveal_path,
      commands::open_path,
      commands::app_paths,
      commands::settings_get,
      commands::settings_set,
      commands::recent_list,
      commands::recent_add,
      commands::recent_remove,
      commands::autosave_write,
      commands::autosave_list,
      commands::autosave_clear,
      commands::media_probe,
      commands::media_frame_times,
      commands::waveform_peaks,
      commands::media_repeats,
      commands::thumbnail_strip,
      commands::extract_frame,
      commands::save_frame,
      commands::transcode_preview,
      commands::remux_mp4,
      commands::scrub_cache,
      commands::job_cancel,
      commands::media_cache_info,
      commands::media_cache_clear,
      commands::media_cache_limit,
      commands::media_cache_open,
      commands::media_cache_evicted,
      commands::media_cache_of,
      commands::media_cache_remove_of,
      commands::remove_recoverably,
      commands::pack_write,
      commands::pack_manifest,
      commands::pack_unpack,
      commands::pack_verify,
      pawplayer::pawplayer_open,
      commands::file_fingerprint,
      commands::file_oshash,
      commands::file_sha256,
      commands::relink_search,
      commands::stash_key_set,
      commands::stash_key_clear,
      commands::stash_key_present,
      commands::stash_graphql,
      commands::stash_thumb,
      commands::stash_funscript,
      commands::stash_oshash,
      commands::stash_download,
      buttplug::commands::bp_start,
      buttplug::commands::bp_shutdown,
      buttplug::commands::bp_scan,
      buttplug::commands::bp_devices,
      buttplug::commands::bp_linear,
      buttplug::commands::bp_stop_all,
      buttplug::commands::bp_beat,
      stopkey::stop_key,
      models::models_info,
      models::models_scan,
      models::models_manifest,
      models::models_room,
      models::models_download,
      models::models_import,
      models::models_verify,
      models::models_cancel,
      models::models_remove,
      models::models_changed,
      portable::runtime_status,
      portable::runtime_unpack,
      portable::runtime_remove,
      gpu::gpu_probe,
      models::open_url,
      update::update_check,
      update::update_download,
      update::update_restart,
    ]);
  // before the page loads: where it gets videos from (media_http.rs; src/lib/media-url.js)
  #[cfg(unix)]
  let builder = match media_http::Media::start() {
    Ok(m) => {
      // without that renderer WebKit never reports the frames a video shows: the page looks itself (src/lib/frame-callbacks.js)
      let poll = std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").is_ok_and(|v| v != "0");
      let js = format!("window.__PAW_OS__ = {:?}; window.__PAW_MEDIA__ = {:?}; window.__PAW_POLL_FRAMES__ = {poll};", std::env::consts::OS, m.base());
      builder.plugin(tauri::plugin::Builder::<tauri::Wry>::new("media-http").js_init_script(js).build())
    }
    Err(e) => {
      eprintln!("no video server, so no video will play: {e}");
      builder
    }
  };
  let app = builder
    .build(context)
    .expect("error while running Pawscript");
  app.run(|_app, _event| {
    // the graceful path (after a crash or a kill the tracker sees its stdin end). The window is gone; the single-instance lock goes
    // first, so a new start of the app does not hand itself to this process while it waits for the tracker (sidecar::GRACE at most)
    if let tauri::RunEvent::Exit = _event {
      tauri_plugin_single_instance::destroy(_app);
      _app.state::<sidecar::Running>().shutdown();
    }
    // macOS delivers "Open With" / file-association opens as an event, not argv.
    #[cfg(target_os = "macos")]
    if let tauri::RunEvent::Opened { urls } = &_event {
      let paths = urls.iter().filter_map(|u| u.to_file_path().ok()).map(|p| files::path_str(&p)).collect();
      app::deliver(_app, paths);
    }
  });
}

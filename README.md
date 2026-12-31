# Pawscript

Pawscript makes funscripts from video. It follows the motion in the picture and turns it into strokes. It also has the tools to check, correct and shape them. It works on 2D animation, 3D animation and live action.

**Free. Open source. Offline.** For adults only (18+).

| Download for Windows 10 and 11 | |
|---|---|
| **[Installer (.msix)](https://github.com/openvalence/Pawscript/releases/download/v0.3.1/Pawscript-0.3.1-windows-x64.msix)**, recommended | Checks for a new version at start and installs it with one button. Windows removes it cleanly |
| **[Portable zip](https://github.com/openvalence/Pawscript/releases/latest/download/Pawscript.zip)** | One folder. Extract it and start `Pawscript.exe` |

| Download for Linux, 64-bit | |
|---|---|
| **[.deb](https://github.com/openvalence/Pawscript/releases/download/v0.3.1/Pawscript_0.3.1_amd64.deb)** | Ubuntu 24.04, Debian 13 or newer |
| **[.rpm](https://github.com/openvalence/Pawscript/releases/download/v0.3.1/Pawscript-0.3.1-1.x86_64.rpm)** | Fedora |
| **[.pkg.tar.zst](https://github.com/openvalence/Pawscript/releases/download/v0.3.1/pawscript-bin-0.3.1-1-x86_64.pkg.tar.zst)** | Arch and systems based on it |

[Website](https://pawscript.app/) · [Guide](docs/guide/README.md) · [Quick start](docs/guide/quick-start.md) · [All releases](https://github.com/openvalence/Pawscript/releases) · [Discord](https://discord.gg/ETq8u4Wm5k) · [Report a problem](https://github.com/openvalence/Pawscript/issues) · [Build from source](#build-from-source)

[![A video is opened, its shots are found, and the tracker draws the script on the timeline](docs/guide/img/readme-film.webp)](https://pawscript.app/)

- **Free**: No account, no trial, no ads and no paid version.
- **Open source**: The source code of the program is in this repository, under the GPL-3.0-or-later.
- **Offline**: Tracking, playback and editing run on the PC. Pawscript goes online to download its runtime and models, and to check for a new version. No video, script or statistic is sent anywhere. If you connect a Stash server or a Valence hub of your own, it talks to that too. [Privacy](#privacy) lists every connection.

## How it works

1. Open a video. **Detect** finds the cuts and divides the video into shots.
2. Press **Flow track** for a first pass over the whole video. Nothing has to be painted for it.
3. For a shot that matters, paint two or three parts on one frame and press `T`. **Fusion track** follows the parts and turns their motion into one stroke.
4. Watch the shot and correct it. If it is upside down, press `F`.
5. Shape it with modifiers, such as slaps, throbs and pull outs, and set how deep each act goes.
6. Publish. Pawscript writes the `.funscript` files beside the video, or one `.paw` file with the video, its scripts and the project.

A tracked shot stays adjustable, and tracking it again keeps the adjustments. The result is a draft until a person has checked it.

**Flow track** runs at 37x real time on an NVIDIA RTX 4090, so one hour of video takes under 2 minutes, after about 6 minutes for finding the shots. A Radeon RX 9070 XT takes 14 minutes for both. This was measured on live action videos.

Scripts also play on devices from inside the program, over Bluetooth, serial and HID. `Shift+Esc` stops the device at once.

## What it needs

- Windows 10 or 11, 64-bit. The installer needs Windows 10 version 2004 or newer. No admin rights are needed.
- Or Linux, 64-bit: Ubuntu 24.04, Debian 13 or newer, Fedora or Arch. Tracking needs an NVIDIA card there.
- For **Fusion track** and the other models, one of these graphics cards with 6 GB of video memory:
  - NVIDIA GTX 16xx, RTX 20xx or newer, with driver 580 or newer.
  - AMD Radeon RX 7000 or RX 9000, or a Radeon 780M or 760M, with Adrenalin 26.11.2 or newer.
- For the first download, 5.4 GB with an NVIDIA card or 6.7 GB with an AMD card. It takes 7 GB or 11 GB on the disk.

Without a supported card, the editor, playback, **Flow track** and publishing still work. [Install and requirements](docs/guide/requirements.md) has the details.

Pawscript is in early access. Mac is planned next.

## Build from source

This needs Node 22 or newer (the device client and its tests use the global `WebSocket`) and Rust 1.94 or newer (`rust-version` in `src-tauri/Cargo.toml`). The waveform, thumbnails, exact frames and proxies also need `ffmpeg` and `ffprobe`, on `PATH` or named by `PAWSCRIPT_FFMPEG` and `PAWSCRIPT_FFPROBE`. Without them the app runs, and media commands reject with `ffmpeg_missing`.

```powershell
npm ci
npm run tauri dev          # the app (vite on 5173 + the Rust backend)
npm run dev                # front end only, in a browser, with the mock backend

# tracker sidecar (optional; uv fetches Python 3.12 and the deps on first run)
uv sync --project trackers                                                  # base trackers (CPU)
uv sync --project trackers --extra sam2 --extra describe --extra tapnext    # ML extras, see trackers/README.md
```

The front is Svelte 5 with Vite, in a Tauri 2 shell written in Rust. The tracker is a Python process beside it (`trackers/`). [docs/BUILDING.md](docs/BUILDING.md) covers the release build, the models and the runtime.

Tests: `npm run check` (plain `node --test`, globs `test/**/*.test.mjs`), `npx vite build`, `cargo test`
in `src-tauri/`, and `uv run --project trackers pytest trackers/tests -m "not gpu"`, which needs the ML extras above.
How the code is laid out, and the rules for tests: [src/ARCHITECTURE.md](src/ARCHITECTURE.md).

## Privacy

**No telemetry: online only to download the runtime and models, check for an update (Settings > Updates) or reach your own Stash server or Valence hub.** (The same sentence is in Help > About.)

- No telemetry, no crash reporting, no usage statistics sent anywhere, no account, no license check.
  The usage log (Help > Usage report / Clear usage log: the commands and tracking actions you use, last 5000 plus
  counts) is local: localStorage keys `usage.log` / `usage.counts` in the WebView2 profile below; nothing reads it but you.
  The same events, in more detail (commands and how they were started, undo, tracker runs, effects, marks,
  settings, toasts, panels and dialogs, playback, a heartbeat each minute), go to one local JSONL file per day
  (`usage-YYYY-MM-DD.jsonl`, table below) for `node dev/usage-report.mjs`. Setting `usage.log` = false stops both.
- One thing happens without being set up or clicked: the installed app (the MSIX) asks pawscript.app for the newest
  version when it starts, at most once a day. It only tells you; nothing is downloaded until you say so. Turn it off with
  Settings > Updates > "Check for updates at start". The portable zip has the same setting, off by default.
- The app goes online for models (item 6) and updates (item 7), and connects to two servers of your own once you set them
  up: a Valence hub (item 5) and a Stash server (item 8). Nothing else leaves this machine.
  Every connection the app or its helpers make, in full:
  1. **Webview to backend**: Tauri IPC. The webview CSP is
     `connect-src 'self' ipc: http://ipc.localhost asset: http://asset.localhost ws: wss:`
     (`src-tauri/tauri.conf.json`): the only socket the webview opens is item 5's. Tauri's `http`, `shell` and `fs`
     plugins are not enabled; the updater plugin is, for the Rust side only (no webview permission).
     **The window itself** is WebView2, the Microsoft Edge engine that is part of Windows. By default it asks Microsoft for its
     settings at start, downloads component updates after a minute, looks for a proxy on the network and reports its own
     crashes to Microsoft. If the PC uses a well-known DNS server (1.1.1.1, 8.8.8.8), it may also ask that provider over https.
     Pawscript switches all five off (`additionalBrowserArgs` in `src-tauri/tauri.conf.json`). It also
     blocks the lookup of names under 13 service domains of Microsoft and Google. Measured on 2026-12-25 in two sessions: while
     opening, playing, editing, tracking, publishing and standing idle, the app and its child processes sent nothing to another machine.
     `node dev/net-check.mjs` repeats the measurement, and `test/webview-args.test.mjs` keeps the switches. One trace of the
     engine is left: at start it opens a UDP socket to an address of Microsoft (`2603:1020:201:10::10f`, port 443) to see whether the
     PC has a route for IPv6, and closes it without sending a packet. A firewall may list it. Windows updates the
     engine through its own service (Microsoft Edge Update), which runs with or without Pawscript.
  2. **Device playback** (`packages/device/buttplug`, Device panel > Connect): a Buttplug server
     runs inside the app process and talks to toys over Bluetooth LE (btleplug), serial and HID. It
     listens on no port, starts only when you press Connect, and stops with the window. Scanning reads
     device names and addresses to drive the toy; they are shown in the panel and stored nowhere.
  3. **Tracker sidecar** (`trackers/`): a child process on stdin/stdout, no sockets. In the installer and the zip its Python
     refuses to connect to any other machine (`dev/share/sitecustomize.py`, below).
  4. **ffmpeg / ffprobe**: child processes. Your videos are opened with `-protocol_whitelist file`, so a playlist inside a file cannot make ffmpeg
     go online. **Open in PawPlayer** starts PawPlayer, a separate
     program, with the paths of the video and of a temporary copy of the script.
  5. **Valence playback** (`src/lib/valence/`, Device panel > Valence hub > Connect): plays the script to a Valence
     hub (the owner's machine protocol) in sync with the video, over a WebSocket to the address and port you type
     (`ws://host:port/`, subprotocol `valence.v1`). Opened only on Connect, closed on Disconnect; it reconnects by
     itself after a drop but never resumes motion. It sends this install's random 8-byte instance id, the name
     `Pawscript`, a paired token once the hub has granted one, and the motion; the hub's catalog is cached in the
     WebView2 profile's localStorage. Guide: `docs/guide/playback.md`.
  6. **Models and the runtime** (`src-tauri/src/models.rs`; Settings > Models, the first-start screen): HTTPS GET requests
     to the Pawscript models server, `https://dl.openvalence.org/pawscript/v1/` (`MODELS_BASE_URL` in
     `src/features/models/logic.js`; the only host the shell downloads models from) for its `manifest.json` (Check for model updates) and for the files you picked (Download).
     Nothing is sent but the request itself (the server sees your IP address, the file asked for and the user agent
     `Pawscript/<version>`); no id, no cookie. Every file is checked against the SHA-256 in the manifest compiled into
     the app before it is kept; redirects are not followed. Bringing files you already have (Choose files…, a drop)
     needs no network.
  7. **Updates** (`src-tauri/src/update.rs`; Help > Check for updates, Settings > Updates): the official Tauri updater
     asks GitHub for `https://github.com/openvalence/Pawscript/releases/latest/download/latest.json` (GitHub serves it
     from its own download host, a redirect the updater follows), and on Download and install fetches the update named
     there, which is installed only when its signature matches the public key built into the app. Again nothing is
     sent but the requests.
     With every https connection of items 6 and 7, Windows may check that the server's certificate was not revoked. It then reads a list
     from the authority that issued it, in the name of `Pawscript.exe` and over port 80: `c.pki.goog` for `dl.openvalence.org`,
     `*.c.lencr.org` for `pawscript.app`, `ocsp.sectigo.com` for `github.com` (as of December 2026). Windows keeps the answer for some days.
     The installed app (the MSIX) asks `https://pawscript.app/Pawscript.appinstaller` instead, when you check
     and at its start (at most once a day, unless you turn it off). When you press Download and install, Windows fetches
     the package named there and installs it. Windows does not look for updates by itself: the file has no update settings.
  8. **Stash** (`src-tauri/src/stash.rs`; once you connect a server in Settings > Projects & tabs): GraphQL requests to
     `<your server>/graphql`, a scene's screenshot (`/scene/<id>/screenshot`), its funscript (`/scene/<id>/funscript`) and,
     when you open a scene whose file isn't reachable from this PC, its file (`/scene/<id>/stream`). They go only to the
     address you typed (http or https, usually your own LAN), with your API key as the `ApiKey` header. The key is kept in
     Windows Credential Manager (`Pawscript/Stash`), not in `settings.json`. Redirects are not followed. A download
     is checked against the scene's file in Stash (name, size, oshash), so a transcode Stash serves in its place is not kept.
     The requests run when you press Connect, use the Stash list, select a project card (a lookup by the video's oshash),
     open or publish a scene, save its details or remove an original, and at start when the Stash list is the pinned start
     page. The requests that change something in Stash save a scene's details (and create the tags, performers and studio
     Stash does not have), scan the Paw folder after Publish, set Stash's trash folder, set a scene's primary file and
     delete the original you chose to remove. The `.paw` itself is not uploaded: Publish writes it into the Paw folder,
     which may be on a network share.
- Downloads in a source checkout, all opt-in and all from the Python side: the sidecar's ML extras (`sam2`,
  `describe`, `tapnext`; `cotracker` never: not part of Pawscript, `docs/guide/cotracker.md`) fetch their checkpoints on first use into `trackers/.cache/` and
  `trackers/.models/` (`describe` only with `PAWTRACK_ALLOW_DOWNLOAD=1`; the app gets it in Settings > Models). The extras print each download's URL and license to the sidecar's stderr. The base
  trackers (`lk_box`, scene cuts, loop finder) download nothing. Sources and sizes: `trackers/README.md`.
  Installing an extra is the consent step. In the shared build (the installer and the zip) the bundled Python loads
  `dev/share/sitecustomize.py` at every start. It replaces `socket.getaddrinfo`, `socket.connect` and `socket.connect_ex`, so
  looking up or connecting to anything but this PC raises an error, and it sets the offline switches of the Hugging Face
  libraries. There the app's own downloader (item 6) is the only way in.

### Where the app writes

The app's rows are copied from `src-tauri/API.md`, "Where the app writes" (the source of truth, kept in
sync by `test/docs-thirdparty.test.mjs`; Help > About shows the real paths on your machine via
`app_paths()`); the last rows are the Python side's, which API.md does not cover. Folders are Tauri's per-app folders for the identifier `app.pawscript`,
which a source build has. The installer and the portable zip use `app.pawscript.portable` in its place.
Windows paths shown; macOS uses `~/Library/Application Support/app.pawscript` and
`~/Library/Caches/app.pawscript`; Linux `~/.config/app.pawscript`, `~/.local/share/app.pawscript`,
`~/.cache/app.pawscript`.

| What | Where |
|---|---|
| Settings blob | `%APPDATA%\app.pawscript\settings.json` |
| Recent files | `%APPDATA%\app.pawscript\recent.json` |
| Window size/position | `%APPDATA%\app.pawscript\window-state.json` |
| Autosave snapshots | `%LOCALAPPDATA%\app.pawscript\autosave\<id>\<ms>.pawproj` + `meta.json` + `runs.pawruns` (the tracker runs, rewritten only when they changed) |
| Projects page stills (one small JPEG per recent project, removed with its list entry, and one per video shown in a linked folder, kept) | `%LOCALAPPDATA%\app.pawscript\thumbs\<16 hex>-<ms>.jpg` |
| Projects page facts (what it read of each video and project: path, title, creator, performers, tags, length, status, note, the script's speed) | `%LOCALAPPDATA%\app.pawscript\library-facts.json` (the last 20,000), read again at the next start; safe to delete |
| Rolling backups of saved files | `%LOCALAPPDATA%\app.pawscript\backups\<16 hex>\<ms>-<name>` + `source.txt` (original path) |
| "Last written by us" hashes | `%LOCALAPPDATA%\app.pawscript\written.json` (≤2000 entries) |
| Usage log (setting `usage.log`, default on) | `%LOCALAPPDATA%\app.pawscript\usage-YYYY-MM-DD.jsonl` (one per day; `dev/usage-report.mjs` reads them) |
| Media cache (probe, peaks, thumbnails, proxies, scrub copies; cap: setting `media.cacheGb`, default 2 GiB) | `%LOCALAPPDATA%\app.pawscript\media-cache\<kind>-<hex>\` (2 GiB cap) |
| WebView2 profile (Tauri/Edge) | `%LOCALAPPDATA%\app.pawscript\EBWebView\` |
| Next to the user's files, only on save | the saved file itself; `name.bak` / `name.N.bak` (first overwrite of a file we did not write); a transient `.<name>.<random>.tmp` during each atomic write |
| Tracker runs of a project, only on save | `<project>.pawruns` beside the saved `<project>.pawproj` (every run: signals, channels, points, overlay frames; copy-on-write: a change appends what changed, so the last complete version always survives a crash or a forced close); `<project>.pawruns.<ms>.bak` when a runs file this session did not read or write (unreadable, or another project's) is about to be replaced; a version-1 `.pawruns` goes to the rolling backups (newest 2) when it is first rewritten as version 2 |
| Library (library mode: a project's files, one folder per video) | `%LOCALAPPDATA%\Pawscript\Library\<oshash>\` holding the `.pawproj`, `.pawruns`, `.pawhistory\`, `source.json`, and `media\` when the video was downloaded; outside `app.pawscript`, so the uninstaller's "delete app data" leaves it; settings.json `library.dir` (an absolute folder) moves it |
| Stash screenshots (library mode: the Projects page's Stash view) | `%LOCALAPPDATA%\app.pawscript\stash-thumbs\<scene id>-<t>.jpg` (one small JPEG per scene shown) |
| Stash downloads (opening a Stash scene whose file isn't reachable from this PC) | the library project's `media\` folder: the video, as `<name>.part` while it downloads (kept to resume) |
| Open in PawPlayer | `%USERPROFILE%\Pawscript Preview\<video name>.bean`: the current script, in a hidden folder. The next click writes it again; one over a day old is deleted at the next click or start. macOS and Linux: `preview` in the cache folder |
| Unreadable settings, kept | `settings.json.corrupt-<ms>` beside `settings.json` |
| Models (Settings > Models: Download, or files you bring, which are moved there; Remove deletes only the files the manifest names) | the models folder: `<app folder>\trackers\.cache\` and `.models\` (as before), or `.cache\` / `.models\` inside the folder you chose (setting `models.dir`); `<file>.part` while a download runs (kept for resuming) |
| Runtime download (a shared build released without `runtime.zip`; first-start screen) | `runtime.zip` (`runtime.zip.part` while downloading) beside `Pawscript.exe`, unpacked as the row below says and then deleted |
| An update (Help > Check for updates > Download and install; shared build) | `.setup\update\` (the update zip and what it holds, removed once applied), `Pawscript.exe` and `code.zip` replaced, the old exe kept as `.setup\Pawscript.old.exe` until the next start |
| The installed app (MSIX): everything the rows above and below put beside `Pawscript.exe` or in `<app folder>` | `%LOCALAPPDATA%\Packages\OpenValence.Pawscript_<id>\LocalCache\` (runtime, ffmpeg, tracker code, models). Windows deletes it on uninstall; the settings and the library stay |
| Shared build only, at its first start (`runtime.zip` / `code.zip` beside the exe) | `python\`, `trackers\pawtrack\`, `ffmpeg.exe`, `ffprobe.exe` and `.setup\` beside `Pawscript.exe`: unpacked once, again only when a zip's stamp changes (`portable.rs`) |
| Tracker sidecar (optional) | `trackers/.cache/` and `trackers/.models/` (model checkpoints, gitignored); `trackers/.venv/` (uv) |

Media results (probes, peaks, thumbnails, proxies) are never written next to a video: they live in the cache above. Next
to the user's files go only what a save writes: the funscripts, and the `.pawproj` with its `.pawruns` wherever the user
saves the project (often beside the video).

## Licensing

Pawscript is free and always will be. It is licensed under the GPL: anyone may share it, nobody may make it closed.
If someone sold it to you, you can get it free here: https://github.com/openvalence/Pawscript

- **The application and its code**: GPL-3.0-or-later, Copyright 2026 AtlanticTM (`LICENSE`, `NOTICE`). Source files
  carry no per-file license headers; `NOTICE` applies to the whole repository except the parts it names. The GPL does
  not allow a "may not be sold" clause, and needs none: whoever gets a copy may pass it on for free with its source.
- **File formats** (`.paw`, `.pawpack`, `.pawproj`, `.pawruns`, the funscript `metadata.pawscript` block): the specifications in
  `docs/formats/` are CC BY 4.0, and implementing the formats needs no license from this project, in open or closed,
  free or commercial software.
- **What you make is yours**: scripts, projects and packs belong to their author.
- Terms for the shared build (legal age only, no warranty, devices at your own risk, the source offer for the GPL components):
  `dev/share/TERMS.txt`.
- **Toy library**: the Machine panel's toy data (`src/features/machine/toys/library.json`) is third-party product data,
  not under the GPL. The public source and the public build ship it empty; the panel then offers generic and imported
  toys.

Every dependency and model with its license: `THIRD-PARTY.md`, and the texts themselves: `dev/share/LICENSES/`; where each idea and borrowed piece came from:
`PROVENANCE.md`.

## Map

| File | What |
|---|---|
| `pawscript-design-outline.md` | product intent (the stack section is obsolete; flows, UI, loops, safety nets stand) |
| `src/ARCHITECTURE.md` | front-end map, contracts, plug-in discovery, the `app` object, ports, keys, test rules |
| `src-tauri/API.md` | every native command, error codes, the write locations above |
| `trackers/README.md`, `trackers/PROTOCOL.md` | tracker sidecar: trackers, extras, licenses; JSONL contract |
| `PROVENANCE.md` | where ideas, conventions and borrowed code came from |
| `THIRD-PARTY.md` | every dependency, vendored asset and model, with license |
| `LICENSE`, `NOTICE` | GPL-3.0 text; what it covers and what it does not |
| `docs/formats/` | the public file format specifications (CC BY 4.0, free to implement) |

## About this copy

This is the public source of Pawscript. Prerequisites, the tracker sidecar, where each model comes from and what is not reproducible yet: [docs/BUILDING.md](docs/BUILDING.md).

# Pawscript on Linux (paw-vdb3): how it is built and tried

The packages of a release are built here. Tracking needs an NVIDIA card; there is no runtime for AMD cards yet.

- `Dockerfile`: the build, on Ubuntu 22.04 (glibc 2.35), the oldest system the packages support. Image `pawscript-linux`, sources and
  target folder in the volume of the same name.
- `sync.sh <branch>`: in the container, the branch and ButtplugIO into `/w`.
- `Dockerfile.arch`: the newest WebKitGTK, to run what the first one built. Both engines matter: what a system has is what the page runs on.
- `drive.py`: the real program on a virtual screen, driven through WebKitWebDriver, with a home folder of its own. The program has to be built
  with `VITE_EXPOSE_APP=1`.

Build in the container:

    VITE_EXPOSE_APP=1 npx tauri build --debug --no-bundle --config '{"build":{"beforeBuildCommand":"npm run build:only"}}'

## What Linux does differently

- WebKitGTK plays no video from a custom scheme: `src-tauri/src/media_http.rs` serves them on 127.0.0.1 (`src/lib/media-url.js`).
- The page's own fetch to that server is refused as mixed content: it reads through `asset:` (`readUrl`).
- NVIDIA's driver needs `WEBKIT_DISABLE_DMABUF_RENDERER=1` (a blank window without), and then no video frame is reported:
  `src/lib/frame-callbacks.js`. With it off, `VideoDecoder.isConfigSupported` also ends the page's process unless something has used the card
  before: `openGlFirst` there.
- No `device-pixel-content-box`: `src/ui/kit/device-size.js`.
- The picture's size can come after `loadedmetadata`: `src/features/video/player.svelte.js`.
- A `**` scope reaches no absolute path: `src-tauri/tauri.linux.conf.json` has `/**` too.
- MP4 needs GStreamer's "good" plugins (`qtdemux`); ffmpeg has to be 5.1 or newer (`-fps_mode`).

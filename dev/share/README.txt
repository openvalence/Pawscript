PAWSCRIPT (early access)
========================

Pawscript makes funscripts from video. It follows the motion in the picture and turns it into strokes, and it has the
tools to check, correct and shape them. It is free and open source, and it works without an internet connection once its
runtime and models are downloaded. Published by OpenValence. Website: https://pawscript.app
Questions and help: https://discord.gg/ETq8u4Wm5k

Made for explicit content: legal age only. Using Pawscript means you accept TERMS.txt (short: no warranty, devices at
your own risk, the panic stop is Shift+Esc or Pause, what you make is yours, nothing leaves your PC except to a server
of your own that you connect).

New here? Help > Quick start in the app goes from a video to a written .funscript. The whole guide is in the Guide
folder beside this file (plain text: quick-start.md first, troubleshooting.md when something does not work).


WHAT YOU NEED
-------------
- Windows 10 or 11, 64-bit. No admin rights, no Python or CUDA install.
- For Fusion track, masks and the tagger, one of these cards. 6 GB of video memory is enough for the default settings.
  NVIDIA: GTX 16xx / RTX 20xx or newer, up to RTX 50xx, with driver 580 or newer.
  AMD: Radeon RX 7000 or RX 9000, or Radeon 780M / 760M, with Adrenalin 26.11.2 or newer.
  Older cards (GTX 9xx, GTX 10xx, Titan V, RX 6000) are not covered: the tracker tests your card at start and tells you
  when it cannot use it; the editor, playback and Flow track still work.
- Disk space for the runtime and the needed models: 7 GB with an NVIDIA card (5.4 GB to download), 11 GB with an AMD
  card (6.7 GB to download). Keep another 4 GB free while it sets up, and 5 GB for the optional models.
- The folder on a local drive, in a folder of its own, with a short path, and NOT inside OneDrive, Dropbox, Google
  Drive or iCloud (on many PCs Desktop and Documents ARE OneDrive). Good: C:\Pawscript or D:\Pawscript.


GETTING IT
----------
Two downloads, both from https://github.com/openvalence/Pawscript:
- The installer, Pawscript-<version>-windows-x64.msix (recommended). Windows installs and removes it, it looks for a new
  version when it starts, and one button installs the update. It needs Windows 10 version 2004 or newer.
- The portable zip. This file comes with it. Everything stays in one folder that you can move.

The portable zip:
1. Extract it into a folder of its own, like C:\Pawscript (see above).
2. Double-click Pawscript.exe. It is signed, but Windows can still say "Windows protected your PC" about a signature it
   has seldom seen. If your copy came from the page above, click More info, then Run anyway.
3. The first start shows the graphics card it found and one recommended download with its size: the runtime (Python,
   PyTorch, ffmpeg; 2.4 GB, or 3.6 GB for an AMD card) and the models for that card. Press Download. Every file is
   checked, the runtime is unpacked, and Pawscript opens by itself. "Choose what to download" has the full list and the
   folder for the models. After an interrupted download, press "Continue the download" at the next start.

If the folder already holds runtime.zip.001 and parts.txt, it is a full copy for a PC without internet: nothing is
downloaded. The first start joins the .001 / .002 parts, checks and unpacks them, and deletes the parts and runtime.zip.
If a part is missing or damaged, the window names it. Copy that part again and start Pawscript again.

Pawscript refuses to set itself up on a network share, in a folder it cannot write, or in a synced folder, and says so.

If setup fails:
- Start Pawscript again: the setup carries on by itself and cleans up after a failed try.
- Still failing: move the folder to C:\Pawscript and start it again.
- If Windows Security's "Controlled folder access" or an antivirus blocks Pawscript.exe, allow it there.
- If the window stays blank, install the "Evergreen WebView2 Runtime" from Microsoft (Windows 11 already has it).
- Still stuck: report it (below) with the line after "Details:" in the window.


YOUR PROJECTS
-------------
Nothing to save by hand: every change is written beside the video about a second after it:
  <video name>.pawproj      the project
  <video name>.pawruns      the tracker runs (can be about 120 MB)
  <video name>.pawhistory\  undo history, checkpoints and commits
Keep these with the video. Ctrl+S makes a commit (a point you can go back to, with a note). The .funscript beside the
video is written only when you Publish (Ctrl+Alt+S): v1, v2, ...
A project can live in Pawscript's library instead (Settings > Projects & tabs > New projects go). Nothing is written beside
the video then, and Publish writes one .paw file, the video with its scripts, into the Paw folder you choose there.


REPORTING A PROBLEM
-------------------
Help > Copy bug report (also on the crash screen) copies what went wrong, with your version, Windows and graphics
card, to the clipboard; nothing is sent by itself. It contains no file names, paths, project names or tags. Paste it
into a new issue at https://github.com/openvalence/Pawscript/issues (issues there are public), with what you did just before.


UPDATING
--------
Help > Check for updates shows what is new. Download and install replaces Pawscript.exe and code.zip in this folder, then
Restart starts the new version (it writes your projects first). In the installed app, Windows installs the new package.
A new runtime, when a version needs one, is downloaded at its first start.
By hand also works: close Pawscript and copy the new files over the ones in your folder. VERSION.txt says which build
you have. Your settings, projects and models are never touched.


WHERE YOUR DATA IS
------------------
- Projects and funscripts: beside your videos (above), or in the library: %LOCALAPPDATA%\Pawscript\Library
- Settings, recent projects, window position: %APPDATA%\app.pawscript.portable
- Logs that never leave your PC (usage, fix log, feedback notes), the part finder's labels, thumbnails, autosaves,
  media cache and the app window's browser data: %LOCALAPPDATA%\app.pawscript.portable
- The runtime and the models: in the Pawscript folder (python\, trackers\), or the models in the folder you chose
  (Settings > Models). The installed app keeps them in
  %LOCALAPPDATA%\Packages\OpenValence.Pawscript_<id>\LocalCache

Uninstall: delete the Pawscript folder, or remove the installed app in Windows Settings (Windows then deletes its
LocalCache folder). Your projects, library, settings and logs stay; delete the folders above to remove them.


WHAT GOES ONLINE
----------------
- Download: the runtime and the models you pick, from the Pawscript models server.
- Check for updates (Help menu): GitHub; at start only if you turn it on. The installed app asks pawscript.app, also by
  itself when it starts, at most once a day; Settings > Updates turns that off.
- Your own Stash server and your own Valence hub, if you set one up.
The bundled Python cannot open a network connection at all. TERMS.txt, section 6, says what is sent.


WHAT'S IN THE FOLDER
--------------------
Pawscript.exe               the app
code.zip                    the tracker code; unpacked into trackers\pawtrack
python\, ffmpeg.exe, ffprobe.exe
                            made by the first start from the runtime: Python 3.12 + PyTorch 2.15.0 (CUDA 13.2, or
                            ROCm 10.2 for AMD) + ffmpeg / ffprobe 8.1.1 (gyan.dev, GPL)
trackers\.cache, .models    model weights: SAM 2.1, TAPNext++, Hydra 3.5, V-JEPA 2.1
*.001, *.002, parts.txt     full copy only: the biggest files in parts, and the list of them
Guide\                      the user guide (Markdown; quick-start.md, troubleshooting.md, ...)
Sample\                     the sample project (also Help > Open the sample project)
.setup\                     made by the first start: which runtime.zip / code.zip are unpacked
VERSION.txt                 which build you have
LICENSE, NOTICE, TERMS.txt  Pawscript's license (GPL-3.0-or-later) and terms
LICENSES\, LICENSES-SUMMARY.txt   everyone else's licenses


KNOWN LIMITS
------------
- With no supported card the app still runs: the editor, playback, Flow track and Optical flow (box), which follows one
  painted part, work on the processor. SAM 2.1, TAPNext++, the tagger and the picture model of Flow track need the card.
- CoTracker3 is not included (its license is non-commercial only); TAPNext++ is the point tracker. See
  Guide\cotracker.md.
- Each tracker run loads its model first (a few seconds).
- Video memory: the default tracker settings use about 4 GB; the 512 TAPNext++ model (Settings > Tracking > Model input
  size) about 8-9 GB. The app caps itself to your card and says when something does not fit.
- Moving the whole folder is fine; do not move files inside it.
- Device playback and the Valence hub link are early: keep the panic stop (Shift+Esc or Pause) in mind.


LICENSE
-------
Pawscript is free and always will be. It is licensed under the GPL: anyone may share it, nobody may make it closed.
If someone sold it to you, you can get it free here: https://github.com/openvalence/Pawscript
Source code, including the written offer for the GPL parts made by others: TERMS.txt, section 8.

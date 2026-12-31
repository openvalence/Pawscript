# Questions and answers

This page has short answers to what people ask before and after they install Pawscript. Each one links to the page with the details.

## Before you install

**Price**
: Free. There is no paid version, no trial, no subscription, no watermark and no advertising. Pawscript is open source under the GPL-3.0-or-later, so anybody may use, change and share it, and a changed version that is passed on has to stay open too. The [source](https://github.com/openvalence/Pawscript) is public.

**Account**
: None. Pawscript has no sign-up, no login and no license key.

**Privacy**
: Everything runs on your PC, and no video, script or title is sent anywhere. Pawscript goes online for its downloads and for the update check. [What goes online](offline.md) lists every address and shows how to check it.

**Who it is for**
: People who make funscripts, or want to start. Pawscript is made for adult videos and for users who are at least 18 and of legal age. It works on 2D animation, 3D animation and live action.

**What it does by itself**
: It finds the cuts, follows the motion and writes a first script. You check the direction and the depth, correct what is off, shape the result and publish it. Pawscript has no batch mode and publishes nothing by itself.

**Is the result finished**
: A first pass is a start and not a finished script. An untouched quick pass reaches a turn score of 0.82 on 32 clips from the six live action videos of a public benchmark. Pawscript never learned from them. On 18 animated videos that it was never tuned on, the score is 0.57 for 3D and 0.43 for 2D. A score of 1.00 matches the turns of a script made by a person. [Why a person still checks](how-it-works.md#why-a-person-still-checks) explains the difference.

**How long it takes**
: On an NVIDIA RTX 4090, one hour of video takes about 6 minutes to find the shots and under 2 minutes for the quick pass. A Radeon RX 9070 XT takes 14 minutes for both. Correcting and shaping usually take longer than that and depend on the video. [How fast it is](speed.md) has the details.

**Time saved against scripting by hand**
: Not measured. The trackers place the turns, and what is left is direction, depth and the shots they got wrong. That is little work on a steady shot and more on fast or hidden motion. [Try it on a video you have scripted](editing.md#try-it-on-a-video-you-have-scripted) shows it for your own kind of video.

**Experience with scripting**
: Not needed. The [quick start](quick-start.md) goes from a video to a published script, and `F1` shows help in the program. **Open the sample project** in the Help menu has a finished script to look at.

## The PC

**Windows**
: Windows 10 or 11, 64-bit. The installer needs Windows 10 version 2004 or newer. No admin rights are needed.

**Linux**
: Ubuntu 24.04, Debian 13 or newer, Fedora and Arch, 64-bit. Tracking needs an NVIDIA card there. See [Install on Linux](requirements.md#on-linux).

**Mac**
: Not yet. It is planned next.

**NVIDIA cards**
: GTX 16xx, RTX 20xx and newer, with driver 580 or newer. Everything works on them. GTX 10xx and older cards run the program without the trackers that need a card.

**AMD cards**
: Radeon RX 7000 and RX 9000, with Adrenalin 26.11.2 or newer. Everything works on them. The Radeon 780M and 760M work after [one setting](requirements.md#choose-what-to-download). RX 6000 and older cards run the program without the trackers that need a card.

**Laptops**
: They follow the same list of cards. If the laptop has only the graphics of its processor, it counts as a PC without a supported card, except with a Radeon 780M or 760M. On a small screen, set **Density: compact** and fold the panels you do not read.

**No supported card**
: Opening, playing, editing, detecting shots, review, publishing and device playback work on every PC. **Flow track** works too, on the processor and without its picture model. Parts can be painted, and **Track part** follows one of them by its motion. **Fusion track**, masks, **Suggest** and **Describe** need a card. [Script without a supported card](tracking.md#script-without-a-supported-card) has the steps.

**Video memory**
: 6 GB is enough for the default settings. If a job does not fit, it stops and a message says so. See [Out of video memory](troubleshooting.md#out-of-video-memory).

**Disk space**
: 7 GB with an NVIDIA card and 11 GB with an AMD card, and 4 GB more while the first start unpacks. The optional models take about 5 GB. They can be put on [another drive](requirements.md#models-later).

**Installing on a PC without internet**
: Set up the portable zip on another PC and copy the whole folder. [A PC without internet](requirements.md#a-pc-without-internet) has the steps.

## Download and update

**Two downloads**
: The installer and the portable zip hold the same program. The installer is recommended, because it starts from the Start menu, looks for new versions and is removed like any other app. The zip is for keeping the program in one folder that can be moved. See [Install](requirements.md#install).

**Changing from one to the other**
: Both use the same settings and the same projects, so nothing has to be copied. Each of the two keeps a runtime and models of its own, so they are downloaded again, unless the models are in a folder you chose. Only one of the two can run at a time. See [Change from the zip to the installer](requirements.md#change-from-the-zip-to-the-installer).

**Why the first start downloads so much**
: The program is small. The large part is the runtime, which runs the trackers on your card, and the models. They are downloaded once, 5.4 GB for an NVIDIA card and 6.7 GB for an AMD card.

**Windows protected your PC**
: Windows shows this for a program it has seldom seen. Check that the file came from the [releases page](https://github.com/openvalence/Pawscript/releases), then press **More info** and **Run anyway**. See [If Windows warns](requirements.md#if-windows-warns).

**Updates**
: The installed app asks for a new version at start, at most once a day, and shows a message if there is one. The portable zip asks when you press **Check for updates** in the Help menu. In both, **Download and install** fetches the new version, and nothing is installed before that. Projects, settings and models stay. See [Updates](requirements.md#updates).

**Uninstalling**
: Remove Pawscript in the Windows list of apps, or delete the portable folder. The runtime goes with it, and so do the models unless they are in a folder you chose. Your scripts, projects, library and settings stay. See [Removal](requirements.md#removal) and [the settings folder](files.md#the-settings-folder).

## Videos

**Video formats**
: `mp4`, `m4v`, `mkv`, `webm`, `mov`, `avi`, `wmv`, `ts`, `m2ts`, `mts`, `mpg`, `mpeg`, `flv` and `3gp`. If a file opens but cannot be played, press **Make playable proxy**. The proxy is a copy for playback, and tracking reads the original.

**VR videos**
: They open as the flat picture that is in the file, with both eyes in it. Pawscript has no VR view and does not straighten the curved picture. To work on one eye, zoom in on it with the wheel and paint the parts there. The script is an ordinary `.funscript` with the name of the video.

**Length of a video**
: There is no set limit. A long video takes more time and more disk space for its tracker runs. A filmed take of many minutes is easier to correct when it is [divided at each change of position](live-action.md#2-find-the-cuts-and-divide-long-takes).

**Streaming sites**
: Not supported. Pawscript opens video files. The only place it loads a video from is [your own Stash server](library.md#stash).

**Changes to the video**
: None. Pawscript reads the video, and writes its own files into the library or beside it. Only the library offers to remove an original after publishing, and it does nothing without your choice. See [A project in the library](publish.md#a-project-in-the-library).

## Scripts and sharing

**Script formats**
: Pawscript opens and writes `.funscript`. It can also pack the video, its scripts and the project into one [`.paw` file](publish.md#the-paw-file), and write a [bean](publish.md#a-bean) for players that read it.

**Scripts from other programs**
: They can be opened and edited like your own. If one lies beside the video, choose **Edit** to work on it or **Reference** to compare with it. Before the first write over it, a copy is kept as `.bak`. See [Bring in an existing script](library.md#bring-in-an-existing-script).

**Multi-axis scripts**
: Each axis has a lane of its own and its own file, such as `clip.roll.funscript`. Surge, sway, twist, roll and pitch can be read from a tracked shot with **Secondary axes from the run**, and every axis can be edited by hand. See [Other axes](editing.md#other-axes).

**Watching the finished script**
: Any program that plays funscripts can use the file, as long as the script and the video have the same name and lie in the same folder. Pawscript plays it too, on the screen and [on a device](playback.md). [PawPlayer](https://github.com/openvalence/PawPlayer/releases/latest), a player from the same project, plays it too. It is an early version, for Windows and for 64-bit Android phones.

**Playing on a device**
: Pawscript plays the stroke on toys over Bluetooth, USB and serial, through Buttplug, and on Valence hubs. It does not play vibration or rotation on a toy. `Shift+Esc` stops the device. Read [Before a device moves](playback.md#before-a-device-moves) first.

**Sharing a script**
: Send the `.funscript` to somebody who has the same video, and a `.paw` to somebody who does not. Do not send the `.pawproj`. Players cannot read it, and it holds the full path of your video, which often has your Windows user name in it. A `.paw` holds no paths. See [What to share](publish.md#what-to-share).

**Rights to a script**
: Yours. Scripts, projects and packs belong to the person who made them, and may be shared or sold. The license covers the program and not what you make with it.

## When something is wrong

**The script is inverted**
: Put the playhead in the shot and press `F`. The tracker cannot tell in from out, so this is the first thing to check in every shot. [When a track is wrong](fix-tracking.md) lists the other faults by what they look like.

**The program does not work as it should**
: If the status bar shows a warning, point at it to read the cause. [Troubleshooting](troubleshooting.md) is sorted by symptom, and [Messages](messages.md) explains the exact words of a message.

**Lost work**
: Changes are written to the project about a second after you make them. `Ctrl+Z` still works after the project was closed. **Checkpoints** in the File menu brings back an earlier state. See [Go back to an earlier state](library.md#go-back-to-an-earlier-state).

**Where to get help**
: Ask on the [Discord server](https://discord.gg/ETq8u4Wm5k), or open an [issue on GitHub](https://github.com/openvalence/Pawscript/issues). Issues are public. [Report a problem](troubleshooting.md#report-a-problem) shows what to put in one.

## Next

- [Quick start](quick-start.md): make a first script.
- [How it works](how-it-works.md): from the picture to the stroke.
- [Install and requirements](requirements.md): what the PC needs.

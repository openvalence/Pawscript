# Install and requirements

This page takes a PC from nothing to a running Pawscript. It covers what the PC needs, the two downloads, the first start, updates, removal and the move to another PC.

In short:

1. [Check the graphics card](#graphics-cards). Without a supported one, the editor and **Flow track** still work.
2. Download the file that ends in `.msix` from the [newest release](https://github.com/openvalence/Pawscript/releases/latest), open it and press **Install**.
3. Start Pawscript and press **Download**. It fetches 5.4 GB for an NVIDIA card and 6.7 GB for an AMD card, once.
4. Take the tour, which makes a [first script](quick-start.md) on a sample clip.

Pawscript is free and open source. It has no account, no license key and no paid version.

## What the PC needs

| Part | Needed |
|---|---|
| Windows | Windows 10 or 11, 64-bit. The installer needs Windows 10 version 2004 or newer |
| Linux | Ubuntu 24.04, Debian 13 or newer, Fedora or Arch, 64-bit. See [On Linux](#on-linux) |
| Graphics card | See [the list below](#graphics-cards). The editor also runs without a supported card |
| Video memory, the memory on the graphics card | 6 GB is enough for the default settings |
| Disk, NVIDIA card | 5.4 GB to download, 7 GB on disk |
| Disk, AMD card | 6.7 GB to download, 11 GB on disk |
| Disk, no supported card | 2.4 GB to download, 4 GB on disk |
| Disk, setup | 4 GB more while the first start unpacks |
| Disk, optional models | About 5 GB more, and another 5.3 GB for taggerine |

Nothing else has to be installed first, and no admin rights are needed. If the window stays blank on Windows 10, a part of Windows named WebView2 is missing. [Pawscript does not start](troubleshooting.md#pawscript-does-not-start) says how to get it.

To see which card a PC has, open the Windows Task Manager, then **Performance**, then **GPU**. It shows the name of the card and its dedicated GPU memory.

## Graphics cards

| Card | What runs |
|---|---|
| NVIDIA GTX 16xx, RTX 20xx or newer, up to RTX 50xx, driver 580 or newer | Everything |
| AMD Radeon RX 7000 or RX 9000, Adrenalin 26.11.2 or newer | Everything |
| AMD Radeon 780M or 760M, Adrenalin 26.11.2 or newer | Everything, after **Use the AMD runtime** is pressed on [the first start](#the-first-start) |
| NVIDIA GTX 10xx, GTX 9xx, Titan V, or older | Only what is listed under [Without a supported card](#without-a-supported-card) |
| AMD RX 6000 or older | Only what is listed under [Without a supported card](#without-a-supported-card) |
| Intel, or no graphics card | Only what is listed under [Without a supported card](#without-a-supported-card) |

The driver is the program from NVIDIA or AMD that runs the card. If it is older than the table says, get a new one from the NVIDIA or AMD website, and restart the PC after it is installed.

The table applies to laptops as well. Many laptops have an NVIDIA or AMD card beside the graphics of the processor, and Pawscript then uses the card.

> **Note:** A card with 4 GB is too small for the default settings of **Fusion track**, which ask for 3.8 GB while 1 GB of the card is kept free. [Out of video memory](troubleshooting.md#out-of-video-memory) has the values to lower. **Flow track** needs less.

Pawscript tests the card when it starts. If it cannot use the card, the status bar reads **GPU trackers off**, and pointing at that line shows the reason.

### Without a supported card

These work:

- Opening, playing and editing
- Detecting shots, and painting parts with **Groups** (`Tab`)
- **Flow track**, which makes a draft of the whole video
- **Optical flow (box)**, which follows one painted part. **Track part** (`Ctrl+T`) runs it
- Review, publishing and device playback

These need a card:

- **Fusion track** (`T`)
- Painted parts that are followed as an area (SAM 2.1), and the grow brush
- **Suggest** and **Describe**, which use the tagger to name parts and acts
- The picture model that **Flow track** uses on live action, and on 3D animation to check the direction

[Script without a supported card](tracking.md#script-without-a-supported-card) shows how to finish a script with what is left.

> **See also:** [How fast it is](speed.md), [Tracking does not start](troubleshooting.md#tracking-does-not-start)

## Install

Use the installer unless you want to keep the program in a folder of your own. The installed app looks for new versions by itself and installs them with one button, and Windows removes it cleanly.

| | Installer, recommended | Portable zip |
|---|---|---|
| File | `Pawscript-<version>-windows-x64.msix` | `Pawscript.zip` |
| Good for | Most people | One folder that can be moved or carried on a drive |
| Update check | At start, at most once a day | When **Check for updates** is pressed |
| Double-click on a `.pawproj` or `.paw` | Opens it in Pawscript | Asks which program to use, until you choose one |
| Removal | From the list of apps in Windows | Delete the folder |

Both hold the same program, and both are signed. They read the same settings and the same projects, and only one of them can run at a time. The [releases page](https://github.com/openvalence/Pawscript/releases) has both files.

### With the installer

1. On the page of the [newest release](https://github.com/openvalence/Pawscript/releases/latest), open **Assets** and download the file that ends in `.msix`. It is about 83 MB.
2. Double-click it. Windows opens a window with the name Pawscript, the publisher and the version.
3. Press **Install**. No admin password is needed.
4. If Pawscript does not open by itself, start it from the Start menu.

Windows also lists what the program may use. "Uses all system resources" is the line it shows for every desktop program that is installed this way.

If Windows does not know how to open the file, the part of Windows named App Installer is missing. Install **App Installer** from the Microsoft Store, or use the portable zip.

### With the portable zip

> **Warning:** The folder must not be on a network drive or inside OneDrive, Dropbox, Google Drive or iCloud. On many PCs, Desktop and Documents are inside OneDrive. Pawscript refuses to set itself up there, because the service would upload the whole program and lock its files.

1. Download [`Pawscript.zip`](https://github.com/openvalence/Pawscript/releases/latest/download/Pawscript.zip). The file on the releases page that ends in `-update.zip` is a part of the updater and does not start on its own.
2. Extract it into an empty folder on a local drive, such as `C:\Pawscript`.
3. Start `Pawscript.exe`.

### On Linux

Tracking on Linux needs an NVIDIA card from [the list](#graphics-cards) with driver 580 or newer. There is no runtime for AMD cards yet. Tracking was tried on CachyOS with a Quadro RTX 5000. On Ubuntu 24.04, Debian 13 and Fedora 45 only the installation and the start were tried.

1. On the page of the [newest release](https://github.com/openvalence/Pawscript/releases/latest), open **Assets** and download the package for the system: `.deb` for Ubuntu and Debian, `.rpm` for Fedora, `.pkg.tar.zst` for Arch.
2. Open a terminal in the folder of the file and install it:
   - Ubuntu and Debian: `sudo apt install ./Pawscript_*_amd64.deb`
   - Fedora: `sudo dnf install ./Pawscript-*.x86_64.rpm`
   - Arch: `sudo pacman -U pawscript-bin-*.pkg.tar.zst`
3. Start Pawscript from the menu of the desktop and press **Download**. It fetches 5.8 GB, the runtime and the models.

Pawscript says when there is a new version. Press **Open pawscript.app** under **Settings > Updates**, download the new package and install it the same way over the old one. `Pause` stops a device only while Pawscript is in front.

### If Windows warns

Windows can show "Windows protected your PC" for a program that few people have run yet. Check that the file came from the releases page, then press **More info** and **Run anyway**.

If an antivirus or the Windows setting "Controlled folder access" blocks Pawscript, allow `Pawscript.exe` there.

## The first start

The first start downloads the runtime and the models. The **runtime** is the set of programs that reads videos and runs the trackers, and the **models** are the files that hold what the trackers have learned. Nothing is fetched before you press the button, and after this download Pawscript works without the internet.

![The first start screen: the graphics card that was found, the recommended download with its size and the Download button, and the questions beside it](img/first-start.png)

1. Read which graphics card was found, and what works with it. If it is a Radeon 780M or 760M, press **Use the AMD runtime**.
2. Look at the size of the recommended download and at the free space.
3. Press **Download**.

The choice is already made for your card. On a supported card it also has the picture model, which adds 0.2 GB. Without a supported card it leaves the models out, and only the runtime is downloaded.

While it downloads, the page shows the speed and the time left, and shows [the preferences](#the-preferences). The runtime is then unpacked, which takes about a minute. When everything is in place, press **Open Pawscript**. Later starts skip all of this.

A connection of 100 Mbit/s carries the 5.4 GB for an NVIDIA card in about 7 minutes, and the 6.7 GB for an AMD card in about 9.

**Download**
: Fetches everything that is ticked, the runtime first, and checks every file before it is kept.

**Cancel**
: Ends the download for now. What has arrived so far stays on the disk, and **Continue the download** goes on from there, also after a restart.

**Not now**
: Opens Pawscript without the download. It is shown when a runtime is already there, for example after an update. The models can be fetched later under **Settings > Models**.

### Choose what to download

**Choose what to download** opens the full list. Open it to keep the models on another drive, or to add an optional model from the start.

![The full list: the models folder, the runtime with its three choices, and one row for each model with its size and state](img/first-start-list.png)

**Runtime**
: The kind of graphics card the trackers run on. **Auto** picks it from the card that was found, and the line under it names that card. **NVIDIA (CUDA)** and **AMD (ROCm)** set it by hand. Auto takes a card with at least 3 GB of memory of its own. A Radeon 780M or 760M has less than that in most PCs, so choose **AMD (ROCm)** there. With an older Radeon, Auto stays on **NVIDIA (CUDA)**, because the AMD runtime does not run on it.

**Models folder**
: Where the models are kept. They are beside the program unless you choose another folder. Choose one if the system drive is small, or if the models should stay when Pawscript is removed.

**Choose folder…**
: Sets the models folder. Files in the old folder stay there, and Pawscript no longer looks at them.

**With the app**, **Next to the app**
: Goes back to the folder beside the program. Shown after another folder was chosen, with the first name in the installed app and the second in the portable zip.

**Open folder**
: Shows the models folder in the Explorer.

**The tick on a row**
: Adds an optional model to the download. The needed ones are already ticked on a supported card, and so is the picture model.

**License**, **Notice**
: **License** opens the model's license page in the browser, and **Notice** shows the text that comes with the model.

**The line at the bottom**
: How much is still to download, and how much space is free on that drive.

### Downloads

| Download | Size | Used for | Video memory |
|---|---|---|---|
| Runtime, **NVIDIA (CUDA)** | 2.4 GB | Running the trackers and reading videos | |
| Runtime, **AMD (ROCm)** | 3.6 GB | Running the trackers and reading videos | |
| TAPNext++ 256, needed | 2.5 GB | Following points through a shot, for **Fusion track** (`T`) | About 4 GB |
| SAM 2.1 small, needed | 184 MB | Painted masks and **Track part** | About 2 GB |
| SAM 2.1 tiny, needed | 156 MB | Finding the parts you point at | About 1 GB |
| TAPNext++ 512 | 2.5 GB | The same in finer detail, for parts that are small in the picture | About 9 GB |
| SAM 2.1 base+ | 324 MB | Painted masks, a larger model | About 3 GB |
| SAM 2.1 large | 898 MB | Painted masks, the largest model | About 4 GB |
| Hydra 3.5 tagger | 1.1 GB | Naming the acts and the parts, for **Suggest** and **Describe** | About 3 GB |
| V-JEPA 2.1 (picture model) | 172 MB | **Flow track** on live action, and its direction on 3D animation | About 1 GB |
| taggerine | 5.3 GB | Better part suggestions | About 4 GB |

Two of the optional models change the first steps of a script. The Hydra tagger names the acts and suggests the parts to paint. The picture model reads the strokes and the depth of live action for **Flow track**.

Pawscript does not host taggerine. The **Download page** button on its row opens the page that has its two files. Download them there, then press **Choose files…** or drop them on the list.

The word at the end of a row is its state:

| State | Meaning |
|---|---|
| **Needed first** | The runtime. Pawscript opens only after it is there |
| **Not downloaded** | None or only a part of it is on the disk |
| **Installed** | It is there and its size is right |
| **Update available** | It works, and the models server has a newer file |
| **Damaged** | A file is not the one that was published. Press **Re-download** |
| **Not published yet** | It cannot be downloaded so far. If the file is already on the PC, drop it on the list |
| **Older version** | The runtime of the version before. The trackers run with it until the new one is there |

### A broken download

- If a download stops, start it again. It carries on where it stopped, also after a restart of the PC.
- If a file fails the check, it is deleted. Start the download again, and only what is missing is fetched.
- If a message says that the drive has too little space, free some or choose another models folder.

### The preferences

The **Preferences** beside the download set the defaults for new projects and for the window. Every one of them can stay as it is. A change is saved immediately, even if the download fails or the window is closed. If there is nothing to download, they open in a window on the Projects page.

| Preference | What it sets |
|---|---|
| **Video type** | The defaults for **Animation**, **Live action** or **Both**. With **Live action**, new videos open with the **Live action** switch on |
| **Furry items** | Tails, sheaths and animal bodies in the lists. Turn it off for videos with humans only |
| **Project location** | **Library**, the default, keeps the project files in one folder, and **Change…** picks another folder for it. **Beside the video** writes them next to each video. The published script goes beside the video either way, unless a **Paw folder** is set. See [Beside the video or in the library](library.md#beside-the-video-or-in-the-library) |
| **Scripter name** | The creator that is written into your scripts. It can stay empty |
| **Device profile** | The limits of your device, for playing and for **Device safe** exports. See [Playback & device](settings-reference.md#playback--device) |
| **Theme** | **Dark**, **Light** or **High contrast** |
| **Density** | The size of buttons and rows. **Compact** fits more on the screen of a laptop |
| **Keymap** | The set of keys, **Blender** or **OFS**. See [Keys](keys.md) |
| **Check for updates at start** | A message when there is a newer version. Nothing is downloaded by itself |
| **Usage log** | Logs commands and errors to a daily file on this PC. It is never uploaded. See [The app data folder](files.md#the-app-data-folder) |

**Show the workflow**
: Shows five short films in place of the preferences. **Back to the preferences** returns to them.

**Open Pawscript**, **Take the tour**
: Shown when the setup is complete. The tour is a guided first script on the sample clip. See [Quick start](quick-start.md).

All of these are also in Settings (`Ctrl+,`), and **Help > Setup** opens them again.

If an update changes the default of one of them, it asks about that one once, at the first start after the update. Until then, the old setting stays.

### A PC without internet

Only the first download needs a connection, and it can be made on another PC:

1. On a PC with internet, set up the portable zip. Under **Choose what to download**, set the runtime for the card of the other PC and tick the models it needs.
2. Press **Download** and wait until **Setup complete** shows.
3. Close Pawscript there.
4. Copy the whole folder, with the runtime and the models in it, to a local drive of the other PC.

For example, if the other PC has a Radeon RX 9070 XT, choose **AMD (ROCm)** and tick TAPNext++ 256, SAM 2.1 small and SAM 2.1 tiny. **Fusion track** needs these three. They are ticked already if the first PC has a supported card too.

> **See also:** [What goes online](offline.md)

## Models later

> **Reference**  
> Panel: **Settings > Models**  
> Key: `Ctrl+,`

The list of the first start is also in the settings. Use it to add a model, to free disk space, or to check the files.

**Download**
: Fetches the model of this row. The button shows how much is still missing.

**Update**
: Fetches the newer file of a model. The old one works until then.

**Re-download**
: Fetches a damaged model again.

**Remove**
: Deletes the files of this model from the disk. The button asks for a second press. Optional models can be removed to free space, but without the needed ones **Fusion track** does not run.

**Download page**
: Opens the page of a model that Pawscript does not host. Its files are fetched there by hand and brought in with **Choose files…**.

**Remove NVIDIA (CUDA)**, **Remove AMD (ROCm)**
: Deletes the runtime that is not in use. Shown after a change of the graphics card left both on the disk.

**Choose files…**
: Brings in model files you already have, for example from another PC. They are recognized by their names, checked, and then moved into the models folder. Dropping them on the list does the same.

**Check for model updates**
: Asks the models server for newer files, and downloads nothing by itself.

**Verify files**
: Reads every model on the disk and compares it with the published one. Use it after a crash or a drive fault. A model that turns out to be damaged gets a **Re-download** button.

If a job does not fit in video memory, it stops and a message says so. See [Out of video memory](troubleshooting.md#out-of-video-memory).

## Updates

> **Reference**  
> Menu: **Help > Check for updates**  
> Panel: **Settings > Updates**

A new version is installed only after you press the button, and settings, projects and models stay as they are.

1. When a check finds a new version, a message says so. **See it** in the message opens the settings at the right place.
2. Press **Download and install**. You can go on working while it downloads.
3. Press **Restart to finish**. Pawscript writes every open project first and then starts in the new version. The installed app can take a minute for this.

**Check for updates**
: Asks for a newer version and sends nothing else. The installed app asks pawscript.app. The portable zip asks GitHub, and it also shows what is new.

**Check for updates at start**
: Asks by itself and only tells you. It is on in the installed app, which asks at most once a day, and off in the portable zip. Turn it off to keep Pawscript from going online by itself.

**Download and install**
: Fetches the new version. Windows installs the package of the installed app. In the portable folder, the program files are replaced.

**Restart to finish**
: Closes Pawscript and starts the new version. It asks once more before it does.

A new version may need a newer runtime, which is downloaded at its first start. **Not now** keeps the old runtime until the next start.

### Change from the zip to the installer

1. Close the portable Pawscript.
2. [Install Pawscript](#with-the-installer) and start it. The settings, the projects and the library are there, because both versions use the same folders.
3. Press **Download** once more for the runtime. The models are only downloaded again if they were inside the portable folder.
4. Check that your projects open. Then delete the portable folder.

## Move to another PC

Install Pawscript on the new PC as on this page. The work moves by copying files: the videos with the project files beside them, the library if you use it, and the settings folder. [Move to another PC](files.md#move-to-another-pc) has the steps, and what to check afterwards.

## Removal

Removing Pawscript leaves your projects, the scripts, the library and the settings.

| Version | How | What goes with it |
|---|---|---|
| Installer | Right-click Pawscript in the Start menu and pick **Uninstall**, or remove it in the Windows list of apps | The runtime, and the models unless they are in a folder you chose |
| Portable zip | Delete the Pawscript folder | The runtime, and the models if they are inside that folder |

> **Warning:** The folders below can hold work that is stored nowhere else. Look through [what to back up](files.md#what-to-back-up) before you delete one.

To remove everything, delete these folders as well:

| Folder | What is in it |
|---|---|
| `%APPDATA%\app.pawscript.portable` | The settings |
| `%LOCALAPPDATA%\app.pawscript.portable` | Autosaves, backups, the media cache and the logs |
| `%LOCALAPPDATA%\Pawscript\Library` | The projects of the library |

[Files and folders](files.md) lists every file Pawscript writes.

## Next

- [Quick start](quick-start.md): make a first script
- [Troubleshooting](troubleshooting.md): when the program itself does not work

<!-- guide-keys: test/guide-keys.test.mjs checks every line against the command registry, and that every key written in backticks above is listed here.
T = track.gridFrame
Tab = tracking.groups
Ctrl+T = track.run
Ctrl+, = settings.open
"Check for updates" = app.checkForUpdates
-->

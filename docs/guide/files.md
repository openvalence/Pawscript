# Files and folders

This page lists every file and folder Pawscript writes, says which ones can be deleted, and shows how to move to another PC.

> **Reference**  
> Menu: **Help > About Pawscript**  

Use it to decide what to back up and what you can delete. For example, all work on `clip.mp4` is in `clip.pawproj` and the files beside it, and a player needs only `clip.funscript`. **About Pawscript** shows where the app's folders are on your PC.

| To do this | Go to |
|---|---|
| Keep the work safe | [What to back up](#what-to-back-up) |
| Free disk space | [Free disk space](#free-disk-space) |
| Give a script to somebody | [What to share](publish.md#what-to-share) |
| See every connection the program makes | [What goes online](offline.md) |
| Use another PC | [Move to another PC](#move-to-another-pc) |

A path with percent signs, such as `%APPDATA%`, works as it stands. Paste it into the address bar of Explorer and press `Enter`.

> **Warning:** Close Pawscript before you delete or copy anything on this page. An open project writes its files again while you work.

## What to back up

If you copy only one kind of file, copy the `.pawproj` files, because they hold the script and everything you set. A complete backup has everything in this table.

| Keep | Why |
|---|---|
| The library folder | The projects and their history, unless they are kept beside the videos. |
| The folders of your videos | The published scripts, and the projects that are kept beside the videos. |
| The Paw folder | Published `.paw` files, if you use it. |
| The settings folder | Your settings, and the folders and tags of the Projects page. |
| `seeder` in the app data folder | The pictures you labeled and what **Suggest** learned from them. |
| `autosave`, `projects`, `history`, `references` in the app data folder | Work that is stored nowhere else. |

## Beside the video

These files are beside a video whose project is kept there. Of a project in the [library](library.md#beside-the-video-or-in-the-library), only the published scripts are here.

| File | What it holds | If you delete it |
|---|---|---|
| `clip.funscript`, `clip.roll.funscript` and so on | The published script, one file per axis | **Publish** writes it again from the project. |
| `clip.pawproj` | The project: points, shots, actions, modifiers | The work on this video is lost. |
| `clip.pawruns` | The tracker runs, which are the stored results of each track, frame by frame. Often the largest of these files. | The script still plays. Another source, **Fusion** or camera choice then needs a new track. |
| `clip.pawhistory` (folder) | Undo history, checkpoints, commits | Older states are lost. The project stays. |
| `clip.funscript.bak`, `clip.funscript.2.bak` | A file from another program, as it was before the first write over it | The original is lost. |
| `clip.pawscript.funscript` | Your edits of a script, saved beside the original | **Publish** writes it again. |
| `clip.paw` | A packed copy of the video and its scripts, from **Pack project…** | Only the pack is lost. |

`clip.pawhistory` grows with each commit and publish, because these are never removed by themselves. The `.bak` files stay too, until you delete them. A file that ends in `.tmp` or `.part` is a write that did not finish, and you can delete it.

## The library folder

> **Reference**  
> Tab: **Projects**, row **Library**  

The library is `%LOCALAPPDATA%\Pawscript\Library`, unless [**Library folder**](settings-reference.md#projects--tabs) in the settings names another one. It has one folder for each video. Right-click the **Library** row on the Projects page to show it in Explorer.

| In a video's folder | What it holds | If you delete it |
|---|---|---|
| The `.pawproj`, `.pawruns` and `.pawhistory` | The project, as above | The work is lost. |
| `source.json` | Where the video came from | Pawscript loses track of the video. |
| `media` (folder) | A download from Stash, or the video unpacked from its `.paw` | It is fetched or unpacked again. |

`media` holds whole videos, so it takes the most space. Use **Free space…** in the [card menu](library.md#card-menu) to remove a copy, because it checks first that the video can come back.

The **Paw folder** is the folder you choose for `.paw` files. Each one holds a video and its scripts.

> **Warning:** If you removed the original of a video, its `.paw` can be the only copy. Check that before you delete anything in the Paw folder.

## The settings folder

The settings are in `%APPDATA%\app.pawscript.portable`, for the installer and the portable zip alike. A copy run from the source code uses `%APPDATA%\app.pawscript`.

| File | What it holds |
|---|---|
| `settings.json` | Settings, and the folders, linked folders and tags of the Projects page |
| `recent.json` | Recently opened files |
| `window-state.json` | Window size and position |

If you delete them, the settings go back to their defaults, and the Projects page loses its folders and tags. Videos and projects stay.

> **See also:** [Find and reset a setting](settings.md#find-and-reset-a-setting)

## The app data folder

Caches, safety copies and logs are in `%LOCALAPPDATA%\app.pawscript.portable`, for the installer and the portable zip alike. A copy run from the source code uses `%LOCALAPPDATA%\app.pawscript`.

| Folder or file | What it holds | Size | Safe to delete |
|---|---|---|---|
| `media-cache` | Proxies, scrub copies, filmstrips, waveforms | Up to 2 GiB, set by **Media cache size** | Yes. All but the proxies are made again when needed. |
| `backups` | Older copies of files Pawscript saved, and files it removed from drives with no Recycle Bin | 10 copies per file, set by **Backups per file**. Removed files are never cleared. | Yes, if you need no older copy. |
| `autosave` | Work that is not yet in its project | Grows with that work | No. It can be the only copy. |
| `projects` | Projects that could not be written beside their video | Small | No |
| `history` | History of projects in folders Pawscript cannot write history to | Grows with commits | No |
| `references` | Stretches you marked with **Use as a reference** | Small | No. They are not made again. |
| `seeder` | Labeled pictures, what **Suggest** learned, and its cache | About 2.3 MB per labeled picture. Never cleared. | No |
| `thumbs` | Card pictures | About 20 KB per video. Kept when the video is gone. | Yes |
| `scratch` | Frames taken for labeling. Never cleared. | One picture per frame | Yes |
| `stash-thumbs`, `paw-preview` | Stash pictures and scripts read for the preview. Never cleared. | Grows as you browse | Yes |
| `pack-staging` | Used while a pack is written | Small | Yes |
| `library-facts.json` | What the Projects page read about each card | Small | Yes |
| `usage-2026-12-24.jsonl` | What you did that day, with file names. One file per day, never cleared. | About 1 MB on a busy day | Yes |
| `fixes.jsonl` | What you corrected after tracking. Never cleared. | Grows | Yes |
| `feedback.jsonl` | Notes you write with the backtick key | Grows | Yes |
| `written.json` | Which files Pawscript wrote | Up to 2,000 entries | Yes. The next write over your own script makes a `.bak`. |
| `EBWebView` | The window's browser data, such as your place in each document | Grows with use | Yes. Those are lost. |

The logs stay on this PC. To stop the usage log and the fix log, turn off **Usage log** in the settings.

> **See also:** [Media cache size and folder](settings-reference.md#video--cache), [Backups per file](settings-reference.md#projects--tabs)

## The runtime and models

> **Reference**  
> Panel: **Settings**, group **Models**  

The runtime is the set of programs that reads videos and runs the trackers. It and the models are the largest files of Pawscript.

| Version | Where |
|---|---|
| Installer | `%LOCALAPPDATA%\Packages\OpenValence.Pawscript_<id>\LocalCache` |
| Portable zip | The Pawscript folder: `python` or `python-rocm`, `ffmpeg.exe`, `ffprobe.exe`, `trackers` and `.setup` |

The models are in `trackers` there, unless you chose a folder under **Settings > Models**. [Downloads](requirements.md#downloads) lists their sizes. If you delete the runtime or the models, they must be downloaded again before a track runs.

When the installed app is removed, Windows deletes its `LocalCache` folder with everything in it. Projects, scripts, the library and the settings stay, because they are in other folders. See [Removal](requirements.md#removal).

The models folder also has a `.cache` folder with working data:

| Folder | What it holds | Safe to delete |
|---|---|---|
| `.cache\flow` | What **Flow track** measured. At most 4 GiB. | Yes. A new **Flow track** measures again. |
| `.cache\miopen`, `.cache\inductor`, `.cache\triton` | Code compiled for your graphics card | Yes. The next run is slower. |

The other folders in `.cache`, and the folder `.models`, are the models. Remove a model with its **Remove** button in Settings instead of deleting its folder.

## Other places

| Where | What |
|---|---|
| `%USERPROFILE%\Pawscript Preview` (hidden) | The script handed to PawPlayer. Removed after a day. |
| Windows Credential Manager, `Pawscript/Stash` | Your Stash API key |
| `Videos\Pawscript sample`, or `Documents` | The sample project, after **Help > Open the sample project** |

## Free disk space

The steps are in the order of what they cost, and the first two remove only what can be made again. Pawscript does that by itself for everything except the proxies. **Clean project** covers the open project alone.

1. Open the project and choose **File > Clean project**. Its tooltip shows how much it frees.
2. Open **File > Scrub cache…** and press **Clear cache** to empty the media cache for every video.
3. Lower **Media cache size** in Settings, so that the cache does not grow back to its old size.
4. On the Projects page, use **Free space…** on library projects that have a copy of their video.
5. In Settings, under **Models**, remove models you do not use.
6. For a video that is finished, choose **File > Clean project and remove tracker runs**.

**Clean project**
: Removes the proxy, the scrub cache, the filmstrip, the waveform and the card picture of this project. The video, the project, the funscripts and the tracker runs stay.

**Clean project and remove tracker runs**
: Also moves the `.pawruns` of this project to the Recycle Bin, or to `backups` on a drive that has none. The script stays as it is. To change a source or **Fusion** in a tracked shot after that, track the shot again.

**Clear cache**
: Empties the media cache for every video. The next visit to a video builds its scrub cache again.

## What goes online

Pawscript uploads none of these files. It goes online for its downloads and for the update check, and it connects to a Stash server or a Valence hub only if you set one up. [What goes online](offline.md#every-connection) lists each address, what is sent to it and how to stop it.

## Move to another PC

1. Close Pawscript on the old PC.
2. Copy your videos with their `.pawproj`, `.pawruns`, `.pawhistory` and `.funscript` files.
3. Copy the library folder, and the Paw folder if you use one.
4. Copy the settings folder to the same place on the new PC.
5. Copy `seeder`, `autosave`, `projects`, `history` and `references` from the app data folder, if they are there.
6. Install Pawscript, or copy the whole portable folder, which has the runtime and models in it.

Then check these on the new PC:

- If drive letters differ, set **Library folder**, **Paw folder**, **Stash paths** and the models folder again.
- Enter your Stash API key again.
- If a card says **missing**, right-click it and choose **Locate…**.
- If a library project cannot find its video, open the video file. Its project is found by the video's contents.

The media cache does not need to move, because it is made again on the new PC.

## Next

- [Projects and library](library.md)
- [Save, publish and export](publish.md)
- [Every setting](settings-reference.md)

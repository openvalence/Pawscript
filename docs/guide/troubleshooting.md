# Troubleshooting

This page lists the problems of the program itself by their symptom, with what to do first.

For example, if `T` does nothing, go to [Tracking does not start](#tracking-does-not-start) and take the first row that fits. For a tracked script that is wrong, see [When a track is wrong](fix-tracking.md). To look up the exact words of a message, see [Messages](messages.md).

## Look here first

![The right end of the status bar with a warning, the word that says what a click does, and the tooltip that gives the cause](img/status-warning.png)

If something does not work as it should, the right end of the status bar shows one line, such as **GPU trackers off**. Point at it to read the cause. Most lines end in a word such as **Retry** or **Details**, and a click on the line does that.

If a button or a menu entry is gray, point at it. Its tooltip says what is missing, for example **Select points first**.

| Find your problem | Section |
|---|---|
| The program does not start, or the download fails | [Pawscript does not start](#pawscript-does-not-start), [The download fails](#the-download-fails) |
| No picture, no sound, or playback that is not smooth | [The video](#the-video-is-black-or-does-not-play), [Playback](#playback-or-scrubbing-stutters), [Sound](#there-is-no-sound) |
| The tracker does nothing, stops or takes too long | [Does not start](#tracking-does-not-start), [Stops](#tracking-stops-or-fails), [Is slow](#tracking-is-slow) |
| Keys that do something else | [The keyboard](#the-keyboard-does-something-else) |
| A panel or a row is gone | [Something disappeared](#something-disappeared-from-the-window) |
| A project, a file or a device | [Projects](#a-project-does-not-open-or-is-not-saved), [The script](#the-script-is-not-what-was-expected), [Devices](#a-device-does-not-play) |

## Pawscript does not start

| Symptom | What to do |
|---|---|
| "Windows protected your PC" | Windows shows this for programs it has seldom seen. Check that the file came from the releases page, press **More info**, then **Run anyway** |
| The installer does not open | It needs Windows 10 version 2004 or newer. If Windows asks which program should open the file, install **App Installer** from the Microsoft Store. In both cases, the portable zip works too |
| The window stays blank | Install the "Evergreen WebView2 Runtime" from the Microsoft website. It is the part of Windows that draws the window |
| An antivirus or "Controlled folder access" blocks it | Allow `Pawscript.exe` there |
| "Setting up could not finish" | Close Pawscript and start it again. It carries on by itself. If it fails again, see the row about an antivirus above |
| "Pawscript cannot write in this folder" | Move the portable folder to `C:\Pawscript` |
| "This folder is inside OneDrive", or "this folder is on a network drive" | Move it to a local folder, such as `C:\Pawscript`. On many PCs, Desktop and Documents are inside OneDrive |
| A second start only brings up the open window | Only one copy runs at a time, and the installer and the portable zip count as the same program. Close the first one |
| A project that was open last time does not come back | Pawscript stopped while opening it. Press **Open anyway** |

If an unpack failed, the window ends with a line after **Details:**. Copy that line into a [report](#report-a-problem).

## The download fails

The first start downloads the runtime and the models from `dl.openvalence.org`. Every file is checked before it is kept.

| Symptom | What to do |
|---|---|
| "No connection to dl.openvalence.org" | Check the network. A firewall, a VPN or a blocker in the router can refuse the address |
| It stops partway | Start the download again. It goes on where it stopped |
| "did not check out" | The file was damaged on the way and is deleted. Start the download again, and only this file is fetched |
| "... need 8.4 GB on C: and only 5.0 GB is free" | Free the amount it names, or press **Choose folder…** to keep the models on another drive |
| The PC has no internet access | Download the model files on another PC, then drop them on the list or use **Bring model files you already have…** |

[Requirements](requirements.md#downloads) lists every download with its size.

## Something in the window crashes

If one panel reads **This panel crashed**, your document is safe. Press **Reload panel**. A lane of the timeline has the same button, named **Reload**.

If the screen reads **Something in the interface broke.**, press **Reload interface**. The document is still in memory. Commit it with `Ctrl+S` as soon as it is back.

The same screen has **Copy bug report**. [Send the report](#report-a-problem), because every crash is a fault in the program that can be repaired.

## Something disappeared from the window

| Symptom | What to do |
|---|---|
| A whole side of the window is gone | The dock is folded. `Ctrl+B` opens the left one, `Ctrl+Alt+B` the right one and `Ctrl+J` the bottom tray |
| One area fills the window | It is maximized. Press `Ctrl+Alt+Space` |
| A row of the timeline is gone | Open **View > Rows** and turn it on |
| Actions or modifiers do not show on their row | Their kind is hidden. Right-click the name **Actions** and turn the kind on |
| The run lines behind the script are gone | Press `Alt+G` to show ghosts |
| The panels are in the wrong places | Pick **Reset layout for this tab** in the View menu |
| A panel cannot be found | Press `Ctrl+K` and type its name |
| Tails, sheaths or animal tags are missing | Turn on **Furry items** in the View menu |

## The video is black or does not play

| Symptom | What to do |
|---|---|
| The pane says the video cannot play here | Press **Make playable proxy**. A proxy is a lighter copy used for playback only |
| Sound plays, but there is no picture | Press **Make playable proxy** |
| **Video file not found** | The file was moved. Press **Locate video…** and pick it |
| The video file is empty | Copy or download the file again |
| The picture is lost in the middle of a session | The graphics driver may have restarted. Commit your work, then restart Pawscript |
| The video was replaced by a better copy | Use **Replace the video…** in the File menu. The footage must have the same cuts and timing |

## Playback or scrubbing stutters

> **Reference**  
> Button: the proxy menu in the row under the video, which reads **Original**  
> Menu: **File > Frame > Make a proxy of this video**  

Make a proxy, which is a smaller copy of the video for playback. Open the proxy menu and pick a size under **Make a proxy**. 720p is a good first choice. Tracking still reads the original, so the script does not get worse.

The status bar reads **Dropping frames** when the PC cannot play the video fast enough. A click on that line makes a proxy as well.

If only scrubbing is slow, build the [scrub cache](commands.md#file--frame) as well.

## There is no sound

| Symptom | What to do |
|---|---|
| The speaker button is crossed out | Press it, or `Ctrl+M` |
| The speaker button is grayed out | The video has no audio track |
| The video plays backward or very slowly | Reverse play and the slowest speeds have no sound |
| The button is on and still silent | Raise the volume on the button's slider, then check the Windows volume mixer |

## Tracking does not start

| Symptom | What to do |
|---|---|
| `T` does nothing | Open the Track tab (`Ctrl+2`) and put the playhead on a shot. If a job is running, wait for it |
| **Download the tracker models first** | Press **Models…** and download the needed ones |
| **GPU trackers off** | The card or its driver cannot be used, see below. **Flow track** still works |
| **The tracker did not start** | Press **Retry**. If it repeats, restart Pawscript |
| **The tracker is not installed** | Restart Pawscript. If it stays, install it again |
| **Nothing new to track** | Every painted part is in the run already. Change an outline, or delete the run and press `T` |
| A job is running in another tab | Wait for it, or stop it in that tab |

For **GPU trackers off**, point at the line to read the reason, such as a driver that is too old. The [graphics card list](requirements.md#graphics-cards) says which cards work. If the card is on the list, install NVIDIA driver 580 or newer, or Adrenalin 26.11.2 or newer, and restart the PC.

## Tracking stops or fails

| Symptom | What to do |
|---|---|
| **Tracking made no progress** | Press `T` again, or set a shorter range. If it repeats, restart Pawscript |
| **The graphics driver reported an error** | Press `T` again. The tracker restarts by itself |
| **The tracker stopped unexpectedly** | Press `T` again. If it repeats, restart Pawscript |
| **A model file is damaged** | Press **Verify files**, then **Re-download** at the file it marks |
| **Not enough GPU memory for this job**, or **This needs about … GB of graphics memory** | See [Out of video memory](#out-of-video-memory) |
| The run was stopped by hand | The first `Esc` keeps what is done, and a second one drops it. Press `T` to track the shot again |
| `Esc` does not stop the track | It clears a selection or a range first. Press it again, or pick **Track > Stop tracking** |
| **Video frames unreadable** | Press **Make a proxy**. If it stays, get another copy of the video |
| Every job fails | Restart Pawscript. Then restart the PC |

If a job fails after the models were moved or copied by hand, run **Verify the model files (SHA-256)** from the command palette.

## Out of video memory

The default settings need about 4 GB of free video memory. Other programs take their share of the same memory.

1. Close games and other programs that use the graphics card.
2. Open Settings (`Ctrl+,`), then **Tracking**.
3. Set **Model input size** to **256**.
4. Set **Grid points** to 512 or less.
5. Press `T` again.

On a card with 4 GB, set **Grid points** to 256. Then open the cog beside **Fusion track** and set **Frames per forward call** to 4, which has to be done again after each start of Pawscript. The track then asks for 2.8 GB. If the shot also measures the depth of a part with SAM, that needs more, and **Flow track** is the way to script it.

A shorter range also helps, because fewer frames are held at a time. If only **Track part** fails, set its **Model size** to **tiny** in the cog beside the track buttons.

## Tracking is slow

| Cause | What to do |
|---|---|
| The status bar reads **Tracking on CPU** | The graphics card could not be used. Update its driver |
| **Model input size** is **Auto** and the parts are small | Auto then uses the 512 model, which is 3.6 times slower. Set **256** |
| Another program uses the card | Close it |
| The first track after a start, or after 10 minutes without one | The model is read from the disk first. The next tracks start sooner |
| The whole video is tracked with `T` | Use **Flow track** for the whole video, and `T` for the shots that need it |

[How fast it is](speed.md) lists how long each job takes, and what decides it.

## The keyboard does something else

| Symptom | Reason |
|---|---|
| `K` cuts, splits or stops playback | It depends on the tab. It cuts in Shots, splits a run in Track and stops the shuttle elsewhere |
| The number row does not place points | The Blender keymap uses it for selection modes. Use the numpad, or press `Ctrl+Alt+K` and set **Keymap** to **OFS** |
| The arrows move points and not the video | Points are selected. Press `Esc` |
| `X` draws a line on the video | In the Track tab with nothing selected, `X` draws the stroke axis. Press `Esc` |
| `F` changes a part and not the direction | The Groups tool is open and swaps left and right. Press `Tab` to close it |
| `Tab` jumps from button to button | **Keyboard navigation of the interface** is on. Turn it off in Settings under **Keyboard** |
| `M` mutes a modifier | A modifier is selected on the timeline. Click the picture, then `M` shows the device view |
| A key was changed by mistake | Press `Ctrl+Alt+K`, pick the filter **Changed**, and reset it |

[How keys work](keys.md#how-keys-work) explains which command a shared key runs.

## A device does not play

> **Warning:** Press `Shift+Esc` to stop a device, or `Pause` if another window is in front. If a message says **Could not stop the device**, switch the device off by hand. [What stops it](playback.md#what-stops-it) says when a stop is slow.

A toy that is not listed, does not move, is late or moves backward has its fixes under [If the device does not play](playback.md#if-the-device-does-not-play). The most common cause is the switch **Play on device with the video**, which is off after every start.

## A project does not open or is not saved

| Symptom | What to do |
|---|---|
| The message ends in "update Pawscript" | The file is from a newer version. [Update Pawscript](requirements.md#updates) |
| "is not a usable project" | Keep a copy of the file. Then copy the newest `.pawproj` from the project's `.pawhistory` folder over it |
| "is open in another Pawscript window" | Close the other window |
| "Autosave failed", "Save failed" or **Not written** | Check that the drive is there and has free space, then press **Retry** where it is offered |
| "was not closed: it could not be written" | Press **Retry**, or **Save a copy to…** |
| An edit or a track made the script worse | `Ctrl+Z` takes it back. For an older state, open **Checkpoints** in the File menu |

While a project cannot be written, the work is kept in the [app data folder](files.md#the-app-data-folder) and comes back when the project is opened again.

## The script is not what was expected

| Symptom | What to do |
|---|---|
| The player plays an old version | Publish again (`Ctrl+Alt+S`). Saving does not write the `.funscript` |
| The player finds no script | The script and the video must have the same name in the same folder. Rename one of them |
| The motion is wrong, late, flat or upside down | See [When a track is wrong](fix-tracking.md) |
| An edit changed the wrong place | An old range was set. Press `Ctrl+Z`, then `Esc` twice |
| A lane refuses edits | The lane is locked, or another one is on **Solo**. Press the lock in its header, or **Solo** in the header of the other lane |
| A shot does not follow its run any more | It is baked. Use **Unbake** in the Track menu |
| A tool of the Transform panel does nothing | Nothing is selected. Select points, or set **Apply to** to **Range** or **Axis** |

## Report a problem

> **Reference**  
> Menu: **Help > Copy bug report**  

A report with the steps that lead to the problem is solved much sooner than one without.

1. Choose **Copy bug report** in the Help menu. The same button is on the crash screen.
2. Open a new issue on [GitHub](https://github.com/openvalence/Pawscript/issues).
3. Paste the report.
4. Add what you did before the problem, and what you saw.

> **Note:** Issues on GitHub are public.

The report holds:

- The Pawscript version and build
- The Windows version
- The graphics card
- The tracker runtime
- The last tracker error
- The last errors of the interface

File names, paths, links, project names and tags are removed from it. Nothing is sent by itself. A question that is not a fault can also be asked on [Discord](https://discord.gg/ETq8u4Wm5k).

> **See also:** [Messages](messages.md), [Install and requirements](requirements.md), [Files and folders](files.md)

# Messages

This page lists the messages that report a problem or ask for a decision, with what each means and what to do.

They are in alphabetical order. The names in them are examples: `clip.mp4` stands for your file, `Name` for a device or a hub, and three dots for the reason. The search of the browser or the app finds a message by a few of its words.

## Where messages appear

| Place | What it shows |
|---|---|
| Lower right corner of the picture, or above the timeline at the right | News and problems, for a few seconds. An error stays longer than the others. Hold the pointer on a message to keep it. The same message twice is shown once, with **×2** |
| Status bar, at the right | The most urgent problem that still applies, with what a click on it does, such as **Not written · Retry**. A number in brackets counts further ones, and the tooltip names them |
| **Tracking** panel | The error of the last track, until the next one starts |
| A window in the middle | A question. `Esc` cancels it and changes nothing |

**Dismiss**, **Dismiss all**
: Close one message, or all that are shown. Nothing else happens, and a problem that still applies stays in the status bar.

For a problem without a message, look it up by its symptom in [Troubleshooting](troubleshooting.md). For a tracked script that is wrong, see [When a track is wrong](fix-tracking.md).

## The message after a track

A finished track is summed up in one message, such as **212 script points from 2 tracked groups** after the name of the run. The groups are the painted parts that were followed. If there is more to know, the message goes on with one of these:

**almost no motion (2.1 px): do not trust it**
: The painted part hardly moved, and noise was stretched to full strokes. Paint a part that moves and track again.

**plays nowhere**
: The run has no points, so nothing changed in the script. Paint a part that moves, or paint on a frame where it is easier to see.

**the earlier run still plays, Use here in the Tracking panel plays this one**
: The track was stopped early. What was done is kept, but it does not replace the run that was there until **Use here** is pressed.

**replaces #3 ... (Ctrl+Z brings it back)**
: The new run took the place of an older one. If the new one is worse, undo.

**your painted parts keep Fusion's timing**
: The turns come from the painted parts, because they held through the shot. The motion of the whole picture was not used for them.

## Messages that begin with a file name

**clip.mp4 can't be read as a video**
: The file is damaged, unsupported or empty. Copy or download it again.

**model.pt did not check out (...): it was deleted, Download again**
: A downloaded file was damaged. Press **Download** again.

**clip.funscript had been changed outside Pawscript: that version is kept as clip.funscript.bak**
: Something else wrote the file since Pawscript last saw it. The other version is in the `.bak` file beside it.

**clip.pawruns is damaged: ...**
: Some tracker runs in the file cannot be read. The other runs are fine. The damaged file is kept in the backups at the next write. Track the affected shots again.

**clip.mp4 already has a project at ..., so nothing was added to the library**
: A video has one project. Open the one that is there, and use **Move to library** in the File menu if it belongs in the library.

**stroke is locked, recording discarded**
: The axis was locked when the recording ended, so nothing was written. Unlock the lane with the lock in its header and record again.

**clip.pawproj is missing or empty**
: The project file is gone or has no content. Restore it from a backup, or from the `.pawhistory` folder.

**clip.mp4 is no longer there**, **clip.mp4 is no longer at ...**
: The file was moved, renamed or deleted. Press **Locate…** if the message has it, or open the file from its new place.

**clip.pawproj is not a usable project: ...**
: The file cannot be read as a project. If the message ends in "update Pawscript", [update](requirements.md#updates). If not, copy the newest `.pawproj` from the `.pawhistory` folder over it. Keep a copy of the old file first.

**clip.pawproj is open in another Pawscript window**
: This window does not write the file. Changes made here are kept in app data. Close the other window to write from this one. If the message says **tab**, one file was opened by two paths, such as a drive letter and its network address. Close one of the two tabs.

**clip.pawproj is still not written: ...**
: A retried save failed again, for the reason in the message. Fix it, then press **Retry**, or use **Save a copy to…**.

**clip.pawruns: ... The file is kept; the next save copies it aside first.**
: The tracker runs file could not be read. The next save keeps a copy of it before writing. Track the affected shots again.

**clip.mp4 was freed from the library**
: The library's copy of the video was removed to save space. Press **Download again**, or connect the drive that holds its `.paw`.

**clip.paw was unpacked before, so its project opened as you left it**
: The same `.paw` is not unpacked twice. **Unpack again** makes a fresh copy in a folder of its own.

**clip.pawproj was not closed: it could not be written (...). Your work is kept in app data**
: The drive or folder refused the write. The work comes back when the project is opened again. Press **Retry**, **Save a copy to…** or **Close anyway**.

**clip.mp4 needs 3.1 GB more and the drive of ... has 1.2 GB free**
: The video was not copied from Stash. Free the space, or pick another **Library folder** in Settings.

**clip.mp4 was not found**, **clip.mp4 is empty**
: The file is missing or has no content. Check the drive, or copy the file again.

**clip.funscript: the file is in use by another program**
: Another program has the file open, such as a player or an editor, so it was not replaced. Close the file there, then publish, export or save again.

**clip.funscript: Access is denied. (os error 5)**
: Windows does not allow Pawscript to write there. The file can be read-only, or the folder can belong to another user or to Windows. Look at **Properties** of the file, or write to another folder.

**clip.funscript: There is not enough space on the disk. (os error 112)**
: The drive is full, so the file was not written and the old one is still there. Free some space, then try again.

**clip.pawproj was not reopened: Pawscript stopped while it was opening last time.**
: The last start ended while this project was loading. **Open anyway** tries again.

## Messages that begin with a number

**127.0.0.1:9999 answered with no data: is it a Stash server?**
: Another program answers at that address. Check the address and the port in Settings, under **Projects & tabs**.

**2 cuts too fast to play**
: Points that you placed need more speed across two cuts than a device has. **Show** jumps to the first one. Move the points there apart in time, or closer in level. See [A cut too fast to play](#a).

**2 groups not assigned: not tracked**
: A track started, and it leaves out the painted parts that have no name. Open the Groups tool with `Tab`, point at the part, press `A` and pick what it is. Then track again.

**3 points past the end of the video dropped**
: A paste, a duplicate or a transform reached past the last frame. The points that fit are there.

## A

**A cut too fast to play**, **3 cuts too fast to play**
: Points that you placed need more speed across a cut than a device has. The limit at the cuts never moves such points. **Show** jumps to the first one. Move the points apart in time, or closer in level.

**A download or check is under way: wait or Cancel it**
: One model job runs at a time. Wait for it, or press **Cancel** in **Settings > Models**.

**A flipped stretch is kept on its shot: Detect shots first**
: A flip on a part of the timeline is stored with its shot, and this video has none yet. Detect them on the Shots tab.

**A model file is damaged. Press Verify files in Settings > Models, then Re-download at the one it marks**
: A model on the disk cannot be read, for example after a copy that broke off. The list shows such a file as **Installed** until its content is checked. **Verify files** does that and marks the file as **Damaged**.

**A model file is missing. Download the model in Settings > Models, then try again**
: The job needs a model that is not on this PC. The tracker never downloads one by itself. **Models…** opens the list.

**A project is being written: restart in a moment**
: The update waits until the save is done. Press **Restart to finish** again.

**An old copy could not be deleted, delete it yourself: ...**
: The project moved, but the old files are still there. Delete the listed files.

**Anchors go on a shot: put the playhead on a frame inside one**
: The playhead is between shots, or the shots are not detected yet. An anchor or a depth mark belongs to the shot it is in.

**On Linux, the Pause key stops the device only while Pawscript is in front**
: Click the Pawscript window before you press `Pause` or `Shift+Esc`. Keep it in front while a device moves. The message shows once after each start of Pawscript.

**Another program holds the Pause key: here it stops the device only inside Pawscript**
: The `Pause` key stops the device only while the Pawscript window is in front. `Shift+Esc` also needs that window. To get the key back, close the other program and turn device playback off and on.

**Autorange: 3 hand-made pieces / keys dropped (their action is gone)**
: An action was removed, so its range edits went with it. **Undo** brings both back.

**Autosave failed: ...**
: The safety copy was not written, for the reason in the message. Check that the drive is there and has free space, then press `Ctrl+S`.

## B

**Busy: wait for the current tracker job**
: One tracker job runs at a time. Wait for it, or pick **Track > Stop tracking**. What a track has done so far is kept.

## C

**Can't import clip.funscript: ...**
: The file cannot be read as a script, for the reason in the message. If it came from the internet, download it again.

**Can't open clip.mp4: Stash has no oshash for it yet, so run a scan in Stash first**
: Stash has not fingerprinted the file. Run a scan in Stash, then open it again.

**Can't open clip: Stash has no file for this scene**
: The scene's file is gone from Stash. Put it back and run a scan in Stash.

**Can't open clip.mp4: this Pawscript has no library folder for Stash scenes**
: Stash scenes need the library. Set **Library folder** in Settings.

**Can't open clip.paw: made by a newer Pawscript**
: [Update Pawscript](requirements.md#updates), then open the file.

**Can't open clip.paw: opening packs needs an app restart / update**
: Restart Pawscript. If the message stays, install the current version.

**Can't open notes.txt: not a video, .pawproj or .funscript**
: Pawscript does not open this kind of file.

**Can't write there**
: Pawscript treats that folder as read-only, so nothing was written. Press **Choose again…** and pick another folder.

**Clean project needs a newer app version: restart or update Pawscript**
: Restart Pawscript. If the message stays, update it.

**Clean project stopped: ...**
: A file could not be removed. The message says how much was freed before that.

**Clear the usage log?**
: Removes the record of which commands you used from the app. Nothing else depends on it. The daily usage files stay in [the app data folder](files.md#the-app-data-folder), where they can be deleted by hand.

**Clear undo history?**
: Every undo step is removed. The script stays as it is.

**Close while a track is running?**, **Close while a job is running?**
: The tab or the window was closed before the job ended. **Keep and close** stops the track and keeps what is tracked so far. **Drop and close** and **Stop and close** lose what the job has done. While the tracker is still finding the cuts or loading its models, nothing is tracked yet, so only **Stop and close** is offered. `Esc` lets it run on.

**clip.mp4 is cut off: the picture ends at 0:02.000 of 0:06.000. Download or copy it again**
: Only the first part of the file is there. The download may still run, or it stopped early. Close the video, download it again, then open it.

**Connect to nas?**
: The project was never opened here before, and it names a video or a script on another computer. When Pawscript looks for the file, Windows signs in there with your account name and a hash of your password. If you know the address, press **Connect**. **Cancel** leaves the project closed.

**Copy this folder to your own drive first**
: The portable folder is on a network drive. Copy it to a local folder, such as `C:\Pawscript`.

**CoTracker3 is not installed: using TAPNext++**
: The project asks for a tracker that Pawscript does not contain. TAPNext++ does the job instead. See [CoTracker3](cotracker.md).

**Could not copy**, **The clipboard is not available**
: Windows did not give Pawscript the clipboard. Another program may hold it at that moment, so try again.

**Could not make a playable copy: ...**, **The 720p proxy failed: ...**
: The lighter copy of the video could not be made. Check the free disk space, then try another size.

**Could not open clip.mp4: ...**, **Could not read clip.pawproj: ...**
: Windows refused the read, or the drive is gone. The message says which.

**Could not stop the device: ... Turn it off**
: The stop did not reach the device, so it can still be moving. Use the power switch or the emergency stop of the device at once. Then look at its connection before you play again.

**Couldn't add clip.mp4 to the library: ...**, **Couldn't free space in ...**, **Couldn't unpack clip.mp4 from clip.paw: ...**
: The step did not happen, for the reason in the message. Check the drive and its free space.

**Couldn't ask Stash for clip.mp4: ...**, **Couldn't check that Stash added clip.paw (...). The .paw is in the Paw folder**
: Stash did not answer. In the second case the publish itself worked. Check that Stash is running, then scan the Paw folder in Stash.

**Couldn't download clip.mp4 from Stash, so nothing was opened: ...**
: Check that Stash is running and the address and API key in Settings are right.

**Couldn't offer to remove the original video: ...**
: The publish worked. The original video is left where it is.

**Couldn't read the Stash scenes: ...**
: The scenes on the Projects page could not be loaded, for the reason in the message.

## D

**Delete Clips?**
: Removes a folder on the Projects page. No file is deleted.

**Delete "Name"?**, **Delete profile**, **Remove toy**
: Pawscript asks before it removes a snippet, a device profile or a toy of your own, because `Ctrl+Z` does not bring it back.

**Deleted 12 points, so the run no longer plays here**
: Every point of a tracked piece was deleted, so nothing plays there now. `Ctrl+Z` or **Unbake** in the Track menu brings the run back.

**Describe and Suggest need the graphics card. ...**
: Both run only on a supported [graphics card](requirements.md#graphics-cards), and the rest of the message says why this one is off. Name the actions by hand with `Shift+K`, and paint the parts by hand with **Groups** (`Tab`).

**Describe made no progress for 3 minutes, so it was stopped. ...**
: Another program may be using the graphics card. Close it and run **Describe** again. The limit is **Describe timeout** in Settings, under Tracking.

**Describe recognized no action. Add the actions by hand.**
: The tagger found no act it knows. Add the actions by hand with `Shift+K`. [Actions and tags](actions-list.md) lists them.

**Describing the shot failed: ...**, **Detecting shots failed: ...**
: The job stopped for the reason in the message, and **Show** opens the Tracking panel. See [Tracking stops or fails](troubleshooting.md#tracking-stops-or-fails).

**Details not saved to clip.pawproj: ...**
: The title, the tags or the creator were not written into the project, for the reason in the message. Press **Save** again when it is solved.

**Device: ...**
: The device or its server reported a problem. See [If the device does not play](playback.md#if-the-device-does-not-play).

**Device not responding**, **Device not responding: Name. Playback off**
: A command to the device failed. Check that it is on and connected, then press **Reconnect** in the status bar. Playback stays off until you turn it on.

**Device playback off: the output changed**
: Another device was picked, or one came or went. Playback never moves to a different device by itself. Turn it on again with `Ctrl+Alt+D`.

**Device playback off: the project changed**
: The project was closed, or another one is shown. The device was stopped. To play the project that is shown, turn device playback on again with `Ctrl+Alt+D`.

**Device stopped**
: The stop key or **Stop** was used, and the stop was sent. The video is paused and device playback is off. To go on, turn it on with `Ctrl+Alt+D`.

**Discard recovered changes?**
: Pawscript closed before the last changes were written to the project. **Discard** deletes those changes, and the project stays as it was last saved.

**Discard unsaved work?**
: The autosave is the only copy of a project that was never saved. **Discard** removes it for good.

**Download the tagger first. Describe and Suggest need it**
: The tagger is an optional model of 1.1 GB. **Models…** opens the list, where it is called **Hydra 3.5 tagger**.

**Download the tracker models first**
: Tracking needs model files that are not there yet. **Models…** opens the list. Download the needed ones there, or run **Download the needed tracker models** from the command palette.

**Dropping frames, 5 %**
: The PC cannot play this video smoothly at its size. Press **Make a proxy**. Tracking is not affected, because it reads every frame of the original.

## E

**Empty file (0 bytes), can't be read as a video: ...**
: The file has no content. Copy or download it again.

**Export failed: ...**
: Nothing more was written, for the reason in the message. Try another folder.

## F

**File not found**, **Video file not found**
: The video was moved or deleted. Press **Locate video…**.

**Fold held frames: ...**
: The video could not be read to find the held drawings, for the reason in the message. Until it works, scrubbing and stepping stop on every frame.

**Frame reader degraded**
: The tracker tools have trouble reading this video and use the slower way through the player. The result is the same. **Make a proxy** speeds it up.

**Free space?**
: Removes the library's copy of one video. The dialog says how editing gets it back.

**Fusion track is off. ...**, **Fusion track needs a point tracker ...**
: `T` cannot run on this PC. The sentence after it gives the reason, and most of them have an entry on this page. **Flow track** needs no paint and works without a card. For one part, paint it with **Groups** (`Tab`), then press **Track part** (`Ctrl+T`).

## G

**GPU trackers off**
: The graphics card or its driver cannot run the trackers. **Details** gives the reason and what to do, such as a driver to install. **Flow track** still works, and so do editing and publishing. See [the graphics card list](requirements.md#graphics-cards).

**Groups are painted per shot: Detect shots first (Shots panel)**
: Detect the shots, then paint.

**Grow: ... Painted as usual**
: The grow brush could not find the object, or SAM cannot run. The brush paints a plain stroke instead. If the message names Settings > Models, SAM's model is missing or the graphics card cannot be used.

## I

**Import clip.funscript**
: The axis already has points. **Add as reference ghost** keeps your points and draws the file behind them, to compare with. **Replace stroke** puts the file in their place, and `Ctrl+Z` brings yours back.

## L

**Library folder changed. Projects already in the old folder stay there**
: Move their folders into the new one to keep them in the library.

**Loading the trackers: Fusion track starts when they are in**
: The key was pressed right after Pawscript started. The track begins by itself.

**Looks not exported: ...**, **Looks not imported: ...**
: The file was not written or read. Your looks are unchanged.

**Loop cycle edited: its tiles are out of date**
: The first pass of the loop was changed after it was laid over the others. Press **Re-tile** to copy the change to every pass.

**Loop seam jumps 40 in 33 ms (1212 pos/s)**
: The end and the start of the loop are at different levels, so the script makes a fast step at every repeat. Press **Close join** to make them meet.

## M

**Mark an action here first**
: A gap fill needs an action, because the act decides how the strokes look. Add one with `Shift+K` and accept the fill again.

**Modifier track failed: ...**
: The part under the modifier could not be tracked. Paint it again, or correct another frame.

**Move to library?**
: The project, its runs and its history move into the library folder. The video stays where it is.

## N

**No connection to dl.openvalence.org: check the network, then try again**
: A model download could not start. A firewall or VPN can cause it.

**No connection to GitHub: check the network, then try again**
: The portable zip could not check for an update.

**No connection to Stash at ...: check that it's running and the network is up**
: Start Stash, or correct the address in Settings.

**No graphics card the trackers can use was found.**
: The PC has no NVIDIA or AMD card, or Windows does not see it. [Without a supported card](requirements.md#without-a-supported-card) lists what works.

**No room after them to duplicate**
: The copies would run past the end. Select less, or move the originals.

**No tracker installed takes a part**
: No installed tracker can follow a painted part on this PC. The text in parentheses says why.

**Not changed. ...**, **Not undone. ...**
: Some of the selected projects on the Projects page could not be written. The message names them with the reason. The others went through.

**Not committed: ...**
: The checkpoint was not made. Fix the reason in the message, or wait for the job it names, then commit again.

**Not enough GPU memory for this job, even after unloading the other models. ...**
: See [Out of video memory](troubleshooting.md#out-of-video-memory).

**Not exported: the bean plays up to 0.4 off the final script**, **Not exported: the video's length or frame rate is unknown, so a bean cannot name it**
: A bean must match the video and the script. Nothing was written. Export a `.funscript` instead.

**Not moved: ...**, **Not moved to the library: ...**
: The project stays where it was, for the reason in the message.

**Not packed: ...**, **Pack failed: ..., nothing written**
: No `.paw` file was made, for the reason in the message.

**Not published: clip.funscript is this project's reference script**
: Publishing would replace the script you compare against. **Publish as ...** writes under another name.

**Not published: clip.funscript is written, but clip.pawproj could not record v2**
: The script on disk is new. The project does not know it yet. Publish again once it can be written.

**Not published: Pawscript won't write to ... (...)**
: The Paw folder is one that Pawscript never writes to, for the reason in the brackets. Pick another one in Settings.

**Not published: set the Paw folder in Settings first**
: The video of this project is in the library itself, such as a download from Stash, so its script goes out in a `.paw` in the Paw folder. **Open settings** goes to it.

**Not published: source.json in the library folder can't be read**
: The library's record of the video is damaged or out of reach. Check the drive.

**Not published: still busy (...). Publish again when it finishes.**
: Another job is running. Wait, then press `Ctrl+Alt+S`.

**Not restarted: ...**
: The update is downloaded but not started, for the reason in the message. Press **Restart to finish** again.

**Not saved: clip.pawproj is open in another Pawscript window**, **Not saved: clip.pawproj is open in another tab**
: Close the project there, or save under another name.

**Not saved: still busy (...), save again when it finishes**
: Wait for the job, then press `Ctrl+S`.

**Not written**
: Shown in the status bar while the project cannot be written to its drive. The tooltip says why, and whether the work is kept in the app data folder. **Retry** writes it again.

**Nothing changed since the last commit**
: No commit is needed. The project is the same as the last one.

**Nothing is selected, so there is nothing to delete**
: Click what should go, then press the key again. Pawscript never deletes what is under the playhead by itself.

**Nothing new to track: every painted part is in the run. ...**
: `T` only adds parts that the run does not have yet. To track a part again, change its outline. To track the whole shot again, delete the run and press `T`.

**Nothing to export: every axis is empty**, **Nothing to publish: every axis is empty**
: There are no points yet. Track a shot or add points first.

**Nothing to track in the selection (cutaway, blank, filled or generated shots only)**
: Those shots are not tracked. Select a shot that is.

**Nothing was removed: ...**, **Nothing offered for removal: ...**
: The original video did not match what was published, or Stash refused. All files are still there.

## O

**Open 12 tabs?**
: Shown when more than 10 projects are opened at once. Each one takes a tab of its own.

**Opened clip.pawproj only, not the other files**
: Several files were dropped at once, and one project opens at a time. Open the others afterwards.

**Overwrite clip.funscript?**
: A script is there already. Its present state is kept as a `.bak` file first, and the title and tags in it stay.

## P

**Pack failed: ...**
: See **Not packed** above.

**Paint the part to track on the video**, **Paint the part with Groups (Tab) first**
: [Paint the part](painting.md), then run the tracker again.

**PawPlayer not found**
: PawPlayer is a separate program. **Find it…** points Pawscript to a copy on this PC.

**PawPlayer not opened: ...**
: The program did not start, for the reason in the message.

**Pawscript cannot write in this folder**
: Move the folder to `C:\Pawscript`. An antivirus or "Controlled folder access" can also cause it.

**Pick a device with a position axis**, **Connect a device first**
: Device playback needs a connected device that moves. See [Preview and devices](playback.md).

**Pick the part of the painted group first: point at it, then A**
: A painted group has no part yet. Point at it, press `A` and pick one.

**Project location**
: Asked once after an update from a version before 0.3.1. **Library** keeps new projects in one folder, and **Beside the video** goes on as before. After **Library** is picked, **Move** also brings in the projects there are. See [Move the projects you have](library.md#move-the-projects-you-have).

**Publish failed: ...**
: The publish did not finish, for the reason in the message. For a library project, the Paw folder is unchanged.

**Put Pawscript in its own empty folder, for example C:\Pawscript**
: The portable folder has files that setup would replace. Extract the zip into an empty folder.

## R

**Remove the original video?**
: Offered after a library project is published. **Remove permanently** deletes the files that the window lists. **Remove with backup** moves them to the Recycle Bin or a backups folder, and **Leave it** keeps them. For a video from Stash, each of the three also makes the `.paw` the main file of its scene, and the window says where Stash puts what it removes.

**Remove the surge axis?**
: Its points go with it. Undo brings them back.

**Repaired on open: ...**, **Converted on open. ...**
: The project had data from an older version or a damaged entry. Check the named parts before publishing.

**Replace clip.paw?**
: A pack of that name is beside the video already. **Replace** writes over it.

**Replace files on disk?**
: A file was created or changed by something else. **Replace** keeps theirs as `.bak`. **Compare** shows theirs as a ghost. **Reload from disk…** opens your project again as it was last saved, and does not take the other script.

**Replace the published file?**
: An export would overwrite a published script. To keep it, export to another folder.

**Reset all settings?**, **Reset all shortcuts?**
: Settings or keys go back to their defaults.

**Restart into Pawscript 1.2.3?**
: Every open project is written first. The installer version can take a minute.

**Revert to saved?**
: Every unsaved change is discarded.

## S

**SAM 2.1 large is not downloaded. Get it in Settings > Models, or pick another model size**
: **Model size** or **Shaft: SAM model size**, both in the cog beside **Fusion track**, is set to a size that is not on this PC. The first download brings **tiny** and **small**. **Models…** opens the list with the other two, or set the size back to **small**.

**Save failed: ...**
: The project was not written, for the reason in the message. Your changes are still open.

**Save the project first: a reference points at its .pawproj and .pawruns**
: Press `Ctrl+S`, then add the reference.

**Scripts beside clip.mp4**
: The video is opened for the first time, and scripts lie beside it. **Edit** loads a file as the points you work on. **Reference** draws it as a line to compare with, and **Ignore** leaves it out. For a script of your own from scratch, set someone else's file to **Reference**.

**Scripts made with CoTracker cannot be used commercially**
: Shown the first time that optional tracker is picked. Its license covers the scripts it makes. See [CoTracker3](cotracker.md).

**Scrub cache: this video is larger than the cache limit, even made smaller**
: Raise the limit, or make a proxy. **Scrub cache…** is in the File menu.

**Set a range first (I / O)**
: The command works on a stretch. Press `I` at its start and `O` at its end, or click a shot.

**Setting up could not finish. Close Pawscript and start it again**
: It carries on by itself. If it fails again, check the antivirus.

**Setting up needs about 9.0 GB free on this drive**
: Free up space, or move the portable folder to another drive. Then start again.

**Setting up, one time: ...**
: The first start unpacks its runtime, which takes about a minute.

**Settings not imported: ...**, **Settings not exported: ...**
: The file was not read or written. The settings are unchanged.

**Settings not saved**
: The settings file cannot be written, so changes last only until Pawscript closes. The tooltip gives the reason. Free some space on the drive, then press **Retry**.

**Solo stroke: roll is not editable**
: Another lane is on **Solo**, so this one takes no edits. Press **Solo lane** again to end it.

**Stash at 127.0.0.1:9999 refused the API key (401 Unauthorized): check the key in Settings**
: Copy the key from the settings of Stash, under **Security**, and enter it again in Settings, under **Projects & tabs**.

**Stash didn't add clip.paw after 5 scans. The .paw is in the Paw folder**
: The publish worked. Run a scan in Stash.

**Stash has no trash folder**, **Trash folder not set: ...**
: **Remove with backup** moves the original into the trash folder of Stash, and none is set. **Set one…** picks a folder. It must be outside every Stash library. Nothing was removed.

**Stash no longer has clip.mp4 in its Stash scene, so there is nothing to download**
: The file was removed or moved in Stash. Find the scene there and scan its folder again.

**Stash put clip.paw in a new Stash scene instead of the original's, so its video bytes differ**
: Check the two scenes in Stash. Pawscript changed nothing else.

**Stash served a converted copy of clip.mp4, not the original, so nothing was opened**
: Pawscript needs the original file, so it kept nothing. Copy the file over another way and open it.

**Stash wasn't asked to add clip.paw: set the Paw folder in Stash in Settings**
: Fill in **Paw folder in Stash**.

**Suggest groups failed: ...**, **Training the suggestions failed: ...**
: The tagger could not do it, for the reason in the message. Paint the groups by hand, or try again when no other job runs.

## T

**TAPNext++ tracks the camera (0.82): it follows the whole picture, not the moving part**
: The run follows the whole picture, because the camera moves more than the parts do. The number goes from 0 to 1, and from 0.7 on the message appears. See [When the camera moves](fix-tracking.md#when-the-camera-moves).

**That autosave is gone**, **That entry could not be read**
: The autosave or checkpoint file was removed or is damaged. Pick another.

**That version has no points to compare**
: Nothing was tracked or placed yet when that checkpoint was made. Pick a later one.

**The connection to Stash at ... broke off: try again**
: Stash answered, and then the connection dropped. Check that Stash is still running.

**The copy was not written to ...: ...**, **The sample could not be copied to ...: ...**
: The drive or the folder refused the write, for the reason in the message. Pick another folder, or free some space.

**The driver of this graphics card (RTX 4090) is too old (566.36). Install NVIDIA driver 580 or newer, then restart the PC.**
: The card is on the list, but its driver is older than the trackers need. Get the new one from the NVIDIA or AMD website. On an AMD card the version is not shown, and **AMD Adrenalin 26.11.2** is the oldest that works.

**The file is cut off here. Download or copy it again.**
: Playback reached the part of the video that is missing. Download the whole file, then open it again.

**The graphics driver reported an error; the tracker restarts on the next run.**
: Run the job again. If the message repeats, restart the PC and update the driver.

**The installed Pawscript 0.3.0 did not start, because the copy in C:\Pawscript is running. ...**, **This copy of Pawscript (0.3.0) did not start, because ...**
: The installer and the portable zip count as the same program, and only one can run at a time. Close the window that is open, then start the other one.

**The last tracker job failed**
: Shown in the status bar until the next job starts. **Details** opens the Tracking panel with the whole error. See [Tracking stops or fails](troubleshooting.md#tracking-stops-or-fails).

**The download and the runtime it unpacks need 8.4 GB on C: and only 5.0 GB is free: ...**, **The download needs ... GB on ...**
: Nothing was downloaded yet. Free the amount the message names, or press **Choose folder…** to keep the models on another drive.

**The original stays: clip.paw didn't read back as the same video**
: The copy could not be verified, so nothing was deleted.

**The picture was lost, and loading the video again did not bring it back.**
: The graphics driver may have restarted, or the file is damaged there. Save, then restart Pawscript.

**The save dialog could not open: ...**
: Windows did not open its file window. Try again, and restart Pawscript if it repeats.

**The tagger (Hydra 3.5) is not installed. Get it in Settings > Models.**
: Download it under **Models**.

**The tracker did not answer within 2 minutes. ...**, **The tracker sent nothing for 3 minutes after its start, so it was stopped. ...**
: The tracker took too long to start, or it hangs. Track again. On a slow disk, raise **Tracker start timeout** in Settings, under Tracking. If the message repeats, restart Pawscript.

**The tracker did not start**, **The tracker is not installed**
: The program that follows the picture is not running, so **Fusion track**, **Flow track** and **Track part** do nothing. Editing and playback still work. Press **Retry**, or restart Pawscript. If the message stays, look under **Settings > Models** whether the runtime is **Installed**. See [Tracking stops or fails](troubleshooting.md#tracking-stops-or-fails).

**The tracker stopped unexpectedly. Try again, it starts by itself. If it stops again, restart Pawscript**
: The tracker is a program of its own, and it ended in the middle of a job. A crash or an antivirus can be the cause. The project is not affected. If it happens on every try, look into the antivirus quarantine, then use **Help > Copy bug report**.

**The trackers cannot use this graphics card (RTX 4090), although its driver (581.80) is new enough. ...**
: The driver was updated without a restart, or it has stopped working. Restart the PC. If the message stays, install the driver again.

**The trackers do not run on this graphics card (Radeon 890M Graphics). ...**
: The AMD runtime is made for the cards that the message names. [Without a supported card](requirements.md#without-a-supported-card) lists what works.

**The tracker's PyTorch could not load. ...**
: A Windows file that the tracker needs is missing, or an antivirus has moved one away. Install the Microsoft Visual C++ Redistributable, look into the antivirus quarantine, then restart Pawscript.

**The video failed to decode (damaged file or unsupported profile).**, **The video could not be read (file moved or unreadable).**
: Check that the file is still in its place. Then press **Make playable proxy**. If that fails, get another copy of the video.

**The webview can't play this file (codec or container not supported).**
: The player cannot show this format. Press **Make playable proxy**.

**This build has no sample project**
: This copy of Pawscript was built without the sample files. The copies on the releases page have them.

**This folder already has ..., which Pawscript did not put there**
: Extract the portable zip into an empty folder.

**This folder is inside OneDrive**
: Move the folder to a local one, such as `C:\Pawscript`. Dropbox, Google Drive and iCloud give the same message.

**This folder's path is too long**, **Your Windows user folder's path is too long**
: Use the portable zip in a short folder, such as `C:\Pawscript`.

**This graphics card (GTX 1060) is too old for the trackers.**, **This graphics card (...) is too old for this build.**, **... is not supported by this build yet.**
: A new driver does not change this. [Without a supported card](requirements.md#without-a-supported-card) lists what works.

**This graphics card (RX 9070 XT) needs the AMD (ROCm) runtime, and another one is in use. ...**
: The runtime holds the parts of the tracker that are made for one brand of card. Pick the other one under **Runtime** in **Settings > Models**, and download it if it is not there.

**This job needs an NVIDIA or AMD graphics card that the trackers can use**
: The step has no slower way without a card. [Without a supported card](requirements.md#without-a-supported-card) lists what works.

**This needs about 4 GB of graphics memory, and only 2.4 GB can be used now. ...**
: The job was not started. The second number is the free memory of the card less 1 GB, which stays free for Windows. Close games and other programs that use the card first. If the card itself is small, [Out of video memory](troubleshooting.md#out-of-video-memory) has the settings for it.

**This panel crashed**
: The project is safe. Press **Reload panel**.

**This video already has a library project**
: **Open it** opens that project.

**Tile loop**
: The loop has no range or shot end after it, so Pawscript asks how far the strokes should repeat.

**Track every action: ...**
: The list of tracks has ended. The message counts the runs that were made and what is left. If parts must be painted first, the list opens again and shows where.

**Top torso was seen in 2 % of the shot. Paint it on a frame where it shows well too, then press ...**
: A part that was added to a run was visible in less than a fifth of the shot, so **Fused** can mix it only there. Paint the same part on a later frame and track again. Both paintings then count as one part. The same message appears for any part.

**Tracker models missing**
: `T` and **Track part** need them, and editing does not. Press **Download** in the status bar.

**Tracking failed: ...**
: The run stopped for the reason in the message, and **Show** opens the Tracking panel. See [When the tracker itself fails](fix-tracking.md#when-the-tracker-itself-fails).

**Tracking failed: Tracking made no progress for 10 minutes, so it was stopped.**
: Track a shorter range. The limit is **Stall timeout** in Settings, under **Tracking**.

**Tracking is running in clip.mp4: start this when it ends, or stop it there**
: One tracker job runs at a time.

**Tracking on CPU**
: The card could not be used for this job. It runs on the processor and takes much longer. See [Tracking is slow](troubleshooting.md#tracking-is-slow).

## U

**Update check: ...**
: The check failed, for the reason in the message. Nothing changes.

**Updates are not configured in this build**
: Get new versions from the [releases page](https://github.com/openvalence/Pawscript/releases).

## V

**Valence: ... . Playback off**
: The hub no longer takes commands. The reason is in the message, such as a pause or a stop on the hub. See [A Valence hub](playback.md#a-valence-hub).

**Valence: control requested. Approve it on the hub or its app.**
: The machine cannot be moved until the request is approved.

**Valence: enter the hub address**
: Type the address in the **Device** panel under **Valence hub**, then press **Connect**.

**Valence hub disconnected: Name**
: The connection to the hub dropped, and playback is off. The link comes back by itself. Turn device playback on again.

**Video frames unreadable**
: The part of Pawscript that shows single frames, for scrubbing and the film strip, cannot read this video. Playback goes on. Press **Make a proxy**, which makes a copy that can be read. The script stays as it is.

## W

**Windows could not install the update: ...**
: The old version stays. Close other copies of Pawscript and try again, or install from the releases page.

**Windows protected your PC**
: Shown by Windows at the first start. Press **More info**, then **Run anyway**.

> **See also:** [Troubleshooting](troubleshooting.md), [When a track is wrong](fix-tracking.md), [Report a problem](troubleshooting.md#report-a-problem)

# The window

This page names every part of the Pawscript window and says what it does.

Use it to look things up. For a button under the picture, for example, go to [The row under the video](#the-row-under-the-video). Each area links to the page that explains the work done there.

Hold the pointer still on any control to read its name and its key. If a control is gray, its tooltip gives the reason.

## Help on anything

> **Reference**  
> Menu: **Help**  
> Key: `F1`  

`F1` explains whatever the pointer is on: a button, a setting, a menu entry, a panel, a row of the timeline or a mark on it.

1. Point at the thing without clicking it.
2. Press `F1`, and a help card opens beside it.
3. Press `F1` again, or **Read more**, to open the guide at that place.

[![The pointer is on a control, F1 is pressed, and a card with its name, its key and its explanation opens beside it](img/loop-help.webp)](img/loop-help.mp4)

The card says what the thing is, how it is used, which values it has and which key runs it. Tips and a short film follow where there are some. For a command, **Edit shortcut** gives it another key. The card closes with `Esc` or a click elsewhere. If the keyboard opened it, `Tab` goes through its links and the arrow keys scroll it.

If the pointer is on an empty place, the card explains the area. `F1` also works in dialogs, in menus, on the Projects page and while a text field is being typed in.

The guide opens in a panel of its own, so it can stay open beside the work. **Read it large** at the top right of the panel shows the same page in a wide window, and `Esc` closes that window. It is part of the program and needs no connection.

| Entry in the Help menu | What it does |
|---|---|
| **What is this?** | Turns the pointer into a question mark. The next click explains what is clicked and does not press it. `Esc` leaves |
| **Guide** | Opens the guide panel, with a search over every page |
| **Quick start** | Opens the [quick start](quick-start.md): from a video to a script, step by step |
| **Take the tour** | Leads through a first script on the sample clip |
| **Open the sample project** | Copies a finished example to the Videos folder and opens the copy |
| **Keyboard shortcuts** | Opens the list of keys, those of the open tab first. `Shift+/` does the same |
| **First-run hints** | Shows the [next step](#the-first-run-hint) under the menus |

The other entries of the menu, such as **Check for updates**, are on [Commands](commands.md#help).

> **Tip:** Hover a tool in a menu and press `F1` before the first use. The card shows what it changes, so nothing has to be tried and undone.

## The parts of the window

The top bar and the status bar stay where they are. Everything between them is made of areas that can be [resized, moved and folded](#move-and-resize).

![The Pawscript window on the Track tab with the sample project open and its ten parts numbered](img/window.png)

| | Part | What it is for | Page |
|---|---|---|---|
| 1 | Menus | Every command that has no button, with its key | [Commands](commands.md) |
| 2 | Workspace tabs | The four stages of the work: **Shots**, **Track**, **Refine**, **Review** | [Workspace tabs](#workspace-tabs) |
| 3 | Project tabs | The Projects page and the open projects | [Project tabs](#project-tabs) |
| 4 | Left dock | What there is to work with: shots, runs, modifiers. In Review, the numbers | [Panels](#panels) |
| 5 | Video area | The picture, its overlays and the row of playback controls | [The video area](#the-video-area) |
| 6 | Right dock | The settings of what is selected, the device and the history | [Panels](#panels) |
| 7 | Lane toolbar | Axes, tracking, snapping, view and recording | [The lane toolbar](#the-lane-toolbar) |
| 8 | Timeline | Shots, actions, modifiers and the script | [The timeline](timeline.md) |
| 9 | Bottom tray | The **Rows** panel. Folded by default | [Rows](#rows) |
| 10 | Status bar | What is selected, what is running and what went wrong | [The status bar](#the-status-bar) |

## The menus

The menus hold the whole program, including the commands that have no button. Each entry shows its key, and a right-click on an entry gives its command a key or changes the one it has.

| Menu | Holds |
|---|---|
| **File** | Open, import, commit, publish, export, checkpoints, pack and clean, proxy and scrub cache, settings, **Open recent** |
| **Edit** | Undo, copy and paste, the selection, the range, points, axes, recording, transform tools |
| **Play** | Playback, jumps, speed, loops, sound, device |
| **View** | Zoom, tabs, docks and areas, theme and density, overlays, rows of the timeline, snapping |
| **Track** | Painting groups, tracking, direction, anchors, runs, Bake |
| **Review** | Copy the statistics, take over a reference, clear the difference markers |
| **Help** | [Help on anything](#help-on-anything), sample project, keys, updates, bug report |

A click opens a menu, and the pointer then opens the ones beside it. An entry with an arrow at its end holds more entries. A check mark stands in front of a switch that is on.

**Open recent**
: The last ten files, at the end of the **File** menu. A click opens one in a tab of its own. A file that was not in its place when Pawscript started ends in **(missing)**; a click looks for it again.

**Assign shortcut…**, **Change shortcut…**
: The last entry when a menu entry or a button is right-clicked. It opens the shortcut editor at that command, and the next keys you press are its new shortcut. See [Change a key](keys.md#change-a-key).

Three buttons are at the right end of the top bar.

**Undo** (`Ctrl+Z`), **Redo** (`Ctrl+Y`)
: Take back the last step, or bring it back. The tooltip names the step, and the [Undo history](#undo-history) panel lists all of them.

**Command palette** (`Ctrl+K`)
: Finds every command, setting and panel by name, which is the fastest way to something whose menu is not known. Type `:` and a time to go to that time.

## Project tabs

Each open project has a tab in the top bar. Several can be open at once, and a tracker job goes on in a project that is not shown.

**Projects**
: The page that lists all projects, described under [The Projects page](#the-projects-page).

**A project's tab**
: One open project, with the name of its file. A click shows it, and a drag changes the order of the tabs. `Ctrl+Tab` goes to the next one. Hover the tab for the full path, and right-click it for its menu.

**The cross on a tab**
: Closes the project, as a middle-click or `Ctrl+W` does. No question is asked, because the project is already saved. While a track runs, Pawscript asks first.

**A name in italics**
: The project is open but not in memory, and a click loads it from disk.

**The ring on a tab**
: A job is running in a project that is not shown. The ring fills as the job goes on.

A right-click on a tab opens its menu, with **Close** and these three entries:

**Close others**
: Closes every open project except this one. No question is asked, because the projects are already saved.

**Show in Explorer**
: Opens the folder of the project file. For a video that has no project file yet, it opens the folder of the video.

**Copy path**
: Copies the full path of the same file, for example to paste it into the file dialog of another program.

### The Projects page

The page lists videos and projects as cards. While it is open, the workspace tabs are hidden. [Projects and library](library.md) covers the page in full.

![The Projects page with a card selected and its nine parts numbered](img/projects.png)

| | Part | What it does |
|---|---|---|
| 1 | **Search** | Finds cards by title, tag, creator, status or folder |
| 2 | **Sort by** and the arrow | The order of the cards. **Recent** and **To do** have a fixed order, so the control is off there |
| 3 | **Cards**, **List** | The layout. The slider beside them sets the size of the cards |
| 4 | **Open video or project…**, **Import funscript…**, **Empty script** | Start a project from a video, from a script, or from nothing. **Empty script** has one empty stroke axis and no video |
| 5 | The list at the left | **To do**, **Recent**, **All projects**, **Library**, **Stash** and your own folders. **Stash** is shown only after a server is connected. **Pin as start page** in the right-click menu makes the page open on that row |
| 6 | **New folder**, **Add folder…** | **New folder** makes a folder in this list only. **Add folder…** links a folder on the disk and lists its videos |
| 7 | **WIP**, **Draft**, **Final**, **No status**, **Not started** | Show only the cards with that status. **Tag** beside them filters by tag |
| 8 | A card | A click selects it, and a double-click opens it. The [card menu](library.md#card-menu) has entries such as **Locate…**, **Tags…** and **Forget** |
| 9 | The panel at the right | Shown while a card is selected. It has the preview, the status, the buttons to open the project and its details. **Save** writes the details |

The **Stash** view has its own filters: a Stash tag, **Has a script**, **Not published** and **By folder**. [Stash](library.md#stash) explains them.

## Workspace tabs

A workspace tab shows the panels and rows for one stage of the work. The project stays the same in all four, so changing the tab changes nothing in the script. Each tab remembers its own arrangement of the window.

| Tab | Key | Left dock | Right dock |
|---|---|---|---|
| **Shots** | `Ctrl+1` | Shots, Modifiers | Inspector, Undo history, Checkpoints, Settings |
| **Track** | `Ctrl+2` | Tracking, Modifiers | Inspector, Points, Machine, Undo history, Checkpoints, Device, Settings |
| **Refine** | `Ctrl+3` | Modifiers. Folded | Inspector, Quick transforms, Points, Transform, Machine, Snippets, Undo history, Checkpoints, Device, Settings |
| **Review** | `Ctrl+4` | Statistics, Compare, Heatmap, Modifiers | Points, Transform, Machine, Undo history, Checkpoints, Device, Settings |

### The Shots tab

> **Reference**  
> Menu: **View > Shots tab**  
> Key: `Ctrl+1`  

The Shots tab is the first stage: find the cuts, correct them and describe what happens in each shot. The timeline shows pictures of the shots and no script lanes. Start here with a new video, because the trackers start over at every cut.

![The Shots tab with three shots listed at the left and their first and last frames in the timeline](img/tab-shots.png)

### The Track tab

> **Reference**  
> Menu: **View > Track tab**  
> Key: `Ctrl+2`  

The Track tab is where the motion comes from: paint the parts, track them, and correct the direction. The result of each track is a run, drawn on the stroke lane. The next step is to play the shot and compare the line with the picture.

![The Track tab with a tracked shot, the parts listed beside the rod, and the run strip and run controls under the stroke lane. The right dock is folded](img/tab-track.png)

### The Refine tab

> **Reference**  
> Menu: **View > Refine tab**  
> Key: `Ctrl+3`  

The Refine tab is for changes to the points, by hand and with the transform tools. The left dock is folded, which leaves more width for the lanes. A shot that was tracked well needs little here.

![The Refine tab with seven points selected and the Transform panel open at the right](img/tab-refine.png)

### The Review tab

> **Reference**  
> Menu: **View > Review tab**  
> Key: `Ctrl+4`  

The Review tab is the last look before publishing: read the numbers, find problems and compare with another script. The sound is shown as a row, so a beat and a stroke can be compared by eye.

![The Review tab with the Statistics panel at the left and the Points panel at the right](img/tab-review.png)

## The first-run hint

On a new installation, a row under the top bar names the next step for the shot at the playhead, with its key.

**Next step**
: What to do next with this shot, such as painting the parts or pressing `T`, and the tab in which it is done. It changes as soon as the step is done, or when the playhead goes to another shot. While a track runs, it says so.

**Quick start**
: Opens the [quick start](quick-start.md) inside the app. It has every step from the first cut to the finished script.

**The cross**, **Hide this hint**, **Turn off the hints**
: Hides the hint for this step. On a step that is hidden already, it turns all hints off. **First-run hints** in the Help menu turns them on again.

## The video area

The video, what is drawn over it, and the controls that play it.

### The picture

The frame of the video at the playhead. The overlays are drawn over it, and nothing done here changes the video file.

| Do this | Result |
|---|---|
| Wheel | Zoom at the pointer |
| Drag while zoomed in, or middle-drag | Move the picture |
| Double-click | Switch between the whole picture and 100 % |
| Right-click | Overlays, **Copy frame** and **Save frame…**. In the Track tab also **Open in Groups** |

Small readouts are shown in the corners of the picture, each only while it says something.

At the top left:

**Zoom, rotation, flip**
: The picture is zoomed or turned, and a click fits it again.

**Loop**
: Loop playback is on, and a click turns it off.

**Speed**
: Playback is slower or faster than normal, and a click sets 1×.

At the top right:

**seeking**, **N dropped**
: The video is still loading a frame, or this many frames were skipped in playback. A [proxy](#sound-view-and-proxy), made in the row under the video, helps with both.

**VFR**, **~frames**
: The time between frames varies, or the frame numbers are estimated. Playback, steps and strokes use the real time of each frame, so nothing has to be set.

#### If there is no picture

**No video**
: The project has a script and no video. Press **Open video…** (`Ctrl+O`) to work on one. Without a video, the number keys still place points at the playhead: `0` is the deepest, `9` is 90.

**A card on the picture**
: Shown when the video cannot be found, read or played. Its title says which, and the line under it gives the reason. [Messages](messages.md) has an entry for each. The script and the tracks are not harmed.

**Locate video…**
: Asks where the video file is now. Choose the same video at its new place, and the script, the shots and the tracks fit again.

**Make playable proxy**
: Makes an H.264 copy that Pawscript can play, and plays it. The original stays as it is, and tracking still reads it. **Cancel** ends the job.

[Troubleshooting](troubleshooting.md) covers the other faults of a video.

### The row under the video

![The playback controls in one row under the video, with sixteen controls numbered from left to right](img/video-controls.png)

| | Control | What it does | Key |
|---|---|---|---|
| 1 | **Go to start**, **Previous frame**, **Play**, **Next frame**, **Go to end** | Playback and single frames | `Home`, `←`, `Space`, `→`, `End` |
| 2 | **Loop playback** | Repeats the loop or the range | `Shift+L` |
| 3 | **Playback speed** | Slower or faster than normal. The entries under **Frame by frame** show one frame after the other without sound | `[`, `]`, except in the Shots tab |
| 4 | **Time format** | Minutes and seconds, frame number, timecode or seconds. A click changes to the next one | |
| 5 | **Current time** | Click and type to go somewhere: `1:23.456` is a time, `#120` a frame, `+10f` ten frames on, `-2s` two seconds back. `Enter` goes there | `Ctrl+G` |
| 6 | **f** and the frame number | The frame on the screen. Type, drag sideways or use the arrow keys. **f~** means that the numbers are estimated, because the frame rate varies or is unknown | |
| 7 | **fps** | The frame rate of the video | |
| 8 | **Mute** | The volume slider opens while the pointer is on the button. The wheel changes the volume | `Ctrl+M` |
| 9 | **View** (shows the zoom) | Zoom, orientation, guide lines, the color around the picture, **On-video readouts** and **Run overlay**. None of it changes the video or the script | |
| 10 | **Proxy** (shows **Original** or a height such as **720p**) | Makes and plays a smaller copy for smoother playback. A lower height plays more smoothly and shows less detail. Tracking always reads the original | |
| 11 | **Position bar** | Shows the script's position on the picture. The bar can be dragged anywhere | |
| 12 | **Position bar on the shaft** | Lays the bar along the shaft, from the tip to the base. It needs a tracked shaft. See [Position bar](#position-bar) | |
| 13 | **Six-axis preview** | Shows all axes as a small moving platform | |
| 14 | **Device view** | A column beside the picture that moves as the script does. See [Device view](#device-view) | `M` |
| 15 | **Open in PawPlayer** | Plays the current script in the player. See [Watch it in PawPlayer first](publish.md#watch-it-in-pawplayer-first) | `Ctrl+Alt+P` |
| 16 | **More** | **Go to time or frame…**, **Go to start**, **Go to end**, **Play around playhead**, **Copy frame**, **Save frame as PNG** and **Time format** | |

In a narrow window some of these controls are hidden, and their commands stay in the menus.

#### Playback and time

**Go to start**, **Go to end**
: Moves the playhead to the first or the last frame of the video.

**Previous frame**, **Next frame**
: Moves the playhead by one frame. Use it to find the frame on which a stroke turns. `Ctrl+←` and `Ctrl+→` jump 5 seconds, and `PageUp` and `PageDown` 10 frames. If points are selected, the arrow keys move the points instead. Press `Esc` first to clear the selection.

**Play**, **Pause**
: Plays the video from the playhead, and pauses it. The device view, the position bar and the previews move with it. If **Play on device with the video** is on, a connected device moves too. `J` plays backward, faster with each press, and `K` stops.

**Loop playback**
: Repeats the loop under the playhead. If there is no loop, it repeats the range from `I` to `O`. Use it to watch one group of strokes until it is right. A second click plays on past the end.

**Playback speed**
: From 0.025 to 4 times the normal speed. At 0.5× a turn is far easier to judge. The script and a connected device keep the same pace as the video. The entries marked **steps**, 0.05× and 0.025×, show one frame after the other without sound. `\` goes back to 1×.

**Time format**
: How the time beside it is written. A click changes to the next one, and **More** has all four. Frame 690 of a video with 30 frames a second is `0:23.000`, `690`, `00:00:23:00` or `23.000s`.

**Current time**
: The time at the playhead, with the length of the video beside it. Click it, type a place and press `Enter`. `Esc` leaves without a jump.

| Typed | Goes to |
|---|---|
| `1:23.456`, `83.4s`, `1200ms` | A time |
| `#120`, `120f` | A frame |
| `+10f`, `-2s` | A place counted from here |

**Frame**
: The number of the frame on the screen, with the number of frames in the video. Type a number, drag it sideways, or use `↑` and `↓` in the field. **f~** means that the numbers are estimated.

**fps**
: Frames per second of the video, read from the file. **VFR** beside it means that the time between frames varies, and the number is the average. It cannot be changed here.

#### Sound, view and proxy

**Mute**, **Unmute**
: Turns the sound off and on. The button is gray if the video has no sound.

**Volume**
: The slider that opens over **Mute**. The wheel over the button changes the volume in steps of 5. It is only the volume in Pawscript, and it is kept for the next video.

**View**
: The menu of the picture. The button shows the zoom, and it is colored while the picture is zoomed, turned or mirrored. Nothing in it changes the video, the tracks or the script.

**Fit**
: Shows the whole picture, as large as the area allows. The default. A double-click on the picture does the same.

**Fill**
: Fills the area with the picture and cuts off what does not fit.

**100% (pixel exact)**, **200%**
: Shows each pixel of the video as one pixel or as two by two pixels of the screen. Use it to see small parts and fine edges. Drag the picture to move it.

**Custom zoom**
: The zoom that was set with the wheel, from 5 to 3200 %.

**Orientation**
: Turns the picture by a quarter, or mirrors it. Use it for a video that was filmed on its side. The direction of the strokes stays as it is.

**Guides**
: Lines over the picture. **Rule of thirds** draws them at one and two thirds of the width and the height, and **Safe areas** draws frames 5 % and 10 % in from the edges. They are not in a saved frame.

**Letterbox**
: The color around the picture: **Black**, **Gray**, a **Checker** pattern or a **Custom color…**. Choose a lighter one to see where a dark video ends.

**On-video readouts**
: Shows or hides the small readouts in the corners of the picture. The cards for a missing or unplayable video always show.

**Proxy**
: A lighter copy of the video for playback and scrubbing. Use it if playback stutters, for example with a 4K video. The button says which is playing, **Original** or the height of the proxy. The choice is kept for each video.

**Make a proxy**
: Makes a proxy of the height you click and plays it once it is ready. **480p** plays most smoothly, and a taller one shows more detail. The work goes on in the background, and the status bar shows how far it is. Tracking still reads the original.

**Original**, **Proxy 720p**
: Changes between the original and a proxy that was made before. The playhead stays on its frame.

**More**
: The commands that have no button of their own: jumps, **Play around playhead**, the frame as a picture, and the time format.

**Copy frame**
: Puts the frame on the screen on the clipboard as a picture in the size of the video. The overlays are not in it.

**Save frame as PNG**, **Save frame…**
: Saves the frame on the screen as a picture file. The name has the number of the frame, and the folder of the video is offered first. The overlays are not in it.

**Play around playhead**
: Plays from 1.5 seconds before the playhead to 1.5 seconds after it, and goes back. Use it to judge one cut or one turn.

### Position bar

The position bar draws the script's position on the picture, so a wrong direction or a late turn shows while the video plays. On the shaft, it has handles while the pointer is near it.

**The bar**
: The marker is the position now: at 0 the script is deepest, and at 100 all the way out. The dots under the marker are denser in a faster stroke. The word **tracking** beside it means that it follows a track that is still running.
: Drag the bar to move it, or drag an end to change its length and angle. `Shift` makes the drag finer, and `Esc` cancels it. Its place is kept for each video. A right-click has **On the shaft** and **Back to its default place**.

**Position bar on the shaft**, **On the shaft**
: Lays the bar along the tracked shaft, with 0 at the base and 100 at the tip, and moves it with the shaft. The hollow diamond is where the tracker sees the partner. If the marker and the diamond stay together, the script agrees with the picture. In a shot without a tracked shaft the bar stays where you put it, and the tooltip of the button gives the reason.

**The two ends**
: Drag one to set where the shaft ends, with `Shift` for fine steps. `Esc` cancels the drag.

**Move**
: Drag to put the bar beside the shaft, where it hides less of the picture. A double-click puts it back.

**W** and **Opacity**
: The width of the bar and how much shows through it. Drag either to the left or right. A double-click on **W** makes the width automatic.

**The color squares** and **End labels**
: The color of the bar, and whether 0, 100 and the tracking tag are written on it.

**Flip this shot**
: Draws the bar with 0 at the tip and 100 at the hilt in this shot. The script does not change; to turn the strokes around, press `F`.

To find a lost bar again, right-click its button under the video and choose **Back to its default place**.

### Six-axis preview

A small drawing of all six axes at the playhead: a sleeve on a fixed shaft. Use it for a script with roll, twist or the other axes, to see whether they move together as the bodies do. It never changes the script, and the travel of each axis is a guess, because every machine differs.

Drag the preview to move it. A right-click has **Back to its default place and view**.

**The sleeve**
: The body that moves. The colored ring is its opening, and the stripe with the knob shows how far it is turned. The dashed outline is the middle position, and the line is the path of the opening in the last second.

**The views**
: The buttons at the top pick the side to look from:
  - **3/4** shows every axis.
  - **you** is the view of the wearer, the person the shaft belongs to.
  - **facing** looks back at the wearer.
  - **side** is from the wearer's left. Stroke, surge and pitch show best.
  - **feet** is from the wearer's feet.

**×1**, **×3**, **×6**
: Draws every axis but the stroke 3 or 6 times larger, so that small moves show. A click changes to the next one.

**The gauges**
: The value of each axis now. Point at one to see that axis alone in its color. Click it to keep the others still until the next click. A dim gauge has no points in this shot.
  - **stroke** goes in and out along the shaft.
  - **surge** goes up and down across the shaft, as the wearer sees it.
  - **sway** goes to the wearer's left and right.
  - **twist** turns around the shaft.
  - **roll** tilts to the left and right.
  - **pitch** tilts up and down.

**The words in the corner**
: What the drawing follows. **script** means the points of the script, and **tracking** a track that is still running. **vs frame** means that only one body was tracked. Its angles are then measured against the picture.

**The top right corner**
: Drag it to make the preview larger or smaller.

### Device view

A column beside the picture shows the position that plays now and the strokes that come next. [On the screen](playback.md#on-the-screen) explains what to look for in it.

**The settings button**
: **Follow the device planner** draws what the device does with the script. **Side** puts the column left or right of the picture.

**Fold to the rail**, **Hide**
: Make the column narrow, or close it.

The numbers under it are the speed against the limit of the [device profile](playback.md#adjust-the-playback), the position and the last command. The wheel changes how far ahead it shows. Drag the inner edge of the column to change its width.

### Overlays

> **Reference**  
> Menu: right-click the picture, **Overlays**  

| Overlay | Shows |
|---|---|
| **Readouts** | The corner readouts |
| **Position bar**, **Position bar on the shaft**, **Six-axis preview**, **Device view** | The same as the buttons under the video |
| **Shaft on the video** | The full length of the shaft and the tracked depth, with handles |
| **Tracking activity** | Points, masks and progress while a tracker runs |
| **Skeleton** | A skeleton drawn through the painted parts. The tracker does not use it. Key: `Shift+Y` |
| **What the tagger sees** | What the tagger found on this frame: tags, boxes and outlines of parts. Key: `Alt+Shift+H` |
| **What Suggest sees** | Where the suggestions look for each part. Key: `Alt+Shift+S` |
| **Run overlay** | What is drawn of a run: **Groups**, **Direction**, **Tracker view** or **Points only** |

[What the tracker sees](tracking-reference.md#what-the-tracker-sees) explains the drawings.

### The tracker column

A column at the left edge of the picture lists what the tracker follows. It is shown in the Track tab while **Run overlay** is set to **Tracker view** and the shot has a run.

**Parts**
: The tracked parts. A click hides or shows a part, and `Ctrl` with a click shows only that one. Right-click a part for the same, and for **Show all channels**. The bar shows how much a part moves, and the number how closely it follows the stroke. A second bar in the warning color means that 15 % or more of its points were lost, so its strokes there need a look. Older projects also list **Motion groups**.

**Hide this channel**, **Show this channel**, **Show only this channel**, **Show all channels**
: The right-click menu of a row in the list. It hides or shows the drawings of one part, and the run stays as it is. Hide a part that covers the place you want to see.

**Tracker view options**
: Which layers are drawn, and the opacity of each. A lower opacity leaves more of the picture to see.

**The buttons at the foot of the column**
: The same layers as one click each: points, center paths, part outlines, heatmap, labels, camera motion, stroke axis and more. They change the drawing and never the run.

**Pick a pair**
: Click two parts on the video to measure one against the other.

**The arrow at the top**
: Folds the column to icons.

### The Groups tool

> **Reference**  
> Tab: **Track**  
> Panel: the lane toolbar, **Groups**  
> Key: `Tab`  

The tool for painting the parts that are tracked. While it is open, a column of tools is at the left of the picture, and a card at its right lists the painted frames of the shot. Most letter keys then belong to the tool, for example `K` picks a brush there and does not split the run.

[Painting parts](painting.md) explains the work, and [Controls of the tool](painting.md#controls-of-the-tool) has every button.

## Panels

A panel is opened by its icon or name at the top of its dock. If the dock is folded, a click on the icon in the rail opens it. The command palette (`Ctrl+K`) also opens a panel by name.

A panel exists only in the workspace tabs named under it. If a panel cannot be found, go to one of those tabs first.

### Checkpoints

> **Reference**  
> Tab: **Shots**, **Track**, **Refine**, **Review**  
> Panel: right dock, **Checkpoints**  
> Menu: **File > Checkpoints**  

The commits, published versions and automatic checkpoints of this project. Any of them can be compared with the present script or brought back, as [Go back to an earlier state](library.md#go-back-to-an-earlier-state) explains.

**Commit…**, **Publish**
: The same as in the File menu. [Commit](publish.md#commit) names the present state, and [Publish](publish.md#publish) writes the script for players.

**v1 published**
: Which version a player reads, and how many edits were made after it. Those edits are not in the file until the next **Publish**. **Not published** means that this project has not written a script yet.

**Show**
: Filters the list: **Everything**, **Commits and publishes**, or one shot or part of the project.

**An entry**
: One state of the project. It shows its kind, the time, its name, what changed since the entry before it, and how many points, runs and shots it holds. The kind is one of these:
  - **Commit** was made with **Commit…**, and stays until you delete it.
  - **v1**, **v2** and so on were published, and stay too.
  - **Auto** was made by Pawscript, for example after a track or on close. Only the newest of them are kept.

**The name of an entry**
: The note of the commit, or what made the checkpoint. Click it to write another note, then press `Enter`. `Esc` leaves it as it was.

**Runs no longer in the project**
: A warning under an entry. Runs that it used were deleted since then. Going back restores their points, and not what the tracker saw on each frame.

**Go back to this**
: Restores the state of the entry. The present one is kept as a checkpoint first, so going back can itself be taken back.

**Go back in … only**
: Restores only the shot or part that the entry covers.

**Compare**
: Draws the script of the entry as a ghost over the present one, until a second click hides it.

**Edit note**
: Changes the entry's note.

**Delete**
: Removes the entry from the list. The script does not change, and a published file stays published.

### Compare

> **Reference**  
> Tab: **Review**  
> Panel: left dock, **Compare**  

Compares the script with a reference, for example an older version or a script made by someone else. [Compare](review.md#compare) explains how to read the result.

**Ghost to compare with**, **Compare over**
: The other script, and the stretch to compare.

**Copy as text**
: Puts the comparison on the clipboard.

**Agreement**
: The share of turns that match, where a match is within 150 ms.

**Score with tracker**
: Also checks the direction and the delay between the two, for which the tracker must be running.

**Regions**, **Extremes**
: The stretches that differ, and the turns that only one script has. A click on one goes to that place.

**Adopt this region**, **Adopt in range**
: Replaces your points there with those of the reference, as one undo step.

**Clear markers**
: Removes the marks of the differences from the timeline.

### Device

> **Reference**  
> Tab: **Track**, **Refine**, **Review**  
> Panel: right dock, **Device**  

Connects a device and plays the script on it. Before the first use, read [Before a device moves](playback.md#before-a-device-moves).

**Connect**, **Scan**
: Start the device server and look for devices over Bluetooth, serial and HID. A device that another program holds is not found.

**Valence hub**
: The address of the hub and its **Connect** button. While connected, it shows the state of the hub, with **Request control**, **Pause** and **Halt** or **E-Stop** where the hub offers them. Hold the button for 3 seconds to release a halt.

**Play on device with the video** (`Ctrl+Alt+D`)
: The device moves while the video plays.

**Follow scrubbing while paused**
: The device also moves when the playhead is dragged.

**Latency offset**
: Shifts the device against the picture. A negative value makes the device move earlier, and a positive one later.

**Range**
: The share of the device's stroke that the script uses. A smaller range makes every stroke shorter.

**Invert**
: Turns the movement of the device around without a change to the script. Use it for a machine that is mounted the other way.

**Device profile**
: The limits used for the preview and for the device checks. Built-in profiles are read-only, so **Duplicate** copies one to edit. **New** starts an empty one, and **Delete** removes your own. Its fields, such as **Stroke window** and **Interpolation**, follow below.

**Live**
: What is being sent to the device now.

**Preview range**
: Plays the range or the selection once on the device, while the switch above is on.

**Stop** (`Shift+Esc`)
: Stops the device and pauses the video. The key works from anywhere in the app.

### Heatmap

> **Reference**  
> Tab: **Review**  
> Panel: left dock, **Heatmap**  

The colors that show speed on the overview and the lanes, explained under [Heatmap](review.md#heatmap).

**Color scale**
: The set of colors.

**Follow the speed ceiling**
: The scale ends at the limit for a script. While it is off, **Top of scale** sets the end. A lower end makes slow strokes easier to tell apart.

### Inspector

> **Reference**  
> Tab: **Shots**, **Track**, **Refine**  
> Panel: right dock, **Inspector**  

The controls of whatever was clicked last on the timeline. It changes with the selection, so one place serves for shots, cuts, actions, modifiers, loops and runs.

With a shot selected:

![The Inspector with a tracked shot selected and its seven parts numbered](img/inspector-shot.png)

| | Part | What it shows |
|---|---|---|
| 1 | The name and the camera | Which shot it is, or how many are selected |
| 2 | **Fusion track** | Tracks the shot, as `T` does. Shown for a single shot, and not in the Shots tab |
| 3 | The time | Start, end, length and number of frames |
| 4 | The numbers | Strokes, strokes per minute, the deepest position and the fastest move. **N too fast** selects the points that are over the speed limit |
| 5 | **Camera**, **Cutaway**, **Ending**, **View**, **Angle** | The settings of the shot. See [What a shot is](timeline.md#what-a-shot-is) |
| 6 | **Plays** | The run that plays here and its parts. **Set to** means that the run is chosen and something else is heard |
| 7 | **Axes** | The other axes that were measured in this shot, such as roll. A click on one flips it. Not in the Shots tab |

With something else selected:

| Selected | Shows | Page |
|---|---|---|
| Nothing | Length, share that is scripted and the numbers of the whole script. Links select the moves that are too fast and the shots that are not tracked yet | [Review](review.md) |
| A cut | What **Plays** on each side, the **Join** and the **Fill** | [Shots and cuts](timeline.md#shots-and-cuts) |
| An action | Its kind and the parts it needs, with the share that a run follows. For a secondary action, its **Mode** | [Actions](timeline.md#actions) |
| A modifier | Its values and curves | [Modifiers](modifiers.md) |
| A loop | Length, repeats and **Options…** | [Loops](timeline.md#loops) |
| A stretch of a run | Every run control and **Adjust** | [Adjust](tracking-reference.md#adjust) |
| Autorange | **Live** or **Off**, the device, the curves and the gaps | [Autorange](autorange.md) |
| Points | Count, length and position. **Edit** opens the Points panel | [Editing](editing.md) |

The same numbers show for every one of them, always for what plays there, with modifiers and Autorange in it:

**strokes**
: How many strokes play there. One stroke is down and up together, and a move of less than 10 positions is not counted.

**per min**
: The pace, from the first point there to the last. If it is about half of what you count in the video, the tracker joined two strokes into one. See [Strokes are missing or doubled](fix-tracking.md#strokes-are-missing-or-doubled).

**deepest**
: The lowest position that is reached. 0 is all the way in, and 100 is out.

**fastest**
: The speed of the fastest move, in positions per second. A body moves no faster than about 800, so a higher number is most often a point in the wrong place.

**too fast**
: How many moves are faster than 800. A click selects their points on the lane, and `Alt+L` (**Limit speed**) then slows them. If the button is gray, none of these points are your own, and a modifier makes the moves.

**Start, end and length**
: When it begins and ends, and how long it is. A shot also shows its number of frames.

These show for one kind only:

**scripted**
: With nothing selected. The share of the video in shots where strokes play. Cutaways without strokes lower it, so it does not have to reach 100 %.

**not tracked yet**
: With nothing selected. The shots where nothing plays, without the cutaways. A click selects all of them. Paint their parts and press `T`.

**History**
: With nothing selected. The status of the last commit and the published version. A click opens [Checkpoints](#checkpoints).

**Set to**
: On a shot. The run that is chosen for it while something else is heard, for example baked points. The line below says what plays there, why, and how to change it.

**Needs the**
: On an action. The parts that this action is tracked by, and how much of its length a run follows them. At 0 %, no run has seen the part. Paint it and press `T`, or press the button **Track the …** beside the name.

**Mode**
: On a [secondary action](timeline.md#secondary-actions). **Blend**, **Override** or **Ignore** decides what it does to the strokes of the main action.

**Join**
: On a cut. How the stroke crosses it, so that the line does not jump. With **tidy on**, tiny movements at the cut are removed as well. **none here** means that nothing is drawn. Joins are off, the points are baked, or a **Tie** holds the line still.

**Fill**
: On a cut where `Shift+X` removed a stroke that the Join drew. **Fill this cut again** lets the Join draw it again.

**Tracked**
: On a run. What made it, how many points it followed, and the source that the shot plays.

**Parts**
: On a run. The painted parts it followed. **(depth)** marks a part whose depth was measured as well.

**Applies to**
: On a run. **shot** changes this shot only, and **action** changes every shot of the action.

**Edit**
: On points. Opens the [Points](#points) panel, where their time and position can be typed.

#### Axes of a shot

Beside the stroke, a run can measure how a body shifts, turns and tilts. The line **Axes** shows what was found in this shot. Only machines that move in several directions play it, so it can be left alone for a stroker. See [Other axes](editing.md#other-axes).

**surge**
: Shift forward and backward, seen from the body that is entered (L1 on a machine). A full bar was measured, a hollow one is an estimate, and a dash means no data. The longer the bar, the surer the measurement. Click it to turn the axis around in this shot.

**sway**
: Shift to the left and right (L2). The bar is read as for **surge**, and a click turns it around in this shot.

**twist**
: Turn around the line of the stroke (R0). The bar is read as for **surge**, and a click turns it around in this shot.

**roll**
: Tilt to the left and right (R1). The bar is read as for **surge**, and a click turns it around in this shot.

**pitch**
: Tilt forward and backward (R2). The bar is read as for **surge**, and a click turns it around in this shot.

**side?**
: The side that the shot is read from, such as **side**, **rear** or **POV**. A `?` means that no angle is set and a side view is assumed. Set **Angle** above it if that is wrong, because the axes are worked out from it.

**vs frame**
: Shown when only one character is painted. The axes are then measured against the picture in place of the other body, and are less sure.

**Measure axes**
: Works the axes out from the run of this shot. The hips have to be painted. The stroke does not change.

**Show lanes**
: Adds a lane for each axis that has data, so that it plays and can be edited.

### Machine

> **Reference**  
> Tab: **Track**, **Refine**, **Review**  
> Panel: right dock, **Machine**  

Draws the script in 3D, on a machine or on a rod. [The Machine panel](playback.md#the-machine-panel) says what to look for, and [The Stroker view](playback.md#the-stroker-view) how to match it to your shape.

**Machine**, **Stroker**
: A machine that moves a toy into a body, or a sleeve that moves over a rod of your size.

In **Machine**:

**Character**, **Size** and the toy
: The body, the size of the toy and the toy.

**The view buttons**
: The side to look from. **Cutaway** slices the body open, so the toy shows inside it.

**Toy, view and display options**
: Turn the toy, change its colors, import a toy from a picture, and show knot events on the timeline.

**Readouts**
: Whether the body is ready for the knot, how deep the toy is, and the force.

**Tuning**
: Force limit, firmness, experience, height, entry angle and units. These values change the drawing and its numbers, and never the script.

In **Stroker**:

**Sleeve**
: The sleeve that is drawn. The section of the same name changes its softness, grip and ridges.

**Stimulation**
: Estimates how much each zone gets, now, in the view and over the whole script.

**Shape**
: The sizes of the rod, which stay on this PC and are never put in a project or an export.

**Look**, **Sensitivity**
: The colors of the sleeve, and how much each zone counts.

### Modifiers

> **Reference**  
> Tab: **Shots**, **Track**, **Refine**, **Review**  
> Panel: left dock, **Modifiers**  

Every look that can be added to the script. A look is a modifier with its values already set. [Add a modifier](modifiers.md#add-a-modifier) shows the steps, and the [Modifier reference](modifiers-reference.md) lists the kinds.

**A tile**
: A click adds the look to the script, and the line at the top says where. It goes over the selection or the range. Without them, it covers the action at the playhead if that is 8 seconds or shorter, else 4 seconds from the playhead. **Length of a new range** in Settings changes the 4 seconds, and the 8 with it.
: Hold the pointer on a tile to play it on the lane without adding it, or drag it onto the timeline. While a modifier of the same kind is selected, a click gives it the look instead.

**Search looks**
: Finds a look by name.

**Save as a new look**, **Overwrite**
: Keep the values of the selected modifier for later. **Overwrite** works on a changed look of your own. Your looks are listed under **Yours**, and the last used ones under **Recent**.

**The menu at the top right**
: Import and export your looks as a file.

### Points

> **Reference**  
> Tab: **Track**, **Refine**, **Review**  
> Panel: right dock, **Points**  
> Key: `Alt+D`  

The exact values of the selected points. Use it to type a position or a time, or to read how fast one move is.

| Selected | Shows |
|---|---|
| One point | **Time**, **Timecode**, **Frame** and **Position** to type or drag, and the speed before and after it |
| Several points, or a range | Length, strokes per minute, position range and peak speed |
| Nothing | The same numbers for the whole axis, and the position at the playhead |

**Time**
: The time of the point, in milliseconds from the start of the video. Type it, or drag on the field. It stays between the points beside it, so points never change places.

**Timecode**
: The same time as text. It takes `1:23.456`, `83.4s` or a frame such as `f120`. With `+` or `-` in front, the point moves by that much: `+500` is 500 ms later, and `-f2` two frames earlier.

**Frame**
: The number of the frame that the point is on, counted as in the row under the video. Type another number to move the point there.

**Position**
: The depth of the point, from 0, fully in, to 100, fully out. Drag the bar, or click the number and type.

**Previous point**, **Next point**
: Step to the point before or after. The playhead goes along.

**Go to point**
: Moves the playhead to the point, to see the picture that belongs to it.

**To playhead**
: Moves the point to the playhead. Step to the frame where the stroke turns, then press it.

**Speed**, **In (from previous)**, **Out (to next)**
: How fast the script moves to the point and away from it. 100 pos/s is one full stroke in a second. Over 800 is faster than a body moves. Then move one of the two points further away in time, or closer in position.

**From**, **To**, **Span**, **Length**
: Where the stretch starts and ends, and how long it is.

**Strokes/min**
: The strokes per minute as they play, with the modifiers in them. It is counted from the first point to the last. Moves under 10 are not counted.

**Position range**, **Mean position**
: The lowest and the highest position, and the average of the points. A mean under 50 is a stretch that stays mostly deep.

**Peak speed**, **Peak at**
: The fastest move as it plays, and the time where it is.

**Select … points**
: Selects every point in the range, so that a tool or a key can change all of them.

**Go to start**, **Go to end**
: Move the playhead to an end of the range.

**Select all in range**
: Shown while points are selected and a range is set. It selects all points in the range in place of the few.

**Test on device**
: Plays the selected points once on the connected device.

**Clear selection**
: Lets go of the points, as `Esc` does. The panel then shows the whole axis again, and nothing is deleted.

**Axis**, **Axes**, **Active axis**
: The axis that the numbers are about. If the script has more than one, a click changes to another. The panel, the tools and the keys act on that axis.

**File**
: Where the points of this axis came from: the program or the person named in the file, and when it was published.

**Playhead**
: The time and the frame of the playhead, and the position of the line there.

**Nearest point**
: How far the closest point is from the playhead. `+` is later, and `−` is earlier.

**No points yet**
: The lane is empty. Track a shot, or press a number on the number pad to place a point at the playhead. `Num0` is all the way in, and `Num9` is 90.

### Quick transforms

> **Reference**  
> Tab: **Refine**  
> Panel: right dock, **Quick transforms**  

Transform tools saved with their settings, one click each. They are for the changes that come up in every script. [Quick transforms](transforms.md#quick-transforms) lists the ones that are there at first.

**Apply to**
: What the tool changes: **Selection**, **Range**, **Axis** or **All**, which means every axis. The Transform panel uses the same choice, so a change here applies there too.

**Customize**
: Add and remove entries. While it is on, a click does not run a tool, and **Restore defaults** brings the first list back.

**Add a tool**, **Tool to add**, **Add**
: Puts another tool of the Transform panel into the list. Set its values in the Transform panel first, because the entry keeps the ones that were typed last. The same tool can be added more than once, with other values each time.

### Rows

> **Reference**  
> Tab: **Shots**, **Track**, **Refine**, **Review**  
> Panel: bottom tray, **Rows**  
> Menu: **View > Rows > Rows panel…**  
> Key: `Ctrl+J`  

Shows and hides the rows of the timeline, for this workspace tab. **Show** in the middle of the status bar opens it as well.

**The eye**
: Hides or shows the row.

**Height**
: Sets the row back to its default height.

**The chips**
: Hide one kind of mark in every tab, for example modifiers or moments.

**Reset rows**
: Brings back the rows of this tab, with their default heights.

**Show all kinds**
: Shows every hidden kind again, in every tab. The button is there only while a kind is hidden.

### Settings

> **Reference**  
> Tab: **Shots**, **Track**, **Refine**, **Review**  
> Panel: right dock, **Settings**  
> Key: `Ctrl+,`  

Every setting of the app in one list. [Settings and layout](settings.md) names the ones worth knowing, and [Every setting](settings-reference.md) explains each.

**Search settings**
: Finds a setting by its name, its description, its group or one of its choices. For example, `color` finds the settings that change a color. The cross empties the field and brings the whole list back.

**Changed**
: Lists only what differs from the default, and the round arrow beside a setting resets it.

**Show advanced**
: Also lists what the app remembers by itself, such as layouts and keys.

**The menu at the top right**
: Export, import or reset the settings file.

### Shots

> **Reference**  
> Tab: **Shots**  
> Panel: left dock, **Shots**  

Finds and describes the shots, and makes the first script of the whole video. [Shots and cuts](timeline.md#shots-and-cuts) shows how to correct what it finds.

**Detect**
: Finds the cuts and what the camera does in each shot. Cuts that were added or moved by hand are kept. See [Detect](timeline.md#detect).

**Describe all**
: Tags every shot and names the actions from the tags. It needs the tagger and a [supported graphics card](requirements.md#graphics-cards). See [What Describe adds](timeline.md#what-describe-adds).

**Flow track**
: Makes a rough script of the whole video, with nothing to paint, and opens the Track tab. See [Flow track](tracking.md#flow-track).

**Live action**
: For video that was filmed with a camera, in place of animation. Turn it on before **Detect**, which then finds hard cuts only and does not search for loops or held drawings. **Flow track** reads the strokes in another way then. The switch also shows **Camera** with **Static**, **Moving** and **POV**. See [Script a live action video](live-action.md).

**Merge to one shot**
: Joins every shot into one and keeps the groups, actions and runs. Shown with **Live action** on.

**Characters**
: Who is in the video, one card each. The parts to paint and the suggestions follow the cards, as [Characters](painting.md#characters) explains.

**The line under the buttons**
: What the running job does: its name, the part that is done, the time left and the time it has taken. `Esc` stops it. If something is selected, the first `Esc` clears the selection.

**The list of shots**
: One line for each shot, with its number, its start and end, its camera and its state. A click selects the shot and goes to it. `Shift` and a click adds one, and `Ctrl` and a click selects all up to it. The frame marks the shot at the playhead.

**cut**
: Stands at every shot that begins with a cut. The tracker starts over there.

**baked**, **live**, **not tracked**
: Where the strokes of the shot come from. **live** plays its run and changes with it, and **baked** has fixed points. See [Live and baked](tracking.md#live-and-baked). The percentage is the part of the shot that has strokes on the active lane. **not tracked** means less than half.

**error**
: **Describe** or the loop search failed on this shot. Hover it for the reason. [Messages](messages.md) says what to do.

**Describe**, **Describe again**
: Tags the shot whose number stands beside the button and names its action. The other shots stay as they are.

**A tag**, **Show**
: What the tagger saw in this shot. The number says how sure it is, from 0 to 1. **Show** draws a box on the video where it was seen.

**Shot options**
: Settings of the detection, the loop search and the description. See [Shot options](timeline.md#shot-options).

### Snippets

> **Reference**  
> Tab: **Refine**  
> Panel: right dock, **Snippets**  
> Key: `Alt+N`  

Strokes to save and paste again, in this video or in another one.

**Save snippet**, **Snippet name**
: The part of the panel that saves. The name can be left empty, and the snippet then gets a number.

**Save** (`Alt+K`)
: Keeps the selected points, or those in the range, under a name.

**Paste options**
: How a snippet is changed when it is pasted. They apply to every snippet in the list and leave the saved one as it is.

**Time**, **Position**
: Scale the snippet as it is pasted. Over 100 %, **Time** makes it slower and **Position** makes the strokes longer.

**Fit to range**
: Stretches the snippet over the range, and **Time** is not used.

**Mode**
: **Merge** keeps the points that are there, and **Replace** clears the stretch first.

**Saved snippets**, **No snippets yet**
: The list of saved snippets, the newest first. The small picture shows the shape, and the numbers beside the name are its points and its length. The list is kept between sessions and is the same in every video.

**Paste**, **Paste at playhead**
: Pastes the snippet at the playhead, with the paste options above. `Alt+V` pastes the newest one. The three dots beside the button have the same, with **Rename** and **Delete**.

**Rename**
: Gives the snippet another name. A double-click on the name does the same.

**Delete**
: Removes the snippet from the list, after a question. Strokes that were pasted from it stay in the script.

**Copy all snippets as JSON**, **Import snippets**, **Import…**
: Move snippets to another PC. The first puts all of them on the clipboard as text. **Import snippets** opens a field for that text and adds the snippets to the list.

### Statistics

> **Reference**  
> Tab: **Review**  
> Panel: left dock, **Statistics**  

Numbers and charts of what plays, with modifiers and Autorange in it. [Statistics](review.md#statistics) explains each number.

**Whole**, **Range**, **Selection**
: What is counted.

**Copy as text**
: Puts the numbers on the clipboard.

**Numbers**
: How long, how fast and how deep the script is, as a table. Each number has its own entry in [Statistics](review.md#statistics), which also says when one points to a fault.

**Position**, **Speed**, **Strokes per minute**, **Amplitude**
: The same script as charts. Red bars under **Speed** are over the limit for a script.

### Tracking

> **Reference**  
> Tab: **Track**  
> Panel: left dock, **Tracking**  

Lists the runs and what each one plays. A shot can have several runs, and [What the script plays](tracking.md#what-the-script-plays) says which of them is heard.

**by shot**, **by tracker**
: The order of the list, which holds the runs of the current shot. **every shot** lists all of them.

**The eye**
: Hides the line of the run and its trackers, for a clearer view. A hidden run still plays.

**Use here**
: Plays this run over the part of the shot that it tracked.

**Flip shot**
: Turns the direction of this run around in the shot.

**Details**
: Why the tracker chose this signal, the score against a reference, and **Check camera motion** for a run of **Track part**.

**More for this run**
: Export the run alone, split it at the playhead, or remove it.

**Remove this run**
: Deletes the run from the project, and Undo brings it back.

**Bake** (`Shift+B`)
: Writes what plays into points that stay as they are. Publishing does not need it, and [Live and baked](tracking.md#live-and-baked) says when it helps.

**Export**
: Writes the whole script or the selected run as a funscript.

The bottom of the panel shows the progress of a job, what went wrong, and the shots that were left out. If the tracker did not start, **Retry** asks it again.

### Transform

> **Reference**  
> Tab: **Refine**, **Review**  
> Panel: right dock, **Transform**  
> Key: `Alt+T`  

Tools that change many points at once, with a preview on the lane. [Transforms](transforms.md) finds the right one by what it should do.

**Search tools**
: Finds a tool by name.

**Apply to**
: What the tools change, shared with [Quick transforms](#quick-transforms).

**Live preview**
: Draws the result as a second line on the lane before it is applied, with the numbers before and after.

**Points**, **Max speed**, **Edits**
: What the tool would change: the number of points and the fastest move before and after, and how many points it adds, removes and moves.

**Apply** (`Ctrl+Enter`), **Apply, keep open** (`Ctrl+Shift+Enter`)
: Write the result into the script. The first also closes the tool.

**Reset**, **Pin**, **Quick transform**
: Set the tool to its defaults, keep it at the top of the list, or save it with these values in Quick transforms.

### Undo history

> **Reference**  
> Tab: **Shots**, **Track**, **Refine**, **Review**  
> Panel: right dock, **Undo history**  
> Key: `Alt+H`  

Every step that can be undone. Use it to go back many steps at once, or to see what the last steps were.

**Undo**, **Redo**
: One step back or forward.

**A line**
: One step, with how long ago it was. A click goes to the state after that step. Later steps stay in the list until the next edit.

**Original**
: The project as it was opened, before any step in the list. A click undoes all of them.

**Step**
: Where you are in the list. **Step 3 of 5** means that two steps are undone, and **Redo** brings them back.

**Clear history**
: Forgets every step. The script stays as it is, but nothing from before can be undone.

## The timeline

### The lane toolbar

The bar above the timeline in the Track, Refine and Review tabs. The left half holds what is worked on and the tracking.

![The left half of the lane toolbar, from the axis names to the tracker settings, with eight controls numbered](img/lane-toolbar-left.png)

| | Control | What it does | Key |
|---|---|---|---|
| 1 | The axis names | The axes of the script, for example **stroke**. A click makes one active, and every key and tool then works on its lane. A script for a stroker needs only the stroke. See [Other axes](editing.md#other-axes) | `Alt+Up`, `Alt+Down` |
| 2 | **Add axis** | Adds a lane for another axis, for example roll. See [Other axes](editing.md#other-axes) | |
| 3 | **Select mode** | What a click selects: **Point**, **Segment**, **Stroke** or **Cycle**. Shown only if the bar is wide enough | `1` to `4` |
| 4 | **Pivot** | The place that scaling and tilting work from. Shown only if the bar is wide enough | `.` |
| 5 | **Groups** | Opens the tool to paint and name the parts that **Fusion track** follows. The number counts the painted parts of the shot. See [Painting parts](painting.md) | `Tab` |
| 6 | **Fusion track** | Tracks the range, the selected shot or the action at the playhead, and mixes the painted parts into one stroke. See [Track a shot](tracking.md#track-a-shot) | `T` |
| 7 | **Track part** | Follows one part with a mask. See [Track one part](tracking.md#track-one-part) | `Ctrl+T` |
| 8 | **Tracker settings** | The settings of each tracker, and a **Flow track** button for a [first script](tracking.md#flow-track) of the whole video. A dot on the button means that there is a note inside. See [Settings of the trackers](tracking-reference.md#settings-of-the-trackers) | |

The right half holds snapping, the view and recording.

![The right half of the lane toolbar, from Snap to the recording latency, with twelve controls numbered](img/lane-toolbar-right.png)

| | Control | What it does | Key |
|---|---|---|---|
| 1 | **Snap** | What dragged points stick to: frames, turns of a ghost or cuts. It also has **Scrub while dragging a point** and **Scrub on hover**, which moves the playhead with the pointer | `N` for frames |
| 2 | **Fold** | Treats a held drawing as one frame. See [Fold held frames](timeline.md#fold-held-frames) | |
| 3 | **Speed colors** | Colors the lane by speed, so the fast moves stand out | `H` |
| 4 | **Zones** | Lines on the stroke lane where the glans and the shaft are. See [Zones on the stroke lane](playback.md#zones-on-the-stroke-lane) | |
| 5 | **Show ghosts** | Other runs and references behind the script | `Alt+G` |
| 6 | **Push** | A dragged point moves all later points with it | `Shift+P` |
| 7 | **Follow playhead** | The timeline scrolls with playback | `Shift+F` |
| 8 | **Joins** | Removes tiny movements where two pieces of the script meet. The two numbers are the longest time and the largest movement that it removes. Higher numbers remove more, and can take a small real movement at a join with them | |
| 9 | **Make loop** | The end of the stroke runs into its start, for a video that plays in a loop. See [Make loop](timeline.md#make-loop) | |
| 10 | **Rec** | Records the mouse or the number keys as the video plays. See [Record live](editing.md#record-live) | `V` |
| 11 | **Tap** | Records a turn at each key press | `Alt+Shift+R` |
| 12 | **Recording latency** | The delay between your hand and the video, in milliseconds. Points that are recorded live are moved by it. Raise it if they come too late | |

In a narrow window the bar hides its labels first.

**View options**
: One button for everything from **Snap** to **Make loop**, in a window that is too narrow for them all. Its menu switches each of them on and off.

### The rows

![The timeline in the Track tab with its rows numbered from top to bottom](img/timeline-rows.png)

| | Row | What it is | See |
|---|---|---|---|
| 1 | **Overview** | The speed of the whole video | [The overview](timeline.md#the-overview) |
| 2 | **Time** | The ruler, the range, the loops and the cuts | [The time ruler](timeline.md#the-time-ruler) |
| 3 | **Actions** | What happens, and the modifiers on it. The arrow at its name gives each kind a lane, and **N hidden** shows a hidden kind again | [Actions](timeline.md#actions) |
| 4 | **Shots** | The shots with their camera type, loops and fades. The **?** at the right explains its signs | [Shots and cuts](timeline.md#shots-and-cuts) |
| 5 | **Hand edits** | Patches and nudges made by hand, while there are any | [Edits on a tracked shot](editing.md#what-happens-to-an-edit-on-a-tracked-shot) |
| 6 | The stroke lane | The strokes, and the lines of the runs behind them | [The lanes](#the-lanes) |
| 7 | The run strip | Which run plays where, in the Track tab | [The run strip](#the-run-strip) |
| 8 | The run controls | The settings of the run at the playhead, in the Track tab | [The run controls](#the-run-controls) |

Three more rows show only in some tabs:

**Frames**
: The first and last picture of each shot, in the Shots tab. They show at once if a cut sits on the right frame. Move the pointer along the row, and the video shows the frame under it. A click selects the shot, and the grip between two shots moves the cut. The Rows panel calls this row **Shots (frames)**.

**Tracker**
: The signals of the runs, in Refine and Review, hidden by default. In the Track tab the stroke lane shows the same, with the [marks on the lane](tracking-reference.md#marks-on-the-lane-and-the-runs).

**Audio**
: The waveform, if the video has sound. It is shown in Review and hidden by default in Track and Refine.

The name of each row is at its left. Right-click a name for the options of the row. [The timeline](timeline.md#rows) describes every row and every mark on it.

`Shift+A` adds an action, a modifier or a moment, and sets the camera type of a shot. [Actions and tags](actions-list.md) lists them all.

### The lanes

Each axis of the script has a lane of its own, in every tab but Shots. At the top is 100, which means out, and at the bottom is 0, which means fully in. The line therefore goes down as the body goes in. [Editing by hand](editing.md#editing-by-hand) covers the work with points.

At the left of a lane:

**The name**
: The axis of the lane and the number of its points. A click makes the lane active, and a double-click collapses it. Drag it to change the order of the lanes. A right-click has the options of the lane.
: The numbers 100, 50 and 0 beside the lane are the depth, from out to fully in.
**Ghosts on this lane**
: Shows or hides the [ghosts](tracking-reference.md#ghosts) of this lane only.

**S**
: Solo, which means that only this lane can be edited. The other lanes read **not soloed** until it is off again. Use it to work on one axis without touching another by mistake.

**Hide lane**
: Hides the points and lines of the lane. The axis still plays and is still published.

**Lock lane**
: Keeps the points as they are. A locked lane is drawn, but it cannot be edited. Lock a finished lane so that a drag beside it changes nothing.

**Collapse**
: Folds the lane to a thin strip with its name. A click on the strip opens it again.

**The line under a lane**
: Drag it to change the height of the lane. `Ctrl` and the wheel over the lane do the same.

The buttons appear while the pointer is on the lane, and one that is switched on stays visible.

### The run strip

A narrow strip at the bottom of the stroke lane in the Track tab shows by its color which run plays where.

- Drag over a stretch to give it to another run.
- Drag the end of a piece to move it.
- Double-click a piece to open it in the Inspector.

[The run strip](tracking-reference.md#the-run-strip) has every gesture and its menu.

### The run controls

A row under the stroke lane in the Track tab. It acts on the run that plays at the playhead, or on the selected piece. Every change shows on the lane at once, and none of them needs a new track.

![The run strip with the run controls under it, and twelve parts numbered from left to right](img/run-controls.png)

| | Part | What it does |
|---|---|---|
| 1 | A piece on the run strip | The stretch where one run plays |
| 2 | The six dots | [Move the run controls](#move-the-run-controls) to another place |
| 3 | The number of the run | Which run the controls act on |
| 4 | **Reach** | **shot** changes this shot only. **action** changes every shot of the action |
| 5 | The source | What the strokes are read from, for example a part, the shaft or a mix. See [Compare the sources](fix-tracking.md#compare-the-sources) |
| 6 | **Pair** | Measures one tracked part against another. It needs two tracked parts |
| 7 | **vs** | What the movement is measured against, for example the camera |
| 8 | **mix** | How the parts are mixed, and where the depth comes from. The button reads **fused** and is gray unless the source is the mix |
| 9 | **where** | The depth that the strokes center on: **center**, **auto** or your own curve with **knots** |
| 10 | **DC** | Pulls the strokes down (under 50) or up (over 50). 50 is off |
| 11 | **attack** | How long **DC** takes to follow a stroke. 0 follows at once |
| 12 | **size** | How the size of the strokes is evened out. **ott** brings small strokes up and large ones down. **comp** squeezes only the large ones, and **agc** adapts to the strokes around each moment. With none of them on, the size stays as tracked |

Right-click an empty place in the row to choose which controls it shows; the Inspector always has all of them. A modifier with its own run shows **Re-track**, **Delete** and, for a mask, **Correct its SAM mask here**. [The run's controls](tracking-reference.md#the-runs-controls) has the details of each.

## The status bar

The status bar says what is worked on at the left, and how the app is doing at the right.

![The left half of the status bar with a selection, a range and loop playback on, and eight items numbered](img/status-bar-left.png)

| | Item | What it says |
|---|---|---|
| 1 | The selection | What is selected on the timeline, and how long it is. Most keys and commands work on it. A click zooms to it. The cross or `Esc` clears it, and the range stays |
| 2 | Video size and frame rate | The size of the picture in pixels, and the frames per second. **CFR** is a constant frame rate, **VFR** a varying one. Frame steps use the real times of the frames |
| 3 | The axis and its points | The axis you work on, and how many points its script has. The point keys and the transforms change this axis. A click goes to the next one |
| 4 | The origin of the script | Which program wrote the script file, as far as the file says it. It turns to a warning if the file was changed outside Pawscript since the last write |
| 5 | The range | Start, end and length of the range that `I` and `O` set. A click zooms to it. Key: `Shift+R` |
| 6 | **loop** | Loop playback is on, and the number is the length of the loop. If the video does not get past a place, this is why. A click turns it off |
| 7 | The visible time | How much of the video fits in the timeline now. It gets smaller as you zoom in. A click shows the whole video. Key: `Ctrl+0` |
| 8 | **no follow** | The timeline does not scroll with playback. A click turns it on again |

The rest stands in the middle and at the right.

![The right half of the status bar, from the button of the bottom tray to the i in the corner, with four items numbered](img/status-bar-right.png)

| | Item | What it says |
|---|---|---|
| 1 | **Show**, **Hide** | Opens and folds the bottom tray, which holds the **Rows** panel |
| 2 | The published version | The version that was published last, and the number of edits since. **Not published** means that no `.funscript` was written from this project yet. A click opens the Checkpoints panel |
| 3 | A warning sign with a number | How many [problems](review.md#problems) the script has. The tooltip says how many are errors. The **Review** tab lists them and jumps to each |
| 4 | The i in the corner | Opens the list of keys, those of the open tab first. Key: `Shift+/` |

An item is shown only while it applies. These come and go at the right of the bar:

**A warning with an action**, for example **Not written · Retry**
: Something does not work as it should, and a click runs the action that is offered. The most urgent one is shown. A number in brackets counts further warnings, and the tooltip names them. [Messages](messages.md) explains each.

**Tracker speed**
: Frames per second of the running tracker, compared with playback.

**Device** or **Valence**
: The state of the connected device or hub, such as **off**, **ready** or **playing**. A click turns playback on the device on or off. A right-click has the device commands. While it plays, the number is the time by which moves are sent earlier.

**A job with a bar**
: What is running and how far it is. The cross cancels it.

**tracker busy**
: A tracker job is running, so another one cannot start. Editing goes on as usual. **Track > Stop tracking** ends the job.

These take the place of items 2 to 8 for as long as they apply:

**The hint of a row**
: What a click, a drag and the keys do on the row under the pointer. It is the quickest way to learn a row.

**The state of a transform**
: What a running transform does and by how much, with the keys it takes. `Enter` or a click confirms it, and `Esc` puts everything back.

**A short note**
: Why the last key did nothing, for 3 seconds, such as `Delete` with nothing selected.

Messages appear at the lower right of the picture. Most of them go away after a few seconds.

## Windows that open on top

| Window | Opens with | For |
|---|---|---|
| **Command palette** | `Ctrl+K` | [Find and run](#the-command-palette) any command, setting or panel |
| **Keyboard shortcuts** | `Shift+/` | [The keys](#the-shortcut-list), those for this place first |
| **Edit keyboard shortcuts** | `Ctrl+Alt+K` | [Change a key](keys.md#change-a-key) |
| Commit | `Ctrl+S` | Note and status of a [commit](publish.md#commit) |
| Export | `Ctrl+E` | [Export](publish.md#export) funscripts |
| **Track every action** | `Shift+T` | The list of shots before [they are tracked](tracking.md#track-every-action) |
| **Loop options** | Double-click a loop | Exact ends and repeats of a [loop](timeline.md#loop-options) |
| **Edit point** | `Enter` on a point, or a double-click on it | The time, frame and position of one point, as numbers. **Apply** or `Enter` writes them, and `Esc` leaves the point as it was. The point stays between the ones beside it |
| **Scrub cache** | **Scrub cache…** in the File menu, under **Frame** | A copy of the video that jumps faster, and how much space it may use |
| **Linked beans** | **Linked beans…** in the File menu | The bean files that **Pack project…** takes along |

`Esc` closes any of them.

**Go to time or frame**
: Moves the playhead to the time you type (`Ctrl+G`). It takes `1:23.456`, `83.4s` or a frame such as `f120`. A `+` or `-` in front makes it a jump from the playhead, such as `+2.5s`.

**Set range start / end**
: Sets the [range](timeline.md#the-range) to two typed times, written as above. Use it for exact times that somebody gave you.

**Set position of selection**
: Moves every selected point to one position, from 0, fully in, to 100, fully out. If no point is selected, it moves the points in the range.

**Shift selection in time**
: Moves the selected points later by a number of milliseconds, or earlier with a `-` in front. `f3` stands for three frames. If no point is selected, it moves the points in the range.

**Maximum storage**
: In **Scrub cache**. The disk space for the copies of all videos together, 0.5 to 512 GiB. Default 2. When it is full, the copies that were not used for the longest time go first. **Media cache size** in Settings is the same value.

**Clear cache**
: In **Scrub cache**. Deletes the copies of all videos and frees their disk space. The videos and the projects stay as they are.

**Pawscript**, **About Pawscript**
: The version, the graphics card and the folders that Pawscript writes to. It opens from the **Help** menu. **Copy bug report** in the same menu copies what a report needs, without file names.

**Done**
: Closes the window. A value that was changed in it is kept.

**Close**, **Cancel**
: Leaves the window without doing what it offers, as `Esc` does. The project stays as it is.

### The command palette

> **Reference**  
> Menu: **Help > Command palette**  
> Key: `Ctrl+K`  

A search field over every command, setting and panel. It runs a command without the way through the menus.

For example, type `theme` and press `Enter` on **Theme: Light** to change the colors of the window.

[![Ctrl+K opens the command palette, a few letters of a command are typed, and Enter runs it](img/loop-palette.webp)](img/loop-palette.mp4)

**The search field**
: Type a part of the name, and leave out letters if you like. `↑` and `↓` move the mark, and `Enter` runs the marked line.

**Go to a time**
: Type `:` and a time, such as `:1:23.5`, `:83s` or `:500ms`. With `+` or `-` the jump starts at the playhead, so `:-2s` goes two seconds back.

**A line of the list**
: A command with its keys, a setting with its value, or a panel. The small text beside a command says in which menu it is, or **On** or **Off** for a switch. A click runs it.

**A gray line**
: A command that cannot run now. The small text beside it gives the reason, such as a selection that is missing.

**Here**
: The commands for the open workspace tab or tool. They stand at the top while nothing is typed.

**Recently used**
: The five commands that ran last, from a key, a menu or the palette.

**The line at the bottom**
: What the marked command does, and how many commands the search found.

### The shortcut list

> **Reference**  
> Menu: **Help > Keyboard shortcuts**  
> Key: `Shift+/`  

Every command that has a key, sorted like the menus. Use it to look a key up. To change one, press **Edit shortcuts**, or right-click the line.

**Filter shortcuts**
: Type a part of a command's name, or a key such as `Ctrl+L`, and only the lines with it stay.

**A heading**
: The menu that holds the commands under it. The small headings are its parts, such as the clipboard and the selection in the **Edit** menu.

**The keys for this place**
: The part that starts with **Here** has the keys of the open tab or tool. A pale line does not apply at the moment, for example because nothing is selected.

**The sign beside a key**
: Another command has the same key. Hover the sign to read which one, and which of them runs now. With a warning sign, one of the two is a key you set yourself. See [When two keys collide](keys.md#when-two-keys-collide).

## Move and resize

The window is made of areas, as in Blender. Any panel can go anywhere, and **Reset layout for this tab** in the View menu brings the default back.

Every workspace tab keeps its own arrangement, so a change in Track does not change Refine.

[![The tab of a panel is dragged onto the left half of the video, where it gets an area of its own, and the border beside it is moved](img/loop-panels.webp)](img/loop-panels.mp4)

### Resize and fold

| To do this | Do this |
|---|---|
| Change the size of an area | Drag the line beside it |
| Set the timeline to its default height | Double-click the line above it |
| Fold the left dock, right dock, bottom tray | `Ctrl+B`, `Ctrl+Alt+B`, `Ctrl+J` |
| Open a folded dock | Click an icon in its rail |
| Fill the window with one area | Point at it and press `Ctrl+Alt+Space`. The same key brings the others back |

The video and the timeline cannot be folded or closed. An open bottom tray takes its height from the timeline.

> **Tip:** With the pointer on the timeline, `Ctrl+Alt+Space` gives the lanes the whole window for detailed work on points. With the pointer on the video, it gives the picture the whole window for painting.

### Move a panel

1. Drag the panel's tab onto another area.
2. Drop it in the middle to add it there as a tab, or near an edge to give it an area of its own.

`Esc` cancels the drag. A right-click on the tab has the same choices under **Move to**.

### Move, split and join areas

Drag the empty space beside the tabs to move a whole area. Dropped on an edge it docks there, and dropped on the middle of another area it swaps with it.

**Area options** (the three dots in an area's header)
: **Split left / right**, **Split top / bottom**, **Join**, **Maximize area**, **Close area**, **Fold area** and **Reset layout for this tab**. The panels of a closed area go to its neighbor.

**Panel shown in this area** (the icon at the left of the header)
: Shows any panel of this workspace tab here.

**A corner of an area**
: Drag it inward to split the area, or outward to join it with its neighbor. With `Ctrl` held, the drag moves the area instead.

Right-click the line between two areas to split, join or swap them.

### Move the run controls

The [run controls](#the-run-controls) are the only group of controls that can be moved. Drag their six dots to one of three places:

- under the lane, where they are by default;
- into the lane toolbar;
- anywhere else, where they float.

A click on the dots has the same choices under **Move to**, and **Reset its place** brings them back.

### Reset the layout

**Reset layout for this tab** in the View menu brings back the default panels, sizes and rows of the current workspace tab. The other tabs stay as they are. To reset only the rows, use **Reset rows** in the [Rows](#rows) panel.

> **See also:** [Settings and layout](settings.md), [Keys](keys.md), [Commands](commands.md)

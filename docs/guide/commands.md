# Commands

A command is one thing Pawscript can do, and this page lists all of them with their keys, in the order of the menus.

For example, **Save frame as PNG** is under **File > Frame** and has no key. In the command palette, typing `png` finds it as well.

[![Ctrl+K opens the command palette, a few letters find a command, and Enter runs it](img/loop-palette.webp)](img/loop-palette.mp4)

## Run a command

A command can be run in four ways, and the result is the same.

| Way | Good for |
|---|---|
| Its key | Commands you use often. [Keys](keys.md) lists every key |
| The menus at the top of the window | Looking at what there is |
| The command palette, `Ctrl+K` | A command whose name you know. It also finds settings and panels, and `:1:23` goes to that time |
| Right-click on the thing | Commands for one shot, cut, run or point |

A command that cannot run now is gray. Point at it in the menu, or look at its row in the palette, for the reason.

The titles below are those of the palette. Some menu entries are shorter, because the menu already says the rest. **Groups: swap Bottom and Top**, for example, is **Swap Bottom and Top** under **Track > In the Groups tool**.

The keys are the defaults of the Blender keymap. To give a command a key, right-click it in a menu and pick **Assign shortcut…**.

## File

Open, save, publish and export, and the files that Pawscript keeps for a project.

| Command | Keys | What it does |
|---|---|---|
| **Open…** | `Ctrl+O` | Opens a video, a script or a project in a tab of its own. A file dropped on the window opens the same way |
| **Import funscript…** | `Ctrl+Shift+O` | Brings a `.funscript` into the open project. If the axis already has points, a window asks whether to replace them or to keep the file as a reference |
| **Commit…** | `Ctrl+S` | Names a checkpoint and lists what changed since the last one. Commit before a large change, so that there is a state with a name to go back to. Saving needs no key, because the project is written as you work |
| **Publish** | `Ctrl+Alt+S` | Writes the funscripts beside the video as the next version. For a project in the library, it writes one `.paw` file instead if a Paw folder is set. A player reads these files and never the project, so publish again after every change that should reach it |
| **Open in PawPlayer** | `Ctrl+Alt+P` | Plays the current script in PawPlayer from the playhead, with nothing exported. It needs the separate PawPlayer program |
| **Move to library** | | Moves the project, its runs and its history into the library folder, after a question. The video and the published scripts stay where they are |
| **Checkpoints** | | Opens the list of commits, published versions and automatic checkpoints. Any of them can be compared or brought back, for the whole project or for one shot |
| **Save project as…** | `Ctrl+Shift+S` | Writes the project under a new name and goes on in that file. The first file stays as it was, so a second version of a script can be tried |
| **Export funscripts…** | `Ctrl+E` | Writes the funscripts to a folder you pick, with no version number. **Device safe** writes them with the speed, the spacing and the range of the chosen device profile, for a player that has no limits of its own |
| **Export paw document** | | Writes `.paw.json`, the script with its layers apart: the strokes, the depth band and each modifier. It is for software that reads the format |
| **Export bean** | | Writes the script with the video's fingerprint, so that a player can recognize the video under any file name |
| **Revert to saved** | | Discards the changes that are not saved yet and loads the project from disk, after a question. To go back further, use **Checkpoints** |
| **Close** | `Ctrl+W` | Closes the project's tab. No question is asked, because the project is already written. While a track runs, Pawscript asks first. If it could not be written, the tab stays open and a message says why |
| **Link beans…** | | Checks `.bean` files from other people against this video and links those that match |
| **Linked beans…** | | Lists the beans linked to this video, each with **Unlink** |
| **Pack project…** | | Writes one `.paw` file with the video, the project and its runs. Send it to somebody who does not have the video |
| **Clean project** | | Removes what this project keeps cached, such as proxies, the filmstrip and the scrub cache. The video, the project, the scripts and the runs stay. The cache is built again when needed, but a proxy has to be made again |
| **Clean project and remove tracker runs** | | Also moves the `.pawruns` file to the Recycle Bin. It frees the most space and suits a finished script. After it, a change to the source or the parts of a shot needs a new track |
| **Replace the video… (same footage, keeps the project)** | | Points the project at another copy of the same footage, such as a version with a better picture. The cuts and the timing must be the same |
| **Settings** | `Ctrl+,` | Opens or folds the [Settings](settings.md) panel |

**File > Open recent** lists the last files.

> **See also:** [Save, publish and export](publish.md), [Projects and library](library.md), [Files and folders](files.md)

### File > Frame

| Command | Keys | What it does |
|---|---|---|
| **Save frame as PNG** | | Saves the frame on screen as a picture file |
| **Scrub cache…** | | Opens the settings of the scrub cache and its size on disk. The cache holds the frames that make scrubbing fast |
| **Build scrub cache now** | | Builds that cache for this video. It is worth the wait for a long or high resolution video that you will work on for hours |
| **Make a proxy of this video (smoother playback and scrubbing)** | | Makes a smaller copy of the video to play when the original stutters. Tracking still reads the original |
| **Play the proxy** | | Shows the proxy in place of the video |
| **Play the original** | | Shows the video itself again, for example to check a small detail |

### File > Labeling

Labeling teaches the tagger's suggestions your own footage. A script can be made without it.

| Command | Keys | What it does |
|---|---|---|
| **Label images for the suggestions…** | | Opens the labeling workspace, where parts are painted on single pictures. **Suggest** learns from them |
| **Label images in another folder…** | | Opens the same workspace on a folder of pictures you pick |
| **Leave image labeling** | `Ctrl+Shift+L` | Closes the workspace and goes back to the project |

## Edit

Everything that changes points, modifiers and hand edits, with the selection and the range that say where.

### Edit, the first rows

| Command | Keys | What it does |
|---|---|---|
| **Undo** | `Ctrl+Z` | Takes back the last change, including a track, a flip or a bake. The **Undo history** panel goes back many steps at once |
| **Redo** | `Ctrl+Y`, `Ctrl+Shift+Z` | Does the last undone change again |
| **Copy points** | `Ctrl+C` | Copies the selected points. With none selected, it copies the points in a range you set, such as with `I` and `O` |
| **Cut points** | `Ctrl+X` | Copies the selected points and removes them. With none selected, it takes the points in the range |
| **Paste at playhead (replace)** | `Ctrl+V` | Pastes, and removes the points that lie under the copy. This is the paste for repeating a passage |
| **Paste at playhead (merge)** | `Ctrl+Shift+V` | Pastes and keeps the points already there. Use it to lay a few extra points into a passage |
| **Paste at playhead (insert, ripple)** | `Ctrl+Alt+V` | Pastes and moves every later point back by the length of the copy. The rest of the script then no longer fits the video, unless the video got longer too |
| **Duplicate selection** | `Ctrl+D` | Lays a copy of the selected points right after them. Pressed again, it continues the pattern |
| **Invert selection** | `Ctrl+I` | Selects the points that are not selected, and lets go of the others |
| **Select none** | `Alt+A` | Clears the point selection |
| **Select connected strokes** | | Extends the selection to every whole stroke it touches, so that a move does not tear a stroke apart |
| **Select all points** | `Ctrl+A` | Selects every point of the active lane |
| **Select points in range** | `Ctrl+Shift+A` | Selects the points of the selected shot or action, or else those in the range |
| **Clear selection, then range** | `Esc` | Clears the selection, and with nothing selected the range. Press it until both are gone before an edit, because an old range is a common reason for a change in the wrong place |
| **Range in at playhead** | `I` | Sets the start of the [range](timeline.md#the-range). Tracking, baking, playing and most edits work on it |
| **Range out at playhead** | `O` | Sets the end of the range |
| **Clear range** | | Removes the range and leaves the selection as it is |
| **Copy frame to clipboard** | `Ctrl+Shift+C` | Copies the frame on screen as a picture, ready to paste into a chat or a report |
| **Push mode for drags** | `Shift+P` | Makes a dragged point move everything in its way. With it off, the drag stops at the next point |
| **Add axis** | | Adds the next axis that has no lane yet, such as surge, sway or twist |
| **Remove axis** | | Removes the active lane and its points, after a question |
| **Copy the ghost in (replace; bakes what it covers)** | `Ctrl+Enter` | Writes the points of a run or a reference into the script, over the selection or the range. With neither, it writes all of them. What it covers is baked |
| **Copy the ghost in (merge; bakes what it covers)** | `Ctrl+Shift+Enter` | Writes the points of a run or a reference into the script and keeps the points already there. What it covers is baked |
| **Lane context menu** | `Shift+F10` | Opens the lane's right-click menu from the keyboard |

> **See also:** [Editing](editing.md), [Selection](timeline.md#selection)

### Edit > Timeline

Commands for what lies on the **Actions** row and the **Hand edits** row, in four submenus: **Add**, **Modifier settings**, **Modifiers and hand edits** and **Looks**.

### Edit > Timeline > Add

These put an action, a modifier or a moment at the playhead.

| Command | Keys | What it does |
|---|---|---|
| **Add an action, modifier or camera type** | `Shift+A` | Opens the Add menu, and typing finds an entry in it. With the pointer on a shot in the **Shots** row, the new entry covers that shot. With the playhead in a range you set, it covers the range. Otherwise it starts at the playhead |
| **Add a spurt at the playhead** | `U` | Marks one spurt on this frame. Step to the frame where it leaves, press the key, and go to the next one |
| **New action at the playhead, then pick what it is** | `Shift+K` | Starts an action here and asks which one. It runs until the next action starts, or to the end of the video |
| **Add the last modifier again** | `Shift+Q` | Adds the same kind of modifier with the same settings. It saves the menu when several shots need the same one |

> **See also:** [Actions and tags](actions-list.md), [Modifiers](modifiers.md)

### Edit > Timeline > Modifier settings

These take the settings of one [modifier](modifiers.md) to another, or put them back.

| Command | Keys | What it does |
|---|---|---|
| **Copy the modifier's settings** | | Copies the settings of the selected modifier, without its place on the timeline |
| **Paste settings onto the selected modifiers** | | Gives them the copied settings. A modifier of another kind takes only the curve and the choice of strokes |
| **Reset the modifier's settings** | | Puts back the settings that a new modifier of this kind has. Its place stays |

### Edit > Timeline > Modifiers and hand edits

These act on [hand edits](editing.md), [modifiers](modifiers.md) and [Autorange](autorange.md).

| Command | Keys | What it does |
|---|---|---|
| **Grab the selected hand edits (mouse, or type ms)** | `G` | Moves them in time with the pointer. A typed number moves them by that many milliseconds |
| **Nudge the selected hand edits 1 frame earlier** | `Ctrl+←` | Moves them one frame earlier. Quick presses make one undo step |
| **Nudge the selected hand edits 1 frame later** | `Ctrl+→` | Moves them one frame later |
| **Scale the selected hand edits about their centers** | `S` | Makes them longer or shorter, and each one keeps its middle |
| **Duplicate the selected hand edits and move the copies** | `Shift+D` | Copies them and grabs the copies. A click drops them |
| **Mute / unmute the selected modifier** | | Turns the modifier off or on in place. Use it to hear the strokes with and without it before you decide |
| **Unbake the selected modifier: it plays live again** | | Makes a baked modifier live, so that its values can be changed again |
| **Link the selected modifiers (one set of values)** | | Joins modifiers of one kind, so that a change to one changes all of them. It suits the same slap in many shots |
| **Unlink modifiers (each keeps its values)** | | Ends the link. Every modifier keeps the values it has now |
| **Autorange on / off** | `Ctrl+Alt+R` | Turns [Autorange](autorange.md) on or off, which sets how deep each act goes. Pressed twice, it shows the script with and without it |
| **Bake Autorange and modifiers into the points** | | Writes Autorange, modifiers and joins into the points, over the range or over everything. It is only needed to go on by hand from the result |
| **Joins at every cut** | | Turns Joins on in a project that has them off. A Join smooths the step between two shots |
| **Autorange: split the band at the playhead** | | Makes two bands out of one, each with its own depth. Use it where an act changes inside a shot |
| **Reset every Autorange band to auto** | | Drops every change made to the bands by hand |
| **Autorange: accept every gap fill** | | Keeps all the strokes that Autorange offers for empty stretches. They follow no motion in the video, so look at each one first |
| **Show the Range policy in the Inspector** | | Opens the curves that set how deep each kind of act goes. Change it when the same act is wrong in every shot |

### Edit > Timeline > Looks

A look is a saved set of [modifier](modifiers.md) settings under a name.

| Command | Keys | What it does |
|---|---|---|
| **Save as a look** | | Saves the settings of the selected modifier. The look is then in the Modifiers panel of every project |
| **Overwrite the look** | | Writes the current settings into your look. Built-in looks cannot be overwritten |
| **Rename the look** | | Renames your look |
| **Delete the look** | | Removes your look. Modifiers made with it stay as they are |
| **Use the look for every new one** | | Makes new modifiers of that kind start with this look |
| **Export your looks** | | Writes your looks to a file, to share them or to take them to another PC |
| **Import looks** | | Reads looks from a file made with **Export your looks** |

### Edit > Timeline, the last rows

| Command | Keys | What it does |
|---|---|---|
| **Cut the shot at the playhead** | | Splits the shot in two. The menu entry works in every tab, whereas `K` cuts only in the Shots tab |
| **Box select (drag; Shift or middle drag removes)** | `B` | Selects what the box touches, on a lane or on the rows of the timeline |
| **Circle select (drag paints; wheel or [ ] sizes the brush)** | `C` | Selects what the brush passes over. It is quicker than a box for scattered points |

### Edit > Inspector > Quick transforms

A quick transform runs one tool with saved values. It acts on what **Apply to** is set to in the [Transform panel](transforms.md#use-the-panel).

| Command | Keys | What it does |
|---|---|---|
| **Quick: Invert** | `Alt+I` | Turns the strokes upside down, for points that were imported or placed by hand. A tracked shot is turned with `F` |
| **Quick: Simplify** | `Alt+S` | Removes points that the line does not need |
| **Quick: Extremes only** | `Alt+E` | Keeps only the turns, with no points between them |
| **Quick: Limit speed** | `Alt+L` | Shortens strokes that are faster than 800 pos/s, unless another speed was typed in **Cap speed** |
| **Quick: Scale +10%** | `Alt+=` | Makes strokes 10 % larger |
| **Quick: Scale -10%** | `Alt+-` | Makes strokes 10 % smaller |
| **Quick: Shift -1 frame** | `Alt+[` | Moves points one frame earlier. Use it when a passage is late by the same time throughout |
| **Quick: Shift +1 frame** | `Alt+]` | Moves points one frame later |
| **Quick: Smooth** | | Rounds off small wobbles in the line |
| **Quick: Humanize** | | Adds a small random variation, so that repeated strokes feel less mechanical |

### Edit > Inspector

Typed values for the range, and in its submenus the **Quick transforms** and the work on the **Selection**.

| Command | Keys | What it does |
|---|---|---|
| **Set range start / end…** | | Asks for the two times of the range. Use it for exact times that somebody gave you |
| **Range from selection** | | Sets the range from the first to the last selected point |

### Edit > Inspector > Selection

These move the selected points by exact values, and keep them as [snippets](editing.md).

| Command | Keys | What it does |
|---|---|---|
| **Set position of selection…** | | Gives the selected points one typed value, for example to level a hold |
| **Shift selection in time…** | | Moves the selected points earlier or later by a typed number of milliseconds or frames |
| **Move selection to playhead** | `Alt+P` | Moves them so that the first one is at the playhead |
| **Save selection as snippet** | `Alt+K` | Keeps the selected points, or those in the range, for later. Snippets work in every video |
| **Paste latest snippet at playhead** | `Alt+V` | Pastes the newest snippet and keeps the points already there |
| **Clear undo history…** | | Forgets every undo step, after a question. The script stays as it is |

### Edit > Transform tools

These commands open one tool in the Transform panel, and nothing changes until **Apply** is pressed. Only **Repeat last transform** acts at once. [Transforms](transforms.md) describes every tool with its values.

| Command | Keys | What the tool does |
|---|---|---|
| **Repeat last transform** | `Alt+R` | Runs the last tool again with the same values. Set a tool once, then repeat it on each passage |
| **Transform: Set point at time** | | Places a point at a typed time and value |
| **Transform: Number key (pos = key x 10)** | | Places a point from a number, such as 7 for 70 |
| **Transform: Delete** | | Deletes the points. The line runs straight across the gap |
| **Transform: Move by** | | Moves points by a typed time and value at once |
| **Transform: Nudge time** | | Moves points by whole frames |
| **Transform: Nudge position** | | Raises or lowers points in small steps |
| **Transform: Set position** | | Puts every point at one value, which makes a hold |
| **Transform: Set time of first point** | | Moves the whole block so that it starts at a given time |
| **Transform: Scale amplitude** | | Makes strokes larger or smaller about a level that stays in place |
| **Transform: Offset position** | | Moves strokes up or down and keeps their size |
| **Transform: Invert (100 - pos)** | | Turns the script upside down |
| **Transform: Remap range** | | Fits the strokes between two values, and scales everything in between |
| **Transform: Limit range** | | Keeps the strokes inside two values. Points that are inside already do not move |
| **Transform: Normalize to full range** | | Fits the strokes to 0 and 100, for a script that never reaches the ends |
| **Transform: Amplitude envelope** | | Changes the stroke size over the span, for strokes that build up or die down |
| **Transform: Align tops / bottoms** | | Puts all tops or all bottoms at one value, for a steady rhythm |
| **Transform: Expand / soften extremes** | | Pushes tops and bottoms further out, or draws them in |
| **Transform: Shift in time** | | Moves points earlier or later by milliseconds |
| **Transform: Stretch in time** | | Makes the span slower or faster. The strokes then drift from the picture |
| **Transform: Fit to duration** | | Stretches the span to a typed length |
| **Transform: Fit to time range** | | Stretches the span so that it lies between two times |
| **Transform: Reverse in time** | | Plays the span backward, for footage that runs forward and back |
| **Transform: Insert time (ripple)** | | Opens a gap and moves the rest later, for a video that has an added scene |
| **Transform: Delete time (ripple)** | | Removes the span and closes the gap, for a video with a scene cut out |
| **Transform: Quantize to frames** | | Moves points onto frames, for a script made at another frame rate |
| **Transform: Equalize spacing** | | Spaces points evenly between the first and the last |
| **Transform: Simplify (RDP)** | | Removes points that lie close to the line without them |
| **Transform: Thin by minimum gap** | | Removes points that follow each other too closely |
| **Transform: Keep extremes only** | | Keeps the turns and removes the points between them |
| **Transform: Remove micro-reversals** | | Removes turns that are too small to feel, such as jitter in a hold |
| **Transform: Add midpoints** | | Adds points on the straight line, ready to be moved |
| **Transform: Subdivide with easing** | | Adds points on a curve, so that a stroke speeds up and slows down |
| **Transform: Smooth** | | Rounds off noise in the line |
| **Transform: Cap speed** | | Limits how fast a stroke is, by making it shorter or later |
| **Transform: Cap to device kinematics** | | Holds strokes to the speed and the acceleration of one machine |
| **Transform: Enforce minimum spacing** | | Moves or removes points that are closer than a device can follow |
| **Transform: Double time** | | Puts two or more strokes where one was |
| **Transform: Half time** | | Keeps every second stroke and stretches it over the time of two |
| **Transform: Change stroke rate** | | Speeds the pattern up or down and fills the span with it |
| **Transform: Repeat last stroke at playhead** | | Repeats the stroke before the playhead a set number of times |
| **Transform: Repeat selection** | | Lays the selection after itself, a number of times or up to the playhead |
| **Transform: Duplicate** | | Copies the selection after itself |
| **Transform: Jitter** | | Moves each point by a random amount in time and depth |
| **Transform: Humanize** | | Adds a gentler variation that never changes the order of the points |
| **Transform: Select tops / bottoms** | | Selects the turns, so that the next tool works on them alone |
| **Transform: Grow selection** | | Adds points at the ends of the selection |
| **Transform: Shrink selection** | | Drops points at the ends |
| **Transform: Select every Nth** | | Keeps every second, third or later point selected |
| **Transform: Select by speed** | | Selects points in a band of speeds, for example everything over 500 pos/s |
| **Transform: Select similar strokes** | | Selects strokes on the whole axis that are like the first one selected |
| **Transform: Invert selection** | | Selects the points that are not selected |

### Edit > Record

These make a script by hand while the video plays, for a passage that no tracker can follow.

| Command | Keys | What it does |
|---|---|---|
| **Record live (mouse / number keys)** | `V` | Plays the video and records the height of the pointer over the lane. The same key ends it and keeps the points. It suits a passage no tracker can follow |
| **Record by tapping extremes** | `Alt+Shift+R` | Plays the video and places a point at 100 or at 0 on each tap of the up and down arrows |
| **Discard recording** | `Esc` | Stops and throws the recording away |

> **See also:** [Record live](editing.md#record-live)

### Edit > Points

The numpad places points at 0 to 90. **Point 100 at playhead** has a key only in the OFS keymap. If a point is already on the frame, it takes the new value.

| Command | Keys | What it does |
|---|---|---|
| **Point 0 at playhead** | `Num0` | Places a point at 0, fully in |
| **Point 50 at playhead** | `Num5` | Places a point at 50, the middle |
| **Point 90 at playhead** | `Num9` | Places a point at 90, almost out |
| **Point 100 at playhead** | | Places a point at 100, fully out |
| **Add point on the line at playhead** | `Insert` | Adds a point without changing the line. Move it afterwards to bend the stroke there |
| **Repeat last stroke at playhead** | `Q` | Copies the last full stroke to the playhead and moves on to its end. Press it again to go on with the rhythm |
| **Delete what is selected** | `Delete`, `Backspace`, `X` | Deletes the selected points, modifiers, actions or cuts. With nothing selected it does nothing |
| **Remove this stroke** | `Shift+X` | Removes the stroke under the pointer, and the line holds through it. It is the repair for one false stroke in a pause |
| **Edit point values** | `Enter` | Types the time, the frame and the value of one selected point |

### Edit > Select mode

The select mode sets what a click on the lane takes. A change of mode also widens or narrows the selection to match.

| Command | Keys | What it does |
|---|---|---|
| **Select mode: Point** | `1` | A click takes one point |
| **Select mode: Segment** | `2` | A click takes the line between two points, with both ends |
| **Select mode: Stroke** | `3` | A click takes the whole move in one direction, with every point on the way |
| **Select mode: Cycle** | `4` | A click takes a low, a high and the next low. It is the mode for copying one stroke of a rhythm |

### Edit > Nudge

These move the selected points in small, exact steps: one frame in time, or a few values in depth.

| Command | Keys | What it does |
|---|---|---|
| **Nudge the selected points 1 frame earlier** | `←`, `Ctrl+←` | Moves them one frame earlier. Points that were just placed with a key are an exception, because there the arrows keep stepping frames |
| **Nudge the selected points 1 frame later** | `→`, `Ctrl+→` | Moves them one frame later |
| **Nudge the selected points up** | `↑` | Raises them by the step in Settings, which is 5 by default |
| **Nudge the selected points down** | `↓` | Lowers them by the step in Settings, which is 5 by default |
| **Nudge the selected points up 1** | `Shift+↑` | Raises them by 1 |
| **Nudge the selected points down 1** | `Shift+↓` | Lowers them by 1 |

### Edit > Grab, scale, rotate

These work as in Blender. Press the key, move the pointer and click to keep the result. `Esc` or a right-click puts everything back.

| Command | Keys | What it does |
|---|---|---|
| **Grab (X / Y constrain, or type a value)** | `G` | Moves the selection with the pointer. `X` keeps it to time and `Y` to depth, and a number can be typed |
| **Scale time and level about the pivot** | `S` | Makes the selection longer or shorter with `X`, larger or smaller with `Y`. Without either, the first move decides |
| **Rotate: tilt the levels about the pivot** | `R` | Tilts the values and keeps the times, for strokes that should slowly get deeper or shallower |
| **Extrude a point from the active one** | `E` | Adds a point after the last clicked one, and the new point follows the pointer until a click. Press the key again after each click to draw a whole passage |
| **Duplicate and grab** | `Shift+D` | Copies the selection and moves the copy |

### Edit > Pivot

The pivot is the place that stays put while the selection is scaled or rotated.

| Command | Keys | What it does |
|---|---|---|
| **Pivot…** | `.` | Opens the choices as a menu at the pointer: start, middle, end, playhead, active element or individual origins |
| **Pivot: Start** | | Keeps the first selected point in place, for a passage that must start on its frame |
| **Pivot: Middle** | | Keeps the middle of the selection in place |
| **Pivot: End** | | Keeps the last selected point in place |
| **Pivot: Playhead** | | Keeps the line's value at the playhead in place |
| **Pivot: Active element** | | Keeps the last clicked point in place |
| **Pivot: Individual origins** | | Scales or tilts each selected part about its own middle |

### Edit > Transform

These take the selected points, or those in the range you set.

| Command | Keys | What it does |
|---|---|---|
| **Invert positions** | `Shift+I` | Turns the points upside down. A shot that still plays its run is turned with `F` |
| **Simplify** | `Shift+S` | Removes points that change the line by less than a small tolerance |
| **Scale amplitude up** | `Ctrl+↑` | Makes the strokes 10 % larger about their middle |
| **Scale amplitude down** | `Ctrl+↓` | Makes the strokes 10 % smaller about their middle |
| **Stretch in time** | `Ctrl+Shift+→` | Makes the passage 10 % slower, from its first point |
| **Compress in time** | `Ctrl+Shift+←` | Makes it 10 % faster |

## Play

Playback, jumps, speed, loops, the sound and the device.

| Command | Keys | What it does |
|---|---|---|
| **Play / pause** | `Space` | Plays or pauses the video. A device that follows the video rests while it is paused |
| **Play around playhead (preroll)** | `Shift+Space` | Plays from 1.5 seconds before the playhead to 1.5 seconds after it. Use it to judge one turn or one cut |
| **Play range** | `Ctrl+Space` | Plays the selected shot or action once, or else the range |
| **Jump back 5 s** | `Ctrl+←` | Moves the playhead 5 seconds back. With points selected, the key moves those |
| **Jump forward 5 s** | `Ctrl+→` | Moves the playhead 5 seconds forward. With points selected, the key moves those |
| **Back 10 frames** | `PgUp` | Moves 10 frames back |
| **Forward 10 frames** | `PgDn` | Moves 10 frames forward |
| **Previous frame** | `←` | Moves one frame back. With points selected, it moves the points |
| **Next frame** | `→` | Moves one frame forward |
| **Jump back 1 s** | `Shift+←` | Jumps back. The setting **Shift+arrow jump** changes the distance |
| **Jump forward 1 s** | `Shift+→` | Jumps forward by the same distance |
| **Go to start** | `Home` | Moves to the first frame |
| **Go to end** | `End`, `Shift+G` | Moves to the last frame |
| **Slower** | `[` | Lowers the playback speed by one step. Slow playback shows whether a turn is early or late |
| **Faster** | `]` | Raises the playback speed by one step |
| **Normal speed** | `\` | Plays at normal speed again. Judge a script at this speed before you change it |
| **Mark loop in / out** | `L` | Marks the start of a loop and, pressed again, its end. The loop then plays over and over |
| **Loop playback** | `Shift+L` | Loops the range, or the loop at the playhead. Pressed again, it stops |
| **Previous point** | `Shift+W` | Moves the playhead to the point before, so that each turn can be compared with its frame |
| **Next point** | `W` | Moves the playhead to the next point on the active lane |

> **See also:** [Preview and devices](playback.md), [Loops](timeline.md#loops)

### Play > Timeline

These lay the strokes of a [loop](timeline.md#loops) over its repeats, and jump between cuts and repeated pictures.

| Command | Keys | What it does |
|---|---|---|
| **Tile loop across range** | `Ctrl+L` | Lays the strokes of the loop's first pass over the following passes. It goes as far as the pictures repeat, so one good pass scripts the whole loop |
| **Re-tile loop (selected, else every stale loop)** | `Ctrl+Shift+L` | Lays the loop again after its first pass was changed |
| **Loop playback on this loop** | | Plays the loop over and over, or stops that |
| **Next same frame (the picture under the playhead, elsewhere)** | `Alt+.` | Jumps to the next place that shows the same picture, also in another shot. It shows what repeats |
| **Previous same frame** | `Alt+,` | Jumps back to the last place that showed the same picture |
| **Next cut** | `Shift+PgDn` | Moves to the first clean frame after the next cut, in every tab |
| **Previous cut** | `Shift+PgUp` | Moves to the previous cut, in every tab |

### Play > Shuttle

Fast playback in both directions, to get through a long video. The keys are those of a video editor.

| Command | Keys | What it does |
|---|---|---|
| **Shuttle reverse (again: faster)** | `J` | Plays backward. Each further press doubles the speed, up to four times |
| **Shuttle stop** | `K` | Pauses. In the Shots tab `K` cuts the shot, and on a run in the Track tab it splits the run |
| **Shuttle forward (again: faster)** | | Plays forward, and each further press doubles the speed. It has no key, because `L` marks loops |

### Play > Audio

The sound of the video. It has no effect on the script.

| Command | Keys | What it does |
|---|---|---|
| **Mute / unmute** | `Ctrl+M` | Turns the sound off or on |
| **Volume up** | | Raises the volume by 10 % |
| **Volume down** | | Lowers the volume by 10 % |

### Play > Playback

> **Warning:** These commands move a real device. Read [Before a device moves](playback.md#before-a-device-moves) first.

| Command | Keys | What it does |
|---|---|---|
| **Device playback on / off** | `Ctrl+Alt+D` | Makes the device follow the video, or stops that. It is off after every start of Pawscript |
| **Preview range on device** | `Ctrl+Shift+Space` | Plays the range on the device once, or the selected points if there is no range. Device playback has to be on |
| **Panic stop (device)** | `Shift+Esc`, `Pause` | Stops the device, pauses the video and turns device playback off. Both keys work from every panel, menu and text field of Pawscript. During the first move, a device can take up to 60 seconds to come to rest. See [What stops it](playback.md#what-stops-it) |
| **Connect device / disconnect** | | Starts the device server and looks for devices, or closes the connection |
| **Scan for devices / stop scanning** | | Looks for devices again, for example after one was switched on late |
| **Connect Valence hub / disconnect** | | Connects the Valence hub whose address is in the **Device** panel |

## View

What the window shows: the zoom of the timeline, tabs, panels, rows, colors and drawings on the video. None of it changes the script.

| Command | Keys | What it does |
|---|---|---|
| **Zoom to selection** | `Z` | Fits the timeline to the selected points, or else to the selected shot, the selected action or the range |
| **Zoom in** | `=` | Zooms the timeline in at the playhead |
| **Zoom out** | `-` | Zooms the timeline out at the playhead |
| **Zoom to fit** | `Ctrl+0` | Shows the whole video |
| **Zoom to range** | `Shift+R` | Fits the timeline to the selected shot, action or modifier, or else to the range |
| **Follow playhead** | `Shift+F` | Scrolls the timeline during playback so that the playhead stays in view |
| **Shots tab** | `Ctrl+1` | Shows the Shots tab, for finding and correcting cuts |
| **Track tab** | `Ctrl+2` | Shows the Track tab, for painting parts and tracking |
| **Refine tab** | `Ctrl+3` | Shows the Refine tab, for work on points and with transforms |
| **Review tab** | `Ctrl+4` | Shows the [Review](review.md) tab, for problems, numbers and comparison |
| **Toggle left dock** | `Ctrl+B` | Folds or opens the panels at the left |
| **Toggle right dock** | `Ctrl+Alt+B` | Folds or opens the panels at the right |
| **Toggle bottom tray** | `Ctrl+J` | Folds or opens the tray at the bottom, which holds the **Rows** panel |
| **Toggle maximize area** | `Ctrl+Alt+Space` | Fills the window with the area under the pointer. Pressed again, it puts the layout back |
| **Split area left / right** | | Splits the area under the pointer in two, side by side, so that two panels show at once |
| **Split area top / bottom** | | Splits the area under the pointer in two, one above the other |
| **Close area** | | Closes the area. Its tabs move to the neighbor, so no panel is lost |
| **Reset layout for this tab** | | Puts the panels of this workspace tab back to their default places |
| **Furry items** | | Shows tails, sheaths and animal tags. Turn it off to work with human parts and bodies only |
| **Straight lines** | | Draws straight lines from point to point. With it off, the lanes draw the curve that a device moves on. [Settings](settings-reference.md#playback--device) has a third choice, the motion of your own device |
| **Device preview** | | Draws on the lane what the device of the **Device profile** can play. It needs the profile of a named device, such as **The Handy** |
| **Go to projects** | | Shows the [Projects page](library.md#the-projects-page). The open projects stay open |
| **Back to …** | | Returns from the Projects page to the project it names |
| **Next tab** | `Ctrl+Tab` | Shows the next open project |
| **Previous tab** | `Ctrl+Shift+Tab` | Shows the open project before |
| **Next lane** | `Alt+↓` | Makes the next lane active. The point keys and the transforms work on the active lane |
| **Previous lane** | `Alt+↑` | Makes the lane above active |
| **Speed colors** | `H` | Colors the line by the speed of each stroke, so that fast passages stand out |
| **Show ghosts** | `Alt+G` | Shows or hides the ghost lines, which are other runs and references behind the script |
| **Show what Suggest sees** | `Alt+Shift+S` | Draws where **Suggest** looks for each part, and why it dropped some. Use it when a part is missing from the suggestions |
| **Show what the tagger sees** | `Alt+Shift+H` | Draws the tagger's boxes, outlines and heat on the frame. It explains a wrong name or tag |

> **See also:** [The window](interface.md), [Settings and layout](settings.md)

### View > Time and frames

How the timeline counts, and where it marks the frame on screen.

| Command | Keys | What it does |
|---|---|---|
| **Time shown as: Timecode** | | Shows times as minutes and seconds |
| **Time shown as: Frames** | | Shows frame numbers, which suits animation where every drawing counts |
| **Frame cursor: Off** | | Hides the gray cursor that marks the frame on screen |
| **Frame cursor: Ruler only** | | Shows the gray cursor for the frame on screen on the time ruler, and in no other row |
| **Frame cursor: Every row** | | Draws the gray cursor for the frame on screen through every row, so that a point can be lined up with a shot or an action |

### View > Appearance

The colors of the window, and the size of its rows and buttons.

| Command | Keys | What it does |
|---|---|---|
| **Theme: Dark** | | Uses dark colors |
| **Theme: Light** | | Uses light colors |
| **Theme: High contrast** | | Uses stronger differences between text, lines and background |
| **Density: compact** | | Makes rows and buttons smaller, so that more fits on a small screen |
| **Density: default** | | Uses the normal size |
| **Density: comfortable** | | Makes rows and buttons larger and easier to hit |

### View > Tracking

These set what the video shows about a [run](tracking.md#what-the-script-plays).

| Command | Keys | What it does |
|---|---|---|
| **Overlay: follow the playhead on / off** | | Draws the run at the playhead at all times. With it off, only the run of the selected shots is drawn |
| **Show the shaft on the video** | | Draws the shaft at its full length, with its tracked depth and handles to correct it |
| **Overlay: skeleton on / off** | `Shift+Y` | Draws a skeleton through the painted parts |
| **Shaft: show / hide its data** | | Shows the shaft's numbers under the Tracker row, such as the visible length |
| **Show tracking activity on the video** | | Draws points, masks and progress while a track runs. A part that is lost early can be seen here before the track is done |

### View > Timeline

Marks and lines on the timeline, and two ways to zoom it.

| Command | Keys | What it does |
|---|---|---|
| **Ruler: repeated frames** | | Marks pictures that are shown more than once, which is where a loop can be laid |
| **Ruler: fades and dissolves** | | Marks fades and dissolves on the ruler |
| **Lanes: guide lines at the cuts** | | Draws a line at each cut through the lanes |
| **Zoom to the shot at the playhead** | `Alt+Shift+Z` | Fits the timeline to that shot |
| **Zoom to frames (again: back)** | `Shift+Z` | Zooms in until each frame is a numbered cell. Pressed again, it goes back to the earlier view |

### View > Rows

Each command shows or hides one row of the [timeline](timeline.md#rows). Every workspace tab remembers its own rows.

| Command | Keys | What it does |
|---|---|---|
| **Show the Overview row** | | The whole video in one row, with the speed of the script |
| **Show the Time row** | | The time ruler, the range and the loops |
| **Show the Actions row** | | Actions, modifiers and moments |
| **Show the Shots row** | | Shots, cuts, camera types and cutaways |
| **Show the Hand edits row** | | Changes made by hand on top of a run. The row appears only while there are any |
| **Show the Audio row** | | The sound as a wave, which helps to place a slap on its frame |
| **Show the Tracker row** | | The tracked signal and how sure the tracker was |
| **Rows panel…** | | Opens the list of all rows with a switch for each |

### View > Inspector

These show or hide the panels at the right.

| Command | Keys | What it does |
|---|---|---|
| **Toggle Points panel** | `Alt+D` | Shows or hides the values of the selected points |
| **Toggle Transform panel** | `Alt+T` | Shows or hides the [transform tools](transforms.md) |
| **Toggle Quick transforms panel** | | Shows or hides the quick transforms as buttons |
| **Toggle Snippets panel** | `Alt+N` | Shows or hides the saved snippets |
| **Toggle Undo history panel** | `Alt+H` | Shows or hides the list of undo steps. A click on a step goes back to it |
| **Go to time or frame…** | `Ctrl+G` | Moves to a typed time or frame, such as `1:23.4` or `f120`. A `+` or `-` in front makes it a jump from the playhead |

### View > Video

These change how the picture looks on screen. The video file, the script and the tracker are not affected.

| Command | Keys | What it does |
|---|---|---|
| **Video: fit** | | Shows the whole picture |
| **Video: fill** | | Fills the area with the picture and cuts off what does not fit |
| **Video: 100 % (pixel exact)** | | Uses one screen pixel for each video pixel, for painting small parts |
| **Video: rotate left** | | Turns the picture a quarter to the left, for a video that was filmed sideways |
| **Video: rotate right** | | Turns the picture a quarter to the right |
| **Video: flip horizontally** | | Mirrors the picture left to right |
| **Video: flip vertically** | | Mirrors the picture top to bottom |
| **Video: cycle guides (thirds / safe)** | | Steps through no lines, thirds, the safe area and both |
| **Video: on-video readouts** | | Shows or hides the small readouts in the corners |
| **Device view** | `M` | Shows the script as a moving column beside the picture. It is the quickest way to see whether the strokes fit |
| **Position bar over the video** | | Draws the current value as a bar on the picture. Drag it beside the motion to compare the two |
| **Position bar on the shaft** | | Lays the position bar along the tracked shaft, from the tip to the base |
| **Position bar: back to its default place** | | Puts the bar back when it was dragged out of sight |
| **Six-axis preview over the video** | | Draws the motion of all axes as a small moving platform |
| **Six-axis preview: back to its default place and view** | | Puts the six-axis preview back where it opens, seen from its usual side |
| **Cycle time format** | | Steps the time under the video through minutes and seconds, frames, timecode and seconds |

### View > Snap

What a dragged point catches, and which frame the video shows meanwhile.

| Command | Keys | What it does |
|---|---|---|
| **Fold held frames** | | Scrubs, steps and snaps only to frames with a new drawing. Use it for animation that shows each drawing for two or three frames |
| **Snap to frames** | `N` | Places and moves points on frame starts |
| **Snap to ghosts** | | Makes dragged points catch the turns of a ghost, to match a run or a reference |
| **Snap to cuts** | | Makes dragged points catch the cuts |
| **Scrub while dragging (video follows the dragged point)** | | Shows the frame of a point while it is dragged, so that a turn can be put on the right picture |
| **Scrub on hover** | | Shows the frame under the pointer as it moves over the timeline. Turn it off if the picture should stay still |

### View > Lane

These act on the active lane.

| Command | Keys | What it does |
|---|---|---|
| **Lock lane** | | Protects the points of the active lane from every edit |
| **Show / hide lane** | | Hides or shows the points of the active lane. A hidden lane is still published |
| **Collapse lane** | | Makes the lane a thin strip |
| **Ghosts on this lane** | | Shows or hides the ghosts of this lane alone |
| **Reset lane height** | | Puts the default height back |
| **Move lane up** | `Alt+Shift+↑` | Moves the lane up |
| **Move lane down** | `Alt+Shift+↓` | Moves the lane down |
| **Solo lane** | | Allows edits on this lane only, so that a drag cannot touch the others |

## Track

Pawscript has three ways to track. **Flow track** covers the whole video in one pass, with nothing to paint. **Fusion track** (`T`) follows painted parts and mixes their motion into one stroke, which is the way to a finished shot. **Track part** follows a single part by its mask, such as a toy.

| Command | Keys | What it does |
|---|---|---|
| **Groups: paint the tracked parts** (menu **Groups**) | `Tab` | Opens the tool that paints parts on the picture. Two or three parts that make the stroke are enough |
| **Fusion track: the selected shot or range** (menu **Fusion track**) | `T` | Tracks with points over the whole frame. Painted parts guide it |
| **Track part: one painted part** (menu **Track part**) | `Ctrl+T` | Follows the outline of one painted part. If several are painted, a menu asks which one |
| **Track every action…** (menu **Track every action**) | `Shift+T` | Lists one track job for each action, and **Run** tracks them one after the other. Paint the parts of each shot first |
| **Stop tracking** | `Esc` | Stops the job and keeps what is tracked so far. A second press drops that as well. During **Track every action**, the first press lets the running track finish. While something is selected or a range is set, `Esc` clears that first, so use the menu entry to stop at once |
| **Flip the run's shot at the playhead** (menu **Flip at the playhead**) | `F` | Turns the direction of the shot around. Press it when the line goes up while the body goes in |
| **Bake: make the live points permanent** (menu **Bake**) | `Shift+B` | Fixes the points of the selected shots, the range or the shot at the playhead. Later changes to the run then leave them alone. Publishing does not need it |

> **See also:** [Tracking](tracking.md), [Painting parts](painting.md)

### Track > In the Groups tool

These work while the [Groups tool](painting.md) is open, the tool that paints the parts to track.

| Command | Keys | What it does |
|---|---|---|
| **Groups: suggest (learned suggestions + tagger)** | | Proposes parts on this frame as dotted outlines. Check who is Bottom and who is Top before you accept them |
| **Groups: copy from a similar frame…** | `C` | Shows painted frames that look alike and takes the parts from the one you pick. A pose that comes back is then painted once |
| **Groups: swap Bottom and Top** | | Exchanges the two names on this painted frame, for suggestions that have the bodies the wrong way round |
| **Groups: circle to fill on / off** | `W` | Fills the area inside a circle you draw. It paints a large part in one stroke |
| **Groups: grow on / off** | `E` | Finds the outline of a part from a dab or a scribble on it. It needs a supported graphics card |
| **Groups: knot brush on / off** | `K` | Paints the small part that belongs to a larger one, such as the knot on a penis |
| **Groups: grow to fill up to the part edge** | `Shift+E` | Grows the group until it meets the visible edge of the part |
| **Groups: fill empty shots from repeated frames (toggle)** | | Gives an unpainted shot the parts that were painted on the same frame elsewhere. It is on by default |
| **Groups: labels smart / all / none** | `Shift+H` | Changes which names show on the picture. **Smart** names the selected, the pointed at and the unsure parts |
| **Groups: measure its depth with SAM on the next Fusion track** | | Marks the part so that the next track also measures how deep it goes |

### Track > Direction, splits and anchors

These correct a tracked shot: the direction it reads, the places where its strokes turn, and how deep it goes on a frame you know.

| Command | Keys | What it does |
|---|---|---|
| **Draw the stroke axis** | `X` | Draws the line along which the stroke is read. Use it when the strokes run at an angle that the tracker did not find |
| **Clear the stroke axis** | | Removes the line drawn with **Draw the stroke axis**. The tracker then finds the axis itself again |
| **Flip the secondary axis of this lane in this shot** | | Turns a surge, sway, twist, roll or pitch lane around in this shot |
| **Split the run at the playhead** | `K` | Cuts the run in two, each with its own direction and source. Use it where the direction turns over in the middle of a shot |
| **Re-normalize at the playhead** | `Shift+N` | Gives each side of the playhead its own depth range, for strokes that shrink or grow from one point on. Pressed again, it is taken off |
| **Anchor: a stroke’s bottom on this frame (again: off)** | `Alt+0` | Marks that a stroke turns here at its bottom. The depth stays as it is |
| **Anchor: a stroke’s top on this frame (again: off)** | `Alt+9`, `Alt+Shift+0` | Marks that a stroke turns here at its top. The depth stays as it is |
| **Anchor: the middle (pos 50) on this frame (again: off)** | `Alt+M` | Ties this frame to 50, and the rest of the shot is fitted to it |
| **Depth: fully out on this frame (again: off)** | `Alt+1` | Sets this frame to 100, and the shot is scaled to reach it. With the source **Shaft**, it sets the [shaft's mark](tracking-reference.md#the-shaft) |
| **Depth: fully in on this frame (again: off)** | `Alt+2` | Sets this frame to 0, and the shot is scaled to reach it. One clear frame often corrects the depth and the direction of a whole shot |

> **See also:** [When a track is wrong](fix-tracking.md)

### Track > Runs, ranges and shots

These find and describe the shots, make a first script of the whole video, and handle the runs of single shots.

| Command | Keys | What it does |
|---|---|---|
| **Check the camera motion of the selected run** | | Compares a run of **Track part** with the motion of the whole picture, and warns if it mostly follows the camera. It is off for a run of **Fusion track** or **Flow track** |
| **Fill this shot from its linked loop shot** | | Copies the run of a shot that shows the same footage |
| **Dismiss this shot's looped run (not refilled until asked)** | | Removes the copied run, and it does not come back by itself |
| **Detach this shot's looped run** | | Makes the copied run independent, so that a change to the first shot no longer changes this one |
| **Secondary axes from the run (surge, sway, twist ...)** | | Computes more axes from a run. The hips must be painted, as the torso part |
| **Add the secondary axis lanes that have data** | | Adds the lanes of those axes, where they can be edited and published |
| **Detect shots** | | Finds the cuts. Run it before anything else, because the tracker starts over at every cut |
| **Describe all shots** | | Has the tagger name what happens in every shot. It needs the optional tagger model and a supported card |
| **Flow track: the whole video** | | Makes a first draft of the whole video with nothing to paint. Shots with another run or baked points keep them, and an earlier Flow track is replaced |
| **Go to the next low-confidence stretch** | | Moves to the next place where a Flow track is unsure, or to a shot that may be upside down. It is the quick way to check a long draft |
| **Range to the shot at the playhead** | | Sets the start and the end of the range to the ends of the shot |

### Track > Bake and export

These turn the points of a run into fixed points or a file, and back.

| Command | Keys | What it does |
|---|---|---|
| **Unbake: the run plays live again** | | Gives baked shots back to their run. Edits made to the baked points are replaced by the run, and `Ctrl+Z` brings them back |
| **Export the run to a funscript** | | Writes only the selected run to a file, without modifiers and Autorange |
| **Simplify to this detail (preview)** | | Shows the script with fewer points as a gold line. Nothing changes yet |
| **Use the simplified points** | | Keeps the points that **Simplify to this detail** shows as a gold line. `Esc` drops them |

### Track > Advanced

Commands that are seldom needed.

| Command | Keys | What it does |
|---|---|---|
| **Groups: retrain the suggestions on your painted groups** | | Teaches **Suggest** from the parts you painted. It also happens by itself, a minute after the last change |

## Review

Commands for a finished script: its numbers, and the comparison with another script.

| Command | Keys | What it does |
|---|---|---|
| **Review: copy statistics as text** | | Copies the numbers of the Statistics panel, ready to paste into a post |
| **Review: adopt ghost over the selected range** | | Replaces your points in the range with those of the run or reference you compare with |
| **Review: clear difference markers** | | Removes the marks of the comparison from the timeline |

> **See also:** [Review](review.md)

## Help

The guide, the keys, the sample, updates and the bug report.

| Command | Keys | What it does |
|---|---|---|
| **What is this?** | `F1` | Explains what the pointer is on. From the menu, the next click is explained and presses nothing |
| **Guide** | | Opens this guide as a panel, with a search |
| **Quick start** | | Opens the [quick start](quick-start.md) inside the app |
| **Setup** | | Opens [the preferences](requirements.md#the-preferences) of the first start |
| **Take the tour** | | Makes a script of the sample video with you, step by step |
| **Open the sample project** | | Copies a small finished project to your Videos folder and opens it. Use it to try every key without risk to your own work |
| **First-run hints** | | Shows or hides the line under the menus that names the next step and its key |
| **Command palette** | `Ctrl+K`, `Ctrl+Shift+P` | Searches every command, setting and panel. What fits the open tab comes first |
| **Keyboard shortcuts** | `Shift+/` | Lists the keys, with those of the open tab on top |
| **Edit keyboard shortcuts** | `Ctrl+Alt+K` | Opens the editor for [your own keys](keys.md#change-a-key) |
| **Check for updates** | | Asks whether there is a newer version and sends nothing else. Nothing is downloaded until you say so |
| **About Pawscript** | | Shows the build, the graphics card and the folders where your data is |
| **Copy bug report** | | Copies a report with the version, the card and the last errors, without file names. See [Report a problem](troubleshooting.md#report-a-problem) |

## Only in the command search

These have no menu entry. Press `Ctrl+K` and type the name. Some also have a key or a right-click entry.

### Shots and cuts

| Command | Keys | What it does |
|---|---|---|
| **Shots tab: cut here (split the shot at the playhead)** | `K` | Splits the shot. The frame on screen becomes the first frame of the new one |
| **Shots tab: previous cut** | `[` | Moves to the cut before |
| **Shots tab: next cut** | `]` | Moves to the cut after. Going from cut to cut is the quickest check after **Detect** |
| **Shots tab: move the cut one frame earlier** | `,` | Moves the selected cut, else the one under the pointer or at the playhead |
| **Shots tab: move the cut one frame later** | `.` | Moves it one frame later. The new shot must not start with a picture of the old one |
| **Go to previous painted frame** | `Shift+[` | Moves to the painted frame before, anywhere in the video. The frame a run started from counts too. The key works outside the Shots tab, with the Groups tool closed |
| **Go to next painted frame** | `Shift+]` | Moves to the next painted frame, under the same conditions |
| **Merge the selected shots into one** | | Removes every cut between the selected shots, for example when a pan was taken for cuts |
| **Merge shot with next** | | Removes the cut at the end of the shot. The joined shot keeps the settings of the first one |
| **Merge shot with previous** | | Removes the cut at the start of the shot |
| **Cutaway on / off** | `Alt+C` | Marks the shot as something other than the act, such as a face. If an action runs through it, the strokes of the shots around it go on. It works in the Shots tab, and elsewhere after a click on the **Shots** row |
| **Cutaway: tracked on / off** | | Switches a cutaway between carried strokes and turns read from its own motion |
| **Fade in on the shot at the playhead** | | Marks a fade at the start of the shot, for one that Detect missed |
| **Fade out on the shot at the playhead** | | Marks a fade at the end of the shot |
| **Dissolve into the shot at the playhead** | | Marks a dissolve of 1 second over the cut at its start |
| **Cut at the start of the fade / dissolve at the playhead** | | Moves the cut to where the fade starts |
| **Cut at the middle of the fade at the playhead** | | Moves the cut to the darkest frame |
| **Cut after the fade at the playhead** | | Moves the cut to the first clean frame, which is the better place to start a track |
| **Set up a re-track of the range** | | Goes to the Track tab with the range set and asks you to paint the part. **Track part** then tracks it |

> **See also:** [Shots and cuts](timeline.md#shots-and-cuts)

### Modifiers

Each **Add** command lays a modifier over the range the playhead is in, or else over the action at the playhead if that is 8 seconds or shorter. Otherwise the modifier starts at the playhead and is 4 seconds long. The setting **Length of a new range** changes both numbers. The [Modifier reference](modifiers-reference.md) has the values and handles of each kind.

| Command | Keys | What it does |
|---|---|---|
| **Split the selected modifier at the playhead** | | Makes two of it, each with its own values |
| **Play the modifier earlier in the stack** | | Moves it before another that overlaps. The later one then works on its result |
| **Play the modifier later in the stack** | | Moves it after another that overlaps. It then works on the result of that one |
| **Add Wriggle** | | Small slips back on the way in or out, for a tongue or a body that squirms |
| **Add Flick** | | A quick bounce as each stroke arrives at its out turn |
| **Add Slap** | | A faster way in and one bounce near the bottom, for bodies that hit |
| **Add Bumping** | | Stops short of the bottom and jiggles there, for a knot that does not go in |
| **Add Shudder** | | Shakes as the stroke arrives at a turn and leaves it |
| **Add Grind** | | Small even strokes at one depth, for bodies that stay pressed together |
| **Add Tremolo** | | A fast shake over the whole line, also through a hold |
| **Add Throbbing** | | A dip on each beat while the strokes are held |
| **Add Winking** | | A slower squeeze on each beat, for a hole that clenches |
| **Add Knotting** | | Catches and pops at the knot on every stroke. For a knot that goes in once, add a **Tie** with `Shift+A` |
| **Add Push in** | | One slow path in, in place of the strokes under it |
| **Add Pull out** | | One slow path out |
| **Add Orgasm** | | Squeezes the strokes into the deep end and gives its spurts one shape |
| **Add Finish** | | Marks the time after the climax. It changes no stroke, and the shot is still tracked |
| **Add Match strokes** | | Gives the selected strokes the shape of the one at the playhead |
| **Add Reshape** | | Draws every stroke with one shape, for an even pace and even rests |
| **Add Smooth** | | Takes the wobble out of the strokes |
| **Add Speed limit** | | Shortens strokes that are faster than its limit |
| **Add Amplitude** | | Makes the strokes larger or smaller |
| **Add Depth shift** | | Moves the strokes deeper or further out |
| **Add Double strokes** | | Makes two to four strokes from each one, where the track missed every second stroke |
| **Add Halve strokes** | | Makes one stroke from two to four, where the track counted too many |
| **Add Time offset** | | Plays the strokes earlier or later, for a shot that is late throughout |
| **Add Humanize** | | Varies the timing and the depth a little |

### Models

The tagger and the trackers need model files, and [Requirements](requirements.md#downloads) says which. Each model has its own **Download** and **Remove** in **Settings > Models**.

| Command | Keys | What it does |
|---|---|---|
| **Models: download, update, remove** | | Opens **Settings > Models** |
| **Download the needed tracker models** | | Downloads the models that tracking needs and leaves the optional ones out |
| **Cancel the model download** | | Stops the download. What has arrived is kept, and the next download goes on from there |
| **Check for model updates** | | Asks for newer models and downloads nothing |
| **Verify the model files (SHA-256)** | | Compares each file with its checksum. Run it when the tracker fails to load a model |
| **Choose model files…** | | Takes model files from your disk, for a PC without internet access |
| **Open the models folder** | | Shows the folder in Explorer |
| **Choose the models folder…** | | Keeps the models in another folder, for example on a larger drive |
| **Models folder: with the app** | | Keeps the models in the folder of the app again |

### Settings and updates

| Command | Keys | What it does |
|---|---|---|
| **Export settings…** | | Writes your settings and keys to a file, for a backup or another PC. Personal values such as folders and addresses stay out of it |
| **Import settings…** | | Reads settings and keys from a file made with **Export settings…** |
| **Reset all settings to defaults…** | | Puts every setting back, after a question. Projects do not change |
| **Download and install the update** | | Gets the newer version that a check found |
| **Restart to finish the update** | | Restarts into the new version. Every open project is written first |

### Notes and reports

| Command | Keys | What it does |
|---|---|---|
| **Feedback note (Enter saves, Esc cancels)** | backtick | Writes a note at the playhead, for something to come back to. It stays on this PC |
| **Copy feedback log path** | | Copies the path of the file that holds the notes |
| **Usage report (copy)** | | Copies which commands you use most, to help you decide what deserves a key. It stays on this PC |
| **Clear usage log** | | Removes that record from the app, after a question. The daily usage files stay in [the app data folder](files.md#the-app-data-folder) |

### Labeling

| Command | Keys | What it does |
|---|---|---|
| **Labeling: clear skips** | | Offers the skipped pictures again. It works only in the labeling workspace |

## Commands that only have a key

Some keys act only inside a tool, such as the number keys in the Groups tool or the arrows in image labeling. Their commands are not in a menu or in the search, so [Keys](keys.md) lists them.

The [shortcut editor](keys.md#change-a-key) shows them as well, marked **keys only**. A few of them have no key by default:

**Apply … (remembered settings)**
: Runs one transform at once, with the values it had last, and without the Transform panel. Every tool of the panel has such a command. Give it a key if you use the tool on every shot.

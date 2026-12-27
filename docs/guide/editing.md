# Editing

Editing corrects a script after the track. Most faults go away with one change to the whole shot, so single points come last. For example, a shot that is inverted needs one key, `F`, and all its strokes follow.

Work from the outside in: first the shot, then the stroke, then the point. If a tracked shot looks wrong, start with [When a track is wrong](fix-tracking.md), which goes by what is on screen.

## Without touching a point

> **Reference**  
> Tab: **Track** (`Ctrl+2`)  
> Menu: **Track > Direction, splits and anchors**  

Put the playhead in the shot, then pick the row that fits:

| What is wrong | Do this |
|---|---|
| A shot is inverted | `F` |
| Half of a shot is inverted | `K` at the change, then `F` on the wrong side |
| The turns are at the wrong frames | Another [source](fix-tracking.md#compare-the-sources) |
| A turn is early, late or missing | `Alt+0` on the frame of a bottom, `Alt+9` on that of a top |
| The depth is off | `Alt+2` on a frame fully in, `Alt+1` on a frame fully out |
| The strokes get small after a change of pace | `Shift+N` at the change |
| An act uses too much or too little depth | Drag its band in [Autorange](autorange.md#change-one-stretch) |
| One stroke does not belong there | Point at it and press `Shift+X`, and the line holds through it |
| The strokes are too small, too high or too even | A [modifier](#correct-a-stretch-with-a-modifier) over the stretch |
| Too many points between the turns | Right-click the lane in the Track tab and pick **Turns only** under **Detail · this shot** |

All of these can be changed later, and each one is one undo step. They also [stay when the shot is tracked again](fix-tracking.md#what-a-new-track-keeps), so nothing here has to be done twice.

`F` and `Shift+X` also work in the Refine and Review tabs, and `Alt+0` and `Alt+9` work in every tab. `K`, `Shift+N`, `Alt+1` and `Alt+2` only work in the Track tab.

### Set the depth of a frame

A depth mark says how deep one frame of a tracked shot is, and the strokes of the shot follow.

[![The depth is set on a frame that is fully in, and the strokes of the shot stretch down to it](img/loop-anchor.webp)](img/loop-anchor.mp4)

*After one mark at 0, the deepest strokes of the whole shot reach the bottom.*

1. Go to a frame where the body is fully in and press `Alt+2`.
2. Go to a frame where it is fully out and press `Alt+1`.

One or two marks are enough for most shots. `Alt+M` sets the middle, 50, and the same key on the same frame removes a mark again.

A depth mark shows as a diamond on the lane. Drag it to another frame, or click it and press `Delete`.

If a turn is at the wrong frame and the depth is right, use an anchor instead: `Alt+0` on the frame of a bottom or `Alt+9` on that of a top. It moves the turn and leaves the depth. [What an anchor does](fix-tracking.md#what-an-anchor-does) has every case, including the marks of a shaft.

### Change the depth of an act

A band is the part of 0 to 100 that a stretch uses. [Autorange](autorange.md) gives each act its own, so a tease stays shallow and a thrust goes deep.

1. Turn Autorange on with `Ctrl+Alt+R`.
2. Drag the upper or the lower edge of the band on the lane.

The thick line shows what plays. The points stay where they are, on a thin gray line.

### Correct a stretch with a modifier

A [modifier](modifiers.md) changes every stroke in a stretch and leaves the points alone. Most of them add texture, and these are useful as a correction:

| What is wrong | Modifier |
|---|---|
| Strokes too small or too large | **Amplitude** |
| Strokes too deep or too shallow | **Depth shift** |
| Every stroke early or late by the same time | **Time offset** |
| Every stroke there twice | **Halve strokes** |
| Every second stroke missing | **Double strokes** |
| A detail is there on some strokes and missing on others | **Match strokes** |
| The line wobbles inside each stroke | **Smooth** |
| Strokes too fast | **Speed limit** |
| Every stroke exactly the same | **Humanize** |

1. Click the shot. For a shorter stretch, press `I` at its start and `O` at its end.
2. Press `Shift+A`, type the name and press `Enter`.
3. Drag its handles on the lane, or type a value in the Inspector.

To take the correction back, select the modifier and press `Delete`.

## Editing by hand

> **Reference**  
> Tab: **Track**, **Refine**, **Review**  
> Menu: **Edit > Points**, **Nudge**, **Grab, scale, rotate**, **Pivot**, **Transform**  

Points can be moved on any shot. A tracked shot is live, which means that its points are worked out from the track, and it does not have to be baked before one of them is moved.

[![Strokes are selected with a box on the stroke lane, moved with G and made smaller with S](img/loop-refine.webp)](img/loop-refine.mp4)

*`G` moves the selected strokes and `S` scales them. A click keeps the result, and `Esc` puts it back.*

A point can be taken only while it is drawn on the line. If the lane shows a bare line, zoom in with the wheel.

All edits go to the active lane, and `Alt+Up` and `Alt+Down` change to another one.

### What happens to an edit on a tracked shot

The shot stays live, and the edit lies on top of it as a block on a row named **Hand edits**. The row is there only while the project has any.

**Nudge**
: One turn that was moved in time or in depth. After a new track it moves the nearest turn in the same way, so the correction is kept even if the strokes shift a little.

**Patch**
: Any larger edit, for example a deleted stroke. It keeps its own points, and the strokes of a new track do not show under it. `F` turns the track and not the Patch, so set the direction of a shot before editing its points.

![A Nudge and a Patch as blocks on the Hand edits row above the stroke lane](img/hand-edits.png)

*Under the Nudge one turn was moved up, and under the Patch one stroke was deleted. The dashed line is the tracked motion.*

Click a block and press `Delete` to take the edit back, and the tracked strokes play there again.

If the setting **Hand edits stay live** is off, a hand edit [bakes](tracking.md#live-and-baked) that piece of the shot instead.

> **Note:** If every point of a live piece is deleted, nothing plays there. To get the run back, press `Ctrl+Z` or pick **Unbake** in the Track menu.

### What is on the lane

Point at a mark on the stroke lane and press `F1` to read what it is.

**Point**
: A place in the script: one time and one depth. It is drawn as a ring, and a selected one is filled. A click selects it and takes the playhead there, a drag moves it, and a double-click opens its values.
: The rings show only when there is room for them, so zoom in with the wheel if there are none.

**The line between two points**
: The move from one point to the next. It is a curve, because a move starts and ends slowly. The steeper it is, the faster the stroke. A click selects both ends, and a double-click adds a point on the line. When both ends are selected, a drag on the line moves them.

**Squares around the selection**
: Stretch the selected points. The sides change their times, the top and the bottom change their depths, and a corner changes both. With `Alt` the middle stays in place. The squares show with two or more points selected.

**Bars above and below the selection**
: The highest and the lowest selected position, with the number at the left end. Drag one to make all the selected strokes longer or shorter at that end. With `Shift` both bars move, and with `Alt` the middle stays in place. They show with three or more points selected.

**Playhead**
: The frame the video shows. Drag it to look through the video, or click an empty part of the lane to put it there. While **Scrub on hover** is on, it follows the pointer when the video is paused.

**An empty part of the lane**
: A click puts the playhead there and clears the selection. A drag selects the points in a box, and a double-click adds a point. The wheel zooms, and with `Shift` it moves the view. A right-click opens [the menu of the lane](#the-menu-of-a-lane).

**Outside the video**
: The part before the start or after the end. Nothing plays there, and no point can be placed. With loop playback on, a dashed line shows how the script goes on when the video starts again.

**A line behind the points**
: A ghost, which is another run or a reference to compare with. It is always dashed, and it does not play. Its color is that of the run. `Alt+G` hides all ghosts, and the lane's right-click menu has a switch for each under **Ghosts**.

**Thick line**
: What plays. If nothing changes the strokes, it runs through the points.

**Thin gray line**
: The line of the points where Autorange, a modifier or a join plays something else. The points on it can be edited, and the thick line follows.

**Speed colors**
: The line in the colors of its speed, from slow to fast. `H` turns them on and off for the active lane. The last color stands for 800 pos/s, the speed limit of a script. Zoom in to see them, because a lane with many strokes close together stays in one color. [Heatmap](review.md#heatmap) has the colors and the scale.

**Suggested strokes**
: An offer from Autorange for a stretch that has none, drawn as a dashed amber line. It does not play until it is accepted. Right-click it and pick **Accept gap fill** under **Range**. [Gaps](autorange.md#gaps) says when to take it.

**Hatching**
: A stretch where the Flow run is not sure of the motion. Orange is doubtful and red is worse. Play it first, because faults are most likely there. If it is right, right-click it and pick **Checked: hide this**.

### The menu of a lane

Right-click a lane. The first entries act on the place under the pointer, and the rest on the selected points. The entries of a run are in [The Tracking panel](tracking-reference.md#the-tracking-panel), those of Autorange in [The Range menu](autorange.md#the-range-menu), and those of a reference in [Review](review.md#show-the-differences-on-the-lane).

**Add point here**
: Adds a point at the depth and on the frame under the pointer. The number is the depth.

**Move playhead here**
: Goes to the frame under the pointer. `Shift` and a right-click does the same without the menu.

**Problem**
: The problem that Review found here. **Select its points** selects the points it is about, and **Copy message** copies its text.

**Range**
: What Autorange does with the stretch under the pointer: its keys, its strength, where it is split and whether it is ranged at all. [The Range menu](autorange.md#the-range-menu) has each entry. While Autorange is off, one entry that turns it on takes its place.

**Paste special**
: **Paste (merge)** keeps the points that are there. **Paste (insert, ripple)** moves everything after them later. Both need a copy first.

**Copy … in**, **Copy a ghost in**
: Copies the points of a run or a reference into the script, over the selection or the range, or else all of it. A live shot under them is baked. With more than two ghosts, the entry opens a list.

**Select**
: All points, none, the others, or the strokes connected to the selected ones. It also has the [select modes](#select-strokes).

**Transform**
: Grab, scale, tilt, turn upside down and simplify the selected points. The entry names the pivot that **Scale** and **Rotate** use.

**Pivot**
: The place that stays put while points are scaled or tilted. [The pivot](#the-pivot) describes each choice.

**Lane**
: Locks, hides, collapses, moves or removes this lane, and sets its height back.

### Place points

A script needs a point wherever the motion turns: one at each deep end and one at each top. Between two points the device moves on a smooth curve.

1. Go to the first turn with the arrow keys, which step one frame.
2. Press a number on the numpad, where `0` is fully in and `9` is 90.
3. Step to the next turn and press the next number.

| Keys | What |
|---|---|
| Numpad `0` to `9` | A point at 0, 10, 20 up to 90 at the playhead |
| **Point 100 at playhead** in the Edit menu | A point at 100, which has no key in the default keymap |
| `Insert` | A point on the line at the playhead. The shape does not change until it is moved |
| Double-click the lane | A point at the pointer |
| `Q` | Copies the last move up and down to the playhead. While the video is paused, every press adds one more |
| `Enter` | Opens the values of the selected point: time, frame and position |

A new point replaces one on the same frame. After it is placed, `Up` and `Down` change its depth, while `Left` and `Right` still step through the video.

`W` goes to the next point and `Shift+W` to the previous one.

If the keyboard has no numpad, set **Keymap** to **OFS** in Settings under **Keyboard**. The number row then places points, and `Shift+0` places 100.

### Move points

Drag a point, or drag one of several selected points to move them all.

![Five selected points on the stroke lane with the box around them and a bar at their highest and lowest position](img/points-box.png)

*The squares stretch the box around the five selected points, and the bars at 100 and 1 set the highest and the lowest position.*

| Drag with | What |
|---|---|
| nothing | Moves the points, up to the next point that is not selected |
| `Ctrl` | Keeps to time or to depth |
| `Alt` | Moves a copy |
| `Shift` | Does not snap to frames |

With two or more points selected, a box appears around them. Its sides stretch the time and the depth. With three or more, two bars also set the highest and the lowest position. With `Shift` a bar moves both, and with `Alt` it keeps the middle in place.

| Keys | What |
|---|---|
| `Up`, `Down` | Move the depth by 5, or with `Shift` by 1. **Position nudge step** in Settings changes the 5 |
| `Left`, `Right` | One frame earlier or later |
| `G` | Grabs the points. `X` or `Y` keeps them to time or depth, and a typed number is exact |
| `S` | Scales about the pivot. `X` scales the time only, `Y` the depth only |
| `R` | Tilts the depths about the pivot, so a passage gets deeper from start to end |
| `E` | Pulls a new point out of the selected one. Click to place it, and press `E` for the next |
| `Shift+D` | Duplicates the points and grabs the copy |
| `Alt+P` | Moves the selection to the playhead |

`Enter` or a click ends a grab, and `Esc` puts everything back.

For example, to make a passage 20 % smaller, select it, press `S`, then `Y`, type `0.8` and press `Enter`.

**Push**
: A drag to the right takes every later point of the lane along, and a drag to the left takes every earlier one. Use it to close or open a gap. The rest of the script then moves against the video, so turn it off afterwards with `Shift+P`, the key that also turns it on.

### The pivot

> **Reference**  
> Menu: **Edit > Pivot**  
> Key: `.`  

The pivot is the place that stays put while points are scaled (`S`) or tilted (`R`).

**Start**, **End**
: The first or the last selected point. Use **Start** to stretch a passage and keep its beginning in time.

**Middle**
: The middle of the selection in time and in depth, which is the default.

**Playhead**
: The place where the playhead crosses the line.

**Active element**
: The point or stroke that was clicked last.

**Individual origins**
: Each selected group of neighbors about its own middle. Use it to make several separate strokes smaller, each in its place.

### Delete points

| To remove | Do this |
|---|---|
| The selected points | `Delete` or `X` |
| One whole stroke | Point at it and press `Shift+X` |
| Points the line does not need | Select a stretch, `Shift+S` |
| Everything between the turns | Select a stretch, `Alt+E` |

In the Track tab with nothing selected, `X` starts drawing the stroke axis on the video, and `Esc` leaves it.

### Select strokes

The select mode decides what a click takes. The keys `1` to `4` change it:

| Key | Mode | A click takes |
|---|---|---|
| `1` | **Point** | One point |
| `2` | **Segment** | The line between two points |
| `3` | **Stroke** | One move up or down |
| `4` | **Cycle** | One move up and the move down after it |

Drag over an empty part of the lane to select everything in a box, or press `A` for all or none.

`Alt` and a click selects every stroke of that direction in the passage. For example, on a top in mode `1` it takes every top of the passage at once, and `Down` then lowers them all.

[Selection](timeline.md#selection) lists the other clicks.

### Copy and paste

| Keys | What |
|---|---|
| `Ctrl+C`, `Ctrl+X` | Copy, cut. Without a selection, they take the range |
| `Ctrl+V` | Pastes at the playhead and replaces what is there |
| `Ctrl+Shift+V` | Pastes and keeps what is there |
| `Ctrl+Alt+V` | Pastes and moves everything after it later |
| `Ctrl+D` | Repeats the selection right after itself |
| `Alt+K`, `Alt+V` | Save a snippet, paste the latest snippet |

Set the range with `I` and `O` for this. A range that came from a click on a shot is not copied. To take the points of a clicked shot, press `Ctrl+Shift+A` first, which selects the points in the range.

[Snippets](transforms.md#snippets) are kept between sessions and work in every video.

### Change many points at once

These keys act on the selected points. If none are selected, they act on the range that was set with `I` and `O`.

| Keys | What |
|---|---|
| `Shift+I` | Turns them upside down |
| `Ctrl+Up`, `Ctrl+Down` | Strokes 10 % larger or smaller |
| `Ctrl+Shift+Right`, `Ctrl+Shift+Left` | 10 % slower or faster |

The Transform panel (`Alt+T`) has the rest, with a preview before they are applied. [Transforms](transforms.md) lists every tool and the quick keys.

## Record live

> **Reference**  
> Tab: **Track**, **Refine**, **Review**  
> Menu: **Edit > Record**  
> Key: `V`  

Recording follows the pointer while the video plays. It suits a passage that no tracker can follow.

1. Slow the video with `[`. After the recording, `\` puts it back to normal.
2. Go to the start and press `V`, and the video starts to play.
3. Hold the pointer over the lane and move it up and down with the motion. The numbers of the numpad also place a depth.
4. Press `V` again or pause the video to keep it, or press `Esc` to discard it.

The new strokes replace what was in the recorded stretch, and they are selected afterwards. One undo step takes them back.

**Rec**
: Records the strokes from the pointer while the video plays. Hold the pointer over the lane and move it with the motion, and press `V` again to finish. The recording is thinned to the points it needs.

**Tap**
: Records only the turns. Press `Alt+Shift+R` to start, and the video plays. `Up` places a top and `Down` places a bottom, each at the moment it is pressed. Press `Alt+Shift+R` again to finish. Use it for fast strokes with an even depth.

**Recording latency**
: The delay between the hand and the video, in milliseconds (0 by default). If recorded strokes are always late, raise it, and if they are early, lower it. The field is at the right end of the lane toolbar, and in Settings under **Editing**.

If loop playback is on (`Shift+L`), the video repeats, and each pass records over the one before it.

> **Tip:** If a recording has too many or too few points, change **Recording detail** in Settings under **Editing** and record again. A larger value drops larger wiggles.

## If you have edited funscripts before

Points, strokes and the `.funscript` file are what you know. The difference is where the points come from. A tracked shot has no fixed points at first. Instead it plays its run, and the points on the lane are worked out again after every change.

| | Live shot | Points of your own |
|---|---|---|
| Where the strokes come from | The run, with its settings on top | The points on the lane |
| Line under the shot on the Shots row | Dashed | Solid, if the shot has a run and was baked |
| `F` and sources | Work at once | Do nothing until a baked shot is unbaked. To turn imported points upside down, select them and press `Shift+I` |
| A new track | Changes the strokes | Leaves the points alone |
| A moved point | Is kept on the **Hand edits** row | Is moved |

Publish and Export write both alike, so nothing has to be baked first.

### Try it on a video you have scripted

Your own script shows how much of the work the trackers take over on the kind of video you make.

1. Open the video. When Pawscript asks about the script beside it, choose **Reference**. The file is then only drawn as a line behind the strokes and is never written over.
2. In the Shots tab, press **Detect** and then **Flow track**.
3. Play each shot, and press `F` where the line is inverted.
4. Open the [Compare](review.md#compare) panel in the Review tab. **Agreement** is the share of turns that both scripts have within 150 ms, and the list under it goes to the places that differ.
5. Paint one of those shots and press `T`, to see what **Fusion track** changes there.

What still differs is what you would correct by hand.

### Work with points only

There are three ways to have points and nothing else:

- **Start from a script.** Open the video. If a script lies beside it, a dialog asks what to do with it, where **Edit** loads it. `Ctrl+Shift+O` imports a script from another folder.
- **Track first, then take the points.** Track the shot, correct its direction and depth, then press `Shift+B` to fix the points. **Unbake** in the Track menu goes back to the run and drops them.
- **Start empty.** Open the video and place points, which needs neither shots nor a track.

To bake a shot as soon as one of its points is moved, turn off **Hand edits stay live** in Settings under **Editing**.

A tracked shot also has points between its turns. If you want only tops and bottoms, right-click the lane in the Track tab and pick **Turns only** under [**Detail**](tracking-reference.md#detail), for one shot or for every shot.

Chapters and bookmarks from another editor stay in the file, but Pawscript does not show them. To mark what happens, use [actions](timeline.md#actions).

> **Note:** Autorange, modifiers and the Join at each cut also act on points of your own. If the script plays differently from its points, the thick line on the lane shows what plays.

### Where the usual commands are

| Command | Here |
|---|---|
| Point at a depth | Numpad `0` to `9` |
| Next, previous point | `W`, `Shift+W` |
| Next, previous frame | `Right`, `Left` with no point selected |
| Move a point | Drag, or the arrow keys with the point selected |
| Select a stretch | Drag on the lane |
| Select tops or bottoms | Mode `1`, then `Alt` and a click on one of them |
| Turn upside down | `Shift+I`, or `F` for a live shot |
| Equal strokes, repeat a pattern | `Q`, or `Ctrl+D` |
| Simplify | `Shift+S` |
| Copy, cut, paste | `Ctrl+C`, `Ctrl+X`, `Ctrl+V` |
| Record | `V` |
| Heatmap colors | `H` |
| Save | Done by itself. [Publish](publish.md) writes the `.funscript` |

To have the number row place points, set **Keymap** to **OFS** in Settings under **Keyboard**. The keys `1` to `4` then no longer change the select mode. In that keymap, `,` and `.` go to the previous and the next point, and `R` records.

Any key can be found by name with [the search](settings.md#find-a-command).

## Other axes

> **Reference**  
> Menu: **Edit > Add axis**, **Remove axis**  
> Menu: **Track > Runs, ranges and shots**  
> Menu: **Track > Direction, splits and anchors**  

The stroke is the main one of several axes. Surge, sway, twist, roll and pitch have lanes of their own, for machines that move in more than one direction. A script for a stroker needs only the stroke.

**Add axis**
: Adds a lane for the next axis that has none. To pick a certain axis, press the plus button on the lane toolbar.

The menu of the plus button lists the axes that have no lane yet:

| Axis | What it moves |
|---|---|
| **surge** | Up or down across the shaft, as the wearer sees it |
| **sway** | To the wearer's left or right |
| **twist** | A turn around the shaft |
| **roll** | A tilt to the left or right |
| **pitch** | A tilt up or down |
| **vib** | The strength of a vibration |
| **valve** | An air valve, on machines that have one |
| **suck** | The suction, on machines that have it |
| **lube** | A lube pump, on machines that have one |

The tracker can fill the first five. The other four are only edited by hand.

**Remove axis**
: Removes the active lane with its points. If the lane has points, a question comes first. The last lane cannot be removed.

**Secondary axes from the run (surge, sway, twist ...)**
: Works out the other axes from the track of the shots.

**Add the secondary axis lanes that have data**
: Adds a lane for each axis that the run has data for.

**Flip the secondary axis of this lane in this shot**
: Turns one of them around, for example when a twist runs the wrong way. The stroke itself is turned with `F`.

Right-click a lane and open **Lane** to lock, hide or remove it.

Hand edits stay live only on the stroke, so an edit on another axis bakes that piece.

## Undo

> **Reference**  
> Panel: **Undo history** (`Alt+H`)  
> Key: `Ctrl+Z`, `Ctrl+Y`  

`Ctrl+Z` undoes and `Ctrl+Y` redoes, and one drag or one command is one step. Tracking a shot again with the same tracker is one step as well. The first **Fusion track** over a Flow draft is none. To go back to the draft, press **Use here** on the Flow run in the **Tracking** panel.

The Undo history panel lists the last 500 steps or fewer, and a click goes back to one. Undo still works after the project was closed and opened again.

What an undo, a redo or a track changed is lit for a moment at the foot of the lane, where the line is different now. If nothing lights up, **Dither fills** is off in Settings under **Interface**.

> **Note:** While a track runs, `Ctrl+Z` does nothing, and a message says why. Press it again when the track has finished.

## Next

- [Transforms](transforms.md): every tool for many points.
- [Review](review.md): find problems before a player does.

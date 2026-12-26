# Keys

This page lists every key of Pawscript with the command it runs, and shows how to change one. Other programs call them hotkeys or shortcuts. In the app, `Shift+/` shows the same list, with the keys of the open tab on top, and `F1` explains what the pointer is on.

A script is made with a small number of them. For example, `Tab` opens the paint tool, `T` tracks the shot, and `F` turns it around if it runs backward. Start with the first table and look up the rest when you need it.

In the app, `Shift+/` shows this list with the keys of the open tab on top. If the window opens on another page, press **Shortcuts** at its top.

The tables show the Blender keymap, which is the default. Where the OFS keymap differs, its key is in brackets, and [Keymaps](#keymaps) compares the two. Commands without a key are on [Commands](commands.md).

## The keys to learn first

These are in the order of the work. **Detect** has no key, so press its button in the Shots panel.

| Keys | What it does |
|---|---|
| `Ctrl+O` | Open a video |
| `Ctrl+1` | Go to the Shots tab |
| `K` | Cut the shot at the playhead, in the Shots tab |
| `Ctrl+2` | Go to the Track tab, where `Tab` and `T` work |
| `Tab` | Paint the parts to track |
| `T` | **Fusion track** of the shot (`Ctrl+T` tracks one painted part) |
| `F` | Flip the direction, if the line goes up while the body goes in |
| `Alt+0`, `Alt+9` | Anchor: a stroke turns here, at its bottom or its top |
| `Alt+2`, `Alt+1` | Depth: this frame is fully in, fully out |
| `Shift+A` | Add an action, a modifier or a camera type |
| `Shift+B` | Bake the shot: fix its points. Publishing does not need it |
| `Ctrl+S` | Commit: name this state, to come back to it later |
| `Ctrl+Alt+S` | Publish the funscripts beside the video |
| `Ctrl+E` | Export a copy of them to another folder |

At any time:

| Keys | What it does |
|---|---|
| `Space` | Play or pause |
| `←`, `→` | One frame back or forward |
| `Ctrl+Z` | Undo, for every step including a track |
| `Ctrl+K` | Find any command by its name |
| `Esc` | Close the tool, let go of the selection, then clear the range |
| `Shift+Esc`, `Pause` | Stop the device. `Pause` also works with another window in front, except on Linux |

> **Tip:** Most of a check needs two keys. Click a shot and press `Ctrl+Space` to play it once. If the line goes up while the body goes in, press `F` and go on to the next shot.

The [quick start](quick-start.md) goes through these steps with a video.

## Everywhere

| Keys | Command | What |
|---|---|---|
| Ctrl+Tab | `tabs.next` | Next tab |
| Ctrl+Shift+Tab | `tabs.prev` | Previous tab |
| ← | `editor.nudgeLeft` | Move the selected handle one step left: a curve handle, a grip, an anchor or a modifier |
| Shift+← | `editor.nudgeLeftFine` | Move it left by a finer step |
| → | `editor.nudgeRight` | Move the selected handle one step right |
| Shift+→ | `editor.nudgeRightFine` | Move it right by a finer step |
| ↑ | `editor.nudgeUp` | Move the selected handle one step up |
| Shift+↑ | `editor.nudgeUpFine` | Move it up by a finer step |
| ↓ | `editor.nudgeDown` | Move the selected handle one step down |
| Shift+↓ | `editor.nudgeDownFine` | Move it down by a finer step |
| Esc | `editor.drop` | Let go of the handle. The arrows step frames again |
| Ctrl+K, Ctrl+Shift+P | `palette.open` | Command palette |
| F1 | `help.this` | Explain what the pointer is on |
| Shift+/ | `palette.help` | Keyboard shortcuts, the current tab's first |
| Ctrl+Alt+K | `palette.keys` | Edit keyboard shortcuts |
| Esc | `palette.close` | Close the palette, the help or the shortcut editor |
| ` (backtick) | `feedback.note` | Write a note at the playhead. It stays on this PC |
| Esc | `feedback.close` | Close the feedback note |
| Ctrl+, | `settings.open` | Settings |
| Ctrl+1 | `mode.scenes` | Shots tab |
| Ctrl+2 | `mode.track` | Track tab |
| Ctrl+3 | `mode.refine` | Refine tab |
| Ctrl+4 | `mode.review` | Review tab |
| Ctrl+B | `layout.toggleLeft` | Fold the left dock |
| Ctrl+Alt+B | `layout.toggleRight` | Fold the right dock |
| Ctrl+J | `layout.toggleBottom` | Fold the bottom tray |
| Ctrl+Alt+Space | `layout.maximize` | Maximize the area under the pointer, or restore it |

## Files

| Keys | Command | What |
|---|---|---|
| Ctrl+O | `file.open` | Open |
| Ctrl+Shift+O | `file.import` | Import funscript |
| Ctrl+S | `file.save` | Commit |
| Ctrl+Alt+S | `file.publish` | Publish the funscripts |
| Ctrl+Alt+P | `file.openInPawPlayer` | Open the script in PawPlayer |
| Ctrl+Shift+S | `file.saveAs` | Save project as |
| Ctrl+E | `file.export` | Export funscripts |
| Ctrl+W | `file.close` | Close |

## Playback and moving in time

| Keys | Command | What |
|---|---|---|
| Ctrl+G | `nav.goto` | Go to time or frame |
| Ctrl+← | `video.back5s` | Jump back 5 s |
| Ctrl+→ | `video.fwd5s` | Jump forward 5 s |
| PgUp | `video.back10f` | Back 10 frames |
| PgDn | `video.fwd10f` | Forward 10 frames |
| J | `video.shuttleBack` | Shuttle reverse (again: faster) |
| K | `video.shuttleStop` | Shuttle stop |
| Shift+Space | `video.playAround` | Play around the playhead |
| Ctrl+Space | `video.playRange` | Play range |
| Ctrl+M | `video.mute` | Mute / unmute |
| M | `video.sim` | Device view beside the picture |
| Ctrl+Shift+C | `video.copyFrame` | Copy frame to clipboard |
| Space | `player.toggle` | Play / pause |
| ← | `player.stepBack` | Previous frame |
| → | `player.stepFwd` | Next frame |
| Shift+← | `player.back` | Jump back 1 s |
| Shift+→ | `player.fwd` | Jump forward 1 s |
| Home | `player.start` | Go to start |
| End, Shift+G | `player.end` | Go to end |
| [ | `player.slower` | Slower |
| ] | `player.faster` | Faster |
| \ | `player.rate1` | Normal speed |
| Shift+L | `loop.playToggle` | Loop playback |

## Range and selection

| Keys | Command | What |
|---|---|---|
| B | `timeline.select.box` | Box select. `Shift` or middle drag removes |
| C | `timeline.select.circle` | Circle select. The wheel sizes the brush |
| Ctrl+Z | `edit.undo` | Undo |
| Ctrl+Y, Ctrl+Shift+Z | `edit.redo` | Redo |
| Ctrl+A | `edit.selectAll` | Select all points |
| Ctrl+Shift+A | `edit.selectInRange` | Select points in range |
| Esc | `edit.escape` | Clear selection, then range |
| I | `range.in` | Range in at playhead |
| O | `range.out` | Range out at playhead |

## Shots tab and cuts

`K`, `[`, `]`, `,` and `.` do this in the Shots tab only. `Shift+PgDn` and `Shift+PgUp` work in every tab. `Shift+[` and `Shift+]` work outside the Shots tab, with the Groups tool closed.

The keys that select shots work in the whole Shots tab, and so does `Alt+C`. In another tab, click the **Shots** row first.

| Keys | Command | What |
|---|---|---|
| Ctrl+A | `timeline.scene.selectAll` | Select all shots |
| Alt+A | `timeline.scene.selectNone` | Select no shot |
| A | `timeline.scene.selectToggle` | Select all / no shots (toggle) |
| Ctrl+I | `timeline.scene.invertSelection` | Invert the shot selection |
| Alt+C | `timeline.shot.cutaway` | Cutaway on or off |
| K | `timeline.key.cut` | Cut the shot at the playhead |
| [ | `timeline.key.prevCut` | Previous cut |
| ] | `timeline.key.nextCut` | Next cut |
| Shift+[ | `timeline.key.prevSeed` | Previous painted frame |
| Shift+] | `timeline.key.nextSeed` | Next painted frame |
| , | `timeline.key.nudgeEarlier` | Move the cut one frame earlier |
| . | `timeline.key.nudgeLater` | Move the cut one frame later |
| Alt+→ | `timeline.fade.cleanLater` | Selected fade: its end one frame later. Click the grip of the fade first |
| Alt+← | `timeline.fade.cleanEarlier` | Selected fade: its end one frame earlier |
| Shift+PgDn | `timeline.cut.next` | Next cut |
| Shift+PgUp | `timeline.cut.prev` | Previous cut |

## Actions, modifiers and loops

`M`, `Ctrl+C`, `Ctrl+V` and `Shift+D` act on modifiers and moments after a click on the **Actions** row. After a click on a lane, the same keys act on points. The two keys of a selected loop need a click on the loop first.

| Keys | Command | What |
|---|---|---|
| Esc | `timeline.drag.cancel` | Cancel drag |
| Shift+A | `timeline.add` | Add an action, modifier, moment or camera type |
| U | `timeline.add.spurt` | Add a spurt at the playhead |
| Ctrl+L | `loops.tile` | Lay the first pass of the loop over the other passes |
| Ctrl+Shift+L | `loops.retile` | Lay the loop again after a change |
| Alt+→ | `loops.pickNext` | Selected loop: move its marked picture one frame later, in every pass |
| Alt+← | `loops.pickPrev` | Selected loop: move its marked picture one frame earlier, in every pass |
| Alt+. | `loops.nextSame` | Next frame with the same picture |
| Alt+, | `loops.prevSame` | Previous frame with the same picture |
| Esc | `loops.clearMatch` | Turn off the lights on the places with the same picture |
| Shift+K | `timeline.actions.startHere` | New action at the playhead |
| Shift+Q | `timeline.mod.repeat` | Add the last modifier again |
| M | `timeline.marks.mute` | Mute / unmute the selected modifiers |
| Ctrl+C | `timeline.marks.copy` | Copy the selected modifiers and moments, with their settings |
| Ctrl+V | `timeline.marks.paste` | Paste them at the playhead |
| Shift+D | `timeline.marks.duplicateGrab` | Duplicate the selected modifiers and moments and move the copies |
| Ctrl+Alt+R | `timeline.autorange` | Autorange on / off |
| L | `loop.mark` | Mark the start, then the end of a loop |

## Hand edits

These keys act on the blocks of the [Hand edits row](editing.md#what-happens-to-an-edit-on-a-tracked-shot), after a click on one of them. The row shows only while the project has any.

| Keys | Command | What |
|---|---|---|
| Ctrl+A | `timeline.fx.selectAll` | Select all hand edits |
| Alt+A | `timeline.fx.selectNone` | Select no hand edit |
| A | `timeline.fx.selectToggle` | Select all / no hand edits (toggle) |
| Ctrl+I | `timeline.fx.invertSelection` | Invert the hand edit selection |
| G | `timeline.fx.grab` | Grab the selected hand edits (mouse, or type ms) |
| Ctrl+← | `timeline.fx.nudgeLeft` | Nudge the selected hand edits 1 frame earlier |
| Ctrl+→ | `timeline.fx.nudgeRight` | Nudge the selected hand edits 1 frame later |
| S | `timeline.fx.scale` | Scale the selected hand edits about their centers |
| Shift+D | `timeline.fx.duplicateGrab` | Duplicate the selected hand edits and move the copies |

## Tracking

Most of these need the Track tab (`Ctrl+2`). `F` also works in the Refine and the Review tab. `Shift+T`, `Shift+B`, `Alt+Shift+H` and the anchor keys work in every tab. The depth keys `Alt+1` and `Alt+2` need the Track tab.

`Esc` clears a selection or a range before it stops a track. To stop at once, pick **Track > Stop tracking**.

| Keys | Command | What |
|---|---|---|
| T | `track.gridFrame` | Fusion track: the range, else the selected shot |
| Ctrl+T | `track.run` | Track part: one painted part with SAM |
| Shift+T | `track.plan` | Track every action |
| Esc | `track.cancel` | Stop the tracker job |
| X | `tracking.axisDraw` | Draw the stroke axis |
| Tab | `tracking.groups` | Paint the tracked parts |
| Esc | `tracking.axisCancel` | Cancel drawing the stroke axis |
| Delete | `tracking.axisDelete` | Delete the stroke axis |
| Delete, Backspace | `tracking.knotDelete` | Delete the selected knot of the Where curve in the Tracker row |
| F | `track.flipAtPlayhead` | Flip the direction of the shot at the playhead |
| K | `track.splitRun` | Split the run at the playhead |
| Shift+N | `track.renormHere` | Give each side of the playhead its own depth range |
| Shift+Y | `tracking.skeleton` | Draw a skeleton through the painted parts |
| Esc | `track.simplifyCancel` | Drop the gold preview of **Simplify to this detail** |
| Alt+0 | `tracking.anchorIn` | Anchor: a stroke's bottom on this frame. Again: off |
| Alt+9, Alt+Shift+0 | `tracking.anchorOut` | Anchor: a stroke's top on this frame. Again: off |
| Alt+M | `tracking.anchorMid` | Anchor: the middle (50) on this frame. Again: off |
| Alt+1 | `tracking.shaftOut` | Depth: fully out on this frame. Again: off |
| Alt+2 | `tracking.shaftHilt` | Depth: fully in on this frame. Again: off |
| Shift+B | `tracking.bake` | Bake the shot: fix its points |
| Alt+Shift+H | `hydra.toggle` | Show what the tagger sees |
| Alt+Shift+S | `finder.toggle` | Show what Suggest sees |

## Painting parts

These keys work while the Groups tool is open, and there they come before the same keys elsewhere. Close the tool with `Tab` to have `K` and `F` act on the run again. [Painting parts](painting.md#keys) adds the mouse.

| Keys | Command | What |
|---|---|---|
| X, Delete, Backspace | `tracking.groupsDelete` | Delete the selected group |
| G | `tracking.groupsGrab` | Move the selected group. Click to keep it, `Esc` to put it back |
| S | `tracking.groupsScale` | Scale the selected group the same way |
| C | `tracking.groupsCopyFrom` | Copy the parts from a similar frame, so that a pose that returns is painted once |
| 1 | `tracking.groupsWho1` | Paint for the Bottom. Again: the next Bottom |
| 2 | `tracking.groupsWho2` | Paint for the Top. Again: the next Top |
| 3 | `tracking.groupsWho3` | Paint for a toy. Again: the next one |
| 4 | `tracking.groupsWho4` | Paint for a tentacle. Again: the next one |
| F | `tracking.groupsFlip` | Swap left and right on the group under the pointer, such as a hand or a foot |
| Shift+K | `tracking.groupsFindKnot` | Look for the knot on the penis under the pointer. `Ctrl+Z` takes it back |
| [ | `tracking.groupsSmaller` | Smaller brush |
| ] | `tracking.groupsBigger` | Bigger brush |
| W | `tracking.groupsCircle` | Circle to fill on or off: a circle you draw is filled |
| Shift+H | `tracking.groupsLabels` | Names on the picture: smart, all, none |
| E | `tracking.groupsGrow` | Grow on or off: dab a part, SAM finds its outline |
| K | `tracking.groupsKnot` | Brush for small parts, such as the knot, on or off |
| Alt+↑ | `tracking.groupsLooser` | Make the outline a little larger, as `Alt` and the wheel do |
| Alt+↓ | `tracking.groupsTighter` | Make the outline a little smaller |
| Shift+E | `tracking.groupsGrowFill` | Grow the group up to the visible edge of the part |
| V | `tracking.groupsIgnore` | Paint an ignore region over something that SAM takes for the part, such as the balls beside the shaft |
| Shift+Enter | `tracking.groupsDecline` | Decline all suggestions |
| Esc | `tracking.groupsClose` | Close an open picker, then the tool. The groups stay |
| Enter | `tracking.groupsConfirm` | Accept the suggestions and the names the tagger is sure of |
| A | `tracking.groupsAssign` | Name the group under the pointer by clicking a figure |
| Shift+A | `tracking.groupsAssignType` | Name the group under the pointer by typing, the quicker way |

## Points: place

`Num0` to `Num9` are on the numpad. On a keyboard without one, set the [OFS keymap](#keymaps), where the number row places points as well.

| Keys | Command | What |
|---|---|---|
| ↑ | `lanes.recTop` | While recording by taps: a point at 100 |
| ↓ | `lanes.recBottom` | While recording by taps: a point at 0 |
| V (OFS: R) | `lanes.record` | Record live with the mouse or the number keys |
| Alt+Shift+R | `lanes.recordTap` | Record by tapping extremes |
| Esc | `lanes.recordCancel` | Discard recording |
| Num0 (OFS: 0, Num0) | `lanes.point0` | Point 0 at playhead |
| Num1 (OFS: 1, Num1) | `lanes.point1` | Point 10 at playhead |
| Num2 (OFS: 2, Num2) | `lanes.point2` | Point 20 at playhead |
| Num3 (OFS: 3, Num3) | `lanes.point3` | Point 30 at playhead |
| Num4 (OFS: 4, Num4) | `lanes.point4` | Point 40 at playhead |
| Num5 (OFS: 5, Num5) | `lanes.point5` | Point 50 at playhead |
| Num6 (OFS: 6, Num6) | `lanes.point6` | Point 60 at playhead |
| Num7 (OFS: 7, Num7) | `lanes.point7` | Point 70 at playhead |
| Num8 (OFS: 8, Num8) | `lanes.point8` | Point 80 at playhead |
| Num9 (OFS: 9, Num9) | `lanes.point9` | Point 90 at playhead |
| — (OFS: Shift+0) | `lanes.point100` | Point 100 at playhead |
| — (OFS: Shift+1) | `lanes.pointHalf1` | Point 15 at playhead |
| — (OFS: Shift+2) | `lanes.pointHalf2` | Point 25 at playhead |
| — (OFS: Shift+3) | `lanes.pointHalf3` | Point 35 at playhead |
| — (OFS: Shift+4) | `lanes.pointHalf4` | Point 45 at playhead |
| — (OFS: Shift+5) | `lanes.pointHalf5` | Point 55 at playhead |
| — (OFS: Shift+6) | `lanes.pointHalf6` | Point 65 at playhead |
| — (OFS: Shift+7) | `lanes.pointHalf7` | Point 75 at playhead |
| — (OFS: Shift+8) | `lanes.pointHalf8` | Point 85 at playhead |
| — (OFS: Shift+9) | `lanes.pointHalf9` | Point 95 at playhead |
| Insert | `lanes.addPoint` | Add point on the line at playhead |
| Q | `lanes.repeatStroke` | Repeat the last stroke from the playhead |
| Delete, Backspace, X | `lanes.delete` | Delete what is selected |
| Shift+X | `lanes.removeStroke` | Remove the stroke under the pointer |
| Enter | `lanes.editPoint` | Edit point values |

## Points: select and move

The keys `1` to `4` belong to the Blender keymap. `Esc` puts a grab, a scale or a tilt back.

| Keys | Command | What |
|---|---|---|
| 1 (OFS: none) | `lanes.mode.point` | Select mode: Point |
| 2 (OFS: none) | `lanes.mode.segment` | Select mode: Segment |
| 3 (OFS: none) | `lanes.mode.stroke` | Select mode: Stroke |
| 4 (OFS: none) | `lanes.mode.cycle` | Select mode: Cycle |
| Shift+W (OFS: ,) | `lanes.prevPoint` | Previous point |
| W (OFS: .) | `lanes.nextPoint` | Next point |
| ←, Ctrl+← | `lanes.nudgeLeft` | Nudge the selected points 1 frame earlier |
| →, Ctrl+→ | `lanes.nudgeRight` | Nudge the selected points 1 frame later |
| ↑ | `lanes.nudgeUp` | Move the selected points up by 5 |
| ↓ | `lanes.nudgeDown` | Move the selected points down by 5 |
| Shift+↑ | `lanes.nudgeUpFine` | Move the selected points up by 1 |
| Shift+↓ | `lanes.nudgeDownFine` | Move the selected points down by 1 |
| Ctrl+I | `lanes.invertSelection` | Invert selection |
| Alt+A | `lanes.selectNone` | Select none |
| A | `lanes.selectToggle` | Select all / none (toggle) |
| G | `lanes.grab` | Grab (X / Y constrain, or type a value) |
| S | `lanes.scale` | Scale time and level about the pivot |
| R (OFS: none) | `lanes.rotate` | Rotate: tilt the levels about the pivot |
| . (OFS: none) | `lanes.pivotMenu` | Choose the pivot |
| E | `lanes.extrude` | Extrude a point from the active one |
| Shift+D | `lanes.duplicateGrab` | Duplicate and grab |
| Shift+P | `lanes.togglePush` | Push mode: a drag moves everything in its way |

## Points: copy and change

The `quick.` commands act on what **Apply to** is set to, see [Transforms](transforms.md).

| Keys | Command | What |
|---|---|---|
| Alt+I | `quick.invert` | Invert |
| Alt+S | `quick.simplify` | Simplify |
| Alt+E | `quick.extremes` | Keep the extremes only |
| Alt+L | `quick.limit` | Limit speed to 800 pos/s |
| Alt+= | `quick.scale-up` | Strokes 10 % larger |
| Alt+- | `quick.scale-down` | Strokes 10 % smaller |
| Alt+[ | `quick.shift-back` | Shift -1 frame |
| Alt+] | `quick.shift-fwd` | Shift +1 frame |
| Alt+R | `tool.repeat` | Repeat last transform |
| Alt+P | `selection.toPlayhead` | Move selection to playhead |
| Alt+K | `snippet.saveSelection` | Save selection as snippet |
| Alt+V | `snippet.pasteLatest` | Paste latest snippet at playhead |
| Ctrl+C | `lanes.copy` | Copy points |
| Ctrl+X | `lanes.cut` | Cut points |
| Ctrl+V | `lanes.paste` | Paste at playhead (replace) |
| Ctrl+Shift+V | `lanes.pasteMerge` | Paste at playhead (merge) |
| Ctrl+Alt+V | `lanes.pasteInsert` | Paste at playhead (insert, ripple) |
| Ctrl+D | `lanes.duplicate` | Duplicate selection |
| Shift+I | `lanes.invert` | Turn the selection upside down |
| Shift+S | `lanes.simplify` | Remove points the line does not need |
| Ctrl+↑ | `lanes.scaleUp` | Strokes 10 % larger |
| Ctrl+↓ | `lanes.scaleDown` | Strokes 10 % smaller |
| Ctrl+Shift+→ | `lanes.stretch` | 10 % slower |
| Ctrl+Shift+← | `lanes.compress` | 10 % faster |
| Ctrl+Enter | `lanes.acceptGhost` | Copy the ghost into the script, replacing |
| Ctrl+Shift+Enter | `lanes.acceptGhostMerge` | Copy the ghost into the script, merging |
| Shift+F10 | `lanes.contextMenu` | Lane context menu |

## Lanes and view

| Keys | Command | What |
|---|---|---|
| Alt+Shift+Z | `timeline.zoom.scene` | Zoom to the shot at the playhead |
| Shift+Z | `timeline.zoom.frames` | Zoom to frames (again: back) |
| Alt+D | `inspector.toggle.selection` | Toggle Points panel |
| Alt+T | `inspector.toggle.tools` | Toggle Transform panel |
| Alt+N | `inspector.toggle.snippets` | Toggle Snippets panel |
| Alt+H | `inspector.toggle.history` | Toggle Undo history panel |
| Alt+↓ | `lanes.nextLane` | Next lane |
| Alt+↑ | `lanes.prevLane` | Previous lane |
| Alt+1 | `lanes.focusLane1` | Make the first lane active. Not in the Track tab, where the key marks the depth |
| Alt+2 | `lanes.focusLane2` | Make the second lane active, and so on |
| Alt+3 | `lanes.focusLane3` | Make the third lane active |
| Alt+4 | `lanes.focusLane4` | Make the fourth lane active |
| Alt+5 | `lanes.focusLane5` | Make the fifth lane active |
| Alt+6 | `lanes.focusLane6` | Make the sixth lane active |
| Alt+7 | `lanes.focusLane7` | Make the seventh lane active |
| Alt+8 | `lanes.focusLane8` | Make the eighth lane active |
| Alt+9 | `lanes.focusLane9` | Make the ninth lane active. With the playhead in a shot, the key sets a top anchor instead |
| Z | `lanes.zoomSelection` | Zoom to selection |
| N | `lanes.toggleSnap` | Snap to frames |
| H | `lanes.toggleSpeedColors` | Speed colors |
| Alt+G | `lanes.toggleGhosts` | Show ghosts |
| Alt+Shift+↑ | `lanes.moveLaneUp` | Move lane up |
| Alt+Shift+↓ | `lanes.moveLaneDown` | Move lane down |
| = | `view.zoomIn` | Zoom in |
| - | `view.zoomOut` | Zoom out |
| Ctrl+0 | `view.fit` | Zoom to fit |
| Shift+R | `view.fitRange` | Zoom to range |
| Shift+F | `view.follow` | Follow playhead |

## Device

| Keys | Command | What |
|---|---|---|
| Ctrl+Alt+D | `playback.toggle` | Device playback on / off |
| Ctrl+Shift+Space | `playback.preview` | Preview range on device |
| Shift+Esc, Pause | `playback.panic` | Stop the device, pause the video and turn device playback off |

## Labeling images

> **Reference**  
> Menu: **File > Labeling > Label images for the suggestions…**  

These keys work in the labeling workspace, where **Suggest** is taught with pictures.

| Keys | Command | What |
|---|---|---|
| Ctrl+Shift+L | `labeling.leave` | Leave image labeling |
| → | `labeling.next` | Next picture |
| ← | `labeling.prev` | Previous picture |
| Enter | `labeling.done` | Confirm the names on this picture |
| U | `labeling.doneNext` | Done with this one, go to the next picture without labels |
| L | `labeling.skip` | Skip this picture for later |
| N | `labeling.none` | Nothing to label here. The picture is not offered again |
| Y | `labeling.complete` | Mark that everything worth labeling is painted, or take that back |
| Shift+O | `labeling.shuffle` | Go through the pictures shuffled, or in the order of the folder |
| Shift+D | `labeling.duos` | Skip solo on or off: pictures with two or more bodies come first |
| C | `labeling.cards` | Show or hide the character cards |
| Esc | `labeling.maskClose` | Close the panel that shows how a mask came about |
| Shift+V | `labeling.layers` | Show or hide the strip of layers |
| Shift+Y | `labeling.skeleton` | Show or hide the skeleton |
| Shift+S | `labeling.suggest` | Suggest groups on this picture |
| R | `labeling.sameParts` | Take the names of the last picture as the list to paint |

## How keys work

**One key can have several commands.** Only the one that applies right now runs. The open tool comes first, then what is selected, then the tab.

| Where | What `K` does |
|---|---|
| Groups tool open | Turns the brush for small parts on or off |
| Track tab, on a run | Splits the run |
| Shots tab | Cuts the shot |
| Elsewhere | Stops the shuttle |

**Space and the arrows belong to the video.** They play and step frames, even if a button or a list was clicked last. Only a selection takes the arrows away: selected points, or the handle that was clicked last. `Esc` lets go of it, and the arrows step frames again.

**A text field keeps its keys.** From a text field, `Esc`, the function keys and most combinations with `Ctrl` or `Alt` still reach the program.

**`Enter` and `Esc` leave a number field.** The next key is a command again. In a dialog, the field keeps the keyboard.

**A held key repeats steps only.** The arrows, undo and zoom go on while the key is down. A command that switches something runs once for each press.

**Letters and signs follow the keyboard layout.** `Ctrl+Z` is the key that types z, and `-` is the key that types a minus. The number row goes by place instead, so `1` is the first key of the row on a French keyboard too. A key that types another letter, such as ö, counts as the sign in its place on a US keyboard. On a Greek, Hebrew or Russian keyboard, a letter key counts as the Latin letter of that key.

**A key that types a character with AltGr does only that.** On a Polish keyboard, AltGr+S types ś. Windows reads `Ctrl+Alt+S` as the same press, so it does not publish there. Pick **File > Publish**, or [give the command another key](#change-a-key).

**The stop keys work everywhere in Pawscript.** `Shift+Esc` and `Pause` stop the device from a text field, a menu and an open dialog too. With another program in front, only `Pause` does, and on Linux neither. [What stops it](playback.md#what-stops-it) says when a stop is slow.

These settings change the rules. They are under **Keyboard** in [Settings](settings-reference.md#keyboard):

| Setting | When to change it |
|---|---|
| **Arrows nudge the selection** | Turn it off if the arrows should step frames while a handle is selected |
| **Space in menus** | Set it to **Pick** if `Space` should choose the highlighted entry of an open menu |
| **Keyboard navigation of the interface** | Turn it on to work without a mouse. `Tab` then moves between controls, so open painting from the **Track** menu |

## Keymaps

> **Reference**  
> Menu: **File > Settings**, **Keyboard**, **Keymap**  

The keymap is the set of default keys. **Blender** follows Blender, where the number row picks what a click selects. **OFS** suits hands that know OpenFunscripter, where the number row places points. The two differ mainly in the keys for points.

| | Blender (default) | OFS |
|---|---|---|
| Number row | Selection mode, `1` to `4` | Points at 0 to 90 |
| Numpad | Points at 0 to 90 | Points at 0 to 90 |
| `Shift` and the number row | | 100, 15, 25 up to 95 |
| Record | `V` | `R` |
| Previous, next point | `Shift+W`, `W` | `,`, `.` |
| Rotate, pivot menu | `R`, `.` | no key |

Keys you have changed stay when you switch keymaps. The setting is also at the top of the shortcut editor.

## Change a key

> **Reference**  
> Menu: **Help > Edit keyboard shortcuts**  
> Key: `Ctrl+Alt+K`  

The quickest way starts at the command itself. Right-click a menu entry or a button, pick **Assign shortcut…** or **Change shortcut**, and press the new keys. The shortcut editor has all commands in one list:

![The shortcut editor while a new key is recorded for the command that splits a run](img/keys-editor.png)

1. Press `Ctrl+Alt+K`. The **Edit keyboard shortcuts** window opens.
2. Type the command's name in the search field.
3. Click the key to change it. To give the command one more key, press the plus button.
4. Press the new keys. Up to three in a row make one shortcut, such as `G G`.
5. Press `Enter`. The third key of a sequence saves by itself, and so does a click anywhere else.

While keys are being recorded, a line under the row names every other command that has them. `Esc` cancels. `Backspace` clears what you typed; with nothing typed, it removes the key.

**Search shortcuts**
: Type a part of a command's name, or a key, to shorten the list.

**A key in the list**
: Click it, press the new keys, then `Enter`. They take its place.

**The plus button**
: Gives the command one more key, and the ones it has stay. On a command without a key it reads **Add**.

**keys only**
: The command is in no menu and not in the palette. Its key still works, and it can be changed like any other.

**record Enter / Esc / Backspace**
: Takes these three as the shortcut itself. Press the button, press the key, then **Save**.

**Find by key**
: Lists the commands on a key. Press the button, then the key. Use it to see whether a key is free.

**All**
: Lists every command, also those without a key.

**Changed**
: Lists only the commands with your own keys.

**Conflicts**
: Lists only the commands whose keys collide. It is empty until you change a key. See [below](#when-two-keys-collide).

**The cross on a key**
: Removes that key.

**The arrow at the end of a row**
: Puts that command's default keys back. It shows only on a command with your own keys.

**Reset all**
: Puts every default key back, after a confirmation.

Your keys are part of the settings. **Export settings…** in the command palette takes them to another PC.

## When two keys collide

Many default keys are shared on purpose, and only the command that applies runs. The editor does not mark these. A key that you gave to a second command has a warning color, and the line under it names the other command.

1. Press `Ctrl+Alt+K`.
2. Press **Conflicts**.
3. Give one of the two commands another key, or remove the key with the cross.

The list on `Shift+/` marks a shared key with a sign. Point at the sign to read which command the key runs right now.

If one command has `G` and another has `G G`, the single `G` waits one second for a second key before it runs. Avoid a sequence that starts with a key you use all the time.

> **See also:** [Commands](commands.md), [Settings and layout](settings.md), [Troubleshooting](troubleshooting.md#the-keyboard-does-something-else)

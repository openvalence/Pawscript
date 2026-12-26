# The timeline

The timeline holds the structure of the video: where the shots are, what happens in them and what repeats. The trackers, Autorange and the export all read it, so a missing cut or a wrong action shows up again in the script.

For example, a 90 second clip has a cut at 0:12 and another at 1:05. A **Fellatio** runs from 0:12 to 0:40 and an **Anal penetration** from 0:40 to the end. The strokes follow the video through both actions. The first shot shows no act yet, so it is marked as an [intro](#endings) and holds still.

![The sample project: three shots, with the actions and their modifiers on the row above them](img/timeline.png)

*The sample project. The shots are cut where the camera changes, and the actions above them do not have to end at a cut.*

The work goes from the structure to the detail:

1. [Find the cuts](#shots-and-cuts) and correct them.
2. [Mark what happens](#actions) in the shots.
3. Track, then come back to add [modifiers and moments](#modifiers-and-moments).

## Rows

Every row but the overview shows the same stretch of the video, so a mark on one row lines up with the marks above and below it. A run, named in some of the rows, is one result of a tracker. From top to bottom:

| Row | What it shows | Shown in |
|---|---|---|
| **Overview** | The speed of the script over the whole video | every tab but Shots |
| **Time** | The ruler, the range, the loops and the cuts | every tab |
| **Actions** | Actions, secondary actions, modifiers and moments | every tab |
| **Shots** | Shots with their camera type, cuts, cutaways, loops and fades | every tab |
| **Frames** | The first and the last picture of each shot | the Shots tab |
| **Hand edits** | Changes made by hand on top of a run | every tab but Shots, while there are any |
| **Tracker** | The signal and the confidence of the runs | Refine and Review, hidden at first |
| **Audio** | The waveform, if the video has sound | Review. In Track and Refine it is hidden at first |
| script lanes | The strokes, one lane for each axis | every tab but Shots |

The name of a row is at its left. Point at it for a tooltip that says what the row shows. Right-click it for its [options](#the-menu-of-a-row).

**The arrow that hides a row**
: Shows while the pointer is on the name. **Actions** and **Shots** leave a thin strip with **Show** in their place. The other rows come back through the [Rows panel](interface.md#rows).

**The line under a row**
: Drag it to change the height of the row. A double-click brings the default height back. The Actions row has no such line, because its height follows what lies on it.

**The arrow beside Actions**
: Unfolds the Actions row, so that actions, secondary actions, modifiers and moments each get a lane. This helps where many marks lie over each other.

### The menu of a row

Right-click the name of a row for its options.

| Entry | What it does |
|---|---|
| the kinds, such as **Modifiers** | Shows or hides one kind of mark, in every tab |
| **One lane per kind** | Unfolds the Actions row, as its arrow does |
| **Hide** or **Show** with the name of the row | Hides or shows the row in this tab. **Actions** and **Shots** are hidden and shown in every tab at once |
| **Reset height** | Gives the row its default height |
| **Rows** | Shows or hides each row, and opens the **Rows panel…** |
| **Reset rows to this tab's default** | Brings back the rows of this tab |

### The overview

The overview shows the speed of the whole video at once. Higher bars are faster, and the thin line across them is the speed limit. It also shows the cuts, the loops and the range.

Ticks at the bottom are [problems](review.md#problems) in the script. Hover one for its kind, and right-click it for what to do about it.

The frame on the overview is the part that the rows below show.

| To do this | Do this |
|---|---|
| Move the view | Drag the frame |
| Zoom | Drag an edge of the frame, or turn the wheel |
| Show another part | Drag beside the frame |
| Go to a time | Click |
| Show the whole video | Double-click |

**The frame of the overview**
: The part of the video that the rows below show. Drag its inside to move the view. Drag its left or right edge to zoom.

### The time ruler

The upper part of the ruler moves the playhead, and the lower part sets the [range](#the-range).

| To do this | Do this |
|---|---|
| Go to a time | Click |
| Scrub | Drag the upper part. Hold `Shift` after the press to stop on frames |
| Set the range | Drag the lower part, or `Shift` and drag anywhere |
| Change the range | Drag its edge, or drag inside it to move it |
| Show the whole video | Double-click |
| Show single frames | `Shift+Z`. Each frame is then a numbered cell. The same key goes back |

The ruler also shows these marks:

| Mark | What it is |
|---|---|
| A small bar at the bottom | A cut |
| A colored stretch with ticks | A [loop](#loops). Each tick is the same picture in another pass |
| A hollow diamond | A picture that is shown more than once. Click it to light up every place where it plays, and press `Esc` to turn the lights off |
| A ramp | A [fade or a dissolve](#fades-and-dissolves) |
| A small triangle at the top | The best frame to paint, while the [Groups tool](painting.md) is open on a shot with no paint. Its picture plays more than once, so paint on it serves the repeats too. Click it to go there |

Drag a tick of a loop to pick another frame of its cycle. The ticks of all passes move with it. This is the loop's preferred frame, the one that is offered for painting.

Right-click a diamond or a loop on the ruler:

| Entry | What it does |
|---|---|
| **Go to this frame** | Moves the playhead to the frame that was right-clicked |
| **Next same frame** (`Alt+.`), **Previous same frame** (`Alt+,`) | Goes to the next or the previous place with the same picture |
| **Show where it plays** | Lights up every place with the same picture |
| **Copy groups to** the number of repeats, **Use groups from** a time | Copies the painted parts to the other places where this picture plays, or takes them from one of those. Shown when there is something to copy |

Right-click the ruler itself, or the name **Time**, for what the ruler shows:

**Timecode**, **Frames**
: How the ruler counts. Use **Frames** when a note or another program names a frame number.

**Repeated frames**
: Shows the diamonds and the loops, which mark pictures that play more than once. Turn it off if the ruler is too full.

**Fades and dissolves**
: Shows the ramps where the picture fades or blends into the next shot. If it is off, the fades are hidden on the Shots row too.

**Cut guide lines**
: Runs a line down through every row at each cut. A stroke that crosses a cut is then easy to see on the lane.

**Frame cursor**
: Where the gray cursor shows: **Off**, **Ruler only** or **Every row**. It marks the frame that is on the screen, while the playhead moves smoothly between frames.

### The playhead

The playhead is the line that runs down through all rows. It stands at the time of the picture on screen, and many keys work on the shot, the frame or the run where it stands. `K`, for example, cuts at the playhead.

- To move it, click the ruler, or drag along its upper part.
- `←` and `→` go to the previous and the next frame, and `Space` plays from here.
- A time that is typed into the field under the video moves it there exactly.

If the playhead moves when the pointer does, **Scrub on hover** is on. If the rows do not scroll along during playback, turn on **Follow playhead**. [Moving around](#moving-around) explains both.

## Shots and cuts

> **Reference**  
> Tab: **Shots**  
> Panel: **Shots**  
> Key: `Ctrl+1`  

A shot is the stretch between two cuts, and the **Shots** row numbers them from 1. A new video is one shot until it is cut.

Correct the cuts before any tracking, because the tracker starts over at every one of them. If a cut is missing, the tracker goes on into the next shot and follows the wrong thing there.

1. Press **Detect** in the Shots panel. For live footage, turn on **Live action** first, and Detect looks for hard cuts only.
2. Play the video and compare the cuts with the picture. The **Frames** row shows the first and the last picture of each shot, and a wrong cut stands out there.
3. [Correct](#correct-a-cut) what is wrong.

**Live action** also has a **Camera** choice for the whole video, which sets the [camera type](#camera-types) of every shot at once. See [Set the camera](live-action.md#set-the-camera).

> **Tip:** Point along the **Frames** row without pressing. The playhead and the video follow the pointer, so a doubtful cut is checked in a second.

### Detect

**Detect** goes through the video once and finds the cuts, the fades and the dissolves. It also reads what the camera does in each shot. Press it first in a new video, because every tracker starts over at a cut.

[![Detect runs, and the cuts appear on the Shots row while it goes through the video](img/loop-detect.webp)](img/loop-detect.mp4)

The button fills while it works, and the cuts appear on the Shots row as they are found. It then looks for [loops](#loops) in the background. It needs no graphics card. An hour of video takes [about 10 minutes](speed.md#how-long-it-takes).

Check the cuts afterwards, because a flash or a smear can look like one. [Shot options](#shot-options) has the values to change if many cuts are missing or false.

### Correct a cut

A cut is the line between two shots, and it belongs on the first frame of the new picture. Drag its grip to move it. The **Frames** row shows the picture on each side during the drag.

| To do this | Do this |
|---|---|
| Cut at the playhead | `K` in the Shots tab |
| Remove a cut | Double-click its grip, or select it and press `Delete` |
| Move a cut by one frame | Select it, then `,` or `.` in the Shots tab. With none selected, the keys move the cut whose grip is under the pointer, or the one at the playhead |
| Move a cut freely | Drag its grip, the small head on the line. It appears under the pointer |
| Go from cut to cut | `[` and `]` in the Shots tab, `Shift+PageUp` and `Shift+PageDown` in every tab |
| Go from painted frame to painted frame | `Shift+[` and `Shift+]` in the other three tabs, while the Groups tool is closed |

[![A cut is dragged by its grip, and the pictures on the Frames row change until the cut sits on the right frame](img/loop-cut.webp)](img/loop-cut.mp4)

A shot cannot be dragged shorter than 250 ms. If `K` cannot cut at the playhead, a message says why.

Removing a cut joins the two shots into one, which keeps the settings of the first.

A right-click on a cut opens these entries:

**Go to the cut**
: Puts the playhead on the first frame of the new shot.

**Move a frame earlier**, **Move a frame later**
: Moves the cut by one frame. If the first picture of the shot still shows the old view, move the cut later.

**Dissolve**
: Marks that one shot blends into the next. See [Fades and dissolves](#fades-and-dissolves).

**Merge across**
: Removes the cut, so the two shots become one. Detect does not bring it back.

A pan, a zoom or an orbit is not a cut. If Detect made a cut there, merge the two shots. Look for missing cuts first, because an extra one costs no more than another start of the tracker.

### Detect again

A second **Detect** corrects its own cuts and leaves yours:

- A cut that was added or moved by hand stays where it is.
- A cut that you removed does not come back.
- A cut that Detect made and no longer finds goes away. If you had set something on the shot after it, such as a cutaway, the cut stays.

### What Describe adds

**Describe all** in the Shots panel runs the tagger, a model that names what it sees in each shot. The names become [actions](#actions), and the shots without an act at the start and the end become [endings](#endings). Modifiers and secondary actions are left to you.

Shots in a row with the same act get one action, which also runs through a cutaway between them.

Everything Describe adds is a guess until you change it. After any change, such as a drag of its edge, the action counts as yours. When Describe runs again:

- It replaces only the guesses that nobody touched.
- It never writes over an action of yours.
- It does not bring back an action that you deleted.

**Describe again** in the right-click menu of a shot does this for that shot only.

### Shot options

> **Reference**  
> Tab: **Shots**  
> Panel: **Shots > Shot options**  

These values change how **Detect**, the loop search and **Describe** read the video. The defaults fit most videos. If a whole video comes out with too many or too few cuts, change one value and run **Detect** again. The values are back at their defaults after a restart.

With **Live action** on, only **Detect cuts**, **Min shot length** and **Blank / fade / still segments** are used for the cuts. The other values under **Shot detection** have no effect then.

**Detect cuts**
: On by default. If it is off, Detect finds no cuts, and only your own stay.

**Cut ratio vs recent motion**
: How many times larger than the recent changes a jump of the picture must be to count as a cut. The default is 3, and the range is 1 to 50. Lower it if cuts are missing, and raise it if fast strokes are taken for cuts.

**Min frame difference (0-255)**
: The smallest change of the picture that can be a cut. The default is 15. Lower it if a cut between two dark or similar shots is missed.

**Adaptive window (frames)**
: How many frames back count as recent motion. The default is 8, and the range is 1 to 120.

**Min shot length (ms)**
: Two hard cuts closer together than this are not both kept. The default is 500 ms. Lower it for a fast montage. With **Live action** on it is never under 2000 ms.

**Blank / fade / still segments**
: On by default. Black or white stretches and still pictures become shots of their own, and fades are marked.

**Cut at dissolves**
: On by default. Detect also cuts where one shot blends into the next.

**Cuts inside fast loops (compare with the last cycle)**
: On by default. In a fast loop every picture differs a lot from the last one, which hides a cut. This test compares each picture with the last 1.5 seconds. A picture that was not there before is then a cut.

**Min loop confidence**
: How sure the search must be before it calls a stretch a [loop](#loops), from 0 to 1. The default is 0.5. Lower it if loops are missed. **Fusion track** uses it too.

**Frames sampled**
: How many pictures of each shot the tagger looks at, spread evenly over the shot. The default is 5, and the range is 1 to 32. More take longer and can find an act that shows only for a moment.

**Tag confidence (0 = more tags, 1 = fewer)**
: How sure the tagger must be before it keeps a tag. The default is 0.5. Raise it if **Describe** names things that are not there.

**Box: heatmap level (x max)**
: How tight the box around a found tag is. The default is 0.5, and the range is 0.1 to 0.95. Higher makes the box smaller.

**Model patches (CAM detail vs. speed)**
: How finely the tagger divides the picture. The default is 1024, and the range is 256 to 2048. More makes the boxes finer and takes longer.

**Compute boxes**
: On by default. The tagger also marks where in the picture it saw a tag, which **Show** draws on the video. Without the boxes, **Describe** is faster.

### The line under a shot

The line at the foot of a shot says where its strokes come from. [Live and baked](tracking.md#live-and-baked) explains the two most common states.

![Five shots side by side, each with another line at its foot: none, dashed, solid, green and dotted gray](img/shot-lines.png)

| | Line | State |
|---|---|---|
| 1 | none | Not tracked |
| 2 | dashed | Live: it plays its run and changes with it |
| 3 | solid | Baked: its points are fixed |
| 4 | green | Filled from a repeat, or bridged from the shots around it |
| 5 | dotted gray | Made by Pawscript, for example a hold |

### Other signs on a shot

The signs on a shot say what the tracker found, what is missing and what repeats. The **?** button at the right end of the Shots row opens a list of them.

**A `?` beside the number**
: The painted parts were found again after the cut and need a look. Open the [Groups tool](painting.md) on the shot, then press `Enter` to accept them, or correct them.

**A `?` on a line along the top**
: Hover it, because it stands for one of two things.
: A part is missing there. The tracker lost it, and the line shows for how long. Click the `?`, paint the part and press `T`. Only that stretch is tracked. See [Shots that miss a part](tracking.md#shots-that-miss-a-part).
: The shot may be [upside down](fix-tracking.md#the-whole-shot-is-upside-down). Click the `?` to go there in the Track tab, and play it. Press `F` if the line runs backward.

**Hatching**
: The tracker was unsure in this stretch, and its tooltip says how sure it was. Play it. If the strokes are right, right-click it and pick **Checked: hide this**. If they are wrong, paint the parts and press `T`.

**A triangle at the foot**
: A painted frame, or the frame a run started from. Hover it for the parts that are painted there, and click it to go to that exact frame. Its right-click menu goes to the previous or the next one and opens the Groups tool there.

**A chain**
: The same footage plays in another shot, at the same size or at another zoom. Hover it for the numbers of those shots. Click it to light them up and go to the next one. Painted parts can be [copied](painting.md#reuse-painted-frames) between them.

**A dotted outline inside the shot**
: The shot is marked as an [X-ray view](#what-a-shot-is).

**A black shot**
: Only black or white is visible there. It is not tracked, and the strokes hold still.

## What a shot is

Each shot has settings of its own: what its camera does, if it shows the act at all, and what it plays. Right-click a shot for them, or select it and use the [Inspector](interface.md#inspector).

On the row, a shot shows its number, its [camera type](#camera-types) and [the line at its foot](#the-line-under-a-shot), which says where its strokes come from. A click selects the shot, goes to it and sets the range to it, so `T` then tracks this shot alone.

| Entry | What it does |
|---|---|
| **What it plays** | Picks the run or the signal of this shot. See [What the script plays](tracking.md#what-the-script-plays) |
| **Camera** | Sets the [camera type](#camera-types) of the whole shot |
| **Cutaway** | **Bridged**, **Tracked** or **Not a cutaway**. See [Cutaways](#cutaways) |
| **Ending** | **Intro**, **Outro**, **After** or **None**. See [Endings](#endings) |
| **X-ray view** | The shot is a cross-section. The visible length of the shaft is read as the part inside |
| **Angle** | The side the shot is seen from: **Side**, **Rear**, **Front**, **Top** or **None**. The other axes, such as roll, are read by it |
| **Zoom to shot** | Fits the shot into the view |
| **Cut here** | Cuts at the place of the click |
| **Fade in**, **Fade out**, **Dissolve**, **Remove fade**, **Remove dissolve** | Marks where the picture fades. See [Fades and dissolves](#fades-and-dissolves) |
| **Describe**, **Describe again** | Runs the tagger on this shot |
| **Modifier** | Adds a [modifier](modifiers.md) over the whole shot, for example a Wriggle |
| **Bake**, **Unbake** | **Bake** makes the points of the shot fixed, so that no later track changes them. **Unbake** lets the shot play its run again. See [Live and baked](tracking.md#live-and-baked) |
| **Merge with the next shot** | Removes the cut after the shot, so that the two are one shot |
| **Delete** | Removes the cut before the shot. It joins the shot before it, and no video is removed |

With several shots selected, the menu has **Zoom to selection**, **Modifier**, **Merge** for all of them, **Cutaway**, **Tracked**, **Bake** and **Unbake**.

### Camera types

> **Reference**  
> Menu: right-click a shot, **Camera**  
> Panel: **Inspector**, with a shot selected  
> Key: `Shift+A`, **Camera**  

The camera type says what the camera does in the shot. A shot has one type for its whole length.

| Type | Meaning | What Fusion track does |
|---|---|---|
| **Static** | The camera holds still | Has no camera motion to take out |
| **Moving** | The camera pans, zooms or shakes | Takes the motion out |
| **Turntable** | The camera circles the action | Keeps the motion in |
| **POV top** | Seen through the eyes of the Top | Keeps the motion in |
| **POV bottom** | Seen through the eyes of the Bottom | Keeps the motion in |
| **Rides the stroke** | The camera moves with the stroke | Keeps the motion in |

The type is written on the shot, and a muted name is a guess from the video. Pick the set type a second time to go back to the guess.

The type changes little in what is tracked, and least with two or more painted parts, so most shots can keep the guess. What is painted counts for more:

| The camera | Paint |
|---|---|
| Pans, zooms or shakes | Both parts that make the stroke, also the one that stands still. See [When the camera moves](fix-tracking.md#when-the-camera-moves) |
| Circles the action | Both parts, and both again on a second frame that shows another side. See [When the camera circles the bodies](fix-tracking.md#when-the-camera-circles-the-bodies) |

### Cutaways

> **Reference**  
> Menu: right-click a shot, **Cutaway**  
> Key: `Alt+C`  

A cutaway is a shot of something else, such as a face or the room, while the act goes on. Without the setting, the line follows whatever moves there.

![Wrong: the shot in the middle is not marked, and the line follows a turning cube](img/cutaway-wrong.webp) ![Right: the shot is a cutaway with an action over it, and the strokes go on](img/cutaway-right.webp)

*Two tracks of a test clip. The sleeve moves over the rod once a second, and a cube is on screen for 2.5 seconds. The shaded stretch is the cutaway.*

It can be set before or after the shots are tracked:

1. Check that the shot has a cut at both ends. If one is missing, press `K` there in the Shots tab.
2. Click the shot and press `Alt+C`.
3. Look at the Actions row. The action must run on over the cutaway.
4. Paint the parts in the shots around it and press `T`. The message **Not tracked** names the cutaways that were left out.
5. Play over both cuts.

A run that already lies under the cutaway, such as a **Flow track** over the whole video, is silent there. **Not a cutaway** plays it again.

If an action is marked over a cutaway, the strokes go on through it:

**Bridged**
: The cutaway is not tracked and carries on the rhythm of the shots around it. This suits most cutaways.

**Tracked**
: The turn times come from the cutaway's own motion, and the depth from the shots around it. Use it if the body in the cutaway still shows the rhythm.

**Not a cutaway**
: The shot is tracked like any other.

If no action is marked over it, the strokes stop during the cutaway.

![An action lies over the cutaway, and the strokes go on through it](img/cutaway-action.png) ![No action lies over the cutaway, and one slow move leads to the next shot](img/cutaway-none.png)

A cutaway too short for its word shows a sign: a wave if the strokes go on through it, a flat line if they stop.

**Bridged** copies the pace and the depth of the strokes on both sides. If those are wrong, the cutaway is wrong as well. Correct the shots beside it, and the cutaway follows at once.

![Wrong: the shot after the cutaway has extra strokes, and the cutaway took over their fast pace](img/cutaway-copies.webp)

*The same clip with the source **Fused** in the last shot. **Flow timing** as its [source](fix-tracking.md#strokes-are-missing-or-doubled) gave the right picture above.*

### Endings

An ending is a shot before or after the action that plays something calm in place of tracked strokes.

| Ending | Meaning | What plays |
|---|---|---|
| **Intro** | Before the first action | Holds still at the top |
| **Outro** | After the action, nobody in frame | Eases to the top and holds |
| **After** | After the action, the bodies still in frame | Slow strokes that fade out |
| **None** | No ending | The shot is tracked |

An ending that you pick is not tracked. Pawscript also guesses endings, from the shots before the first action and after the last one. A guessed intro or outro is left out when several shots are tracked together, and `T` on that shot alone tracks it. A guessed **After** is tracked like any other shot.

A guess changes nothing about a shot that has an action, an **Orgasm**, a **Finish** or painted parts. To correct a guess, click its word on the shot and pick another one.

**Back to the guess**
: Undoes your pick. Pawscript then decides again from the actions around the shot.

### Fades and dissolves

In a fade, the picture comes from black or goes to black. In a dissolve, one shot turns into the next. Detect finds both, and marks a fade with a ramp and a dissolve with a cross on the Shots row.

If Detect missed one, add it by hand:

- Right-click the shot and pick **Fade in** or **Fade out**, which adds a fade of 0.3 s.
- Right-click the shot after the cut, or the cut, and pick **Dissolve**. The dissolve lies over the cut and is 1 s long, and it is only offered while nothing fades at that cut.

| To do this | Do this |
|---|---|
| Change its length | Drag its grip |
| Move the grip by one frame | Click it, then `Alt+Left` or `Alt+Right` |
| Type its length | Right-click it, **Set the length…**. `f9` is nine frames, `0.3s` is a time |
| Remove it | Right-click it, **Remove the fade** or **Remove the dissolve**. Dragging the grip onto its other end does the same. Detect does not bring it back |

A click on a shot that fades or dissolves in goes to its first clean frame, where nothing of the fade is left. Paint there or later.

## Actions

> **Reference**  
> Row: **Actions**  
> Menu: **Edit > Timeline > Add**  
> Key: `Shift+K`, `Shift+A`  

An action says what happens, such as **Anal penetration**, **Fellatio** or **Rimming**. It tells the tracker which parts belong to the act and Autorange how deep the strokes go. It sits on the **Actions** row and does not have to start or end at a cut. [Actions and tags](actions-list.md) lists every one.

To add one:

1. Go to the frame where it starts.
2. Press `Shift+K` to open the card for a new action.
3. Type the name, such as `rim`, and press `Enter`, or pick who, where and what in the card.

[![An action is added with Shift+A over a shot, then its edge is dragged to the frame where the act ends](img/loop-actions.webp)](img/loop-actions.mp4)

An action runs until the next one starts, or until its own end. **End here** in its right-click menu ends it earlier. To pick another act for it, double-click it.

With the pointer on a shot, `Shift+A` adds an action over that whole shot, as the film shows.

**An empty part of the row**
: A place with no mark on it. Drag over it to mark a stretch, and the Add menu opens for exactly that stretch. Right-click it to add something at that place. If the actions leave no empty part, unfold the row with the arrow beside its name.

**A gap between two actions**
: Gray hatching from the end of one action to the start of the next. It stands for a change of position, and the script makes one slow move through it. To close the gap, drag the end of the first action to the next one.

**The fill of an action**
: How much the script moves there. The higher it stands, the busier that stretch is. An action without a fill has no motion yet.

Some actions play no tracked strokes:

- **Presenting**, **Spreading** and **Sniffing** hold still.
- **Idle** also holds, for a stretch of talking or posing.
- **Look down** and **Line up** make one slow move, as a gap does.

**Teasing** is the tip at the hole without going in. It is tracked, and Autorange keeps it shallow.

### An action with a question mark

Where the tagger is unsure what happens, it marks the stretch with a `?`. On animation it also marks a shot between two actions where it sees no act. With **Live action** on it leaves that gap empty, and no strokes play there. If you switch **Live action** later, describe again.

The tracked strokes play under a `?` as anywhere else. Click it to give the act its name, or pick **Presenting** or **Idle** if nothing should move there.

### A button on an action

A small button on an action, such as **Track the hand**, means that no run follows that part. Click it to paint the part, or press its × to hide it.

### Secondary actions

A secondary action is a second act at the same time, such as a handjob during penetration. Add it with `Shift+A`, **Secondary action**. It lies above the main action and has its own start and end.

Its mode sets what it does to the strokes:

| Mode | What it does |
|---|---|
| **Blend** | Its motion fills in where the main action goes still. The main action leads |
| **Override** | Its motion drives the strokes over its whole length |
| **Ignore** | It is a label and changes no strokes |

**Blend** and **Override** need both parts of the secondary action in the run. For a handjob, paint the hand as well. If the mode has no effect, its card in the Inspector says why.

### Right-click an action

| Entry | On | What it does |
|---|---|---|
| **Open in the Inspector** | any action | Shows its card |
| **Change action** | any action | Makes it a different act |
| **Add here** | any action | Adds a secondary action, a modifier or a moment at the click |
| **Split here** | a main action | Cuts it in two |
| **Make it a secondary action** | a main action | Lays it over the action before it, which then runs on under it |
| **End here** | a main action | Ends it at the click |
| **Remove the end** | a main action | Lets it run to the next action again |
| **Blend**, **Override**, **Ignore** | a secondary action | Sets the mode |
| **Make it the main action** | a secondary action | Puts it in place of the action under it, over its own span |
| **Delete** | any action | Removes it. The strokes stay |

Right-click an empty part of the row to add at that place: **Start an action here**, **Add a secondary action from here**, **Add a modifier from here** and **Add a moment here**. **End the action here** ends the action under the pointer. **Paste** adds the copied modifiers and moments there.

## Modifiers and moments

> **Reference**  
> Row: **Actions**  
> Panel: **Modifiers**  
> Key: `Shift+A`  

A modifier changes the strokes for a stretch of the video, such as **Knotting**, **Throbbing** or **Slap**. A moment lies on a single frame, such as a **Tie** or a **Spurt**. Both leave the tracked strokes under them as they are, so removing one brings back what was there.

All of them sit on the Actions row. Where several lie over each other, the row stacks them. If a stack is too high, a **+** with a number stands for the rest, and a click on it opens the row.

| To do this | Do this |
|---|---|
| Add one over the range | Put the playhead in the range, then `Shift+A` and type its name |
| Add one over a shot | Point at the shot on the Shots row, then `Shift+A` |
| Add one from the playhead | `Shift+A` with no range there. It is 4 seconds long, which **Length of a new range** in Settings changes |
| Add one over a stretch | Drag over an empty part of the Actions row, then **Modifier** |
| Add the last one again | `Shift+Q` |
| Add a spurt at the playhead | `U` |
| Change one | Click it. Its card opens in the Inspector. A double-click opens its curve |
| Mute one | Select it on the row, then `M` |
| Copy, paste | `Ctrl+C`, then `Ctrl+V` at the playhead |

[Modifiers](modifiers.md) describes them all.

### Right-click a modifier or a moment

| Entry | On | What it does |
|---|---|---|
| **Curve…** | a modifier or a moment | Opens its curve |
| **Open in the Inspector** | a moment | Shows its card, where there is no curve |
| **Mute** | a modifier | Leaves it in place without its effect |
| **Stack** | a modifier | Changes which one works first where several overlap |
| **Add here** | a modifier or a moment | Adds a secondary action, a modifier or a moment at the click |
| **Change** | a modifier or a moment | Makes it a different kind |
| **Copy** | a modifier | Copies it |
| **Select the Orgasm**, **Make an Orgasm around it** | a spurt | Goes to the modifier it belongs to, or makes one. A throb and a wink have the same for **Throbbing** and **Winking** |
| **Delete** | a modifier or a moment | Removes it |

The menu of a modifier has more entries for its settings, listed under [The right-click menu](modifiers-reference.md#the-right-click-menu).

With several selected, the menu has **Copy**, **Mute**, **Link**, **Unlink** and **Delete**. Linked modifiers change together, so one drag of a value reaches all of them.

## Drag and snap

Every mark on these rows is dragged the same way: the body moves it, and an edge changes its length.

| Mark | Drag its body | Drag its edge |
|---|---|---|
| Cut | Its grip moves the cut | |
| Action | Moves it, between the actions beside it | Changes its start or end. Two actions that touch share the edge |
| Secondary action | Moves it | Changes its start or end |
| Modifier | Moves it. An **Orgasm** takes its spurts along | Changes its length |
| Moment | Moves it | |
| Fade | | Changes its length |
| Loop | Moves the first pass | Changes the first pass. The end of the repeats lays more or fewer |
| Range, on the ruler | Moves it | Changes it |

An action, a secondary action and a shot stay at least 250 ms long. A modifier can be as short as one frame.

During a drag the playhead follows the edge, and the video shows that frame. Watch the picture, and let go when it is right.

The edge snaps to everything within 7 pixels: cuts, fades, actions, modifiers, loops, tracked stretches, the range and the playhead. A modifier also snaps to the turns of the stroke. To place an edge between two marks that are close together, zoom in or hold `Shift`.

Everything on these rows lands on a frame start. Hold `Shift` during a drag to turn off the snapping to other marks; on the ruler, that key is `Alt`. `Esc` cancels the drag and puts everything back.

## Selection

The same clicks work on the shots, the actions and the points.

| To do this | Do this |
|---|---|
| Select one | Click |
| Add or remove one | `Shift` and click |
| Extend to here | `Ctrl` and click |
| Select a whole action, or a whole passage of strokes | `Alt` and click, on a shot or a point |
| Both ends of a line on a lane | Click the line |
| Box select | Drag over an empty part of a [lane](interface.md#the-lanes), or press `B` and drag |
| Circle select | `C`, then drag |
| All or none | `A` |
| None | `Alt+A` |
| Invert | `Ctrl+I` |

A plain drag over an empty part depends on the row:

| Row | Drag | `Shift` and drag | `Ctrl` and drag |
|---|---|---|---|
| Lane | Box select | Adds to the selection | Takes out of the selection |
| **Actions** | Marks a stretch and opens the Add menu | Box select, adds | Box select, takes out |
| **Shots** | Marks a stretch and opens the Add menu | Adds shots | Takes shots out |
| **Frames** | Selects shots | Adds shots | Takes shots out |

On the Actions row, `Alt` and a drag starts a new box select. It takes the marks that lie wholly inside the box.

On the Shots row, the Add menu starts with **Select this shot** or **Select these shots**. Typing in the menu finds the moments too. An **Untie** is added at the end of the stretch, and every other moment at its start.

There is one selection at a time, so selecting a shot clears the selected points. The blue label at the left of the status bar names what is selected, and a click on it zooms there.

`Delete` or `X` removes what is selected. `Esc` clears the selection, and a range that a click has set goes with it. A range that you set stays until a second `Esc`.

## The range

> **Reference**  
> Row: **Time**, the lower part  
> Menu: **Edit**  
> Key: `I`, `O`  

The range is a stretch between an in point and an out point, drawn on the time ruler. Tracking, Bake, playback and most edits work inside it, which makes it the way to say "only this part".

- `I` sets the start at the playhead, and `O` sets the end.
- A click on a shot or an action sets the range to it. **Cut points** and **Copy points** do not use such a range.
- `Alt` and a drag on a lane sets it by hand.
- `Ctrl+Space` plays the selection, or else the range, and `Shift+R` zooms to it.

An old range is a common reason for an edit in the wrong place. If an edit lands where it should not, press `Esc` twice to clear the range and try again.

If there is no range, **Fusion track** takes the selected shots. If no shot is selected, it takes the action under the playhead.

## Loops

> **Reference**  
> Row: **Shots** and **Time**  
> Menu: **Play**, **Play > Timeline**  
> Key: `L`, `Ctrl+L`, `Ctrl+Shift+L`  

A loop is a stretch that repeats. Many animated clips play one drawing cycle over and over, so the script of a single pass can fill the rest. Every pass then feels the same, as it looks the same.

1. Go to the first frame of the cycle and press `L`.
2. Go to the frame where the same picture comes back and press `L` again. The loop now plays over and over, and `Shift+L` stops that.
3. Track or script that one pass.
4. Set the range over all passes, or leave it out to lay the strokes to the end of the shot.
5. Click the loop, a bar at the top of the Shots row, and press `Ctrl+L`.

The strokes of the first pass now repeat over the later ones, as far as the pictures repeat. A message says where they stopped. They also stop at a modifier or a spurt that lies on a later pass. To go past it, drag the end of the repeats.

If the two marks do not hold exactly one cycle, nothing is laid. The message then says **Not tiled: the next pass already differs from the cycle**. Move the out point by a frame in the [loop options](#loop-options) and press `Ctrl+L` again.

If the same cycle goes on up to three frames earlier or later, the message offers **Continue shifted**.

After a change to the first pass, `Ctrl+Shift+L` lays it again. **Average the passes** makes all tracked passes alike.

### Loops that Pawscript finds

If a cycle plays three or more times in a row, Pawscript marks the loop by itself. **Remove** in the message deletes the mark, and the loop is not marked again. A loop that is found and not marked shows as a dotted box, and a click on the box adds it.

Loops are not searched for with **Live action** on.

### The loop bar

![A loop at the top of a shot: the first pass is bright, the repeats are darker, and the text says how many frames and passes](img/loop-bar.png)

The first pass is bright and the repeats are darker. The text `27 f × 5` means a cycle of 27 frames that plays 5 times.

**The end of the repeats**
: How far the strokes of the first pass are laid. Drag it to lay more or fewer passes. It moves by whole passes, and with `Shift` held it stops anywhere. If the same cycle goes on a few frames earlier or later, a click continues it from there.

Two loops cannot overlap. While you drag an edge, `Ctrl` pushes the loop beside it, and `Alt` lets go of a loop that touches it. A right-click on the bar opens this menu:

| Entry | What it does |
|---|---|
| **Next same frame**, **Previous same frame** | Goes to the same picture in the next or the previous pass |
| **Show where it plays** | Lights up every place with this picture |
| **Tile…**, or **Tile to** the place where it will end (`Ctrl+L`) | Lays the first pass over the repeats |
| **Re-tile** (`Ctrl+Shift+L`) | Lays it again after a change |
| **Average the passes** | Makes one stroke pattern from all tracked passes |
| **Loop playback** (`Shift+L`) | Plays the loop over and over |
| **Options…** | Opens the [loop options](#loop-options) |
| **Delete loop** | Removes the mark. The strokes that were laid stay in the script |

### Loop options

A double-click on the loop bar opens a window with the exact values of the loop. It shows the length of the cycle in frames and milliseconds, and how far the strokes are laid.

**in**, **out**
: The first frame of the cycle, and the frame where it starts over. **−1f** and **+1f** move one by a frame. If the strokes drift against the picture from pass to pass, the cycle is a frame too long or too short.

**Tile**, **Re-tile**
: Lays the strokes, or lays them again after a change. The button names where they will end, which is the range or the shot.

**Close the join (last point meets the first)**
: Gives the last point of the cycle the position of the first. Use it when a warning says that the seam jumps.

**Variation**
: Makes the repeats differ a little, so that a long loop feels less mechanical.
: **depth** changes how deep each repeat goes, from 0 to 50 %, and starts at 8 %.
: **timing** moves the turns by up to 200 ms, and starts at 0.
: **seed** picks another set of changes, and the same number always gives the same result.

**Average passes**
: Makes one stroke pattern from all tracked passes. The text beside it says why it is on or off.

**Loop playback**
: Plays the cycle over and over, which makes a jump at the join easy to see.

**Delete**
: Removes the mark. The strokes that were laid stay in the script.

### Make loop

> **Reference**  
> Panel: the lane toolbar, **Make loop**  

If the clip itself plays on repeat, turn on **Make loop**. The end of the script then bends into its start without a jump. This is for a short clip that a player starts over. A cycle inside a longer video is a [loop](#loops).

[![Make loop is turned on, and the end of the stroke line bends to meet the position at its start](img/loop-loop.webp)](img/loop-loop.mp4)

The setting is saved in the project.

### Fold held frames

> **Reference**  
> Panel: the lane toolbar, **Fold**  
> Menu: **View > Snap > Fold held frames**  

Animation often shows one drawing for two or three frames. With **Fold** on, scrubbing, frame steps and snapping stop only on frames with a new drawing. One press of `→` is then one drawing, which makes checking a drawn stroke twice or three times as quick.

[![With Fold on, each step of the arrow key shows a new drawing](img/loop-fold.webp)](img/loop-fold.mp4)

The first time, Pawscript reads the whole video to find the held frames. A message then says how many are skipped. Only the way you move through the video changes, and the timing of the script stays as it is.

## Moving around

| Keys | What |
|---|---|
| wheel, `=` and `-` | Zoom |
| `Shift` + wheel, middle drag | Move the view |
| `Ctrl` + wheel over a lane | Lane height |
| `Ctrl+0` | Whole video |
| `Z` | The selection |
| `Shift+R` | The range |
| `Alt+Shift+Z` | The shot at the playhead |
| `Shift+Z` | Single frames. Again: back |
| `Shift+F` | **Follow playhead** on or off |

**Scrub on hover**
: While the video is paused, the playhead follows the pointer over the lanes and the **Frames** row. It is under **View > Snap** and in the **Snap** menu of the lane toolbar. Turn it off if the picture should stay on one frame. While the Groups tool is open, the picture stays by itself.

**Follow playhead**
: Scrolls the rows during playback, so that the playhead stays in view. Turn it off to compare one stretch while the video plays on.

> **See also:** [The window](interface.md), [Keys](keys.md#shots-tab-and-cuts), [When a track is wrong](fix-tracking.md)

## Next

- [Actions and tags](actions-list.md): what each entry of the Add menu means.
- [Painting parts](painting.md): the next step once the cuts are right.

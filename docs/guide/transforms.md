# Transforms

A transform changes many points at once, by a value you type.

It is for a passage that is nearly right and off by one amount. For example, **Scale amplitude** with **Factor** 0.8 and **Pivot** top makes each stroke 20 % shorter and pulls it toward 100. Strokes from 5 to 95 then run from 24 to 96, so the deep turns come up while the tops hardly move.

> **Note:** On a tracked shot, try a [modifier](modifiers.md) first. A modifier stays on top of each new track, whereas a transform keeps the old points. See [Live shots](#live-shots).

[Editing](editing.md) gives the order to correct a script in.

## Find a tool by what you want

| You want | Use |
|---|---|
| Smaller or larger strokes | The **Amplitude** modifier, or [Scale amplitude](#change-position) |
| The strokes higher or lower | The **Depth shift** modifier, or **Offset position** |
| The strokes to reach 0 and 100 | **Normalize to full range** |
| The strokes to stay between two levels | **Limit range** |
| The script upside down | `F` on a tracked shot. **Invert** or `Shift+I` on points |
| All tops or all bottoms level | **Align tops / bottoms** |
| Strokes that fade out | **Amplitude envelope** |
| The strokes earlier or later | The **Time offset** modifier, or `Alt+[` and `Alt+]` for one frame |
| Half as many strokes | The **Halve strokes** modifier, or **Half time** |
| Twice as many strokes | The **Double strokes** modifier, or **Double time** |
| Each stroke to last longer | **Stretch in time**. The script then drifts from the video |
| Nothing too fast | The **Speed limit** modifier, or [Cap speed](#limit-speed) |
| Fewer points | **Simplify** (`Shift+S`) or **Keep extremes only** |
| No small wiggles | **Remove micro-reversals** or **Smooth** |
| Rounder strokes | **Subdivide with easing** |
| Less mechanical strokes | The **Humanize** modifier or tool |
| The last stroke again | `Q` |
| A passage again | `Ctrl+D`, or **Repeat selection** |
| A stroke you can use in other videos | A [snippet](#snippets) |

If [Autorange](autorange.md) is on, it sets the depth again after your points. A change of size or level to baked points can then barely show in what plays, so drag the Autorange band instead.

## Use the panel

> **Reference**  
> Tab: **Refine**, **Review**  
> Panel: **Transform**  
> Menu: **Edit > Transform tools**  
> Key: `Alt+T`  

1. Set **Apply to**.
2. Click a tool. Its card opens with the values, and the lane shows the result as a second line.
3. Set the values and watch that line.
4. Press **Apply** (`Ctrl+Enter`).

![The Transform panel with Scale amplitude open at a factor of 0.6, the numbers before and after, and the result as a dashed line on the lane](img/transform-card.png)

**Apply to**
: Which points the tool works on. The Quick transforms panel uses the same choice.

| Apply to | The tool works on |
|---|---|
| **Selection** | The selected points of the active axis. This is the default |
| **Range** | The points in the range that you set with `I` and `O` |
| **Axis** | Every point of the active axis |
| **All** | Every point of every axis |

With **Selection** and nothing selected, **Apply** is off and the card says "no points selected". With **Range**, a range that came from a click on a shot does not count, and the card says "no range set".

**Search tools**
: Finds a tool by its name or its group. `Enter` opens the first match.

**Live preview**
: Draws the result as a second line on the lane before it is applied. Under it, **Points** and **Max speed** show the values before and after, and **Edits** counts the points added, removed and moved.

**Apply**
: Changes the points as one undo step, and closes the card.

**Apply, keep open**
: Applies and leaves the card open, to run the tool again on the next passage. Key: `Ctrl+Shift+Enter`.

**Follow playhead**
: Keeps a time value at the playhead until another one is typed.

**Reset**
: Puts the tool's defaults back. Without it, each tool keeps the values that were typed last.

**Pin**
: Lists the tool at the top, under **Favorites**.

**Quick transform**
: Saves the tool with its values to the [Quick transforms](#quick-transforms) panel.

Each tool is also in **Edit > Transform tools**, sorted by group. The menu entry opens the tool in the panel and changes nothing yet.

**Repeat last transform**
: Applies the last tool again with the same values and the same **Apply to**, times included. Key: `Alt+R`.

No tool has a key of its own at first. One can be given in the [shortcut editor](keys.md#change-a-key), for example to **Apply Scale amplitude (remembered settings)**.

## The groups of tools

A click on the name of a group folds it, and the number beside the name counts its tools.

| Group | What its tools do |
|---|---|
| **Favorites** | The tools that you pinned |
| **Amplitude** | Change how deep the strokes go: larger, smaller, higher, lower or level. The times stay |
| **Time** | Move points earlier or later, stretch a passage, or open and close time |
| **Density** | Change how many points there are, or round the line off |
| **Speed** | Hold the script under a speed |
| **Rhythm** | Change how many strokes there are, or repeat them |
| **Variation** | Make strokes a little uneven, so that they feel less mechanical |
| **Points** | Place, move or delete points by exact values |
| **Selection helpers** | Change what is selected and leave the script alone |

**No matching tool**
: The search found nothing. Type a shorter word, or a word from the name of a group.

## Live shots

A tracked shot that is not baked is live, because its points come from the tracker's run. The tools work on these points as they are, so no Bake is needed first.

| Where the tool changes points | What happens |
|---|---|
| Baked points, or a script you opened | The points change |
| A live shot on the stroke, with **Hand edits stay live** on (the default) | The change becomes a **Nudge** (one turn moved) or a **Patch** (anything bigger) on the **Hand edits** row. The shot stays live |
| A live shot with that setting off, or on another axis | The changed live shot is baked in the same undo step |

A **Patch** holds its points through the next track, so the new strokes do not show under it. To see them, select the Patch and press `Delete`.

A modifier works the other way round. It changes whatever the track gives, so it stays right after a new track.

The preview shows points only, and modifiers and Autorange still act on top of them.

## Values that many tools share

In the sections below, each value is given with its default. The brackets hold the lowest and the highest value.

A *turn* is the point where a stroke changes direction, and a *cycle* is two strokes, down and up.

**On collision**
: What a moved point does at a point that is not selected.
: **moved** lets it pass. The two sets of points then lie between each other, and a point at the same millisecond is replaced.
: **clamp** stops it shortly before the neighbor, so the order of the points is kept.

**Pivot**
: The level that stays in place while strokes are scaled. **center** is 50, **top** is 100 and **bottom** is 0.
: **mean** is the average of the points, and **mid** is halfway between the highest and the lowest. **custom** uses **Custom pivot** (0 to 100, default 50).

**Min prominence**
: How far the line must turn back to count as a turn (0 to 100). At 0, every change of direction counts. Raise it to 5 or 10 if small wiggles are taken for strokes.

**Ripple**
: Moves every later point of the script along with a delayed one. With it off, a delayed point can pass or replace a point that is not selected.

**Keep ends**
: Leaves the first and the last selected point as they are, so that the passage still meets its neighbors.

## Change position

These tools move points up and down and leave their times alone. Positions stop at 0 and 100. Points outside **Apply to** stay, so the line to the first of them slants to meet the new level.

The tools are under **Amplitude**, except **Set position** and **Nudge position**, which are under **Points**.

**Scale amplitude**
: Multiplies each point's distance from the pivot. For a shot that is too deep, use 0.8 with **Pivot** top.
: **Factor** is 1 (0 to 5). Values under 1 make the strokes smaller, and values over 1 make them larger.
: **Pivot** is center, so tops and bottoms move toward 50 or away from it by the same share.

**Offset position**
: Adds an amount to each position. Use it for a passage that sits too high or too low as a whole.
: **Amount** is 0 (-100 to 100). A negative amount goes deeper.

**Nudge position**
: The same as **Offset position**, with **Amount** 1 (-100 to 100) to start.

**Set position**
: Puts every point at one level, for example for a hold.
: **Position** is 50 (0 to 100).

**Invert (100 - pos)**
: Turns the positions upside down. It has no values.

**Remap range**
: Moves the lowest point to one level and the highest to another, and scales the rest between them. If all points have the same level, they go to the middle.
: **New low** is 0 and **New high** is 100 (each 0 to 100).
: **Ignore outliers** is 0 % (0 to 49 %). It leaves that share of the highest and lowest points out of the measure, and those points end up at the new limit. Raise it if one deep stroke keeps all others small.

**Normalize to full range**
: Remaps the range to 0 and 100.
: **Ignore outliers** is 0 % (0 to 49 %) and works as above.

**Limit range**
: Holds the points between two levels.
: **Low** is 0 and **High** is 100 (each 0 to 100).
: **Mode** is clamp, which moves only the points outside, to the limit. With compress, the whole scale from 0 to 100 is squeezed between the two, so every point moves.

## Change time

These tools move points in time. Unless a tool says otherwise, positions stay. Points outside **Apply to** stay as well, so read [On collision](#values-that-many-tools-share) before a large move. The tools are under **Time**, **Rhythm** and **Points**.

### Move

**Move by**
: Moves the points by exact amounts, in time and depth at once.
: **Time** is 0 ms (-60000 to 60000), and **Position** is 0 (-100 to 100). **On collision** is moved, so a point can pass its neighbors.
: **Snap to frame** is 0 ms (0 to 1000). It takes the length of a frame, and 0 leaves the snapping off.

**Shift in time**
: Moves the points earlier or later. Use it for a passage that is late by a constant time.
: **Offset** is 0 ms (-600000 to 600000). A negative offset is earlier. **On collision** is moved, so the block can pass its neighbors.

**Nudge time**
: Moves the points by whole frames.
: **Frames** is 1 (-100 to 100), and **Frame length** is that of the video (1 to 1000 ms).
: **On collision** is clamp, so the points stop at their neighbors.

**Set time of first point**
: Moves the whole block so that it starts at a given time.
: **Time** is the playhead, and **On collision** is moved.

### Stretch

**Stretch in time**
: Multiplies the distance in time from an anchor.
: **Factor** is 1 (0.05 to 20). Over 1 is slower, and under 1 is faster.
: **Anchor** is start. The start, end, center or playhead stays in place. **Anchor time** is used with playhead, and **On collision** is moved.

**Fit to duration**
: Stretches the block to an exact length. It needs two points at different times.
: **Duration** is 1000 ms (1 to 3600000).
: **Anchor** is start, and end or center can stay in place instead. **On collision** is moved.

**Fit to time range**
: Puts the first point on one time and the last on another. Use it to lay a passage between two beats.
: **Start** is 0 ms and **End** is 1000 ms, both typed times, and **On collision** is moved.

**Reverse in time**
: Plays the block backward, while the first and the last time stay. With **Range**, the points mirror about the middle of the range. It has no values.

**Quantize to frames**
: Moves each point onto the nearest frame. Use it on a script that was made for another frame rate.
: **Frame length** is that of the video (1 to 1000 ms), and **Grid origin** is 0 ms (0 to 1000).

**Equalize spacing**
: Spaces the points evenly between the first and the last, which stay. Use it on taps that should be a steady beat.
: It needs three points, and **On collision** is moved.

### Open or close time

These move the rest of the script too, while shots, cuts and the video stay where they are. Use them on a script from a longer or a shorter copy of the video. With any choice but **All** they move the active axis only, so a script with several axes comes apart.

> **Warning:** With **Apply to** at **Axis** or **All**, **Delete time (ripple)** deletes every point.

**Insert time (ripple)**
: Moves every point at or after a time later. The selection does not matter here, but **Apply to** has to hold at least one point. Set it to **Axis**, or to **All** if there are more axes.
: **At** is the playhead, and **Duration** is 1000 ms (0 to 3600000).

**Delete time (ripple)**
: Removes the time of the range, or the time from the first to the last selected point, with the points in it. Later points move earlier by that length. It has no values. If the script has more axes, make each lane active in turn and delete the same range there.

### Change the number of strokes

**Double time** and **Half time** work on whole cycles, counted from the first selected point. An incomplete cycle at the end stays as it is. They need at least three turns. **Change stroke rate** scales all the times instead.

**Double time**
: Replaces each cycle with faster copies in the same time.
: **Times** is 2 (2 to 8), and **Min prominence** is 0.

**Half time**
: Keeps one cycle of each group and stretches it over the group's time. Use it when the script strokes twice for each thrust.
: **Divide by** is 2 (2 to 8), and **Min prominence** is 0.
: **Keep** is first. With last, the final cycle of each group is kept.

**Change stroke rate**
: Speeds the pattern up or down.
: **Rate factor** is 2 (0.1 to 8), which is twice as fast, and values under 1 are slower.
: **Fill** is repeat, which fills the old time with more of the pattern.
: With ripple the later points move instead, so the script gets shorter or longer. With none the gap or the overlap stays.
: **Seam** sets the level where one copy ends and the next begins. The default, next, takes the start of the new copy. prev takes the end of the old one, and mean takes the middle of both.

## Change the number of points

These are under **Density** and **Points**. A point left out of **Apply to** is never removed.

### Place and delete

The first two tools ignore the selection, but **Apply to** still has to hold at least one point. Set it to **Axis**.

**Set point at time**
: Adds one point at an exact time and level.
: **Time** is the playhead, and **Position** is 50 (0 to 100).
: **Replace within** is 0 ms (0 to 1000). Points this close to the new one are replaced.
: **Snap to frame** is 0, which places the point at the exact time and not on a frame.

**Number key (pos = key x 10)**
: Adds one point at ten times the key, as the numpad does.
: **Key** is 5 (0 to 10), and **Time** is the playhead.
: **Replace within** is 40 ms (0 to 1000), and **Snap to frame** is 0.

**Delete**
: Removes the points, and the line then runs straight from the point before to the point after. It has no values.

### Remove points

**Simplify (RDP)**
: Removes points that lie close to the straight line past them. The ends of each selected stretch stay.
: **Tolerance** is 2 (0 to 50). A larger one removes more points and bends the line more.
: **Metric** is vertical, which measures up and down. perpendicular measures at right angles to the line, with **Time scale** 0.1 pos/ms (0.001 to 10).
: **Keep turning points** is off. With it on, every turn of at least **Turn prominence** (0) stays.

**Thin by minimum gap**
: Removes points that follow too closely. The last point of a selection can go as well.
: **Min gap** is 100 ms (1 to 5000).
: **Keep** is first, which keeps the first point of a cluster. extreme keeps the one that reaches furthest.

**Keep extremes only**
: Removes every point that is not a turn.
: **Min prominence** is 0, so raise it to drop small wiggles as well. **Keep ends** is on.

**Remove micro-reversals**
: Removes the turns of small wiggles. The first and last point of the script stay.
: **Threshold** is 3 (1 to 50), and a turn smaller than this goes.

### Add points

Points are added between two selected points that are neighbors.

**Add midpoints**
: Adds points on the straight line. The motion stays the same until one of them is moved.
: **Per segment** is 1 (1 to 20). Segments shorter than **Min segment**, 0 ms (0 to 10000), are skipped.

**Subdivide with easing**
: Adds points on a curve, so that a stroke speeds up and slows down.
: **Points per segment** is 3 (1 to 50).
: **Shape** is sine. The others are linear, easeIn, easeOut, easeInOut and twoSpeed.
: With twoSpeed, the first part of a stroke is faster than the rest. **Split** is 0.5 (0.05 to 0.95), the share of the time that this part takes. **Speed ratio** is 2 (0.1 to 20), which is twice as fast.
: **Or spacing** is 0 ms (0 to 5000). Above 0, it sets the gap between new points instead of their count.

## Change shape

These change how the strokes feel. They are under **Amplitude**, **Density** and **Variation**.

**Amplitude envelope**
: Scales the strokes by an amount that changes from the first point to the last. Use it for strokes that die down.
: **Gain at start** is 1 and **Gain at end** is 0.5 (each 0 to 5). At 1 the strokes keep their size.
: **Curve** is linear, a steady change. easeIn, easeOut, easeInOut and sine change how fast the amount goes from one to the other.
: **Pivot** is center, so the strokes die down toward 50. With top they end near 100, out.

**Align tops / bottoms**
: Levels the turns, so that every stroke ends at the same height.
: **Which** is both, and can be tops or bottoms.
: **To** is value, which uses **Top value** 100 and **Bottom value** 0 (each 0 to 100). mean uses the average of the selected tops and bottoms.
: **Strength** is 1 (0 to 1). Below 1, the turns move part of the way, so some of the difference stays.
: **Min prominence** is 0.

**Expand / soften extremes**
: Pushes tops up and bottoms down, so that every stroke gets longer by the same amount.
: **Amount** is 5 (-50 to 50), and a negative amount softens them.
: **Which** is both, and can be tops or bottoms.
: **As % of headroom** is off. With it on, the amount is a share of the room left to 100 or 0, so no turn is cut off.
: **Min prominence** is 0.

**Smooth**
: Rounds off noise, and needs three points in a row. Smoothing also makes strokes smaller, for example from 0 to 100 down to 18 to 82 for strokes of 0.3 s at the default window.
: **Window** is 200 ms (20 to 5000). A longer one smooths more and takes more off the strokes.
: **Method** is moving, a moving average. savgol fits a curve of **Polynomial order** 2 (1 to 5) and keeps more of the height.
: **Resample step** is 20 ms (5 to 200).
: **Refit** is times, which keeps the same point times. simplify builds new points, within **Tolerance** 1 (0 to 20).
: **Pin ends** is on, which keeps the first and last level.

**Jitter**
: Moves each point by a random amount.
: **Time +-** is 10 ms (0 to 500), and **Position +-** is 2 (0 to 50). Both are the largest move.
: **Distribution** is uniform, where every size is equally likely. With gaussian, most moves are small.
: **On collision** is clamp, and **Keep ends** is off.

**Humanize**
: A gentler jitter that keeps the order of the points.
: **Preset** is natural, which moves points by up to 20 ms and 3 pos. subtle is 8 ms and 1, and loose is 40 ms and 6.
: **Amount** is 1 (0 to 3) and scales both.
: **Keep ends** is on.

**Seed**
: Which random pattern **Jitter** and **Humanize** use. The same seed, 1 by default, gives the same result again.

## Limit speed

Speed is in pos/s, and 100 pos/s is one full stroke in a second. A [player fits the script to the device](playback.md), so a script does not need to be cut down to one machine. These are under **Speed**.

**Cap speed**
: Holds the script under a speed. Strokes that are slower stay as they are.
: **Max speed** is 800 pos/s (10 to 2000), the limit that the editor uses for a script everywhere.
: **Method** is pull, which shortens fast strokes and keeps their times. The line leaving the selection is not checked again. retime keeps the positions and delays points.
: **Ripple** is off, and it has an effect only with retime.

**Cap to device kinematics**
: Holds strokes to the speed and acceleration of one device.
: **Profile** is nucleus-capstan. The others are generic, generic-fast, handy, keon and osr2.
: **Stroke window** is 200 mm (50 to 400).
: **Method** and **Ripple** work as above, and **Min prominence** is 3.

**Enforce minimum spacing**
: Keeps points apart in time.
: **Min gap** is 50 ms (1 to 5000).
: **Method** is push, which delays later points, with **Ripple** to move the rest of the script. drop removes them, and **Keep** picks first or extreme.

## Copy and repeat

These tools are under **Rhythm**.

**Repeat last stroke at playhead**
: Copies the last cycle before the playhead. `Q` does one cycle with replace. The tool ignores the selection, so set **Apply to** to **Axis**.
: **Playhead** is the time of the copy, and **Copies** is 1 (1 to 100).
: **Shape** is cycle. With stroke it copies one move.
: **Mode** is replace, which clears the pasted time first. merge keeps the points there, and insert moves them later.
: **Min prominence** is 0.

**Repeat selection**
: Lays copies of the block after it, for example until the end of a loop.
: **Until** follows the playhead, so the copies run up to there. For a count instead, set **Until** to 0 and set **Extra copies**, 1 (0 to 1000).
: **Period** is 0 ms, which uses the block's own length.
: **Seam** is next, and works as in [**Change stroke rate**](#change-the-number-of-strokes). **Mode** is replace, which can be merge or insert.

**Duplicate**
: Copies the block after itself, after a gap of its average point spacing. `Ctrl+D` does one copy with replace.
: **Copies** is 1 (1 to 100), and **Mode** is merge, which can be replace or insert instead.

The clipboard keys are on [Editing](editing.md#copy-and-paste).

**Copy the ghost in (replace; bakes what it covers)**
: Copies the points of a run or a reference into the script, over the selection or the range, or else all of it. Key: `Ctrl+Enter`. In an open tool card the same key applies the tool instead.

**Copy the ghost in (merge; bakes what it covers)**
: Does the same and keeps the points that are there.

## Keys that change points

These work on the lane, without the panel. The one-step transforms take the selected points, or else the range you set.

| Key | What it does | Menu |
|---|---|---|
| `Shift+I` | Turn upside down | Edit > Transform |
| `Shift+S` | Simplify, by **Simplify tolerance** in Settings | Edit > Transform |
| `Ctrl+Up`, `Ctrl+Down` | Strokes 10 % larger or smaller, about their middle | Edit > Transform |
| `Ctrl+Shift+Right`, `Ctrl+Shift+Left` | Stretch or compress time by 10 %, from the first point | Edit > Transform |
| `Up`, `Down` | Move the selection 5 up or down. With `Shift`, 1 | Edit > Nudge |
| `Left`, `Right` | Move a clicked or boxed selection one frame | Edit > Nudge |
| `G`, `S`, `R` | Grab, scale or tilt with the pointer or a typed number | Edit > Grab, scale, rotate |
| `.` | Pick what `S` and `R` work about | Edit > Pivot |
| `E`, `Shift+D` | Pull out a new point, duplicate and grab | Edit > Grab, scale, rotate |
| `Alt+P` | Move the selection to the playhead | Edit > Inspector > Selection |
| `Enter` | Type the values of one selected point | Edit > Points |
| `Shift+X` | Remove the stroke under the pointer | Edit > Points |

Two commands under **Edit > Inspector > Selection** ask for one number:

**Set position of selection…**
: Gives every selected point the same position, from 0, the deepest, to 100, out. With none selected, it takes the points in the range that you set.

**Shift selection in time…**
: Moves the points by a time in milliseconds, or in frames such as `f3`. A minus is earlier.

> **See also:** [Place points](editing.md#place-points), [Record live](editing.md#record-live), [Selection](timeline.md#selection)

## Selection helpers

These change what is selected and leave the script alone. The card says how many points they will select.

To search a whole axis with **Select tops / bottoms**, **Select every Nth** or **Select by speed**, set **Apply to** to **Axis**. The other helpers start from the selected points, so keep it at **Selection** for them.

**Select tops / bottoms**
: Selects the turns.
: **Which** is both, and can be tops or bottoms. **Min prominence** is 0.

**Grow selection**, **Shrink selection**
: Adds or drops points at the ends of the selection.
: **Points** is 1 (1 to 100), and **Side** is both, which can be before or after instead.

**Select every Nth**
: Selects one point out of several, for example every fourth to change every second cycle.
: **N** is 2 (1 to 100), and it starts at **Offset** 0 (0 to 100).

**Select by speed**
: Selects the points with a speed between two values. Use it to find what is too fast.
: **At least** is 0 and **At most** is 5000 pos/s (each 0 to 5000).
: **Basis** is max, the faster side. in takes the stroke arriving, and out takes the stroke leaving.

**Select similar strokes**
: Finds strokes on the whole axis like the first full stroke in the selection. They go the same way and have about the same size and length.
: **Amplitude tolerance** is 10 (0 to 100), and **Duration tolerance** is 25 % (0 to 200 %). Higher values find more strokes.

**Invert selection**
: Selects the other points. It has no values. Key: `Ctrl+I`.

## Quick transforms

> **Reference**  
> Tab: **Refine**  
> Panel: **Quick transforms**  
> Menu: **Edit > Inspector > Quick transforms**  

A quick transform is a tool with its values, run by one click or key. It uses the same **Apply to** as the Transform panel.

| Name | Tool | Key |
|---|---|---|
| **Invert** | Invert | `Alt+I` |
| **Simplify** | Simplify | `Alt+S` |
| **Extremes only** | Keep extremes only | `Alt+E` |
| **Limit speed** | Cap speed | `Alt+L` |
| **Scale +10%**, **Scale -10%** | Scale amplitude | `Alt+=`, `Alt+-` |
| **Shift -1 frame**, **Shift +1 frame** | Nudge time | `Alt+[`, `Alt+]` |
| **Smooth** | Smooth | none |
| **Humanize** | Humanize | none |

A value that the entry does not set itself is the one last typed in the tool, or else the default. For example, `Alt+L` holds the strokes to 400 pos/s after 400 was typed in **Cap speed**.

**Customize**
: Shows a cross on each entry to remove it, and **Add a tool** to add one with its remembered values. While it is on, a click does not run an entry.

**Restore defaults**
: Brings the first list back. The entries that you added go with it.

## Snippets

> **Reference**  
> Tab: **Refine**  
> Panel: **Snippets** (`Alt+N`)  

A snippet is a saved piece of script. Snippets are kept between sessions and work in every video.

1. Select points, or set a range with `I` and `O`.
2. Press `Alt+K`, or type a name in the panel and press **Save**.
3. Move the playhead and press **Paste** on the snippet.

`Alt+V` pastes the newest snippet and keeps the points already there.

| Paste option | What it does |
|---|---|
| **Time** | Length of the pasted copy, 10 to 400 % (100) |
| **Position** | Size of the strokes about 50, 0 to 200 % (100) |
| **Fit to range** | Stretches the snippet to the range and pastes it there. **Time** is then not used |
| **Mode** | **Merge** keeps the other points (default). **Replace** clears the pasted span first |

Double-click a name to rename it. **Delete** is behind the three dots of the entry.

**Copy all snippets as JSON**, **Import snippets**
: Move the snippets to another computer through the clipboard.

## Axes

The stroke is one axis. Surge, sway, twist, roll, pitch and vibration are others, each with its own lane. The panel works on the active one, or on all of them with **Apply to** at **All**. [Other axes](editing.md#other-axes) describes how to add, fill and flip them.

| To | Use |
|---|---|
| Add a lane | **Edit > Add axis** |
| Remove the active lane and its points | **Edit > Remove axis** |
| Go to the next lane | `Alt+Down`, `Alt+Up` |

## Next

- [Modifiers](modifiers.md): changes that stay on top of a new track.
- [Review](review.md): find problems before a player does.

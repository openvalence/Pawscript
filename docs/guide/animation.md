# Script an animated video

This page takes one animated video from the file to the published script, with the keys for every kind of shot in it.

An animated video repeats its pictures, holds each drawing for a few frames and cuts quickly. This page uses all three to save work. If this is your first script, start with the [Quick start](quick-start.md).

[![The whole job on the sample project: the shots are found, Flow track draws a line, the parts are painted and tracked, and the line plays with the picture](img/loop-overview.webp)](img/loop-overview.mp4)

## The example

`clip.mp4` is two minutes long, drawn in 2D, and has 14 shots. The table is the plan for it: five shots are painted, and the other nine need less than that.

| Shot | What it shows | What it gets | Where |
|---|---|---|---|
| 1 | A title | **Ending**, **Intro** | [Step 3](#still-shots-and-dialogue) |
| 2 | A body on show, nothing going in | The action **Presenting** | [Step 3](#still-shots-and-dialogue) |
| 3 | One slow insertion | **Push in** | [Step 4](#4-decide-which-shots-to-paint) |
| 4 | A loop, seen from the side | Paint, `T`. Its passes are averaged | [Steps 5](#5-paint-once-use-it-often) and [7](#7-fill-the-loops) |
| 5 | A face | Cutaway (`Alt+C`), and the strokes go on | [Step 3](#still-shots-and-dialogue) |
| 6 | The pictures of shot 4 again | The parts of shot 4, then `T` | [Step 5](#5-paint-once-use-it-often) |
| 7 | The same act from behind | Paint, `T` | [Step 5](#5-paint-once-use-it-often) |
| 8 | A face | Cutaway | [Step 3](#still-shots-and-dialogue) |
| 9 | A cross-section | **X-ray view**, paint the shaft, `Ctrl+T`, source **Shaft** | [X-ray views](#x-ray-views-and-a-hidden-shaft) |
| 10 | The pictures of shot 7 again | The parts of shot 7, then `T` | [Step 5](#5-paint-once-use-it-often) |
| 11 | Long strokes with a stop | Paint, `T`, two anchors | [Step 6](#6-when-the-first-track-is-weak) |
| 12 | A fast loop of a few drawings | One pass by hand, `Ctrl+L` | [Step 7](#fast-and-short-loops) |
| 13 | The climax | Paint, `T`, **Orgasm** and four spurts | [Step 8](#8-finish) |
| 14 | The bodies at rest | **Ending**, **After** | [Step 3](#still-shots-and-dialogue) |

## What is different

- **Pictures repeat.** One tracked pass can fill a whole loop, and the parts painted on one frame can serve several shots.
- **Drawings are held.** Many 2D videos show each drawing for two or three frames, which animators call twos and threes. Half of the frames or more then repeat the one before.
- **Cuts come fast.** A shot can last less than a second, so a false cut soon leaves a piece that is too short to track.
- **Everything moves.** Tails, hair and breasts swing with the stroke, but they turn later than the bodies do.
- **The view is impossible.** An X-ray view or a cross-section shows the shaft inside the body.

> **Note:** Leave **Live action** off in the Shots panel. With it on, Pawscript does not look for loops or held drawings.

## 1. Find the cuts

> **Reference**  
> Tab: **Shots**  
> Key: `Ctrl+1`  

1. Open the video (`Ctrl+O`). A new video opens on the Shots tab.
2. Press **Detect** in the Shots panel.
3. Play the video at normal speed and watch the Shots row.
4. Correct each wrong cut before anything is tracked. The table shows how.

The **grip** of a cut is the small head on its line. It appears when the pointer is near.

[![Detect runs, and the cuts appear on the Shots row](img/loop-detect.webp)](img/loop-detect.mp4)

| What you see | What it is | Do this |
|---|---|---|
| A cut in the middle of a stroke, with the same style and view on both sides | A flash, an impact frame or a hard jump between two drawings | Double-click its grip |
| Several short shots in one fast loop, about one for each stroke | False cuts | Double-click each grip |
| A cut inside a pan or a zoom | The camera moved, and it is still one shot | Double-click its grip |
| One shot with two views in it | A missing cut, where the two pictures look alike or fade into each other | `K` on the first frame of the new view |
| A cut one drawing early or late | | Select it, then `,` or `.` |

![Wrong: a cut in the middle of a stroke makes two shots of one, and the tracker starts over there](img/cut-false-wrong.png) ![Right: the cut is gone, and the stroke belongs to one shot](img/cut-false-right.png)

A false cut costs more than it seems, because the tracker starts over at every cut. **Flow track** also gives no strokes at all to a shot of fewer than 16 frames, which is two thirds of a second at 24 frames a second.

A second **Detect** keeps the cuts that were corrected by hand.

## 2. Step through real drawings

On a video drawn on twos, two presses of an arrow key can show the same picture. **Fold held frames** skips the repeats, so that every press lands on a new drawing.

[![With Fold on, each press of the arrow key goes to the next drawing](img/loop-fold.webp)](img/loop-fold.mp4)

**Fold** is for stepping only. A track does not need it, because the script runs straight from one turn to the next.

[![A sleeve moves over a rod in held drawings: the real motion goes in steps, and the script runs through them](img/held-film.webp)](img/held-film.mp4)

*A test clip on threes. Each drawing stays for three frames, which makes the steps in the gray line.*

1. Turn on **Fold held frames** in the View menu, or press **Fold** in the toolbar above the stroke lane in the Track tab.
2. Wait while the video is read. This happens once, and a message then says how many held frames are skipped.
3. Step with the arrow keys.

Use it for marks that belong on one exact frame, such as an anchor, a spurt or the end of a loop. Points, cuts and marks snap to the same drawings. The video keeps its length, and nothing that was set before moves in time. If the message says **No held frames found in this video**, every frame is a new drawing and **Fold** changes nothing.

## 3. Name what happens

Press **Describe all** in the Shots panel. The tagger then marks the actions of the whole video. It needs a [supported graphics card](requirements.md#graphics-cards) and its model from **Settings > Models**. Without them, add each action with `Shift+K` on its first frame.

Then go through the Actions row:

- If a stretch shows a `?`, the tagger was unsure there. Click it and name it. Tracked strokes still play under a `?`.
- If a name is wrong, click the action and change it.
- If two acts share one shot, press `Shift+K` where the second one starts.

The names matter later, because [Autorange](autorange.md) takes the depth of each act from them.

### Still shots and dialogue

A shot without a stroke needs a mark as well. Otherwise the small motion in it is stretched to strokes, and they play over a picture where nothing happens.

| The shot shows | Use | What plays |
|---|---|---|
| Talking, posing, a pause | The action **Idle** | A rest at the top |
| A body on show, nothing going in | **Presenting** or **Spreading** | A rest at the top |
| A face or a hand while the act goes on out of view | Cutaway (`Alt+C`), with the action running over it | The strokes go on through it |
| The room, a title, a black picture | Cutaway, with no action over it | The strokes stop |
| The start or the end of the video | Right-click the shot, **Ending**, then **Intro** or **Outro** | A hold at the top. **Outro** first eases up to it |
| The bodies after the act, still in the picture | Right-click the shot, **Ending**, then **After** | Slow strokes that fade out |

Mark the cutaways before you press `T`, because a **Fusion track** leaves them out. After a **Flow track**, mark them as you find them. [Cutaways](timeline.md#cutaways) has the two ways a cutaway can carry the strokes.

## 4. Decide which shots to paint

> **Reference**  
> Tab: **Shots**  
> Menu: **Track > Runs, ranges and shots > Flow track: the whole video**  

> **Note:** If the video is mostly one loop in many shots, leave out **Flow track** and go to [Shots that show the same loop](#shots-that-show-the-same-loop). One tracked shot can then fill the others.

Press **Flow track** in the Shots panel. It makes a draft of the whole video from the motion in the picture, with nothing painted. The Track tab opens while it runs.

[![Flow track draws the stroke line over the whole video](img/loop-flow.webp)](img/loop-flow.mp4)

The result is a **run**, the strokes that one track made. Where the draft is unsure, the stroke lane and the Shots row are hatched, orange for doubtful and red for worse. Look at those shots first. **Go to the next low-confidence stretch**, in the Track menu under **Runs, ranges and shots**, goes from one to the next. If the strokes there are right, right-click the hatch and pick **Checked: hide this**.

Then play the draft once and sort the shots by what it did:

| The shot | Use |
|---|---|
| One pair, a steady stroke, nothing else moving much | Keep the draft. Press `F` if it runs the wrong way |
| The background scrolls, or a tail or hair swings widely | Paint and `T` |
| A small moving part in a large still picture | Paint and `T` |
| Depth matters: long and short strokes, stops, a tease | Paint and `T` |
| Two pairs at once | Paint only the pair the script follows, then `T` |
| An X-ray view or a cross-section | [Track part on the shaft](#x-ray-views-and-a-hidden-shaft) |
| One slow push or pull | **Push in** or **Pull out**, see [Modifiers](modifiers.md#a-slow-pull-out-in-stages) |
| The motion cannot be seen at all | Cutaway, or [place the points](editing.md#place-points) |

A draft shot with one fault does not always need painting. `F` turns it over, and `Shift+N` gives each side of the playhead a depth scale of its own. The keys `Alt+2` (fully in) and `Alt+1` (fully out) work on a draft too, as do the anchors `Alt+0` and `Alt+9`.

### Direction on 3D animation

On rendered animation, the picture model checks the draft and turns a shot over when it is sure that the strokes came out upside down. Where it is less sure, it puts a `?` on the Shots row.

1. Click the `?`. The Track tab opens at that shot.
2. Play a few strokes. When the body goes in, the line must go down.
3. If the line runs the other way, press `F`. If it is right, right-click the `?` and pick **Checked: the right way up**.

This needs a supported card and the model **V-JEPA 2.1**. Drawn animation is not checked, because a shot with 16 new pictures a second or fewer is left as it is. In a drawn video, look at the direction of every shot yourself.

> **Tip:** If every shot of the draft follows the same tail or sway, open the cog in the toolbar of the Track tab and set **Motion pattern** to **second**. Then run **Flow track** again.

## 5. Paint once, use it often

> **Reference**  
> Tab: **Track**  
> Key: `Tab`, then `T`  

1. Click the first shot to paint and press `Tab`. The Groups tool opens.
2. Look at the card at the right of the picture. If it says **Best frame to paint** and a time, press **Go there**. This is the frame that other shots repeat the most.
3. Paint the parts of the act and name them, as in [Painting parts](painting.md#what-to-paint).
4. If a flag is shown in the tool, press it. When the painted frame repeats elsewhere, its card has the button **Copy to** with the number of repeats, which sends the parts to all of them.
5. Press `T` for a **Fusion track**.

[![The rod and then the sleeve are painted, and each gets its name](img/loop-paint.webp)](img/loop-paint.mp4)

The painted frame is the start. The tracker follows the parts from there to both ends of the shot, and the stroke line grows under the picture.

[![Fusion track follows the points and the outlines while the stroke line grows below](img/loop-track.webp)](img/loop-track.mp4)

A shot that repeats a painted frame exactly gets its parts as soon as the Groups tool opens there. In the example, shots 6 and 10 are done with a click on the shot, `Tab`, a look at the parts, and `T`.

For a shot that is only similar, press `C` in the Groups tool and pick the frame to copy from. Then move each part onto the new drawing with `G`. If the view is mirrored or turned, check every part, and paint those again that sit on the wrong body.

### What to paint on a drawing

Paint inside the outline, where the flat color has some detail in it. A knee fold, a marking or a line of shading gives the tracker something to hold.

A penis in one flat color gives it little, so paint the Bottom's torso over the hips as well. Leave out tails, hair, ears and clothing, because they swing on after the body has turned.

## 6. When the first track is weak

The **run piece** in this list is the colored bar under the stroke lane. Play the shot once at full speed, then go down the list and stop as soon as the shot is right:

1. **Direction.** Press `F` if the script goes out when the picture goes in.
2. **Source.** Right-click the run piece and open **Source**. Hold the pointer on a row, and the lane draws the line that row would play.
3. **Depth.** Press `Alt+2` on a frame that is fully in and `Alt+1` on one that is fully out. The script meets both.
4. **A part.** If a painted part swings, or an arm crosses it, click its eye in the groups list. The run leaves it out at once.
5. **The painted area.** Move the part with `G` to a place that stays in view for the whole stroke, then press `T`. The edge of a body, a shadow and a highlight are bad places.
6. **The frame.** Paint on another frame, where nothing covers the parts and no motion lines cross them. If the track is right at first and gets lost later in a long shot, keep the first frame. Go to a clear frame after the loss, press **Paint here** and paint the parts there too.

With two or more painted parts that held, **Fused** plays by default. With one, **Flow timing** plays. Try **Flow timing** when the painted parts jitter, and a row under **Pairs** when both bodies move. If **Flow timing** plays and follows a tail or hair that is not painted, go back to **Fused** or to a pair.

[![The depth is set on a frame that is fully in, and the line reaches 0 there](img/loop-anchor.webp)](img/loop-anchor.mp4)

In the example, the strokes of shot 11 stop short of the deep end. One mark on a frame that is fully in and one on a frame that is fully out set the depth of the whole shot.

A new `T` keeps the direction, the source and the depth marks of the shot, so the first three steps never have to be done twice. [When a track is wrong](fix-tracking.md) lists every symptom.

### Drawings on twos over a moving background

If the characters are drawn on twos while the background scrolls, the line can look like stairs. Pawscript finds this in the painted parts and corrects the times.

To compare the two versions, double-click the run piece and look for the row **Drawings** in the Inspector, under **Adjust**. Its button reads **twos / threes: retimed** or **twos / threes: as tracked**. Click it, and keep the one that turns with the drawings.

## 7. Fill the loops

> **Reference**  
> Tab: **Track**  
> Menu: right-click the loop bar on the Shots row  
> Key: `L`, `Ctrl+L`  

Pawscript looks for loops after **Detect** and marks a cycle that plays three or more times in a row. The mark is a bar at the top of the Shots row, and `24 f × 3` on it means a cycle of 24 frames that plays three times.

If the bar is there, right-click it, turn on **Loop playback** and go on with step 4. Otherwise:

1. Go to the first frame of a pass. The deepest frame of a stroke is easy to find again.
2. Press `L`.
3. Press `Alt+.` to go to the next frame with the same picture, and press `L` again. The pass now plays over and over until `Shift+L` stops it.
4. Watch the join. If it hitches, open **Options…** in the menu of the bar and move the in or the out point by one frame.
5. Fill the loop in one of the two ways below.

If Pawscript found the loop and the shot is tracked from end to end, the passes are averaged. All of them play the same stroke, and the jitter of single passes goes away. This happens by itself when the passes are alike. If they differ, turn on **Average the passes** in the menu of the bar.

![Without the loop: ten passes of the same drawings, and the strokes end between 0 and 14](img/loop-alone.webp) ![With the loop: every pass ends at the same depth](img/loop-averaged.webp)

*One **Fusion track** of a test clip, without and with the loop. The turns are at the right time in both, so the loop is about even strokes.*

If the loop was marked by hand, or only one pass is right, press `Ctrl+L`. The strokes of the first pass are laid over the rest of the shot, or over the range if one is set. They stop where the pictures stop repeating, and a message says where that is. If it says that the loop seam jumps, press **Close join** in it. After a change to the first pass, press `Ctrl+Shift+L` to lay it again.

![Before: the first pass is marked, and its strokes are the only ones on the lane](img/pass-one.png) ![After: Ctrl+L has laid the same strokes over the next two passes, up to where the pictures stop repeating](img/pass-all.png)

If a long loop feels like a machine, add **Humanize** over it. For strokes that were laid with `Ctrl+L`, **Variation** in the options of the loop does the same job. It changes the depth of each repeat a little, and also the time if **timing** is set.

### Shots that show the same loop

When a shot is tracked, every other shot of the same loop that has no run takes its strokes. A message says which shots were filled, and the line under them is green.

> **Note:** A **Flow track** draft counts as a run, so nothing is filled after one. Paint one shot of the loop as in [step 5](#5-paint-once-use-it-often) and track it before any draft, and the others follow.

### Fast and short loops

A fast loop can have only a few drawings for each stroke, which gives the tracker little to follow. Go frame by frame and count the strokes in one pass.

- If the script has half the strokes of the picture, press `Shift+A`, type `double s` and add **Double strokes**.
- If the turns are uneven, script one pass by hand. Mark it with `L`, drag a box over its points on the stroke lane and press `Delete`. Then [place](editing.md#place-points) a low point on each deepest drawing and a high point on each outermost one, and press `Ctrl+L`. This is how shot 12 of the example is made.
- If a stroke is faster than 800 pos/s, the Review tab marks it with a tick that says **over the 800 pos/s ceiling**. Make the strokes shorter with **Amplitude** and keep their number, because a script with fewer strokes than the picture feels wrong at once.

### A clip that is one loop

If the whole video plays on repeat, turn on **Make loop** in the lane toolbar. The end of the script then runs into its start.

[![With Make loop on, the end of the line meets its start](img/loop-loop.webp)](img/loop-loop.mp4)

> **See also:** [Loops](timeline.md#loops), [Fold held frames](timeline.md#fold-held-frames)

## X-ray views and a hidden shaft

In an X-ray view the shaft can be seen all the way in, and the length that is inside is the depth. **Track part** measures that length from the outline of the shaft.

1. Right-click the shot and turn on **X-ray view**.
2. Go to a frame where the shaft is easy to see, press `Tab` and paint it.
3. Press `Ctrl+T`. SAM, the outline model, follows the shaft.
4. Right-click the run piece, open **Source** and pick **Shaft**. If a **Flow track** draft was there before, the shot plays the turns of the draft until this is done.
5. Press `Alt+1` on a frame where the shaft is fully out and `Alt+2` on one where it is hilted.

If the X-ray picture is an inset in the corner of a normal shot, follow the bodies instead. Paint a part on each of them and press `T`, because a **Fusion track** of painted parts does not read the inset.

In a normal view where the bodies hide the shaft, leave out the few pixels that show. Paint the Top's torso over the hips and the Bottom's torso, because the distance between them is the stroke. Then set the depth with `Alt+2` and `Alt+1` on a frame at each end.

## When the view moves

A pan or a zoom over a drawing is not a cut. If the script follows it, see [When the camera moves](fix-tracking.md#when-the-camera-moves).

## 8. Finish

Start this when every shot has the right strokes and the right direction. The order matters, because Autorange sets the depth that the modifiers play on.

1. **The depth of the whole.** Press `Ctrl+Alt+R` for Autorange. A tease then stays shallow, and the end of the act goes deep.
2. **The climax.** Set a range over it with `I` and `O`, press `Shift+A`, type `orgasm` and press `Enter`.
3. **The spurts.** Step with the arrow keys and press `U` on the first drawing of each spurt. [A climax with spurts](modifiers.md#a-climax-with-spurts) sets how they feel.
4. **The feel.** Add a [modifier](modifiers.md) where the picture shows one, such as a **Slap**, a **Knotting** or a **Throbbing**.
5. **The whole.** Press `Home`, then `Space`, and watch the video once without stopping. Look for flat stretches, a jump at a cut and a shot that runs the wrong way.
6. **The numbers.** Open the Review tab (`Ctrl+4`) and go through the problems.
7. **Publish.** Press `Ctrl+Alt+S`. `clip.funscript` is now beside `clip.mp4`.

[![Four spurts are placed on their frames with U](img/loop-moments.webp)](img/loop-moments.mp4)

[What makes a good script](good-script.md#check-before-you-publish) has the full list to check before publishing.

## Next

- [Script a live action video](live-action.md): the same job on filmed footage.
- [Autorange](autorange.md): how deep each act goes, and how to change it.
- [When a track is wrong](fix-tracking.md): the fault by what it looks like, and the key to press.

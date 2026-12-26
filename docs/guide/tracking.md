# Tracking

Tracking follows the bodies in the video and turns their motion into strokes on the stroke lane. The result is called a **run**. It plays in the script at once and can be flipped, split and adjusted afterwards without tracking again.

For example, a shot of 12 seconds with the Top's penis and the Bottom's torso painted gives one run of 12 seconds. If the line goes up where the body goes in, `F` turns the whole run over.

[![Points and outlines follow the painted parts on the picture, and the stroke line grows below](img/loop-track.webp)](img/loop-track.mp4)

*Fusion track on a shot with two painted parts.*

A video is usually scripted in this order:

1. Find the cuts with **Detect**. See [Shots and cuts](timeline.md#shots-and-cuts).
2. Make a first script of the whole video with **Flow track**.
3. Play it, and flip the shots that run backward.
4. Paint the shots that are not good enough and press `T` on each one.

## Choose Flow or Fusion

Pawscript has three trackers. They can be mixed in one video, because each shot plays a run of its own.

| Tracker | What it follows | What it needs | Time it takes |
|---|---|---|---|
| **Flow track** | The strongest motion of the whole picture | Nothing painted and no graphics card | One hour of video in under 2 minutes, measured on an NVIDIA RTX 4090. Longer without a supported card |
| **Fusion track** (`T`) | The parts that you paint, mixed into one stroke | A painted frame and a [supported card](requirements.md#graphics-cards) | About as long as the shot plays, or a few times that |
| **Track part** (`Ctrl+T`) | The outline of one painted part | One painted part. Without a supported card it follows a box instead of the outline | Depends on the [model size](tracking-reference.md#track-part-settings) |

Flow sees motion and does not know what moves. If the stroke is the largest motion in the picture, that is enough. If something else moves more, Flow follows that instead.

![Flow: every square of the picture has a motion, and the strongest pattern becomes the stroke](img/view-flow.png) ![Fusion: only the painted parts are followed](img/view-fusion.png)

| The shot | Use |
|---|---|
| One pair, a steady stroke, a still camera, nothing else moving much | **Flow** |
| Live action where the count and the turns are right after the first pass | **Flow** |
| A video that needs a draft first, or a PC without a supported card | **Flow** |
| The background scrolls, or the camera moves with the bodies | **Fusion** |
| A tail, hair or breasts swing more than the hips | **Fusion** |
| A small part moves in a large still picture | **Fusion** |
| Long and short strokes, stops or a tease, where depth matters | **Fusion** |
| Two pairs at once | **Fusion**, with only the pair painted that the script follows |
| The direction turns over in the middle of the Flow line, again and again | **Fusion** |
| An X-ray view, where the visible length of the shaft shows the depth | **Track part** |

Run Flow first even if most shots will be painted. It shows in a few minutes which shots are already right, and the painting then goes to the others. Leave a shot that is right as it is, because its new run after painting can be better or worse.

Two kinds of shots need neither:

- A shot of something else, such as a face, needs no track. Mark it as a [cutaway](timeline.md#cutaways) with `Alt+C` in the Shots tab.
- A knot that goes in once has no strokes to follow. Track the shot, then add a [**Tie**](modifiers.md#a-knot-that-goes-in-once) at that moment.

> **See also:** [How it works](how-it-works.md) shows what each tracker sees. [How fast it is](speed.md) has the times and what changes them.

## Flow track

> **Reference**  
> Tab: **Shots**  
> Panel: **Shots**  
> Menu: **Track > Runs, ranges and shots > Flow track: the whole video**  

**Flow track** makes a first script of the whole video from the motion of the picture. Use it as the start of every video.

[![Flow track is pressed, and the stroke line runs over the whole video](img/loop-flow.webp)](img/loop-flow.mp4)

1. Open the Shots tab (`Ctrl+1`). For filmed video, turn on **Live action** first. [Turn on Live action](live-action.md#1-turn-on-live-action) explains what it changes.
2. Press **Detect** if the cuts are not there yet.
3. Press **Flow track**. The Track tab opens when it starts.
4. Play some strokes of each shot and press `F` on every one that runs the wrong way. Start with those that have a `?`.
5. Paint and track the shots that are not good enough with `T`.

Flow cannot tell one body from the other, so check its direction and depth in every shot. With **Live action** on and a supported card, the [picture model](tracking-reference.md#live-action-and-the-picture-model) reads the turns and the depth instead, and they need the same check. Without the picture model, the lane is hatched where Flow is unsure. **Go to the next low-confidence stretch** in the Track menu goes from one hatched place to the next.

Flow track fills only the stretches where no other run plays and nothing is baked. It can therefore be run again at any time, and a shot that is tracked with `T` stays as it is. If a cut is moved later, the Flow run follows it without a new pass. A shot of fewer than 16 frames gets no strokes.

### Question marks after Flow track

On 3D animation, Flow track turns some upside-down shots over by itself. This needs a supported card and the model V-JEPA 2.1. A shot that it is not sure of gets a `?` on the Shots row. Drawn animation with 16 new pictures a second or fewer is not checked, so a missing `?` says nothing there.

1. Click the `?` to go to the shot.
2. Play some strokes.
3. If the line runs backward, press `F`. If it is right, right-click the `?` and pick **Checked: the right way up**.

Both remove the `?`, and a later track keeps that direction.

## Track a shot

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Fusion track**  
> Key: `T`  

**Fusion track** follows the painted parts and mixes their motion into one stroke. Use it for every shot that matters and that Flow did not get right.

Its button is above the stroke lane, between the brush of the **Groups** tool and the crosshair of **Track part**. The cog beside them opens the [settings of the trackers](tracking-reference.md#settings-of-the-trackers), whose defaults fit most videos.

1. Open the Track tab (`Ctrl+2`) and click the shot on the Shots row.
2. Go to a frame where the parts are whole and uncovered.
3. Press `Tab`, then paint and name two or three parts. [Painting parts](painting.md) shows how.
4. Press `T`.
5. Go to the Review tab (`Ctrl+4`), play the shot from its start, and compare the line with one clear thrust.

When the body goes in, the line must go down. If it goes up instead, go back to the Track tab and press `F`. If the strokes themselves do not match the picture, go to [When a track is wrong](fix-tracking.md).

![A tracked shot at a deep turn: the parts are fully together in the picture, and the line is at 0](img/tracked-shot.png)

While the track runs, the status bar shows its speed. `1.00× realtime` means that it takes as long as the video plays, and a higher number is faster.

To stop it, press `Esc` or the cross beside the progress. What was tracked so far is kept, and another `Esc` drops it. If a shot or a range is selected, `Esc` clears the selection first and stops the track the next time.

The Track tab draws the tracker's marks over the picture, also while the shot plays. The Review tab shows the picture without them. **Run overlay** in the right-click menu of the picture sets how much is drawn, and [What the tracker sees](tracking-reference.md#what-the-tracker-sees) describes it.

With nothing painted, `T` still works. The tagger then looks for the penis, the balls and the hips by itself. If the tagger is not installed, the tracker follows points over the whole picture. Paint the parts where something else moves too, because the paint says which motion counts.

### Before you press T

A look at these four things costs less than a second track:

- The cuts at both ends of the shot are right. The tracker starts over at each one.
- Each part has a name, and it belongs to the right character.
- No paint lies on the background or on the other body.
- Nothing is painted that swings on its own, such as a tail.

### What T takes

`T` takes the first of these that exists:

1. The range on the time ruler. A click on a shot or an action sets it, and so do `I` and `O`.
2. The selected shots. `Shift+click` adds one. Shots in between that are not selected stay as they are.
3. The shots of the action at the playhead.
4. The whole video, if it has no shots yet.

The tooltip of the **Fusion track** button names what it will take. `Esc` clears the selection. A range set with `I` and `O` needs a second `Esc`.

Cutaways, blank shots, marked endings and shots under an **Idle** action are left out, and a message lists them. An intro or outro that Pawscript guessed is left out too, unless it is the only shot selected.

## The next shots

If the next shot shows the same action, its parts do not have to be painted from nothing.

1. Click the next shot and press `Tab`.
2. If parts are already there, the shot repeats a painted frame. Go to step 4.
3. Press `C` to copy the parts from a similar frame, or press **Suggest** to have them found.
4. Correct what is off and press `Enter`.
5. Press `T`.

If one action on the Actions row covers both shots, `T` can be pressed on the new shot at once. The tagger looks for the painted parts on its first frame, and then the shot is tracked. Those parts are dotted and carry a `?`, because nobody has confirmed them, so check them afterwards.

## Shots that miss a part

Two marks show where a part is missing.

![A question mark over a stretch of a shot, and a chip on the action above it that asks for a part](img/missing-part.png)

- A `?` over a stretch of a shot means that the penis or the balls were lost there for a second or longer. If nothing was painted, it also asks for hips that the tagger had found. Click it, paint them on the frame that opens and press `T`. Only that stretch is tracked.
- A chip such as **Track the hand** or **Track the penis** on an action means that no run follows that part there. Click it, accept or correct the suggested part and press `T`. On fellatio, the penis is the only part needed. The chip says **Track the head** only if the shaft was tracked and then lost.

A painted torso, hand or head that is lost gets no `?`, so watch these parts while the shot plays. If the line goes flat where an arm or another body passes in front, set the source to **Flow timing**. [Something passes in front of a part](fix-tracking.md#something-passes-in-front-of-a-part) has the steps.

If the picture shows that the run is right, right-click the `?` and pick **Checked: hide this "?"**. A right-click on the chip removes it.

## Track one part

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Track part**  
> Key: `Ctrl+T`  

**Track part** follows the outline of one painted part with SAM. Use it when the visible length of the shaft is the only sign of depth, as in an X-ray view, or for a part that changes its shape.

1. Paint the part on a frame where it is whole.
2. Press `Ctrl+T`.
3. If several parts are painted, pick one in the menu. With the Groups tool open, the selected part is taken without asking.
4. For a shaft, go to a frame where it is fully out and press `Alt+1`.
5. Go to a frame where it is hilted and press `Alt+2`.

If another body crosses in front of the part, its outline shrinks and the script shows a stroke that is not there. Use `T` for such a shot.

If a run already plays there, such as the one of **Flow track**, the part is added to it and the strokes stay as they were. To play the new part, right-click the run piece, open [**Source**](tracking-reference.md#sources) and pick **Shaft** or a row under **Parts**. Without a supported card, Track part follows the motion inside the part's box instead of its outline. It then makes a run of its own, which plays at once in place of the earlier one.

## Script without a supported card

**Flow track**, the corrections, Autorange and the modifiers run on every PC, so a script can be finished without `T`. Only the shots that Flow gets wrong take more work by hand.

1. In the Shots tab, press **Detect**, correct the cuts, and press **Flow track**. The motion is measured on the processor, which takes longer than on a card.
2. Play each shot and press `F` where the line runs backward. If it turns over partway, press `K` there and then `F` on the wrong side.
3. Press `Alt+2` on a frame that is fully in and `Alt+1` on one that is fully out, in the shots where the depth is wrong.
4. Name the acts with `Shift+K`, because **Describe** needs a card. Then turn on [Autorange](autorange.md), which takes the depth of each act from its name.

If a shot follows the wrong motion, such as a tail, let the tracker look at one part alone:

1. Press `Tab` and paint the part that makes the stroke.
2. Press `Ctrl+T`. **Optical flow (box)** follows everything that moves inside the box around the part, so choose a part with little else around it.
3. Play the shot. If the Flow line was better, press **Use here** beside its run in the **Tracking** panel.

For a shot where neither fits, [record the strokes live](editing.md#record-live) or [place the turns](editing.md#place-points).

> **See also:** [What works without a card](requirements.md#without-a-supported-card)

## Track every action

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Track every action**  
> Key: `Shift+T`  

**Track every action** lists the actions of the whole video and what will be tracked for each one. Use it when several shots are painted and the PC can work on them in one go. Paint the parts of each action first, on at least one of its shots.

1. Press `Shift+T`.
2. Read the list. **Done** means that a run is already there, and **Skip** means that the shot is left out.
3. Where a row says **Needs paint**, press **Go there** and paint the part.
4. Press **Run**, which shows the number of jobs. They run one after the other.

`Esc` lets the running job finish and then stops. Another `Esc` stops at once. If something is selected on the timeline, the first press only clears the selection. **Stop tracking** in the Track menu always works.

**Force re-track (done shots too)**
: Also tracks the shots marked **Done**. Off by default. Turn it on after a change of a tracker setting that every shot should get.

Check every shot afterwards. The direction of a run cannot be read from the picture reliably, and a wrong one plays against the video.

## Track a shot again

When a shot already has a run with painted parts, `T` tracks only what is new.

| What you changed | What `T` does |
|---|---|
| A part was added | Tracks that part and adds it to the run |
| The outline of a part was changed | Tracks that part again |
| Nothing | Tracks nothing, and a message says **Nothing new to track** |
| A tracker setting or the cuts of the shot | Tracks the whole shot again |

If a part is turned off with the eye or deleted, the run leaves it out at once, without `T`.

A new track keeps the direction, the source, the anchors and the other adjustments of the shot. `Ctrl+Z` brings the earlier run of the same tracker back. To go back to the Flow draft, press **Use here** on the Flow run in the **Tracking** panel.

If the run is bad because of the frame, delete the parts, [paint a better frame](painting.md#pick-the-frame) and press `T`.

## What the script plays

Each run is a colored piece in the strip under the stroke lane. The piece shows which run plays in that stretch.

![The stroke lane of the Track tab, with numbers from 1 to 6](img/tracked-lane.png)

| | What it is |
|---|---|
| 1 | The stroke line, which is what plays |
| 2 | The triangle on the Shots row marks a painted frame |
| 3 | The line under a shot is dashed while the shot is live, and solid when it is baked |
| 4 | The run piece. A right-click opens its menu, and a double-click its controls in the Inspector |
| 5 | The direction, **as tracked** or **flipped**. A narrow piece shows only `↕`. A click turns the shot over |
| 6 | The controls of the run: its source, what it is measured against, and its size |

When more than one run covers a shot, the newest **Fusion** run plays. The others are kept. To play one of them, open the **Tracking** panel in the left dock and press **Use here** beside the run. This is also the way back to the Flow line, if a shot was better before it was painted.

The **source** is the signal that the strokes come from. Pawscript picks it, and most shots never need a change.

- **Fused** follows the parts together. It is picked when the run has two or more parts and at least one that you painted held through the shot.
- **Flow timing** takes the turns from the motion of the whole picture. It is picked when nothing was painted, when the run has only one part, or when the painted parts were lost. A toy painted alone is the exception: the shot plays the depth that SAM measured on the toy.

If the strokes have the wrong rhythm, right-click the piece, open **Source** and hold the pointer on a row to preview it. [Compare the sources](fix-tracking.md#compare-the-sources) shows how to choose, and the [reference](tracking-reference.md#sources) lists all of them.

## Direction

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Flip at the playhead**  
> Key: `F`  

The tracker cannot tell in from out, so check the direction in every shot.

[![The line goes up while the rod goes in. F is pressed, and the line turns over](img/loop-flip.webp)](img/loop-flip.mp4)

- `F` flips the shot at the playhead. Pressed again, it flips it back.
- If the direction turns over in the middle of a shot, press `K` there and then `F` on the wrong side.

[Correct the direction](fix-tracking.md#correct-the-direction) covers the harder cases.

## Split a run

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Direction, splits and anchors > Split the run at the playhead**  
> Key: `K`  

A split cuts the run at the playhead into two pieces. Each piece has its own direction, source and settings, and both use the motion that is already tracked. Use it where the stroke changes hands inside one shot, or where the direction turns over.

[![A run is split, and the second piece is set to follow another part](img/loop-split.webp)](img/loop-split.mp4)

For example, the penis slips out at second 8 and the hand goes on:

1. Go to the frame where it changes and press `K`.
2. Right-click the piece on the right and open **Source**.
3. Hold the pointer on a row, such as the hand under **Parts**. The lane shows the line that it would play.
4. Click the row that turns where the picture turns.

If the hand is not in the list, paint it on a frame of that piece and press `T`. The new part is added to both pieces.

The split lands on the point of the line that is nearest to the playhead, so no stroke is cut in half. It does not add a cut to the Shots row. If the picture itself changes to another view there, add the missing cut in the Shots tab and track again.

## Depth

A tracked shot is scaled to its own deepest and highest stroke. A shot with only short strokes can then come out too deep. Make it shallower with [Autorange](autorange.md), which sets how much of 0 to 100 each act uses, or with an **Amplitude** modifier.

The keys below work at the playhead. Keep the pointer over the video, because the playhead follows it over the lanes.

### Anchors

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Direction, splits and anchors**  
> Key: `Alt+0`, `Alt+9`, `Alt+2`, `Alt+1`, `Alt+M`  

An anchor marks the frame where a stroke turns. A depth mark also says how deep it is there. The strokes before and after the frame move with it.

| Key | The frame is | Take it when |
|---|---|---|
| `Alt+0` | The bottom of a stroke | A turn is early, late or missing, or the shot runs the wrong way |
| `Alt+9` | The top of a stroke | The same, for a top |
| `Alt+2` | Fully in, position 0 | The strokes never get down to 0 |
| `Alt+1` | Fully out, position 100 | The strokes never get up to 100 |
| `Alt+M` | In the middle, position 50 | The stroke is at the wrong height halfway |

`Alt+0` and `Alt+9` leave the depth as it is. `Alt+2` and `Alt+1` scale the shot so that it reaches 0 or 100. An anchor is a triangle on the lane, and a depth mark is a diamond.

![The stroke lane with a triangle under a bottom, a diamond on a top and a triangle over a top](img/anchor-marks.png)

*From the left: a bottom anchor, a depth mark for fully out and a top anchor.*

[![The depth is set on a frame that is fully in, and the line moves down to 0](img/loop-anchor.webp)](img/loop-anchor.mp4)

The same key on the same frame takes a mark off. Play the strokes after it as well. If they now lie flat at 0 or 100, take it off. [What an anchor does](fix-tracking.md#what-an-anchor-does) has the details, including the two marks of a shaft.

### Re-normalize

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Direction, splits and anchors > Re-normalize at the playhead**  
> Key: `Shift+N`  

`Shift+N` scales each side of the playhead to the full range on its own. Use it where a few long strokes leave the rest of the shot too small. It makes short strokes longer.

## Live and baked

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Bake**, **Track > Bake and export > Unbake: the run plays live again**  
> Key: `Shift+B`  

A run is live until its shot is baked. A flip, an anchor or any other change to a live shot shows in the script at once.

**Bake** (`Shift+B`) makes the points of the selected shots fixed, or those of the shot at the playhead if nothing is selected. Bake a shot when it is right and no later track should change it. **Unbake** makes the shot live again. On the Shots row, the line under a live shot is dashed and the line under a baked shot is solid.

Publish and Export write both, so a script can be finished without baking. [Editing by hand](editing.md#editing-by-hand) works on live and baked shots.

## Next

- [When a track is wrong](fix-tracking.md): find the fault by what it looks like.
- [Modifiers](modifiers.md): add throbs, slaps and holds to the strokes.
- [Review](review.md): check the whole script before it is published.

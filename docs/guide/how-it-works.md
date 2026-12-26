# How it works

Pawscript measures the motion in a video and turns it into a script. This page follows one stroke from the picture to the finished file, and names the points where a person decides.

[![A video opens, its shots are found, the parts are painted, and the tracked line plays with the picture](img/loop-overview.webp)](img/loop-overview.mp4)

All of it runs on your PC. [What goes online](offline.md) lists the few connections there are.

## From picture to stroke

![The six stages between a video and a script, in one row from left to right](img/how-steps.png)

| | Stage | What happens there | Who does it |
|---|---|---|---|
| 1 | Shots | The video is divided where the picture cuts to another view | **Detect**, and you correct it |
| 2 | Parts | The things that make the stroke are painted and named on one frame | You. The quick pass skips this |
| 3 | Motion | Points, masks or the whole picture are followed from frame to frame | The tracker |
| 4 | One stroke | The motion of all parts is mixed into a single line | The tracker, and you can change the mix |
| 5 | Turns | The line becomes script points at the places where it turns | Pawscript |
| 6 | Check | Direction and depth are corrected, modifiers are added, the script is published | You |

The stages stay connected after the track. If the mix is changed in stage 4, the turns are placed again at once, and the video is not read a second time.

## What a script is

A funscript is a list of positions over time. Position 0 is fully in and 100 is fully out. A point at 1200 ms with position 0, followed by one at 1650 ms with position 100, tells a device to move all the way out in 450 ms.

The device draws the line between the points by itself. Tracking therefore has to answer two things for each stroke: the moment it turns, and how far it went.

## Finding the shots

> **Reference**  
> Tab: **Shots**  
> Panel: **Shots**  
> Menu: **Track > Runs, ranges and shots > Detect shots**

[![Detect runs, and the cuts appear on the Shots row](img/loop-detect.webp)](img/loop-detect.mp4)

**Detect** compares each picture with the one before it, on a copy that is 160 pixels wide. The two pictures at a cut differ far more than their neighbors do. A fast stroke also changes the picture a lot, but it does so again and again. Detect therefore takes a jump as a cut only when it is at least three times as large as the largest recent change.

Inside a fast loop every change is large, so a second test compares the picture with those of the last 1.5 seconds. A stroke brings back a picture that was there before, while a cut brings a new one. Fades, dissolves, black pictures and stills have tests of their own.

With **Live action** on, a cut has to be a jump of the whole picture between two steady stretches. Dissolves and stills are not looked for then.

The tracker starts over at every cut, because nothing it followed before the cut is in the same place after it. A false cut in the middle of a stroke breaks that stroke. A missing cut leaves the points of one view on the picture of another. This is why the cuts are corrected before tracking.

> **See also:** [Shots and cuts](timeline.md#shots-and-cuts), [Find the cuts in animation](animation.md#1-find-the-cuts)

## The quick pass: Flow

> **Reference**  
> Tab: **Shots**  
> Panel: **Shots**  
> Menu: **Track > Runs, ranges and shots > Flow track: the whole video**

**Flow track** reads the motion of the whole picture. It does not know what is in the picture, and nothing has to be painted for it.

![Flow: every square of the picture has a motion, and the strongest pattern becomes the stroke](img/view-flow.png)

*Each arrow shows where a square moves within two frames. The orange squares move together through the whole shot, and their motion is the line at the right.*

For each shot it takes these steps:

1. The picture is reduced to a width of 160 pixels.
2. The motion from each frame to the next is measured and averaged over small squares.
3. The motion that most squares share is taken as the camera and removed.
4. The squares that move together over the whole shot form a pattern, and the strongest pattern is taken as the stroke.
5. Its speed is added up into a position, and slow wander is taken out.

The strongest motion is usually the stroke. When a tail, the hair or the bed moves more than the stroke does, Flow follows that instead. It also cannot tell one body from the other.

With **Live action** on, the strokes are read in another way. The picture model looks at 15 pictures of each second, and small networks trained on scripts made by people read the turns and the depth from what it sees. On 3D animation the same model only checks the direction, and it turns a shot over when it is sure that the shot came out upside down. Both need a supported graphics card and the model V-JEPA 2.1.

[![Flow track runs, and the line grows over the whole timeline](img/loop-flow.webp)](img/loop-flow.mp4)

> **See also:** [Flow track](tracking.md#flow-track), [Live action and the picture model](tracking-reference.md#live-action-and-the-picture-model)

## The careful pass: Fusion

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Fusion track**  
> Key: `T`

**Fusion track** follows the parts you paint and mixes their motion into one stroke. It takes longer than Flow and needs a supported graphics card.

### Painting says what matters

[![A brush goes over the rod, its outline snaps to the edge, and it gets a name. The sleeve follows](img/loop-paint.webp)](img/loop-paint.mp4)

A painted part tells the tracker where to look, and its name says whose part it is. Two or three parts on a single frame are enough for most shots. The tracker starts at that frame and works to both ends of the shot, so the frame should show each part whole and uncovered.

[Painting parts](painting.md) shows how to choose the frame and the parts.

### Points

Fusion lays 512 points over the picture, unless **Points** is set to another number. Each painted part gets at least 16 of them, and a bigger part gets more. The model TAPNext++ then looks at each new frame and gives two answers for every point: where it is now, and whether it can be seen.

Many points are used because single ones fail. A hand passes in front, or a patch of plain skin has nothing to hold on to. If a few points of a part are lost, the rest still show how the part moves. Points that stay hidden are given up, and empty places get new ones while the shot runs.

### Masks

A mask is the outline of a part, drawn again on every frame by the model SAM 2.1. Points show where a part goes. A mask shows how its shape changes, which points cannot do for a part that disappears into something else.

In a shot of a penetration, the depth of the penis is read this way. As it goes in, less of it is visible. The visible length, compared with the full length seen elsewhere in the shot, gives the share that is inside. **Track part** (`Ctrl+T`) follows a single part by its mask alone.

### The tracker's view

[![The picture fades to solid shapes with points on them, the stroke line runs below, and the picture returns](img/loop-tracker-view.webp)](img/loop-tracker-view.mp4)

*The same frames as a person sees them and as the tracker does. The mix described below is worked out from the shapes and the points.*

In the Track tab, a finished run is drawn over the video. The stroke that comes out of it is on the lane below.

![A tracked frame with the outlines, points and centers of two parts and the stroke axis drawn over it, and the stroke on the lane below](img/how-tracker-view.png)

| | On the picture | What it is |
|---|---|---|
| 1 | Dashed outline | A painted part, in its own color |
| 2 | Small dots | The points of that part that can be seen on this frame |
| 3 | Label and cross | The name of the part, and its center |
| 4 | Dashed line | The stroke axis, the direction that counts as in and out |
| 5 | Column at the left | The parts, with how much each one moves and how closely it follows the stroke |
| 6 | Line on the lane | The stroke that comes out |

[What the tracker sees](tracking-reference.md#what-the-tracker-sees) lists every layer and the button that hides it.

### The camera

When the camera pans, everything in the picture moves with it. The points that otherwise stand still show the path of the camera, and that path is subtracted from the motion of the parts. Two parts measured against each other need no such correction, because the camera moves both by the same amount.

### One stroke from many parts

> **Reference**  
> Tab: **Track**  
> Panel: **Inspector > Adjust > Fusion**

Fusion does not pick one part. It compares **relationships**: one part against another, one body against the other, or a part on its own against the picture.

![Four thin lines with their shares, and the one stroke they are mixed into](img/how-mix.png)

*One shot of the sample project. The rod measured against the sleeve counts the most, with 94 %. The sleeve stands still in this shot, so it counts nothing.*

Each relationship gets a share of the mix. The share is worked out again along the shot, so a part that is covered for a moment hands over to the others. A relationship counts more when:

- its motion repeats like a stroke;
- its motion is clearly larger than the tremble of the points;
- its parts are in view and firmly tracked;
- it turns at the same moments as the other strong ones;
- the action marked on the Actions row usually comes from it.

The clearest strong relationship gives the line its shape, together with those that move the way it does. The others fill in where it cannot be seen. Averaging all of them would blur strokes that have different shapes.

If fewer than two painted parts held through the shot, the turn times come from the motion of the whole picture, as in Flow. This source is called **Flow timing**. A toy painted alone plays its own depth instead.

Every share is shown and can be changed. [Fusion](tracking-reference.md#fusion) describes the pad, the bars and **pin**.

[![The handle of the fusion pad is dragged, and the line changes with it](img/loop-mix.webp)](img/loop-mix.mp4)

### How much each part counts

![A figure in a push-up, with the share of each painted part written beside it](img/pushups-shares.webp)

*The shares of one real track. The rest, 8 %, goes to **Tracker's choice**, the one signal that the tracker picked itself.*

The painted parts of one character describe one body. They do not count equally in it:

- The torso and the thighs count in full.
- The head, the hands, the feet and the tail start at a fifth of that. One that moves in step with the body can rise to half.
- A part that moves on its own, or not at all, counts for less.

If only one character is painted, two readings can share the lead. One is the body against the camera, and the other is a hand or a foot against the body. In the picture, the hand stays on the mat. The distance from it to the body changes with every push-up, so the hand gets 14 % as the fixed point of that reading.

Pawscript has no rule for a limb that is planted. It does not know that a hand holds weight or that an elbow bends. The **Skeleton** overlay (`Shift+Y`) is a drawing over the painted parts, and no stroke is read from it.

## From a line to points

![A line with a dot for every frame and a ring at each turn, and the script with a point at each of those turns](img/how-turns.png)

The mixed line has a value for every frame. A script made of all of them would be jerky on a device, so only the points that matter are kept.

1. The line is smoothed a little, which removes tremble.
2. Each place where it turns around is found. A turn that is tiny next to the strokes around it is dropped.
3. The exact moment of each turn is placed between two frames where the line shows it.
4. The shot is scaled to its own deepest and highest stroke.
5. A point is added between two turns only where a device would otherwise leave the tracked motion.

[Autorange](autorange.md) and the [modifiers](modifiers.md) are layers on top of these points. If a shot is flipped or tracked again, they are worked out again on the new strokes and do not have to be set a second time.

## Why a person still checks

A tracker measures motion in a flat picture. Some things are not in that picture, or cannot be read from it reliably.

| What the tracker cannot know | What you see | What settles it |
|---|---|---|
| Which way is in | The line goes up while the body goes in | `F` turns the shot over |
| How deep a stroke is | A shallow shot comes out as deep as a deep one | A depth mark (`Alt+2`), or [Autorange](autorange.md) |
| Which motion you want | The script follows a tail or the hips | Painted parts, or another [source](fix-tracking.md#compare-the-sources) |
| What is covered | A `?` on the shot, or hatching on the lane | A second painted frame |
| What lies between two drawings | A fast loop has few pictures for each stroke, and turns land a little off | One good pass laid over the [loop](timeline.md#loops), or [points set by hand](editing.md#place-points) |

![The same strokes three times under the same four frames: right, upside down, and turned over halfway](img/directions.png)

*The first row is right. The second needs `F`. The third needs `K` at the change, then `F` on the wrong side.*

The turn score puts these limits in numbers. It compares the turns of a script with those of a script made by a person, and 1.00 is a perfect match. The table has the scores of an untouched quick pass. The live action score is from 32 clips of the six videos of a public benchmark, which Pawscript never learned from. The animation scores are from 18 other videos that it was never tuned on.

| Videos | Turn score |
|---|---|
| Live action, 32 clips from six videos | 0.82 |
| 3D animation | 0.57 |
| 2D animation | 0.43 |

A lower score means more turns to correct, so an animated video usually needs more painting than a filmed one. Nothing was painted or corrected for these scores, because the quick pass is only the start of a script. [When a track is wrong](fix-tracking.md) puts the usual faults in order of the time they take, and the first one is a single key.

Corrections are kept. If a shot is tracked again, it keeps its direction, source, anchors, depth marks and settings. The earlier run stays in the **Tracking** panel and can be put back.

## The models

A model is a file of numbers that turns pictures into measurements. Pawscript uses the ones below. They are downloaded once and then run on your graphics card.

| Model | Made by | What it gives back | Used by |
|---|---|---|---|
| TAPNext++ | Google DeepMind | Where each point is, and whether it is visible | **Fusion track** |
| SAM 2.1 | Meta | The outline of a part | **Track part**, the depth of a part, the edges of painted parts |
| Hydra 3.5 | RedRocket | What is in the picture, and roughly where | **Describe**, **Suggest** |
| V-JEPA 2.1 | Meta | A description of the motion, read further by Pawscript's own networks | **Flow track** on live action and 3D animation |

The models do not change while you work, and your videos do not train them. Only the suggestions of **Suggest** learn from you: they use the parts you paint and accept. What they learn is stored in [a folder on this PC](files.md#the-app-data-folder).

## Next

- [Quick start](quick-start.md): make a first script in nine steps.
- [How fast it is](speed.md): how long each pass takes, and how to make it faster.
- [Tracking](tracking.md): which pass to use for which shot.

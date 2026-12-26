# Script a live action video

This page takes one filmed video from the file to the published script, act by act.

Filmed footage has long takes, a camera in the hand and contact that the camera cannot see. In return it needs less painting, because a picture model reads the strokes and their depth from the video when **Live action** is on. If this is your first script, start with the [Quick start](quick-start.md).

## The example

`clip.mp4` is 25 minutes long, filmed by hand, with three cuts. The table is the plan for it: two stretches are painted, and the rest is corrected.

| Time | What it shows | What it gets | Where |
|---|---|---|---|
| 0:00 | Talking | The action **Idle** | [Step 3](#3-name-the-acts) |
| 1:10 | A blowjob, the shaft in view | The first script, turned over with `F` | [Step 4](#4-make-the-first-script) |
| 6:40 | They change position | A cut on both sides, **Idle** | [Steps 2](#2-find-the-cuts-and-divide-long-takes) and [3](#3-name-the-acts) |
| 7:05 | Penetration from the side | The first script, as it is | [Step 4](#4-make-the-first-script) |
| 13:20 | The camera goes to a face | A cut on both sides, cutaway | [Step 5](#contact-that-is-hidden) |
| 13:50 | Penetration from behind, a thigh over the contact | Both torsos painted, `T`, a second painted frame | [Step 5](#contact-that-is-hidden) |
| 19:30 | Riding, with strokes that shrink from 21:00 on | The first script, `Shift+N` at 21:00 | [Step 6](#6-correct-the-depth) |
| 23:40 | A handjob and the climax | Penis and hand painted, `T`, **Orgasm** and three spurts | [Steps 5](#5-decide-where-to-paint) and [8](#8-finish-and-publish) |
| 24:35 | The bodies at rest | **Ending**, **After** | [Step 3](#3-name-the-acts) |

On an NVIDIA RTX 4090, finding the cuts runs at about 10 times real time and **Flow track** at 37 times. For these 25 minutes that is about three minutes for both. [How fast it is](speed.md) has the other steps.

## 1. Turn on Live action

> **Reference**  
> Tab: **Shots**  
> Panel: **Shots**  

> **Note:** Turn it on before **Detect** and **Describe all**. The switch does not change cuts and strokes that are already there. If it was turned on later, run both again, and then **Flow track**. The message that shows names only **Detect** and **Flow track**.

**Live action**
: Tells Pawscript that the video is filmed. It changes what is looked for and how the strokes are read, as in the table below. It belongs to the project, and undo takes it back. Leave it off for drawn and rendered animation.

![The Shots panel with Live action on, Camera on Moving, and Merge to one shot beside the switch](img/live-action-switch.png)

| | Off | On |
|---|---|---|
| **Detect** | Finds cuts, the camera of each shot and loops | Finds hard cuts only |
| **Flow track** | Reads the motion of the picture | Reads the strokes and their depth with the picture model |
| A shot with nothing painted, after `T` | Takes the turns from the motion of the picture | Takes the strokes of the picture model |
| Loops and held drawings | Looked for | Not looked for |
| A stretch where the tagger sees no act | Gets a `?`, and its strokes play | Stays empty, and no strokes play |

The picture model needs a [supported graphics card](requirements.md#graphics-cards) and the model **V-JEPA 2.1**. Its row in Settings (`Ctrl+,`) under **Models** shows whether it is installed. Without either, **Flow track** still works, but it reads the motion of the picture as it does on animation, and more shots come out with the wrong depth.

### Set the camera

**Camera**
: Sets the [camera type](timeline.md#camera-types) of every shot at once. It appears under the switch.

| Choice | For | What **Fusion track** does with the camera's motion |
|---|---|---|
| **Static** | A camera on a stand | Finds none to take out |
| **Moving** | A camera in the hand. The default | Takes it out |
| **POV** | A camera held by the one who gives. The shots become **POV top** | Keeps it in, because it is part of the stroke |

If one shot differs, right-click it and pick its type under **Camera**. That shot keeps its type when the choice for the whole video changes later.

The choice alone does not correct a shot whose line follows the camera. If that shot gets painted, paint both parts that make the stroke. The camera moves both of them, so the distance between them shows the stroke only.

[![A camera in the hand sways and zooms, and the line under the picture keeps to the strokes](img/camera-film.webp)](img/camera-film.mp4)

*The rod is painted as the Top's penis and the sleeve as the Bottom's torso. The dashed line is the motion in the picture, the blue line the script.*

[When the camera moves](fix-tracking.md#when-the-camera-moves) has the steps, also for a camera that circles the bodies.

## 2. Find the cuts and divide long takes

1. Press **Detect**. A video from one camera can come out as a single shot, which is right if nothing was cut.
2. Play the video at a higher speed and correct the cuts. In the Track tab, `]` is faster, `[` is slower and `\` is normal speed.
3. In the Shots tab, go to each change of position or act and press `K`.

A cut at a change of position is not a cut in the picture. It is still useful, because every shot has its own direction, source and settings, and `F` then corrects one position and leaves the others alone.

Good places for such a cut are:

- the last frame before the pair comes apart;
- the first stroke of the new position;
- a change from penetration to a blowjob or a handjob;
- the point where the camera walks to the other side.

The stretch between two positions becomes a shot of its own, which step 3 marks as a rest. Cuts can also be added after **Flow track**, and its strokes follow them without a new pass.

**Merge to one shot**
: Joins every shot into one and keeps the painted parts, the actions and the runs. The button is beside the switch while **Live action** is on and the video has more than one shot. Use it when a filmed video was cut into many pieces that are not real cuts, and then set the cuts by hand.

## 3. Name the acts

Press **Describe all**, or add each act with `Shift+K` on its first frame. Then check these three things:

- **Empty stretches.** Where the tagger sees no act, no strokes play. If something happens there, extend the action beside it or add one.
- **A `?`.** The tagger was unsure what happens. Click it and name it; the strokes play under it meanwhile.
- **Changes of position.** Set **Idle** where the pair moves and nothing is inside. If the penis stays inside during the change, leave the action running over it, because an **Idle** there moves the script all the way out.

For the rest after the act, right-click the shot, open **Ending** and pick **After**. Slow strokes play there and fade out.

## 4. Make the first script

> **Reference**  
> Tab: **Shots**  
> Menu: **Track > Runs, ranges and shots > Flow track: the whole video**  

1. Press **Flow track** in the Shots panel. The Track tab opens, and the status bar shows the time left.
2. When it is done, play some strokes of each shot.
3. Press `F` in each shot where the script goes out while the picture goes in.
4. If the direction turns over inside a shot, press `K` on that frame in the Track tab, then `F` on the wrong half.

[![F turns over a shot that runs backward](img/loop-flip.webp)](img/loop-flip.mp4)

The strokes of the picture model carry no mark of how sure they are, so every shot needs a look. Without the model, the lane is hatched where the reading is unsure. **Go to the next low-confidence stretch**, in the Track menu under **Runs, ranges and shots**, then goes from one such place to the next. A hatched stretch can still be right. If it is, right-click it and pick **Checked: hide this**.

> **Tip:** Correct the direction in the whole video before anything else. It costs one key for each shot, and depth cannot be judged on a shot that is upside down.

## 5. Decide where to paint

Painting replaces the strokes of the picture model on that shot, even if only one part is painted. The result is better in some shots and worse in others, so paint only where the first script is wrong.

| The shot | Use |
|---|---|
| The count and the turns are right | Nothing. Correct the direction and the depth |
| A close-up with both parts in view, and strokes are missing | Paint both parts and `T` |
| A handjob where the script follows the body | Paint the penis and the hand, then `T` |
| A blowjob where the script follows the body | Paint the penis, press `T`, then set the [source](fix-tracking.md#compare-the-sources) to **Shaft** |
| Two pairs or a group | Paint the pair the script follows, then `T` |
| The contact is hidden, and the first script is wrong | Paint the hips of both, see [below](#contact-that-is-hidden) |
| The shot is dark, blurred or far away | Leave it unpainted. The tracker has no detail to follow |
| One slow push or pull | **Push in** or **Pull out**, see [Modifiers](modifiers.md#a-slow-pull-out-in-stages) |

With two or more painted parts, the shot plays **Fused**, which follows the painted parts. With one, the turn times come from the plain motion of the picture. For that reason, paint two parts where the act has two.

In a blowjob, the penis alone is enough, because the length that still shows is the stroke. That length plays only after the source is changed. Right-click the run piece, the colored bar under the stroke lane, open **Source** and pick **Shaft**.

Skin has few marks to follow. Paint where there is some detail, such as a crease, a tattoo or the edge of a shadow that moves with the body. In a take of several minutes, go to a second frame after the bodies have shifted, press **Paint here**, and paint the parts again there.

After `T`, compare the shot with the first script, which is kept. If it was better, find its **Flow track** run in the Tracking panel and press **Use here**.

> **Note:** Suggested parts do not count as painted until they are accepted. Until then, the shot keeps the strokes of the picture model.

### Contact that is hidden

From behind or from the side, a thigh or a hand often covers the penis, but the hips still show the stroke.

[![A gray panel hides the middle of the picture. A block above it and a block below it are painted, and the line follows the distance between them](img/hidden-film.webp)](img/hidden-film.mp4)

*Only the two bodies are painted. The line is the distance between them.*

1. Go to a frame where both bodies are in view.
2. Paint the Top's **torso** over the hips and the Bottom's **torso** near them. Leave out the thigh or the hand that covers the penis.
3. Press `T`.
4. Set `Alt+0` on a frame where the hips touch and `Alt+Shift+0` on one where they are furthest apart.

If only the base is hidden and the rest of the penis shows, paint that part instead of the Top's torso. See [The base is not in view](painting.md#the-base-is-not-in-view).

[When the contact is hidden](painting.md#when-the-contact-is-hidden) shows what happens if the cover itself is painted. If something covers a part for a second or two only, see [Something passes in front of a part](fix-tracking.md#something-passes-in-front-of-a-part).

If the camera goes to a face for some seconds, the strokes can go on until it comes back:

1. Go to the Shots tab. Press `K` where the camera leaves and again where it comes back.
2. Click the shot between the two cuts and press `Alt+C`. Leave the action running over it.

[![A cube takes the place of the rod and the sleeve for 2.5 seconds, and the strokes go on in the same pace](img/cutaway-film.webp)](img/cutaway-film.mp4)

*A test clip. The gray line is the real motion, and the shaded stretch is the cutaway.*

## 6. Correct the depth

In a long take the depth can drift, so that the strokes slowly sit higher or lower on the lane while the bodies do the same thing.

![Wrong: the strokes climb slowly on the lane while the motion stays the same](img/depth-drift-wrong.png) ![Right: a Depth shift that grows over the stretch, and the strokes stay level](img/depth-drift-right.png)

*The dashed line is the strokes before the **Depth shift**. Its look **Sinking in** goes deeper across its span.*

| The shot | Use |
|---|---|
| Not painted, and the depth is off in one stretch | **Depth shift** or **Amplitude** over that stretch (`Shift+A`) |
| Not painted, and the strokes change size from one point on | `Shift+N` at that point. Each side gets a depth scale of its own |
| Painted, playing **Fused** | `Alt+0` and `Alt+Shift+0` on clear frames, one pair every time the depth has moved off |
| The acts have the wrong depth against each other | Autorange (`Ctrl+Alt+R`) |

Anchors work on painted and on unpainted shots. An anchor moves the nearest turn onto its frame and to its depth. If the strokes end short of 0 or 100, the whole shot is stretched to reach it.

Autorange needs the actions named and the directions right. It gives each act its part of 0 to 100, so that a blowjob stays shallower than a deep thrust. If one stretch still sits wrong, drag the [edge of its band](autorange.md#change-one-stretch).

[![The edge of a range band is dragged down, and the strokes under it get deeper](img/loop-autorange.webp)](img/loop-autorange.mp4)

## 7. Work through a long video

A video of 20 to 40 minutes is easier in passes over the whole than minute by minute. Each pass looks for one kind of fault:

1. **Cuts and acts.** Steps 1 to 3 on the whole video.
2. **Direction.** Some strokes of every shot, and `F` where it is wrong.
3. **Missing and false strokes.** The stretches that are flat while the bodies move, the strokes over a still picture, and the hatched places if there are any. Paint in this pass.
4. **Depth.** Autorange, then the acts that still sit wrong.
5. **The climax and the feel.** Orgasm, spurts and other [modifiers](modifiers.md).
6. **One full watch.** From start to end, without stopping.

Press `Ctrl+S` after each pass and type what was done. This makes a [commit](publish.md#commit), and **Checkpoints** in the File menu can bring each of them back. With the status **WIP**, the video stays in **To do** on the Projects page until it is **Final**.

If time is short, spend it on the longest act and on the climax. A pause between two positions can stay empty.

## 8. Finish and publish

1. Set the range over the climax with `I` and `O`, press `Shift+A`, type `orgasm` and press `Enter`.
2. Step to the first frame of each spurt and press `U`.
3. Open the Review tab (`Ctrl+4`). A tick that says **with no points between** shows a stretch that was forgotten, and **Time at rest** is high when there are many.
4. Press `Home`, then `Space`, and watch the video once with the script.
5. Press `Ctrl+Alt+S`. `clip.funscript` is now beside `clip.mp4`.

[![Publish writes the funscript, and the message shows its name and version](img/loop-publish.webp)](img/loop-publish.mp4)

[What makes a good script](good-script.md#check-before-you-publish) has the full list to check before publishing.

## Next

- [Autorange](autorange.md): how deep each act goes, and how to change it.
- [When a track is wrong](fix-tracking.md): the fault by what it looks like, and the key to press.
- [Script an animated video](animation.md): the same job on drawn and rendered footage.

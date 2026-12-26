# When a track is wrong

This page starts from what a bad shot looks like, says why it happens, and gives the key to press first.

For example, a shot plays its line upward while the body goes in. The tracker read the motion correctly and took it the wrong way up. One press of `F` corrects the whole shot.

Play the shot once at full speed before changing anything, and watch the video and the [Stroker view](playback.md#the-stroker-view) together. A rough line can still feel right, and a clean line can run against the picture.

## Find the fault

The keys on this page work in the Track tab (`Ctrl+2`) with the playhead inside the shot. The **run piece** is the colored bar under the stroke lane that shows which track plays there.

A shot that only **Flow track** has done has a single source. Where this page names another one, paint two parts and press `T` first.

### What the line looks like

![Nine short lanes with numbers from 1 to 9. Each shows the right line in gray and a wrong one in color](img/fix-symptoms.png)

| | What is wrong | Do this first | More |
|---|---|---|---|
| 1 | Upside down. The line goes up when the body goes in | `F` | [Upside down](#the-whole-shot-is-upside-down) |
| 2 | Right at first, then upside down | `K` at the change, then `F` on the wrong side | [Turns over partway](#the-direction-turns-over-partway) |
| 3 | Too shallow. The strokes never reach the deep end | `Alt+0` on a frame that is fully in | [Depth](#too-shallow-too-deep-or-drifting) |
| 4 | The depth slowly climbs or sinks | `Alt+0` early in the shot and again near its end | [Depth](#too-shallow-too-deep-or-drifting) |
| 5 | A jump where the picture cuts | `F`, if one side is upside down | [Jump at a cut](#the-script-jumps-at-a-cut) |
| 6 | Small strokes while the bodies are still | Point at a false stroke and press `Shift+X` | [Moves when nothing happens](#it-moves-when-nothing-happens) |
| 7 | Flat or empty while the bodies move | Hold the pointer on the hatched run piece and read the reason | [Holds when something moves](#it-holds-when-something-moves) |
| 8 | The right strokes, all of them early or late | Right-click the run piece, **Source**, **Fused** | [Early or late](#the-strokes-are-early-or-late) |
| 9 | Half of the strokes are missing | Right-click the run piece, **Source**, and try another one | [Missing or doubled](#strokes-are-missing-or-doubled) |

### What else goes wrong

| What you see | Do this first | More |
|---|---|---|
| Every shot is equally deep, also a gentle one | Turn on Autorange with `Ctrl+Alt+R` | [Autorange](autorange.md) |
| A fast part comes out slow, tiny or flat | Right-click the run piece, **Source**, **Flow timing** | [Fast loop](#a-fast-loop-is-flat) |
| The line follows a tail, the hair, a hand or the bed | Right-click the run piece, **Source**, a row under **Pairs** | [Follows a tail or a hand](#it-follows-a-tail-or-a-hand) |
| The outline of the shaft jumps to the balls when the shaft goes in | Paint the balls, or an ignore region on them with `V`, then press `T` | [Paint what is to be ignored](painting.md#paint-what-is-to-be-ignored) |
| The line follows the camera | Paint both parts, then `T` | [When the camera moves](#when-the-camera-moves) |
| The penis comes out of a wall, and a pause halfway plays fully in or fully out | Paint the body that moves on it too, then `T` | [The base is hidden](#the-base-is-hidden) |
| The strokes are shallow in one half of a shot where the camera circles | Paint both parts on a second frame, then `T` | [When the camera circles](#when-the-camera-circles-the-bodies) |
| The line has nothing to do with the picture | Paint on a better frame, then `T` | [Track again](#track-again-from-a-better-frame) |
| Right, then flat where an arm or a body passes in front | Right-click the run piece and set **Source** to **Flow timing** | [Something passes in front](#something-passes-in-front-of-a-part) |
| A `?` lies on the shot | Click it | [A question mark](#a-question-mark-on-the-shot) |
| `F` changes nothing | Read the message | [Upside down](#the-whole-shot-is-upside-down) |
| `T` does nothing or ends in an error | Read the message | [When the tracker fails](#when-the-tracker-itself-fails) |
| The shot got worse after a key or a new track | `Ctrl+Z`, or **Use here** on the earlier run | [What a new track keeps](#what-a-new-track-keeps) |
| Everything is right and it feels flat | `Shift+A` | [Modifiers](modifiers.md) |

### The order to work in

When a shot has several faults, correct them in this order, because each step changes what the next one shows:

1. **Cuts.** Correct a wrong cut first and track the shot again.
2. **Direction.** Press `F`, or `K` and then `F`.
3. **Source.** Compare the lines with the picture.
4. **Depth.** Set the depth marks first, then use [Autorange](autorange.md).
5. **Another track.** Paint on a better frame and press `T`.
6. **Single strokes.** Correct them by hand once the rest of the shot is right.

Steps 2 to 4 take effect at once, without a new track, and they [survive a later `T`](#what-a-new-track-keeps).

> **Tip:** After **Flow track**, begin with the red hatching on the Shots row. The tracker was least sure of those stretches. **Go to the next low-confidence stretch** in the Track menu visits them one after the other, together with the shots that may be upside down.

## Correct the direction

The tracker measures how the parts move, but the picture does not tell it which way is in. Check one clear thrust in every shot. When the body goes in, the line must go down toward 0.

![The same strokes three times under the same four frames: right, upside down, and turned over halfway](img/directions.png)

*The first row is right. The second needs `F`. The third needs `K` at the change, then `F` on the wrong side.*

### The whole shot is upside down

**On screen:** the strokes have the right pace, and every one of them runs the wrong way.

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Flip at the playhead**  
> Key: `F`  

1. Put the playhead in the shot.
2. Press `F`. A second `F` takes it back.

[![F is pressed on a shot that runs backward, and its line turns over](img/loop-flip.webp)](img/loop-flip.mp4)

*One key turns the whole shot over.*

After **Flow track** on 3D animation, a `?` on the Shots row marks a shot that may be upside down. Check those first.

If the line does not change, one of these holds it:

| Reason | Do this |
|---|---|
| An anchor at a bottom or a top, or a depth mark, decides the direction of the shot | Remove it. The flip then takes effect |
| The shot is baked and plays fixed points | Press **Unbake** in the message |
| The points were placed by hand or imported, so there is no track to flip | Select them and press `Shift+I` |
| A modifier such as **Knotting** or **Push in** plays over the shot | Read the message. It names what plays |
| The Groups tool is open and the pointer is on a painted part. There `F` swaps the left and the right side of that part | Move the pointer off the part, then press `F` |

### The direction turns over partway

**On screen:** the first strokes agree with the picture and the later ones run against it. This often starts where the bodies change position or something covers a part.

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Direction, splits and anchors > Split the run at the playhead**  
> Key: `K`, then `F`  

1. Go to the frame where the direction turns over.
2. Press `K`. The run splits into two pieces, each with settings of its own.
3. Move the playhead into the wrong piece and press `F`.

If only a stretch in the middle is wrong, drag along the run piece over that stretch and pick **Flip this stretch**. The flipped stretch is hatched. Drag its ends to fit it, or select it and press `Delete` to remove it.

If the direction turns over again and again, stop splitting and [try another source](#compare-the-sources). If every source turns over, [track again from a better frame](#track-again-from-a-better-frame).

## Too shallow, too deep or drifting

**On screen:** the strokes turn at the right frames, but at the wrong height.

The tracker sees motion and has no measure of depth. It therefore stretches every shot to that shot's own deepest and highest stroke, so a shot of short strokes comes out as deep as any other. A depth mark tells it the true depth of one frame, and the whole shot is scaled to that end. The exception is a filmed video with **Live action** on, where the picture model reads a depth for each stroke.

![Wrong: the strokes turn back at 33 on the deepest frames](img/fix-depth-wrong.png) ![Right: `Alt+2` on one frame takes the same strokes to the bottom](img/fix-depth-right.png)

| What is wrong | Do this |
|---|---|
| The deep end is too high | `Alt+2` on a frame that is fully in |
| The top is too low | `Alt+1` on a frame that is fully out |
| The depth drifts | `Alt+2` on another deep frame, near the end of the shot |
| The strokes shrink or grow from one point on | `Shift+N` at that point. Each side gets a depth range of its own |
| The whole act is too deep or too shallow | Drag its band in [Autorange](autorange.md#change-one-stretch) |
| Only a passage is too strong or too weak | `Shift+A`, then an **Amplitude** for the size of its strokes or a **Depth shift** for their height |
| The strokes of the source **Shaft** are too short | `Alt+1` where the shaft is fully out, `Alt+2` where it is hilted |

### What an anchor does

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Direction, splits and anchors**  
> Key: `Alt+0` bottom, `Alt+9` top, `Alt+2` fully in, `Alt+1` fully out, `Alt+M` middle  

Two kinds of mark go on the frame at the playhead. An **anchor** says that a stroke turns there. A **depth mark** also says how deep it is there.

| | Anchor | Depth mark |
|---|---|---|
| Keys | `Alt+0` a bottom, `Alt+9` a top | `Alt+2` fully in (0), `Alt+1` fully out (100) |
| Take it when | A turn is early, late or missing, a rest has to hold, or the shot runs the wrong way | The strokes stop short of an end |
| The depth | Stays as it is | The shot and its [Autorange](autorange.md) band reach 0 or 100 |
| On the lane | A small triangle beside the line that points at the turn | A diamond at the bottom or the top |

![The stroke lane with a triangle under a bottom, a diamond on a top and a triangle over a top](img/anchor-marks.png)

*From the left: a bottom anchor, a depth mark for fully out and a top anchor.*

[![The depth is set on a frame that is fully in, and the strokes around it move down to 0](img/loop-anchor.webp)](img/loop-anchor.mp4)

*`Alt+2` on one frame. The strokes around it follow.*

What a mark changes depends on what is wrong at its frame:

| At the frame | Anchor | Depth mark |
|---|---|---|
| The turn is early or late | Moves the nearest turn onto the frame. If it was 60 to 140 ms off, that counts as the delay of the whole shot, and all of its strokes move by it. **Fused** moves only the strokes around the mark | The same |
| The stroke runs the wrong way | Turns the shot over. If another mark of the shot fits already, only the part up to half way between the two turns over | The same |
| The stroke is not deep enough | Changes nothing | Takes it to 0 or 100, and stretches the shot until its own deepest or highest stroke reaches that end |
| The stroke is missing | Adds a turn as deep as the nearest one of its kind | Adds a point at 0 or 100 |

- The same key on the same frame takes a mark off.
- A shot can hold several of each kind. Two of the same kind, on the first and the last frame of one rest, hold the line between them. Strokes that lie between two marks stay.
- Right-click an anchor and pick **Set the depth too (fully in)** or **(fully out)** to make it a depth mark, or click it again to go back.
- `Alt+M` puts the middle, 50, on a frame. It is a depth.
- Marks work on every source, from **Fused** to a **Flow track** draft, and a new track keeps them.
- `Alt+0`, `Alt+9` and `Alt+M` work in every tab, and `Alt+1` and `Alt+2` in the Track tab.
- In a project from Pawscript 0.3.0 or earlier, the anchors also set the depth, and they show as diamonds.

In a shot with a measured shaft that plays **Fused**, the first `Alt+2` and the first `Alt+1` set the [two marks of the shaft](tracking-reference.md#the-shaft). They set the depth in the same way, but they show on the shaft strip and not as diamonds. With the source **Shaft**, the two keys only ever set these two marks.

In **Fused**, a mark on a frame that is right already changes nothing. After a mark, play the strokes behind it as well. If they got worse, press `Ctrl+Z` and use a modifier for that passage.

## The script jumps at a cut

**On screen:** the line makes a fast step at the cut.

Pawscript smooths every cut with a **Join**. A jump that is left comes from the shots themselves, most often because one of them is upside down. Look for the cause in this order:

1. Check the direction on both sides of the cut. Press `F` in the shot that is upside down.
2. Check that the cut lies on the first frame of the new picture. If it does not, click it in the Shots tab (`Ctrl+1`) and move it with `,` and `.`, then track the shot again.
3. Check the depth on both sides, and [correct the one that is off](#too-shallow-too-deep-or-drifting).
4. Click the small diamond at the foot of the cut on the stroke lane. Drag the handle **Fade after** away from the cut for a longer transition.

![Wrong: the cut lies three frames late, and the first stroke of the new shot is torn](img/fix-cut-wrong.png) ![Right: the cut lies on the first frame of the new picture](img/fix-cut-right.png)

If a stroke at the cut is not in the picture, point at it and press `Shift+X`. If the Join made that stroke, it stops drawing strokes at this cut, and the points of the shots play there from then on. To undo this later, right-click the diamond and pick **Fill this cut again**.

## It moves when nothing happens

**On screen:** small, uneven strokes over a body that is still, or one stroke in the middle of a pause.

Breathing, flicker and film grain also move the picture. When a shot has little real motion, that tremble is stretched until it looks like strokes.

![Wrong: a trembling line under a held picture](img/fix-tremble-wrong.png) ![Right: the same stretch marked Idle, and the line holds](img/fix-tremble-right.png)

| How much is false | Do this |
|---|---|
| One stroke | Point at it and press `Shift+X`. The line holds through it |
| Small strokes through the whole shot | Double-click the run piece, open **Strokes** in the Inspector and raise **Min stroke** |
| A stretch where nothing should move | Press `Shift+K` where the rest begins and name the action **Idle**. It ends where the next action starts |
| A shot of something else, such as a face | Right-click the shot, open **Cutaway** and pick **Bridged**. See [Cutaways](timeline.md#cutaways) |

A run of **Flow track** or **Track part** has no **Strokes** in the Inspector. The line **Only a Fusion track can be adjusted here** stands there instead. Press `T` first to get them.

If the message after the track said **almost no motion**, do not use the run. The painted part moved less than 3 pixels. Paint the part that does move and press `T`.

## It holds when something moves

**On screen:** the line is flat or empty while the bodies move, and the run piece is hatched there. Hatching means that the run exists and something else plays in its place. The orange and red hatching on the Shots row and the stroke lane is a different one. It marks where **Flow track** was unsure.

![A run piece that is hatched over part of its length, with the tooltip that gives the reason](img/fix-hatched.png)

Hold the pointer on the hatched part to read the reason, then find it here:

| The reason | Do this |
|---|---|
| The shot is tagged **Presenting**, **Spreading**, **Sniffing** or **Idle**. These actions hold still at the top | Correct the action. If strokes belong there after all, right-click the piece, open **Use a run here** and pick the run |
| The gap between two actions, which plays one slow move | Drag the edge of an action over the gap, or pick the run under **Use a run here** |
| A cutaway that has an action. It carries the strokes of the shots around it | If the act itself is on screen, right-click the shot and pick **Not a cutaway** under **Cutaway** |
| A cutaway with no action under it, so nothing plays | Extend the action over it. The strokes then go on through the cutaway |
| The shot is an ending: an intro, an outro, or the time after the climax | Click that word on the shot and pick **None**, then press `T` |
| The shot is blank | Nothing. A blank shot holds the depth before it |
| Baked points play here, or the points were deleted | Right-click the piece and pick **Unbake this piece** |
| The run has no points here | Track the shot again, or use another run |

If the strip is empty, no run is set there. Press `T`, or right-click the strip and pick **Use a run here**.

If nothing is hatched and the line only wavers, the picture may show one slow move instead of strokes. Another track does not help there. Add a [**Tie**](modifiers.md#a-knot-that-goes-in-once), a **Push in** or a [**Pull out**](modifiers.md#a-slow-pull-out-in-stages) over it.

## The strokes are early or late

**On screen:** the number of strokes is right, but the line turns before or after the bodies do. Slow the video with `[` to see it, and press `\` for normal speed.

A common cause is a source that reads the whole picture. If a belly, a breast or a tail swings out of step with the hips, the line can turn with that part.

1. Right-click the run piece and set **Source** to **Fused**, which takes the turn times from the painted parts. If the row is not there, paint two parts and press `T`.
2. If every stroke in the shot is off by the same time, click the shot, press `Shift+A` and add a **Time offset**. A positive value moves the strokes later, and a negative one moves them earlier. Start with 40 ms.
3. If only a few turns are off, put an [anchor](#what-an-anchor-does) on the right frame, or drag their points. See [Editing by hand](editing.md#editing-by-hand).

If the script is right on screen and late on the device, leave the script as it is. Correct the delay under [Adjust the playback](playback.md#adjust-the-playback).

## Strokes are missing or doubled

**On screen:** the body makes two strokes and the line makes one, or the other way around.

| What you see | Do this |
|---|---|
| The count is wrong all through the shot | [Compare the sources](#compare-the-sources) and take the one with the right count |
| Exactly every second stroke is missing | Add **Double strokes** with `Shift+A` |
| Every stroke is there twice | Add **Halve strokes** with `Shift+A` |
| Small strokes are missing between large ones | Double-click the run piece, open **Strokes** in the Inspector and lower **Min stroke** |
| Short strokes are merged | Lower **Min length** in the same place |
| One stroke too many | Point at it and press `Shift+X` |
| One stroke is missing | Double-click the lane to place its points |

**Flow timing** brings its own turn times, so the settings under **Strokes** cannot act on it. A change there moves the shot to the timing of the painted parts, and a message says so.

If more than a few strokes are wrong and no source has them, stop tuning and [track from a better frame](#track-again-from-a-better-frame) once. If that fails as well, place the turns [by hand](editing.md#place-points).

## A fast loop is flat

**On screen:** the bodies move fast, and the line shows long slow strokes, tiny ones or none.

A fast stroke has only a few pictures. At four strokes a second and 24 frames a second, each stroke has six. The parts then jump so far from one picture to the next that the tracker can lose them or merge two strokes into one.

1. Right-click the run piece and set **Source** to **Flow timing**, if another one plays.
2. If the shot also has a run from **Flow track**, right-click the run piece, open **Use a run here** and pick it.
3. If every second stroke is missing, add **Double strokes** with `Shift+A`.
4. If the clip repeats, script one pass by hand. Mark it as a [loop](timeline.md#loops) and lay it over the other passes with `Ctrl+L`.

For a loop, step 4 is often the fastest way and also the most even one. If the passes are tracked but differ from each other, right-click the loop and turn on **Average the passes**.

## Compare the sources

> **Reference**  
> Tab: **Track**  
> Mouse: right-click a run piece, **Source**  

The source is the signal that the strokes come from. One track records many of them at once, so another source needs no new track.

1. Right-click the run piece under the stroke lane and open **Source**.
2. Hold the pointer on a row. The lane shows the line that this source would play.
3. Click the row that turns where the picture turns.

![The Source menu with a small line drawn on each row, and three rows numbered](img/source-menu.png)

| | Source | When to pick it |
|---|---|---|
| 1 | Flow timing | The strokes are steady and one large motion makes them. It is even, but it follows whatever moves most |
| 2 | Fused | Something else in the picture moves as well. It follows the painted parts only |
| 3 | A row under Pairs | The camera or the bed moves. It measures one part against another, so whatever moves both drops out |

A gray row cannot be used in this shot, and its tooltip says why. The [reference](tracking-reference.md#sources) lists every source.

If one half of the shot needs one source and the rest another, press `K` between them. Each piece then takes a source of its own.

[![A run is split with K, and the second piece is set to follow another part](img/loop-split.webp)](img/loop-split.mp4)

*Two pieces of one track, each on its own source.*

If none of them turns at the right frames, the points did not follow the bodies. Track again from a better frame.

## It follows a tail or a hand

**On screen:** the line keeps moving when the hips stop, or it has the rhythm of the tail, the hair, the breasts or a hand.

1. Set the source to a row under **Pairs**, for example the penis against the other body.
2. If no pair fits, set the source to **Fused**.
3. If **Fused** still follows the wrong part, double-click the run piece and unfold **Fusion details** in the Inspector. Press **×** beside the part that disturbs, and the shot leaves it out at once.
4. If nothing useful is painted, paint two parts that make the stroke and press `T`.

[![The handle of the fusion pad is dragged, then the depth is taken from the shaft, and the line changes](img/loop-mix.webp)](img/loop-mix.mp4)

*The mix changes while the shot plays. Nothing is tracked again.*

If the hand is what should be followed, paint the hand. [What to paint](painting.md#what-to-paint) lists the parts for each act.

## When the camera moves

**On screen:** the line rises and falls with a pan, a zoom or a shake, and real strokes are missing.

A pan or a zoom inside a shot is not a cut, so do not cut there.

One part alone moves in the picture whenever the camera does. The distance between two parts stays as it is, because the camera moves both of them. For that reason, paint the part that stands still as well as the one that moves.

In the clip below, the camera is held by hand. It sways, zooms and finds a new framing halfway. The sleeve slides over the rod, and the rod stands still. The rod is painted as the Top's penis and the sleeve as the Bottom's torso.

![Wrong: the source is the rod alone. The rod stands still, so the line draws the path of the camera](img/camera-wrong.webp) ![Right: the same track on Fused, read between the rod and the sleeve. Every stroke is there](img/camera-right.webp)

*One track, two sources. The outlines on the small pictures are the painted parts.*

1. Paint both parts and press `T`. The shot then plays **Fused**.
2. If the line still follows the camera, right-click the run piece, open **Source** and pick a row under **Pairs**.
3. If only one part can be painted, leave the source on **Flow timing**, the default with one part. The strokes of this clip came out right that way too. The part's own **Position** follows the camera.
4. If **Flow timing** follows the camera as well, set [Camera removal](tracking-reference.md#camera-removal) in Adjust to **move**, or to **zoom** for a zoom. The shot then leaves **Flow timing**.

> **Note:** Camera removal reads the camera from the background, so the background needs some detail. On the plain background of this clip it made the line worse. `Ctrl+Z` takes it back.

A run of **Track part** is compared with the motion of the whole picture by itself. If it follows the camera, a message says so and the Tracking panel shows **tracks the camera** on the run.

The [camera type](timeline.md#camera-types) belongs to the whole shot. Set it before `T`, because a new run reads it. With two painted parts, the strokes of the clips in this section stayed the same when the type was changed. **Moving** alone therefore does not correct a bad track.

If the camera moves with the stroke, or one of the two holds it, pick **Rides the stroke**, **POV top** or **POV bottom**. The motion of the picture then stays in.

### When the camera circles the bodies

**On screen:** the strokes are shallow in one half of the shot and full in the other, while the bodies keep the same motion.

The camera arrives at another side of the bodies, and the side that was painted turns out of view. The outline then slides off the part. A second painted frame gives the tracker the new side.

![Wrong: both parts are painted on one frame at the start. The outlines slide off, and the first strokes are almost flat](img/orbit-wrong.webp) ![Right: both parts are painted again halfway. The outlines stay on the parts, and the first strokes have more of their depth](img/orbit-right.webp)

1. Paint both parts on a frame near the start.
2. Go to a frame near the middle, where the bodies show another side. Press **Paint here** and paint both parts again under the same names.
3. Press `T`.
4. If one half is still too shallow, right-click the run piece and set **Source** to **Flow timing**. This clip came out best with it. If something else moves in the picture, compare it with **Fused**.

[![The camera circles the rod and the sleeve, and the two outlines stay on them](img/orbit-film.webp)](img/orbit-film.mp4)

*Both parts are painted twice, at the start and after 7.6 seconds. The dashed line is the motion in the picture.*

Do not pick a row under **Pairs** here. A pair is measured along one direction for the whole shot, and the stroke turns in the picture while the camera goes around. In this clip the pair lost the first strokes and turned some of them over.

The camera type for such a shot is **Turntable**. It keeps the motion of the camera in and does not replace the second painted frame.

## Something passes in front of a part

**On screen:** the strokes are right until an arm, a leg or another body passes in front of a part. There the line goes flat or loses strokes, and afterwards it is right again.

> **Reference**  
> Tab: **Track**  
> Mouse: right-click a run piece, **Source > Flow timing**  

[![A gray bar passes over a rod and a sleeve. The outline of the sleeve slides onto the bar and comes back, and the line keeps its strokes](img/covered-film.webp)](img/covered-film.mp4)

*The points of the sleeve hold on to the bar for a moment and then find the sleeve again. The line keeps its strokes, because it takes the turns from the motion of the whole picture.*

**Fused** follows the painted parts, and a covered part cannot be followed. **Flow timing** reads the whole picture, and a moving body often still shows beside its cover. Both sources are in the same run, so no new track is needed.

1. Right-click the run piece under the stroke lane and open **Source**.
2. Hold the pointer on **Flow timing** and compare the line with the picture.
3. Click it if the strokes go on through the covered stretch.

![Wrong: on Fused, the line lies flat at 0 while the bar covers the sleeve, and two strokes are missing](img/covered-wrong.webp) ![Right: the same track on Flow timing. Every stroke is there, and the first one under the bar is too small](img/covered-right.webp)

*The dashed line is the motion in the clip.*

If something else moves in the rest of the shot, such as a tail or the camera, **Flow timing** can follow that. Press `K` before and after the covered stretch, and set the source on the piece in the middle only.

If the strokes are still missing, there are two more ways:

- Drag along the run piece over the covered stretch, and pick **Use** with the name of the **Flow track**. This works if the video has one, and it takes the strokes of the first pass for this stretch.
- [Place the turns by hand](editing.md#place-points). For a second or two that is a few points.

Paint a second frame only if the line stays wrong after the cover is gone. In this clip the tracker finds both parts again by itself. A second painted frame brought some of the covered strokes back, and made later ones worse.

A `?` can lie on such a stretch, but its absence does not mean that nothing was lost. In this clip there was none after the first track.

If the part is hidden for the whole shot, paint something else. See [When the contact is hidden](painting.md#when-the-contact-is-hidden).

## The base is hidden

**On screen:** the penis comes out of a wall, as in a glory hole. The line runs backward, or it goes to one end while the body waits halfway.

This happens when only the penis is painted. A single part takes its turns from the motion of the whole picture. That motion shows when the body turns, but not where it stops.

![Wrong: only the penis is painted. The line runs backward, and the pause halfway plays fully out](img/wall-wrong.png) ![Right: the penis and the body on it are painted. The strokes and the pause fit](img/wall-right.png)

*The gray line is the real motion, and the blue line is the track. `F` turns the left one over, but its pause then plays fully in.*

1. Paint the visible part of the penis and the body that moves on it. [The base is not in view](painting.md#the-base-is-not-in-view) shows both.
2. Name the action, for example **Fellatio**.
3. Press `T`.

If the other body cannot be painted, the penis alone is enough once its visible length plays. There are two ways to get that:

- Name the action, press `T` and set the [source](#compare-the-sources) to **Shaft**.
- Press `Ctrl+T` for [**Track part**](tracking.md#track-one-part). It needs no action.

Both run the right way and keep the pause near its depth. Check the start and the end of the shot, because both can slide slowly through a rest there. **Track part** can also say that it tracks the camera. If the camera stands still, ignore that message. The large body that moves is the cause.

## A question mark on the shot

A `?` on the Shots row asks for a look. There are two kinds, and the tooltip says which one it is.

![The Shots row with a question mark over a stretch where a part was lost](img/fix-question-mark.png)

| The tooltip says | What happened | Do this |
|---|---|---|
| A part was lost or left the frame | The penis, the balls or the hips that the tagger found were out of view for a second or longer. A painted torso, hand or head gets no `?` | Click the `?`. The painting tool opens on the first frame of the stretch. Paint the lost parts and press `T`, and only that stretch is tracked |
| The shot may be upside down | **Flow track** was unsure of the direction on 3D animation | Click the `?`, play the shot, and press `F` if the line runs backward |

If the picture shows that the shot is right as it is, right-click the `?`. **Checked: hide this "?"** removes the first kind, and **Checked: the right way up** the second. A new track keeps a direction that was checked.

## Track again from a better frame

Track again when no source is right, or when the line has nothing to do with the picture. The tracker starts at the painted frame, so the frame decides more than any setting.

![Wrong: the rod is deep in the sleeve, and only its end can be painted](img/frame-wrong.png) ![Right: the rod is out, whole and sharp](img/frame-right.png)

1. Go to a frame where the parts are whole, sharp and uncovered. [Pick the frame](painting.md#pick-the-frame) lists what to look for.
2. Press `Tab`, delete the old parts with `X`, and paint them again.
3. Press `T`.

Two or three correct parts work better than ten rough ones. For penetration, paint the penis and the **torso** of the Bottom. The strokes are read between the penis and the body around the hole, so the hole itself is not needed. If the penis is hidden for most of the shot, paint both torsos over the hips.

| What happened | Do this |
|---|---|
| The part is lost when a body crosses it, and the line stays wrong afterwards | Go to a later frame, press **Paint here** in the Groups tool, paint it again and press `T` |
| The outline was on the wrong body | Correct the outline and press `T` |
| The part is tiny in the picture | Set **Model input size** to **Auto** in Settings under **Tracking**, then press `T` |
| The bodies change position halfway | Paint a [second frame](painting.md#more-than-one-frame-in-a-shot) after the change |

`T` only tracks what is new. If nothing was painted or changed, it answers **Nothing new to track**. A changed tracker setting or a moved cut tracks the whole shot again. To track it again without a change, right-click the run piece, pick **Delete run** and press `T`.

## What a new track keeps

Tracking a shot again does not undo the work that was done on it. The new run takes over the settings of the run it replaces.

| Kept | What happens to it |
|---|---|
| Direction | Flips, flipped stretches and splits stay |
| Source | Stays, if the new run has it |
| Anchors, depth marks and `Shift+N` marks | Stay on their frames |
| Settings in the Inspector | Stay |
| Modifiers and Autorange | Lie on top of the run and do not change |
| Hand edits | A moved turn moves the nearest new turn in the same way. A larger edit keeps its own points |
| Baked shots | Keep their points. The new run does not play there until the shot is unbaked |

If the new run is worse, `Ctrl+Z` brings the earlier one of the same tracker back. To go back from **Fusion track** to the Flow draft, press **Use here** on the Flow run in the **Tracking** panel.

Check the [hand edits](editing.md#editing-by-hand) after a new track. A larger edit covers the new strokes under it, so delete it if the new track is better there.

## Shots a tracker cannot follow

Some shots give no usable run at all, because the picture is still, the motion is hidden, or the drawing changes from frame to frame. Two tracks from two good frames are enough to know. Then use one of these:

- Mark the shot as a [cutaway](timeline.md#cutaways) and extend the action over it. The strokes of the shots around it then go on through it.
- [Record the strokes live](editing.md#record-live) while the video plays slowly.
- [Place the turns by hand](editing.md#place-points). A short shot needs only a few points.

## When the tracker itself fails

If `T` does nothing at all, open the Track tab (`Ctrl+2`) and put the playhead on a shot. An error stays in the **Tracking** panel until the next job.

| Message | Do this |
|---|---|
| **Nothing new to track** | Every painted part is in the run already. Change an outline, or delete the run and press `T` |
| **Nothing to track** | Every shot in the range is a cutaway, a blank, an ending or an **Idle** action. The message says how to have each one tracked |
| **Busy: wait for the current tracker job** | Wait, or press `Esc` to stop the job |
| **plays nowhere** | The run has no points. Paint a part that moves and press `T` |
| **almost no motion** | The painted part hardly moved. Paint another part |
| **the earlier run still plays** | The new track was stopped early. **Use here** in the Tracking panel plays it |
| **Not enough GPU memory for this job**, or **This needs about … GB of graphics memory** | See [Out of video memory](troubleshooting.md#out-of-video-memory) |
| **Tracking made no progress** | Press `T` again, or track a shorter range. If it repeats, start Pawscript again |
| **Fusion track is off** | The rest of the message says why, such as a driver that is too old. Until that is solved, use **Flow track**, or paint one part and press `Ctrl+T` |
| **GPU trackers off** | The card cannot be used. See [Install and requirements](requirements.md) |
| **Tracking on CPU** | The job runs without the card and takes much longer |
| **The tracker did not start** | Press **Retry**. If it repeats, see [Troubleshooting](troubleshooting.md#tracking-does-not-start) |

> **See also:** [Messages](messages.md), [Troubleshooting](troubleshooting.md)

## Next

- [What makes a good script](good-script.md): what to aim for once the track is right.
- [Editing](editing.md): correct single strokes and points.

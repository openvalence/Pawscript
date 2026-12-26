# What makes a good script

A good script moves the device when the picture moves, the same way and about as far.

This page says what to look for, which key corrects each fault, and what to check before publishing. A shot that runs backward, for example, feels wrong on every stroke, and `F` corrects all of them at once. A single stroke that is a little too short is often not noticed at all.

## What people feel

The headings below are in the order to work in. If the timing is wrong, the right depth does not help.

### Timing

The device has to turn when the bodies turn. When the turns are late, the device still goes in while the picture already comes out, and the stroke that is felt is no longer the one on the screen.

![Wrong: the line turns three frames after the rod has turned](img/feel-timing-wrong.png) ![Right: the line turns on the frame where the rod turns](img/feel-timing-right.png)

The number of strokes counts too. If the picture has two thrusts and the script has one, the shot feels slow. If the script has strokes while the body is still, nothing in the picture explains them.

### Direction

0 is fully in and 100 is fully out, so the line has to go down when the body goes in. A tracker can follow the motion well and still have it upside down. Check the direction of every shot.

![The same strokes three times under the same four frames: right, upside down, and turned over halfway](img/directions.png)

The first row is right. The second needs `F`. The third needs `K` on the frame where it turns over, then `F` on the wrong side.

### Depth and range

Depth is how far each stroke goes and where it lies between 0 and 100. A tracked shot is scaled to its own strokes, so that a shallow tease can come out as long as a deep thrust. If every shot uses the full range, the deepest moment no longer stands out.

![Wrong: a tease, a slow start and the deepest strokes all run from 0 to 100](img/feel-depth-wrong.png) ![Right: the tease stays near the top, the start is shallow, and only the deepest strokes reach 0](img/feel-depth-right.png)

Compare the shots with each other. Teasing stays near the top, a slow start is shallow, and the deepest strokes belong where the video has them.

### Holds, variety and texture

A **hold** is a flat line where the picture rests. Keep it, because a pause makes the next stroke stand out, and strokes over a still picture feel like a mistake.

**Variety** is already in most videos, where the strokes change in length and speed by themselves. If a long shot repeats one identical stroke and the picture does not, something was lost.

**Texture** is what plain strokes leave out, such as a tongue, a slap, a knot or a throb. [Modifiers](modifiers.md) add it. Put them where the picture shows the thing, and leave plain strokes between them.

### What a device can follow

The editor marks a move that is faster than 800 pos/s. That is a full stroke in an eighth of a second, which is about the limit for a body and faster than many devices. A slower device shortens the stroke or arrives late.

Script what the picture shows, up to 800 pos/s, and leave the rest to the player. When Pawscript plays on a device, it holds the script to the speed of the [device profile](review.md#device-profiles). For a player that does not limit the speed itself, [export](publish.md#export) a copy with **Device safe**.

## The usual faults

The table is sorted by what the correction costs. Start at the top, because the first rows correct every stroke of a shot with one or two keys. The keys work in the Track tab (`Ctrl+2`), with the playhead in the shot.

| What it feels like | What to do | It changes |
|---|---|---|
| The device goes out when the picture goes in | `F` | The whole shot |
| It is right at first and then runs backward | `K` on the frame where it turns over, then `F` on the wrong side | One side of the split |
| The strokes ignore the picture, or follow the bed, a tail or the camera | Pick another [source](fix-tracking.md#compare-the-sources) | The whole shot |
| It never gets deep, or never comes out | `Alt+0` on a frame that is fully in, `Alt+Shift+0` on one that is fully out | The depth of the shot |
| Every shot is equally deep | Mark the actions, then turn on [Autorange](autorange.md) with `Ctrl+Alt+R` | The depth of the whole video |
| Every turn is late or early by the same time | Add a **Time offset** modifier | The timing of the shot |
| The strokes are right but too short | Add an **Amplitude** modifier | The length of the strokes |
| It feels flat or like a machine | Add one [modifier](modifiers.md) that fits the picture | The feel of the shot |
| It moves while the picture rests | Mark the rest as **Idle** on the Actions row | That stretch |
| The strokes do not match under any source | Paint on a clearer frame and press `T` | The shot is tracked again |
| One stroke is wrong | Drag its [points](editing.md) | One stroke |

`Shift+A` adds a modifier over the shot you clicked. If the Groups tool is open, close it with `Tab` first, because the same keys work on painted parts there.

[When a track is wrong](fix-tracking.md) lists more faults and their causes.

## Check before you publish

The program finds the faults that can be counted. Only a person can see whether the script matches the picture, so the check has both parts.

### What the program can check

1. Go to the Shots tab (`Ctrl+1`) and scroll the Shots panel down to the list of shots. No shot should say **not tracked**, except the ones left empty on purpose. The message after a publish names the shots that have no script.
2. Look at the warning sign in the status bar. It counts the errors and warnings, such as a move that is too fast or a long gap, and [Review](review.md#problems) says what each one means. No sign means that none was found.
3. Go to the Review tab (`Ctrl+4`) and read [Statistics](review.md#statistics). A high **Time at rest** can mean a forgotten shot. **Over the ceiling** should be 0 %.

[![A click on a problem in the Review tab goes to its place on the timeline](img/loop-review.webp)](img/loop-review.mp4)

### What only watching shows

Press `Home`, then `Space`, and play the whole video once at normal speed. Keep the [device view](playback.md#the-device-view) beside the picture, and check these things in every shot:

- The device goes in when the body goes in.
- It turns at the same moment as the picture.
- It has as many strokes as the picture.
- It rests when the picture rests.
- The deepest strokes are where the video is deepest.
- Nothing jumps at the cut.

When something is wrong, stop, correct it with the table above, and go on from the start of that shot. Leave a shot that is only a little off, because this pass is for the faults that anybody would feel.

If you have a device, play a few shots on it as well. Read [Before a device moves](playback.md#before-a-device-moves) first. If every shot is late on the device but right in the device view, the delay is in the device. Correct it with the [latency offset](playback.md#adjust-the-playback) and leave the script as it is.

Then press `Ctrl+Alt+S` to [publish](publish.md).

## How much time to spend

Spend it where a person will notice:

1. **Every shot, once.** Check the timing and the direction. A shot that runs backward costs one key, and it spoils the video if it stays.
2. **The long shots and the climax.** Correct the depth and add texture here, because this is where most of the video is spent.
3. **The rest.** If a short shot has the right direction and the right strokes, leave it.

A shot is done when it can be watched at normal speed and nothing pulls the viewer out of it. A line that looks uneven on the lane is no fault by itself.

If a shot still does not match after a second try, leave it plain. A few plain strokes in time with the picture are better than a detailed line that is out of time, and [Editing](editing.md) shows how to place them by hand.

Publishing is not final. If a fault turns up later, correct it and publish again. The new file gets the next version number.

## Next

- [Script an animated video](animation.md) or [a live action video](live-action.md): the same job, worked through on each kind of footage.
- [Modifiers](modifiers.md): texture for a script that is right and still feels flat.
- [Save, publish and export](publish.md): what is written and what to share.

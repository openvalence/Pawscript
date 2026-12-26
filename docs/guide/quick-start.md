# Quick start

This page goes from an installed Pawscript to a published script. Steps 1 to 8 use a sample clip that comes with the program, and step 9 does the same with a video of your own.

A script is a line of positions over time, where 0 is fully in and 100 is fully out. The sample shows an off-white rod that goes into a blue-gray sleeve and comes out again. The rod all the way in is 0, and the rod all the way out is 100.

[![A video is opened, its shots are found, Flow track draws the line, two parts are painted and tracked, and the line plays with the picture](img/loop-overview.webp)](img/loop-overview.mp4)

*The whole job. The line goes down when the rod goes in.*

`F1` explains what the pointer is on. **Open the sample project** in the Help menu shows a finished project.

These times help to plan the work. [How fast it is](speed.md) has more of them.

| Job | How long it takes |
|---|---|
| **Detect**, finding the shots | About a tenth of the video's length on an NVIDIA RTX 4090 |
| **Flow track**, a draft of the whole video | On the same card, under 2 minutes for one hour of video |
| **Fusion track**, one shot with painted parts | About as long as the shot plays, or a few times that. A 12 second shot takes seconds to a minute |

Fusion track needs a [supported graphics card](requirements.md#graphics-cards). Without one, leave out steps 5 and 6. The tour does the same, and every other step works on any PC. For your own video, [Script without a supported card](tracking.md#script-without-a-supported-card) then takes the place of the painting in step 9.

## 1. Start with the sample

1. Open the **Help** menu and pick **Take the tour**. It opens a fresh copy of the sample clip that has no script yet. A tour that you left before goes on where it was.
2. Press `Space` to play it, and `Space` again to stop.

The clip is 46 seconds long, has three shots and has no sound. A small panel names each step of the tour in the same order as this page, and the tour can be left at any point.

**Open the sample project** in the same menu opens a finished version of the clip, to look around in.

Mistake: moving the pointer over the stroke lane or the **Frames** row while you look at a frame. The playhead follows the pointer there, so keep the pointer over the video, or turn off **Scrub on hover** in the View menu.

## 2. Find the shots

A shot is the stretch between two cuts. The tracker starts over at every cut, so the cuts have to be right before anything is tracked.

1. Open the **Shots** tab (`Ctrl+1`).
2. Press **Detect** in the Shots panel.

[![Detect runs, and the cuts appear on the Shots row](img/loop-detect.webp)](img/loop-detect.mp4)

The Shots row now has three shots, with cuts at 0:13 and 0:27.

The first **Detect** also loads the tracker, and the tour shows the help key meanwhile. If you do not know what a button does, hold the pointer over it and press `F1`. A card beside it explains it, and a second `F1` opens this guide at that place.

Mistake: keeping a cut in the middle of a pan or a zoom. The camera moves there, but the shot goes on. To remove such a cut, double-click its grip, the small head that appears on the line when you point at the cut.

## 3. Draft the whole video

Press **Flow track** in the Shots panel. The Track tab opens, and the line is drawn over the whole video.

[![Flow track runs, and the stroke line grows from the start of the video to its end](img/loop-flow.webp)](img/loop-flow.mp4)

Flow is the quick pass. It reads the motion of the whole picture and needs no painting. Because it cannot tell one body from the other, its direction and its depth have to be checked.

Mistake: publishing the draft without watching it. Some shots come out right at once and some do not.

## 4. Compare the line with the picture

Check the direction before anything else, because one wrong direction spoils every stroke in the shot.

1. Click the first shot on the Shots row.
2. Press `Ctrl+Space` to play it, and watch the rod and the line together.
3. If the line goes up when the rod goes in, press `F`. The shot turns over.
4. Do the same for the other two shots.

[![F is pressed, and the line of a shot that ran backward turns over](img/loop-flip.webp)](img/loop-flip.mp4)

![The same strokes three times under the same four frames: right, upside down, and turned over halfway](img/directions.png)

*The first line is right. The second needs `F`. The third turns over halfway: press `K` on that frame, then `F` on the wrong half.*

In the Track tab, the marks of the tracker lie over the picture. To see the shot without them, play it in the Review tab (`Ctrl+4`).

Mistake: moving points one by one. Try the keys on this page first, since each of them corrects many strokes at once.

## 5. Paint two parts

Flow reads the whole picture, whereas **Fusion** follows the parts you paint and mixes their motion into one stroke. On most shots this gives the better line. The parts are painted once, on one frame of the shot.

1. Open the **Track** tab (`Ctrl+2`) and click the first shot. The playhead goes to its start, where the rod is all the way out.
2. If the rod is in the sleeve on the frame you see, step with the arrow keys to one where it is out.
3. Press `Tab`. The Groups tool opens at the left of the video.
4. Drag over the rod until all of it is covered, its round end too.
5. Drag over the sleeve. A stroke that starts on an empty spot begins a new part.
6. Hold the pointer over the rod and press `Shift+A`, then `2`. Type `penis` and press `Enter`.
7. Hold the pointer over the sleeve and press `Shift+A`, then `1`. Type `torso` and press `Enter`.

[![The brush paints the rod and then the sleeve, and both parts get a name](img/loop-paint.webp)](img/loop-paint.mp4)

The rod stands for a penis, and the sleeve for the body it goes into. They get the names that the same parts have in a real scene. `2` is **Top**, the one who gives, and `1` is **Bottom**, the one who receives.

`Shift` and a drag erases. `[` and `]` change the size of the brush.

Mistake: leaving a part without a name. It shows as `? 1` and is not tracked.

## 6. Track the shot

1. Press `T` for **Fusion track**. The Groups tool closes, and the status bar shows the percentage and the time left.
2. When the line is drawn, play the shot again and compare the line with the rod.
3. If the line runs backward, press `F`.

[![Points and outlines follow the rod and the sleeve while the stroke line grows below](img/loop-track.webp)](img/loop-track.mp4)

The new strokes take the place of the draft in this shot, and the other shots keep theirs. The first track after a start takes longer than the next ones, because the model has to load. To stop a track, press the cross beside its progress in the status bar.

The small strokes at the start of this shot only go in a little, but the line draws them in the middle. Choose another source for the depth:

1. Click the chip with the small square in the bar under the line. It reads **mix**.
2. Click **pick** beside **depth**. The depth now comes from the one signal that the tracker chose, and the small strokes move to the top.

If the direction is right and the depth still is not, mark the depth on frames where you know it:

1. Stop on a frame where the rod is in as far as it goes, and press `Alt+2`.
2. Stop on a frame where it is all the way out, and press `Alt+1`.

The line then meets those two frames, and the strokes around them move with it. The same key on the same frame takes the mark away.

Mistake: pressing `T` with an old range set. If the time ruler shows a range, only that range is tracked. Click the shot first, which sets the range to it.

## 7. Add a modifier

A modifier adds what a track leaves out, such as a slap, a tongue or a throb. It changes how the strokes play and leaves the points as they are.

1. Click the shot, so that the modifier covers all of it.
2. Open the **Modifiers** panel in the left dock, under the wave icon.
3. Under **On each stroke**, hold the pointer on the picture named **Hips**, one of the Slaps. The line shows what it does.
4. Click the picture to add it. Dragging it onto a shot works too.
5. Play the shot. Every deep turn now has a short rebound.

[![A look is dragged from the Modifiers panel onto a shot, and one of its handles is dragged](img/loop-modifier.webp)](img/loop-modifier.mp4)

The keyboard adds the same one: click the shot, press `Shift+A`, type `slap` and press `Enter`. The Groups tool must be closed, because `Shift+A` names a part while it is open. `Ctrl+Z` takes the modifier away again.

Mistake: adding a modifier to strokes that run the wrong way. It cannot correct them, so check the direction first.

## 8. Publish the script

1. Press `Ctrl+Alt+S`. A message names the file and its version, such as v1.
2. Press **Show in folder** in the message.

[![Publish is pressed, and a message says which funscript was written](img/loop-publish.webp)](img/loop-publish.mp4)

The `.funscript` lies beside the clip and has the same name, which is how a player finds it. This is the last step of the tour.

Mistake: sharing the `.pawproj` file. It holds the project and a player cannot read it. Only **Publish** and **Export** write a script.

## 9. Script your own video

The steps are the same. This section says what a real video needs on top of them.

### Open it

On the Projects page, press **Open video or project…** (`Ctrl+O`), or drop the file on the window. If a script from another program is beside the video, Pawscript asks what it is for. **Edit** loads it as your script, **Reference** draws it as a line to compare with, and **Ignore** leaves it out.

The project saves itself about a second after every change. If the video stutters, open the proxy menu under the video, which reads **Original**, and pick a size under **Make a proxy**. Pawscript then plays a smaller copy. The tracker still reads the original.

### Find the shots

For filmed video, turn on **Live action** in the Shots panel before you press **Detect**. Then play the video, and step with the arrow keys where a cut looks wrong.

| What is wrong | What to do |
|---|---|
| A cut is missing | Stop on the first frame of the new shot and press `K` in the Shots tab |
| A cut is false | Double-click its grip, the small head on its line |
| A cut is a frame off | Click its grip, then press `,` or `.` |
| The shot shows a face or the room | Select it and press `Alt+C`. As a cutaway, it is not tracked |

If the PC has a supported card, press **Describe all**. It needs the Hydra 3.5 tagger, an [optional model](requirements.md#models-later) of 1.1 GB. The tagger names the act in each shot on the Actions row, and an act with a `?` waits for you to click it and name it. This step can be left out, because a shot can also be tracked without an act.

### Draft, then choose

Press **Flow track**, and turn over the shots that run backward with `F`. Then paint the shots where a better line counts most: the long ones, the climax, and those where the draft does not match the picture.

### Paint what makes the stroke

Paint as few parts as the stroke needs. More than three are rarely needed:

- for penetration, the Top's **penis** and the Bottom's **torso**, painted over the hips and the lower belly;
- for a blowjob, the **penis** alone, and after the track the [source](fix-tracking.md#compare-the-sources) **Shaft**;
- for a toy, the toy alone;
- for a penis that is hidden most of the time, both torsos.

Pick a frame where the parts are whole and nothing covers them. Then name each one, for example `Shift+A`, `2`, `pe`, `Enter` for the Top penis. [Painting parts](painting.md) covers the other acts.

### Track and correct each shot

Press `T`, play the shot, and take the first line of this table that fits.

| What you see | What to do |
|---|---|
| The line goes out when the body goes in | `F` |
| It is right at first and then runs backward | `K` on that frame, then `F` on the wrong half |
| It is never deep enough, or too deep | `Alt+2` on a frame that is fully in, `Alt+1` on one that is fully out |
| A stroke turns too early or too late | `Alt+0` on the frame where it is deepest, `Alt+9` where it is farthest out |
| The strokes do not match the picture at all | Paint the parts on a clearer frame and press `T` |
| Every shot is equally deep, also a gentle one | Name the acts, then turn on [Autorange](autorange.md) with `Ctrl+Alt+R` |

`Ctrl+Z` takes back each of these. [When a track is wrong](fix-tracking.md) lists more faults.

The next shot of the same action needs less painting. Click it and press `Tab`. If its parts are already there, dotted, check them and press `Enter` to keep them. If there are none, press `C` and click the most similar frame in the strip. After a change of position, paint the parts again.

A shot does not have to be baked, because one that is not baked publishes the same way. `Shift+B` bakes a finished shot, which fixes its points so that a later track leaves them alone. **Unbake** in the Track menu undoes it.

### Watch it all, then publish

1. Look through the list of shots in the Shots panel (`Ctrl+1`). It says **not tracked** on each shot that is left.
2. Press `Home`, then `Space`, and watch the whole video at normal speed.
3. Press `Ctrl+Alt+S`.

If a funscript from another program already has the name, Pawscript asks before it writes. With **Replace**, the old file is kept as `clip.funscript.bak`. To feel the script, connect a toy as in [Preview and devices](playback.md#a-toy-over-bluetooth-or-usb), or open the video in a player that reads funscripts. `Ctrl+E` exports a copy to another folder. `Ctrl+S` makes a commit, a point in the project's history that you can go back to.

Mistake: judging the line alone. A clean line can still run against the picture, and only watching shows it.

Next: [Painting parts](painting.md) shows how to paint faster and what to paint for each act. [The check before you publish](good-script.md#check-before-you-publish) is a list to go through first. [Tips](tips.md) has short advice for each part of the window.

<!-- guide-keys: test/guide-keys.test.mjs checks every line against the command registry, and that every key written in backticks above is listed here.
F1 = help.this
Ctrl+O = file.open
Ctrl+1 = mode.scenes
K = timeline.key.cut
, = timeline.key.nudgeEarlier
. = timeline.key.nudgeLater
Alt+C = timeline.shot.cutaway
Ctrl+2 = mode.track
Ctrl+4 = mode.review
Tab = tracking.groups
[ = tracking.groupsSmaller
] = tracking.groupsBigger
Shift+A = tracking.groupsAssignType
Shift+A = timeline.add
1 = tracking.groupsWho1
2 = tracking.groupsWho2
Enter = tracking.groupsConfirm
T = track.gridFrame
F = track.flipAtPlayhead
K = track.splitRun
Alt+2 = tracking.shaftHilt
Alt+1 = tracking.shaftOut
Alt+0 = tracking.anchorIn
Alt+9 = tracking.anchorOut
Shift+B = tracking.bake
Ctrl+Z = edit.undo
C = tracking.groupsCopyFrom
Space = player.toggle
Ctrl+Space = video.playRange
Home = player.start
Ctrl+S = file.save
Ctrl+Alt+S = file.publish
Ctrl+E = file.export
Ctrl+Alt+R = timeline.autorange
"Open…" = file.open
"Open the sample project" = help.sample
"Detect shots" = track.detectScenes
"Describe all shots" = track.describeAll
"Flow track" = track.flowPass
"Make a proxy of this video" = video.proxy
"Unbake" = tracking.unbake
-->

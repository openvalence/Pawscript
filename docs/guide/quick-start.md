# Quick start

This page makes a first script. Steps 1 to 8 use the sample clip that comes with Pawscript, and step 9 covers what changes with your own video.

A funscript is a list of positions over time, from 0 to 100. At 0 the penis is fully inserted, and at 100 it is fully out. The sample clip shows the same motion with an off-white rod and a blue-gray sleeve.

[![A video is opened, its shots are found, Flow track draws the line, two parts are painted and tracked, and the line plays with the picture](img/loop-overview.webp)](img/loop-overview.mp4)

*The whole workflow. The line is the script: it goes down when the rod goes in.*

The work is always the same: find the shots, track them, check them against the video, correct what is wrong, and publish. The times below are for an NVIDIA RTX 4090. [How fast it is](speed.md) lists other cards.

| Job | How long it takes |
|---|---|
| **Detect**, finding the shots | About a tenth of the video's length |
| **Flow track**, a first script of the whole video | Under 2 minutes for one hour of video |
| **Fusion track**, one shot with painted parts | About as long as the shot plays, or a few times that. A 12 second shot takes seconds to a minute |

Fusion track needs a [supported graphics card](requirements.md#graphics-cards). Without one, skip steps 5 and 6. The other steps work on any PC, and [Script without a supported card](tracking.md#script-without-a-supported-card) replaces the painting in step 9.

## 1. Open the sample clip

1. Choose **Take the tour** in the Help menu. It opens a copy of the sample clip without a script.
2. Press `Space` to play it, and `Space` again to pause.

The clip is 46 seconds long and has three shots and no sound. The panel of the tour goes through the steps of this page in the same order. It can be closed at any time, and **Take the tour** continues where it was left.

**Open the sample project** in the same menu opens the clip with a finished script.

Mistake: moving the pointer over the timeline while you look at a frame. Over the stroke lane and the **Frames** row, the playhead follows the pointer. Keep the pointer on the video, or turn off **Scrub on hover** in the View menu.

## 2. Detect the shots

A shot is the part of the video between two cuts. At a cut the whole picture changes, so each shot is tracked on its own. The cuts have to be right before anything is tracked.

1. Open the **Shots** tab (`Ctrl+1`).
2. Press **Detect** in the Shots panel.

[![Detect runs, and the cuts appear on the Shots row](img/loop-detect.webp)](img/loop-detect.mp4)

The Shots row now has three shots, with cuts at 0:13 and 0:27.

The first **Detect** takes longer, because it also loads the tracker.

While it runs, try the help key. Point at any button or panel and press `F1`. A card explains it and lists its keys, and a second `F1` opens the guide at that place.

Mistake: keeping a cut in the middle of a pan or a zoom. The camera moves there, but it is still one shot. To remove the cut, point at it and double-click its grip, the small head on its line.

## 3. Run Flow track

Press **Flow track** in the Shots panel. The Track tab opens, and Flow track writes a first script for the whole video.

[![Flow track runs, and the stroke line grows from the start of the video to its end](img/loop-flow.webp)](img/loop-flow.mp4)

Flow track reads the motion of the whole picture, called optical flow. Nothing has to be painted for it. It cannot tell the two bodies apart, so its direction and its depth have to be checked in every shot.

Mistake: publishing this first script without watching it.

## 4. Check the direction

Tracking measures the motion, but it can mistake in for out. The shot is then inverted: its line goes up when the rod goes in, and every stroke of it is wrong. Check this first.

1. Click the first shot on the Shots row.
2. Press `Ctrl+Space` to play it, and watch the rod and the line together.
3. If the line goes up when the rod goes in, press `F` to flip the shot.
4. Do the same for the other two shots.

[![F is pressed, and the line of a shot that was inverted turns over](img/loop-flip.webp)](img/loop-flip.mp4)

![The same strokes three times under the same four frames: right, inverted, and inverted from halfway](img/directions.png)

*The first line is right. The second is inverted and needs `F`. The third is inverted from halfway on: press `K` on that frame to split it, then `F` on the wrong half.*

The Track tab draws the points and masks of the tracker over the video. The Review tab (`Ctrl+4`) plays the shot without them.

Mistake: moving points one by one. The keys on this page each correct many strokes at once.

## 5. Paint two parts

Flow track reads the whole picture. **Fusion track** follows painted parts instead and combines their motion into one stroke, which is more accurate on most shots. The parts are painted once, on one frame of the shot.

1. Open the **Track** tab (`Ctrl+2`) and click the first shot.
2. Step with the arrow keys to a frame where the rod is out of the sleeve.
3. Press `Tab` to open the Groups tool.
4. Drag over the rod until it is covered, including its round end.
5. Drag over the sleeve. Start away from the rod, so that the paint becomes a second part.
6. Name the rod: point at it and press `Shift+A`, then `2`. Type `penis` and press `Enter`.
7. Name the sleeve: point at it and press `Shift+A`, then `1`. Type `torso` and press `Enter`.

[![The brush paints the rod and then the sleeve, and both parts get a name](img/loop-paint.webp)](img/loop-paint.mp4)

The rod stands for a penis and the sleeve for the body it goes into, so they get those names. `2` is **Top**, the character that penetrates. `1` is **Bottom**, the one that is penetrated.

To erase, hold `Shift` and drag. `[` and `]` change the size of the brush.

Mistake: leaving a part without a name. It shows as `? 1` and is not tracked.

## 6. Run Fusion track

1. Press `T` to run **Fusion track** on the shot. The status bar shows the progress and the time left.
2. When it is finished, play the shot and compare the line with the rod again.
3. If the line is inverted, press `F`.

[![Points and outlines follow the rod and the sleeve while the stroke line grows below](img/loop-track.webp)](img/loop-track.mp4)

This shot now plays the Fusion track, and the other two still play the Flow track. The first run takes longer, because the model has to load into video memory. To stop a run, press the cross beside its progress in the status bar.

The first strokes of this shot are shallow, but the line draws them at half depth. Change where the depth comes from:

1. Click **mix** in the bar under the line.
2. Click **pick** in the **depth** row. The depth now comes from the signal that the tracker rated best, which puts the shallow strokes near the top.

If the depth is still wrong, set it on two frames:

1. Go to a frame where the rod is fully inserted, and press `Alt+2`.
2. Go to a frame where it is fully out, and press `Alt+1`.

The line is then 0 on the first frame and 100 on the second, and the strokes between them are scaled to match. The same key on the same frame removes the mark.

Mistake: pressing `T` with an old range set. If the time ruler shows a range, only that range is tracked. Click the shot first, which sets the range to it.

## 7. Add a modifier

A modifier adds motion that tracking does not capture, such as a slap, a tongue or a throb. It changes how the strokes play and leaves the tracked data as it is.

1. Click the shot. The modifier will cover all of it.
2. Open the **Modifiers** panel in the left dock, under the wave icon.
3. Under **On each stroke**, point at **Hips**, one of the Slaps. The line shows a preview.
4. Click it to add it, or drag it onto a shot.
5. Play the shot. Every deep stroke now has a short rebound.

[![A look is dragged from the Modifiers panel onto a shot, and one of its handles is dragged](img/loop-modifier.webp)](img/loop-modifier.mp4)

To add it with the keyboard, close the Groups tool, click the shot, press `Shift+A`, type `slap` and press `Enter`. `Ctrl+Z` removes the modifier again.

Mistake: adding a modifier to an inverted shot. A modifier does not correct the direction, so check that first.

## 8. Publish the script

1. Press `Ctrl+Alt+S`. A message names the file and its version, such as v1.
2. Press **Show in folder** in the message.

[![Publish is pressed, and a message says which funscript was written](img/loop-publish.webp)](img/loop-publish.mp4)

The `.funscript` is beside the clip and has the same name, which is how players find it. This is the last step of the tour. The project can be changed and published again at any time.

Mistake: sharing the `.pawproj` file. It is the project, and players cannot read it. **Publish** and **Export** write the script.

## 9. Script your own video

The steps are the same. This section covers what is different with a real video.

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

Press **Flow track**, and turn over the shots that are inverted with `F`. Then paint the shots where a better line counts most: the long ones, the climax, and those where the draft does not match the picture.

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
| It is right at first and inverted from one point on | `K` on that frame, then `F` on the wrong half |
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

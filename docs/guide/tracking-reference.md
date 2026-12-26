# Tracking reference

This page lists every tracker, every setting of a tracker, and every control of a tracked run. [Tracking](tracking.md) shows how to track a shot, and [When a track is wrong](fix-tracking.md) starts from what the fault looks like.

## Trackers

A track makes a **run**, which holds the measured motion of one stretch of the video and the strokes made from it.

| Command | Tracker | Needs | Result |
|---|---|---|---|
| **Fusion track** (`T`) | TAPNext++ points | A supported card. Painted parts are optional | The motion of the whole picture and of every painted part, mixed into one stroke |
| **Track part** (`Ctrl+T`) | SAM 2.1 mask | A supported card and one painted part | The outline of one part, with its length, area and width |
| **Track part**, without a card | Optical flow (box) | One painted part | The average motion inside the part's box |
| **Flow track** | Flow field | Nothing. It is faster with a card | A first script of the whole video from its largest motion |
| **Flow track**, with **Live action** on | The picture model | A supported card and the model V-JEPA 2.1 | A first script with a depth for each stroke |

[Install and requirements](requirements.md) lists the supported cards and the models to download. [How it works](how-it-works.md) follows one shot from the picture to the stroke, and [How fast it is](speed.md) says how long each tracker takes.

### Fusion track

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Fusion track**  
> Key: `T`  

A tracker that lays a grid of points over the picture and follows each one through the shot. Every painted part gets points of its own, which are followed both ways from the painted frame. The motion of the parts is then fused into one stroke.

[![Points and masks follow the parts over the picture while the stroke line grows below](img/loop-track.webp)](img/loop-track.mp4)

*The points and masks follow the parts, and the line grows below the picture.*

[What T takes](tracking.md#what-t-takes) lists which shots are tracked, and which are left out. A cutaway set to **Tracked** is tracked like any other shot.

After a cut, the painted parts are looked for again in the new shot. A part found this way is drawn dotted with a `?`, and `Enter` keeps it. `C` copies the parts from a similar frame that is already painted. A chip such as **Track the hand** appears when the parts tracked so far cover less than half of an action.

A long shot can have several painted frames. Between two of them the tracks are blended, and the nearer frame counts more. The eye in the groups list leaves a part out, and a run that already has the part drops it at once. See [Painting parts](painting.md#more-than-one-frame-in-a-shot).

### Track part

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Track part**  
> Key: `Ctrl+T`  

A tracker that follows the outline of one painted part. Use it for a part that changes its shape, or that disappears into a body. If a run already plays at that frame, the part is added to it. If none does, Track part makes a run of its own. Without a supported card it always does, and that run plays in place of the earlier one.

If a part is painted in several patches, only the largest patch is followed.

**Groups: measure its depth with SAM on the next Fusion track**
: Measures the depth of one painted part while `T` runs, so that a second track is not needed. It is in the Track menu under **Groups**, and acts on the part under the pointer or the selected one.

### Flow track

> **Reference**  
> Tab: **Shots**  
> Menu: **Track > Runs, ranges and shots > Flow track: the whole video**  

A tracker that measures the motion of the picture as a whole, over the whole video. It fills only the places where nothing better plays. Runs of other trackers, baked points and shots scripted by hand stay as they are, and a new pass replaces the earlier one.

[![Flow track runs over the video, and the stroke line fills the timeline from left to right](img/loop-flow.webp)](img/loop-flow.mp4)

*Nothing is painted. The line fills the whole video.*

If a cut is added, moved or deleted later, the Flow run follows it without a new pass.

### Live action and the picture model

> **Reference**  
> Panel: **Shots**  

**Live action**
: Tells the trackers that the video is filmed. Off by default. Turn it on before the first track of a filmed video.

When it is on:

- Flow track reads the turns and the depth of each stroke from the video with the picture model. The setting [**Strokes (live action)**](#flow-track-settings) changes this.
- Fusion track uses the same strokes as the **Flow timing** of every shot without a painted part. A shot with a painted part keeps its own.
- Fusion track starts over only at the cuts on the Shots row.
- Held drawings and loops are not looked for, because live footage has neither.

If the model is not downloaded or there is no supported card, the plain reading is used and the log gives the reason. On animation the picture model reads no strokes. It only checks which way up they are, unless **Turn over upside-down shots** is off.

### Track every action

> **Reference**  
> Menu: **Track > Track every action**  
> Key: `Shift+T`  

A list with one item per action, which shows what would be tracked and why. **Run** tracks every item marked **Track**, one after the other. Every shot still needs a check afterwards.

![The Track every action window with four items: one done, one skipped and two to track](img/track-plan.png)

| Mark | Meaning |
|---|---|
| **Track** | Will be tracked |
| **Done** | Has a run already |
| **Skip** | Is not tracked. The line under it gives the reason |
| **Needs paint** | A part must be painted first. **Go there** opens the shot |

An X-ray shot is tracked by its area with SAM. The other shots use points and the painted parts.

**Force re-track (done shots too)**
: Also tracks the shots marked **Done**. Off by default. Use it after a change that concerns every shot, such as a new **Model input size**.

**Go there**
: Moves the playhead to the shot and sets the range to it, so that the missing part can be painted.

**Run**
: Tracks the items marked **Track**. The number on the button counts them. If the button is gray, its tooltip gives the reason.

The first `Esc` lets the running item finish and then stops the list, while a second one stops at once.

### While a track runs

The status bar shows the progress, and the picture shows what the tracker measures. A part that slips off its body can be seen there long before the track is done. **Show tracking activity on the video** in the View menu turns the drawing off.

**Stop tracking**
: Stops the track and keeps what is done. Key: `Esc`. The kept part plays only where nothing else does, and **Use here** in the Tracking panel plays it anyway. A second `Esc` drops it.

A track without progress for 600 seconds is stopped. On the processor the limit is four times as long. **Stall timeout** in [Settings](settings-reference.md#tracking) changes it. [Messages](messages.md) explains what the tracker reports.

## Settings of the trackers

> **Reference**  
> Tab: **Track**  
> Toolbar: the cog beside **Fusion track**, **Tracker settings**  

The defaults fit most videos. If a shot is wrong, try [another source](#sources) or a better painted frame first, because both change that shot alone. A setting acts on every later track.

![The Tracker settings with numbers from 1 to 6](img/tracker-settings.png)

| | What it is |
|---|---|
| 1 | The settings of Fusion track, with Points and Cuts at the top |
| 2 | A value marked ↻. It takes effect at the next track, and existing runs do not change |
| 3 | A folded group with values that rarely need changing |
| 4 | The settings of Track part |
| 5 | The settings of Flow track, with a button that starts it |
| 6 | The source of the shot at the playhead, and the button that opens the Tracking panel |

> **Note:** **Points** and **Cuts** are saved. Every other value in the cog returns to its default at the next start of Pawscript. The defaults for **Model input size** and **Smart stroke on new runs** are in Settings (`Ctrl+,`) under **Tracking**.

In a narrow window, **Groups** and **Track part** also move into the cog. An orange line at the top gives the reason why a tracker cannot run, or the error of the last track.

**Flow track**
: Tracks the whole video with the values below it.

**Models…**
: Opens the list of models, where a missing one can be downloaded. The button is there only while the tracker of that section is not installed.

**Signal**
: The source that the shot at the playhead plays. To pick another one, use **Source** in the [run controls](#the-runs-controls).

**Tracking panel**
: Opens the [Tracking panel](#the-tracking-panel). While a track runs, **Stop tracking** appears beside it.

Four groups are folded:

**Re-seeding**
: Values that decide when lost points are given up and new ones are placed. Open it when a long shot runs out of points.

**Parts (detector inputs)**
: Values for the parts that the tagger finds by itself: whether it looks for them, and how their outline is drawn. A painted part does not need them.

**Picked signal (Source on a run overrides it)**
: Values for the signal that the tracker writes, such as the longest gap it fills. To play another signal of a finished run, pick another **Source**. That needs no new track.

**Script shaping**
: Values that change the strokes after the tracking, for perfect loops and for held drawings.

### Used most

**Grid points**
: Number of points that **Fusion track** lays over the picture. Settings has the same value. Default 512, from 16 to 4096. More points follow small parts better and need more time and [video memory](#video-memory). Fewer points are faster and miss small parts.

**Cuts**
: Where Fusion track starts over. Called **Cuts while tracking** in Settings.
  - **Timeline**, the default, uses the cuts on the Shots row. A pan or a zoom is not a cut, so the track runs on through it.
  - **Detect** lets the tracker find them. Use it for a video whose shots are not found yet.
  - **None** follows the range as one shot. If there is a cut inside it, the points land on the wrong things after the cut.

**Model input size**
: The size the picture is reduced to for **Fusion track**. Default **256**. **Auto** uses 512 for a shot whose smallest painted part is under 2.7 % of the frame across, and helps only there. The 512 model takes 3.6 times as long and twice the video memory. If it is not downloaded or does not fit, 256 is used.

### Fusion track settings

| Value | What it changes | Default | Range |
|---|---|---|---|
| **Points per group** | Points of each painted part. 0 shares the grid: 16 or more per part, and more for a bigger one. Above 0, each part gets this many on top of the grid. Raise it when a small part gets lost | 0 | 0 to 256 |
| **Seed inset** | How far inside the outline a part's points start, as a share of its width. It stays between 5 and 10 px in a 1080p video, whatever the value. At 0 the points can start on the edge and catch the background | 15 % | 0 to 40 |
| **Group motion from a rigid fit** | Reads a part as one stiff shape, so single lost points count less. Leave it off for a part that bends | off | on, off |
| **Track new drawings only (twos/threes)** | Skips the frames that repeat a drawing. **auto** decides per shot | auto | off, auto, on |
| **Seed frame** | Where a track without a painted frame starts. A painted frame is always the start of its shot | first | first, auto |
| **Frames per forward call** | Frames worked on together. Lower needs less memory and is slower | 8 | 1 to 32 |
| **Re-seed voids every** | How often empty places get new points. 0 turns it off, and a long shot then runs out of points | 1000 ms | 0 to 10000 |
| **Retire points hidden longer than** | When a hidden point is given up and placed again elsewhere. Higher waits longer for a covered part to come back | 2000 ms | 100 to 60000 |
| **Max active points** | Upper limit of points. 0 keeps the number it started with | 0 | 0 to 4096 |
| **Bridge occlusion gaps up to** | Longest gap that is filled while a part is hidden. A longer gap stays empty | 1000 ms | 0 to 10000 |
| **Pin penis / balls / hips groups** | Lets the tagger find these parts when they are not painted | on | on, off |
| **Pinned group outline at the seed frame** | How the outline of a found part is drawn: **cam** from the tagger's heat, **grabcut** from the colors around it, **sam** with SAM | grabcut | cam, grabcut, sam |
| **Follow pinned parts with SAM 2 masks** | Also follows their outlines. It needs more video memory | off | on, off |

**Seed layout in the box**, **Points in the box**
: Have no effect on `T`, which always uses the grid and [**Points**](#used-most).

### Track part settings

| Value | What it changes | Default | Range |
|---|---|---|---|
| **Model size** | The SAM model. A larger one keeps a cleaner outline on a difficult part. It takes longer and needs more memory | small | tiny, small, base_plus, large |
| **Bulge: base end** | Which end of the part counts as its base when a knot is measured. Set it when **Bulge** follows the tip | auto | auto, top, bottom, left, right |
| **Frames per chunk** | Frames held in video memory together. Lower it when SAM runs out of memory | 150 | 16 to 2000 |

Without a supported card, this section holds the values of the box tracker instead:

| Value | What it changes | Default | Range |
|---|---|---|---|
| **Forward-backward max error** | How far a point may miss when it is followed back to its start. Points over this are dropped. Raise it when too few points are left | 1 px | 0.1 to 20 |
| **LK window** | Size of the patch around each point. Larger follows faster motion, and smaller keeps to a small part | 21 px | 5 to 101 |
| **Max feature points** | Points in the box | 60 | 4 to 500 |
| **Re-seed below N points** | When fewer are left, new points are placed | 8 | 1 to 500 |

### Flow track settings

| Value | What it changes | Default | Range |
|---|---|---|---|
| **Strokes (live action)** | Where the strokes come from when **Live action** is on | picture model | see below |
| **Turn over upside-down shots** | On 3D animation, the picture model checks each shot and turns it over when its strokes came out upside down | on | on, off |
| **Flow width** | Width of the picture that is measured. Twice as wide takes four times the work and picks up more noise. Raise it only for a tiny part | 160 px | 64 to 640 |
| **Grid cell** | Size of the squares the motion is averaged over. Too large loses a small part, and too small lets flicker through | 8 px | 2 to 32 |
| **Motion window** | Size of the patch each measurement looks at. Raise it when fast strokes are missing. Lower it when a large body hides a small part | 15 px | 5 to 61 |
| **Zoom levels** | Smaller copies that are also measured, for large jumps. At a flow width of 160, every setting gives the same result | 3 | 1 to 6 |
| **Flow on** | Where the work is done. The strokes are the same. Pick **cpu** when the card is busy with something else | auto | auto, cpu, gpu |
| **Motion pattern** | Which motion becomes the stroke. Use **second** when the strongest is a sway or a tail. **auto** decides per shot, and gets the direction wrong slightly more often | strongest | strongest, second, auto |
| **Motion reading** | How motion becomes depth. Try **as is** when the turns land halfway between the real ones | added up | added up, as is |
| **Drift removal** | How much slow wander is taken out. Higher flattens slow strokes: at 0.2, those longer than about 5 seconds. Lower keeps them and lets the depth drift | 0.2 Hz | 0.05 to 1 |
| **Keep stops** | Where nothing moves, the stroke stays where it stopped. Off, it slides back to the middle within about 2 seconds | on | on, off |
| **Even out jumps** | What moves out moves back in. Keeps the turns in place when a stroke is drawn as a jump from one frame to the next | on | on, off |
| **Smoothing** | More rounds off quick strokes. Less adds small false ones | 60 ms | 0 to 500 |

**Strokes (live action)** has three choices:

- **picture model** reads the turns and the depth of each stroke from the video.
- **flow strokes** reads the turns from the measured motion with a small network on the processor. Every stroke gets the same depth. It works only while **Flow width**, **Grid cell**, **Motion window** and **Zoom levels** are at their defaults.
- **plain** is the reading that animation gets.

With **Live action** on, **Motion pattern**, **Motion reading**, **Drift removal** and **Smoothing** act only on **plain**.

**Turn over upside-down shots** changes a shot only when the picture model is sure, so some upside-down shots stay. The run's tracker notes name the shots that were turned over. A shot that is likely upside down, but not surely, gets a `?` on the Shots row. Such a `?` is right a little more often than not.

Shots with 16 new pictures a second or fewer, which is most drawn animation, are not checked. If they fill half of the video or more, no shot is checked. The check has no effect with **Live action** on, without a supported card, or without the model V-JEPA 2.1.

### In every section

| Value | What it changes | Default | Range |
|---|---|---|---|
| **Snap strokes to class** | Sorts the strokes of a shot into at most four kinds, big or small and quick or slow, and gives each kind one top and bottom. A steady rhythm then plays evenly, but a real, slow change in depth is flattened. With **on + even timing**, the turns of four or more like strokes also move halfway toward an even beat | off. Flow track: on | off, on, on + even timing |
| **Snap size gap** | How much bigger a stroke must be to count as another kind. Higher makes the depth more uniform | 20 | 5 to 60 |
| **Snap speed gap** | How much longer a stroke must take to count as another kind | 1.4 × | 1.1 to 3 |
| **Tracker input levels** | Corrects a dark or pale shot for the tracker only. The video is not changed | auto. Flow track: off | auto, off |
| **Shaft: SAM model size** | The model that measures the shaft | small | tiny, small, base_plus, large |
| **Shaft: skip held frames** | Uses the last measurement again when a drawing repeats | off | on, off |
| **Shaft: SAM on every Nth drawing** | Measures fewer drawings and fills in between. Higher is faster and can miss a quick stroke | 1 | 1 to 4 |
| **Shaft: follow a fast turn** | Measures a shaft that swings more than 20 degrees from one frame to the next. Turn it on when the strokes after such a swing are too short. Most other shots come out the same | off | on, off |
| **Fold perfect loops** | Gives every repeat of a perfect loop the same strokes | off | off, auto, on |
| **Retime held frames (twos/threes)** | Places the turns between held drawings where the motion would turn | auto | off, auto, on |

## Video memory

| Job | Video memory asked for |
|---|---|
| Fusion track, 256 input, 512 points | 3.8 GB |
| Fusion track, 256 input, 1024 points | 4.5 GB |
| Fusion track, 512 input, 512 points | 8.0 GB |
| Fusion track, 512 input, 1024 points | 8.7 GB |
| Track part (SAM) | 3 GB |
| Flow track with the picture model | 1.5 GB |

A job may use what is free on the card, less 1 GB that is kept back. Models stay loaded after a job, so the next track starts sooner.

When memory runs short, this happens in order:

1. If the job needs more than 1.5 times what can be made free, it is refused before it starts. The message gives both amounts.
2. Models that the job does not use are unloaded, the oldest first.
3. If memory runs out during the job, the other models are unloaded and the job is tried once more. This happens only if no result has arrived yet.
4. If that fails too, the job stops with a message.

A job never continues in normal memory, because that would slow the whole PC down.

To need less, set **Model input size** to **256** first, then lower **Points**, then **Frames per forward call**. Closing a browser or a game also frees memory.

## The Tracking panel

> **Reference**  
> Tab: **Track**  
> Panel: **Tracking**, left dock  

A list of the runs, with what each one plays. Use it to compare two tracks of a shot, to hide a line, or to remove a run.

![The Tracking panel with one run opened and numbers from 1 to 8](img/tracking-panel.png)

| | What it is |
|---|---|
| 1 | The order of the list, and the button that lists every shot |
| 2 | The eye of a run |
| 3 | Its color |
| 4 | Its name. A click selects the run |
| 5 | Where it plays, or the button that makes it play here |
| 6 | The badges, which point at something to check |
| 7 | The buttons of the selected run |
| 8 | Bake and Export |

**by shot**, **by tracker**
: The order of the list. **by shot** puts the runs of each shot together, with what each of them plays there. **by tracker** puts the runs of one tracker together, and lists the shots that each run plays.

**every shot**
: Lists the runs of the whole video. Off, only the runs of the current shot and the selected run are listed.

Each run has these controls:

**Eye**
: Hides the run's line and its drawing on the video. A hidden run still plays.

**Color**
: The color of the run in the strip and on the lane.

**Name**
: A click selects the run, and its controls appear under the stroke lane. A second click deselects it, and the Inspector then shows the project.

**The bar of a shot**
: Shows which run plays in which part of the shot. Each stretch has the color of its run, and an empty stretch plays none.

**▶ plays**, **not playing**
: Where the run is heard. **▶ plays all of it** means the whole shot, and a time such as **0:04.0–0:13.1** means that stretch. After **not playing**, the line gives the reason or the stretch that the run tracked.

**The numbers of a run**
: The line under the name. It gives the points in the strokes of the run, and says **flipped** if its direction was turned over. **mix auto** or **mix edited** shows that the shot plays **Fused**.

**Use here**
: Plays the run in the shot at the playhead, over the stretch that it tracked. The other runs of the shot are kept.

**Flip shot**
: Turns the direction of that shot over, like `F`.

**Remove this run**
: Deletes the run and its pieces. `Ctrl+Z` brings it back.

**More for this run** (⋯)
: A menu for the selected run. It has the two entries below, **Split at the playhead** and **Remove**.

**Export this run alone…**
: Writes the strokes of this run to a `.funscript`, even where another run plays. Use it to compare two trackers in a player.

**Replace the original .funscript with this run…**
: Writes this run over the script that lies beside the video. It asks first, and keeps the old file with `.bak` added to its name.

A shot filled from the same loop footage has a row too, with two buttons:

**Detach**
: Turns the looped strokes into a copy of their own. A later change to the first shot then no longer changes this one.

**Dismiss**
: Removes the looped strokes and leaves the shot empty. It is not filled again until **Fill this shot from its linked loop shot** in the Track menu is used.

**Reference**
: A finished script that is shown for comparison. It never plays, and its points cannot be changed here. [Compare](review.md#compare) shows how to load one. Its row has an eye, a color and these two buttons.

**Draw a strip where its turns match the script**
: Adds a strip under the lane of the reference. The strip is solid where the turns agree, and has a gap where one is missing or extra.

**Remove this reference**
: Takes the reference out of the project. Its file stays on the disk.

A badge on a run points at something to check:

| Badge | Meaning |
|---|---|
| **tracks the camera** and a number | The run moves with the whole picture. Shown from 0.7, where 1 is the same motion. Only a run of **Track part** is checked |
| **almost no motion** and a number | The part moved less than 3 pixels, so the strokes may be noise |
| **twos / threes** | A character is drawn on twos or threes: each drawing is held for 2 or 3 frames |
| **tracker notes** | The tracker reported something about the run, for example that a part barely moves or that repeated drawings were skipped. The tooltip has the text of each note |

**Details**
: Shows what the tracker picked and why, and the model size it used. Look here when a shot follows the wrong thing.

**Primary**
: In **Details**. The signal that the tracker picked for a shot of the run, and the rule behind the pick. It is the **Tracker's choice** in the list of [sources](#sources).

**Why**
: In **Details**. Every signal that the tracker compared before its pick, one per line, and then its other decisions:
  - **std** and **travel** say how much a signal moves, where 1 **fh** is the height of the picture. A signal close to 0 has no strokes in it.
  - **valid** is the share of the frames that have a value, and **present** the share where the part was seen.
  - **axis** is the direction that counts as out, where 0° is right and 90° is up.
  - **seed** names the frame that the points started from.
  - **sign** says whether the tracker turned the signal over.
  - **camera** says how sure the reading of the camera is, and how much the camera moves.
  - **held input** says how many frames were tracked when the drawings repeat.
  - **segment** is a stretch in which the camera does one thing, with the camera motion that was taken out.

**Check camera motion**
: In **Details**. Compares a run of **Track part** with the motion of the whole picture again. A run of **Fusion track** or **Flow track** covers the whole picture itself, so its details do not have this row.

**Score against the reference**
: In **Details**, when a [reference](review.md#compare) is loaded. Compares the turns of the run with those of the reference:
  - **F1** says how well the turns match, where 1 is a perfect match. It takes each stretch the way up that fits best, while **fixed** takes the run as it is.
  - **P** is the share of the run's turns that are in the reference, and **R** the share of the reference's turns that the run has.
  - **dt** is the usual distance in time between two matching turns.
  - **lag** is how late the whole run is. A negative value is early.
  - **r** says how alike the two lines are, and **amp** how large the strokes are against the reference.
: With a reference loaded, each run in the list also has a word for its F1: **close** from 0.8, **fair** from 0.6 and **poor** below that.

Two buttons are at the foot:

**Bake**
: Makes the live points permanent. Not needed to publish. See [Live and baked](#live-and-baked).

**Export**
: Writes the whole script, or the selected run alone, as a `.funscript`. [Export](publish.md#export) covers the choices.

Below the list, the panel shows what the tracker is doing or what went wrong:

**Shots left out**
: The shots that the last `T` did not track, one group per reason. A click on a number goes to that shot. The line above says how to track one.

**Retry**
: Asks for the list of trackers again. It is there when the tracker did not start. [When the tracker itself fails](fix-tracking.md#when-the-tracker-itself-fails) lists the causes.

**No supported card**
: No graphics card for the trackers was found. **Fusion track** is off, while **Flow track** and **Track part** run on the processor. [Without a supported card](requirements.md#without-a-supported-card) has the details.

## The run strip

> **Reference**  
> Tab: **Track**  
> Place: along the foot of the stroke lane  

A strip that shows which run plays where. Each piece has the color of its run.

![The run strip with two pieces and numbers from 1 to 6](img/run-strip.png)

| | What it is |
|---|---|
| 1 | A piece, with its shot, the number of its run and the tracker |
| 2 | The direction chip. A click flips the shot |
| 3 | The mix chip, shown while the shot plays **Fused**. A click opens the mix in the Inspector |
| 4 | A flipped stretch |
| 5 | A hatched stretch, where something else plays |
| 6 | A re-normalize marker |

| Action | Result |
|---|---|
| Click a piece | Selects it and moves the playhead to its start |
| Double-click a piece | Opens all of its controls in the Inspector |
| Drag an end | Trims the piece, up to where the run was tracked. It snaps to cuts, to the playhead and to other pieces. Hold `Shift` for frames only |
| `Left` / `Right` on a selected end | Moves it one frame |
| Drag along the strip | Marks a stretch, then offers **Flip this stretch** and **Use** with each run |
| `Delete` | Removes the piece. The run stays in the panel |
| Click, drag or `Delete` on a re-normalize marker | Selects it, moves it or removes it |

**Run piece**
: A stretch of the timeline in which one run plays. **S1–S3 · #1 TAPNext++ points** is run 1 in the shots 1 to 3. The run itself is kept whole, so a piece can be trimmed, split or deleted and brought back. The run controls under the strip act on the selected piece.

**End of a piece**
: Drag it to let the run play for a shorter or a longer time. It stops where the tracking stopped. Track the rest first if the piece must go further.

**as tracked**, **flipped**
: The direction of the shot. A click turns it over, like `F`. Use it when the line goes up while the body goes in.

**mix auto**, **mix edited**
: Shown while the shot plays **Fused**. **mix edited** means that the [mix](#fusion) was changed by hand. A click opens the mix in the Inspector.

**Flipped stretch**
: A part of a piece whose direction is turned over. Make one by dragging along the piece, then pick **Flip this stretch**. Drag its ends to fit it, or press `Delete` to remove it.

**Hatched stretch**
: The run is set to play here, but something else is heard: baked points, a cutaway, a blank shot or an action that holds still. The tooltip says which. [It holds when something moves](fix-tracking.md#it-holds-when-something-moves) has the way out of each.

**Re-normalize marker**
: A place where a new depth scale starts. Each side is scaled to the full range on its own. Drag it to move it, and press `Delete` to remove it.

On a short piece the chips shrink to a sign, and then disappear.

The right-click menu of a piece holds:

| Entry | What it does |
|---|---|
| **Open controls in the Inspector** | Opens **Adjust** on the piece |
| **Source** | Picks the [signal](#sources) of the shot |
| **Measured against** | Picks what the signal is compared with |
| **Use a run here** | Plays another run in this place |
| **Flip this shot**, **Flip this piece** | Turns the direction over |
| **Split the run here** | Cuts the piece in two at the pointer |
| **Re-normalize here** | Starts a new depth scale at the pointer |
| **Bake this piece**, **Unbake this piece** | Fixes the points, or makes them live again |
| **Delete this piece**, **Delete run** | Removes the piece, or the run with all its pieces |

A flipped stretch has its own menu, with **Extend to the piece's start**, **Extend to the piece's end** and **Delete the flipped stretch**.

An empty place offers **Use a run here** and one more entry:

**Track this shot**
: Runs **Fusion track** on the shot under the pointer, whatever is selected.

## The run's controls

> **Reference**  
> Tab: **Track**  
> Place: the row under the run strip  

The controls of the shot that the selected piece plays, or the piece at the playhead. Every change plays at once, without a new track.

![The row of run controls with numbers from 1 to 9](img/run-row.png)

1. The run and its shot
2. The reach of a change
3. The source
4. A pair of two parts
5. What the source is measured against
6. The mix of the fused source
7. The depth the strokes center on
8. The pull toward one end
9. The size of the strokes

**No run yet**, **No run plays at the playhead**
: The row is empty, because there is no run to control. Press `T` to track the shot. If a run exists, move the playhead over its piece on the run strip, or click the piece.

**Show in the row**
: Hides or shows one control of the row. Right-click an empty place in the row to open the list, and use **Show all** to get everything back. A hidden control keeps its value, and the Inspector always has all of them. [The window](interface.md#move-the-run-controls) tells how to move the row.

**Run**
: The number of the run and its shot. A click selects the run. If several runs play in the shot, the next click goes to the next one. With one run, a second click opens its controls in the Inspector. Always shown.

**Patch on top**
: Shown when a [**Patch**](modifiers-reference.md#patch) holds the points on half of the shot or more. The run's settings and new tracks do not show under it. A click mutes the patch. It stays on the Actions row and can be unmuted there.

**shot / action**
: How far a change reaches: this shot, or every shot of its action. Set it to **action** before correcting a fault that every shot of the action shares.

**Source**
: The signal the strokes come from. See [Sources](#sources). A ◆ beside it means that the shaft reads this shot differently. Pick **Shaft** to compare it.

**⇄ Pair**
: Makes a source from two parts. Click the part that moves, then the part it moves against. **on video…** picks them on the picture. It needs two tracked parts.

**vs**
: What the signal is measured against.
  - **Camera**, the default, takes out the motion of the camera.
  - **None** uses positions in the picture. A pan then plays as a stroke.
  - **A part** uses the motion relative to that part. A pair always uses its own second part.

**fused**
: Drag on it to move the handle of the [fusion pad](#fusion) without opening the pad. `Shift` moves it finely, and `Esc` puts it back. Only available when the source is **Fused**. A click opens the pad, and **depth**, which sets where the strokes take their depth and size from:
  - **mix**, the default, takes it from all parts together.
  - **pick** takes it from the one signal that the tracker picked. Pawscript switches to it when a body slowly sinks under small strokes, in shots of up to 10 seconds.
  - **pair** takes it from the distance between the two bodies.
  - **shaft**, or the name of a measured part, takes it from how much of that part is out.

  A source that cannot be used in the shot is gray, and its tooltip gives the reason.

**where**
: The depth the strokes are centered on. The size of the strokes does not change.
  - **center** uses the middle of the range.
  - **auto** follows the depth of the signal picked under **depth** in **fused**. Use it for a shot that wanders between shallow and deep. It is gray while the mix gives the depth.
  - **knots** is a curve of your own. Double-click the dashed line on the lane to add a knot, and right-click a knot to remove it.

  Nothing is lit while the strokes play as they were tracked. Click a lit choice again to go back to that.

**Level knot**
: A dot of your own depth curve, shown while **where** is on **knots**. Drag it to set the depth that the strokes center on at that time, and hold `Shift` for small steps. `Delete` or a right-click removes it.

**DC**
: Pulls strokes toward the bottom under 50 and toward the top over 50. Default 50, which is off.

**attack**
: Time that **DC** takes to follow a stroke. 0 to 20000 ms, default 0, which follows at once. It has no effect while **DC** is 50.

**size**
: The chips **ott**, **comp** and **agc**, as in [Size](#adjust). With none on, the shot keeps its own range. On a run of **Fusion track**, a right-click on one opens its settings.

The button for the direction is in the Inspector. It reads **as tracked** or **flipped** and works like `F`.

No control here moves a whole shot earlier or later. The modifier [**Time offset**](modifiers-reference.md#time-offset) does that.

A run made for a modifier has other controls. The first of them says what the run measures, for example **area · balls**.

**Correct its SAM mask here**
: Opens the painting tool on the mask of this run, in the frame on screen. Correct the mask and press `T` to track the run again.

**Re-track**
: Tracks the run again from its painted frames. The new run replaces this one.

**Delete**
: Removes the run. The modifier stays, and Undo brings the run back.

## Sources

> **Reference**  
> Tab: **Track**  
> Mouse: right-click a run piece, **Source**  

The source is the signal that a shot's strokes come from. Each row of the menu draws its own strokes. Holding the pointer on a row plays it on the lane, and a click picks it. Sources without data in the shot are counted at the end of the menu.

[Compare the sources](fix-tracking.md#compare-the-sources) shows how to choose one.

| Source | What it follows | Good for |
|---|---|---|
| **Flow timing** | Turn times from the motion of the whole picture. Plays after `T` when the run has only one part, or when no painted part held through the shot. A toy alone plays its own depth instead, where SAM is sure of it | Steady strokes with one large motion |
| **Fused** | Every painted part, weighted by how well they agree. Plays after `T` when the run has two or more parts and a painted one held through the shot | A shot where something else also moves |
| **Tracker's choice** | The one signal the tracker picked. The menu shows its name | Parts that disagree |
| **Shaft** | How much of the shaft is out: 0 is hilted and 100 is fully out | A shaft that stays in view |
| **Parts** | One painted part | A shot where one part does all the work |
| **Pairs** | One part measured against another | Two moving bodies, or a moving camera |
| **Bodies** | The center of a character, or the distance between two | Parts that are hidden most of the time |
| **Other** | All points, the camera, or the share of points in view | Finding out what the tracker saw |

A run of **Flow track** has a single source, because it follows no parts. Paint parts and press `T` to get the others.

**Flow timing** brings finished turns. Camera removal, the stroke axis, **vs**, **where**, **size**, the shaft marks, the mix and the settings under **Strokes** and **Drawings** cannot act on it. If one of them is set, the shot changes to **Fused** or to the tracker's own signal, and a message says so. A **Flow timing** picked by hand stays, and the setting waits until **Fused** is picked.

A part can have several measures. They are in the submenu of its row:

| Measure | What it is |
|---|---|
| **Position** | Its place along the stroke axis |
| **Own motion** | Its motion inside the body around it |
| **Left / right**, **Up / down** | Its center in the picture |
| **Size** | How much it grows and shrinks |
| **Area** | The area of its outline. Good for an X-ray view |
| **Length**, **Width**, **Length over width** | The shape of its outline |
| **Bulge** | Its widest place near the base. Follows a knot |
| **Angle** | Its tilt |
| **Inside**, **Inside, by area** | How much of it is inside |
| **Out** | Its visible length as a share of its full length |
| **Knot in / out** | 0 is out, 0.5 is at the entrance and 1 is in |

**Area**, the shape measures, **Angle** and **Inside, by area** need the outline that SAM makes.

### The shaft

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Direction, splits and anchors**  
> Key: `Alt+1` fully out, `Alt+2` hilted  

`Alt+1` marks a frame as fully out, and `Alt+2` marks it as hilted. The two marks set the ends of the scale. Mark both when the strokes of **Shaft** are too short or never reach the bottom.

With the source **Shaft** there is one mark of each kind, so a press on another frame moves it. With any other source the keys set [depth marks](#direction-anchors-and-depth).

**Shaft strip**
: The strip at the foot of the lane, which shows how much of the shaft is out. A thin line is an unsure reading, hatching means hidden, and a blank place means lost. A click on its upper edge marks the frame as fully out, and one on its lower edge marks it as hilted.

**Depth mark**
: A frame marked as fully out or hilted. Drag it to another frame, or press `Delete` to remove it. A click moves the playhead there.

**Knot line**
: Where the knot sits on the shaft. Drag it up or down to set it, and double-click it to go back to automatic. **K** stands in its place while no knot was found.

On the video, the visible part of the shaft is drawn from its base to the measured entry, and the part inside is dashed. Drag the handles to correct the length, angle, base or width of the shaft. A click on its label opens a menu with the two marks, **Clear the depth marks** and **Reset the shaft corrections**. **Show the shaft on the video** in the View menu turns it on and off.

## Direction, anchors and depth

> **Reference**  
> Tab: **Track**  
> Menu: **Track > Direction, splits and anchors**  

**Flip**
: Turns the direction of the shot at the playhead over. Key: `F`. The tracker cannot tell in from out, so the first track of a shot can be upside down.

**Split**
: Cuts the run at the point of the line nearest to the playhead. Key: `K`. Each half has its own direction, source and settings, so use it where a shot changes partway.

**Anchor**
: Marks the frame where a stroke turns: `Alt+0` a bottom and `Alt+9` a top. The nearest turn moves onto the frame, a missing one is added, and a shot that runs the wrong way is turned over. The depth stays. On the lane it is a small triangle beside the line that points at the turn. Drag it to move it, or press `Delete` to remove it. The same key on the same frame also removes it. In its right-click menu, **Set the depth too** makes it a depth mark or back, and one row removes every anchor of the shot. [What an anchor does](fix-tracking.md#what-an-anchor-does) lists its effect on each fault.

**Depth mark**
: `Alt+2` says that the stroke is fully in on the frame (0), and `Alt+1` that it is fully out (100). It does what an anchor does, and the shot and its Autorange band also reach that end. A shot can hold several. On the lane it is a diamond at the bottom or the top, and it is moved and removed like an anchor. `Alt+M` puts the middle, 50, on a frame. [The shaft](#the-shaft) says when `Alt+1` and `Alt+2` set the shaft's marks instead.

**Re-normalize**
: Starts a new depth scale at the playhead. Key: `Shift+N`. Each side of the playhead is scaled to the full range on its own. Use it where a few long strokes leave the rest of the shot too small. It makes short strokes longer. If it is set inside a steady stretch, equal strokes come out at different sizes.

**Stroke axis**
: The direction in the picture that counts as in and out. Key: `X`. Press on the out end and release on the in end. It is used by the next track. For a finished run, use **Stroke axis** in Adjust. While something is selected, `X` deletes that instead, so press `Esc` first.

An anchor at a bottom or a top, and a depth mark, also decide the direction of their shot, so `F` waits there until the mark is removed. In a split run a mark decides only for its own half.

## Adjust

> **Reference**  
> Tab: **Track**  
> Panel: **Inspector**  
> Mouse: double-click a run piece  

All controls of one shot of a run. **Adjust** unfolds them.

Most of them need a run of **Fusion track**. On a run of Flow track or Track part, the line **Only a Fusion track can be adjusted here** stands in their place. A run whose stored tracks are missing asks for a new track there. Press `T` to track the shot with Fusion.

**Reset**
: Puts the shot back to how it was tracked. The **Reset** beside **Size** and the one beside **Fusion** return only that part.

**Size**
: How strokes are scaled.
  - **own** stretches the shot as a whole, so a shallow stroke stays shallower than a deep one beside it.
  - **ott** raises small strokes and lowers big ones, toward full. It removes real differences in depth. **depth** sets how far, 50 % by default, and at 100 % every stroke is full. **min rev** sets the smallest reversal it moves.
  - **comp** holds back strokes over 1.5 times the usual size. Use it when one large stroke makes all the others small. Drag the handle on its curve down to hold back harder. The handle under the curve sets which slow moves count as a change of depth and are kept, from 8 seconds by default.
  - **agc** follows a slow change in size. **window** sets how slow, from 1 to 60 seconds, 8 by default. A short window makes every stroke the same size.
  - **shaft** takes the depth from the shaft. It is there only when a shaft was measured.

![The same strokes four times: as tracked, then with ott, comp and agc](img/size-modes.png)

**Stroke axis (this shot)**
: The direction that counts as in and out in this shot. A wrong axis makes strokes small and uneven.
  - **tracked** keeps the axis of the run.
  - **auto** finds it.
  - **vert** counts up as out, and **horiz** counts right as out.
  - **arrow** takes one drawn on the video, from the out end to the in end. **On video** starts the drawing.

**Direction**
: Says whether the measured shaft agrees with the direction of the strokes. If it says the other way, press `F` and check one thrust. Without a measured shaft, only the key is shown.

**Smart stroke**
: Fuses the painted parts and takes new turns from them. On for new runs. It never picks the shaft.

**Bake this shot**
: Fixes the points. **Unbake** drops them and plays the run live again.

**Drawings**
: Shown when a character is drawn on twos or threes. **retimed** moves the turns off the held frames, and **as tracked** leaves them.

### Camera removal

| Setting | What it does | Default | Range |
|---|---|---|---|
| **Camera** | **auto** is as tracked, and **off** takes nothing out. The others measure the camera again: its movement, also its zoom, or also its rotation | auto | auto, off, move, zoom, rot |
| **Strength** | How much is taken out. Too much weakens strokes that move the whole picture | 100 % | 0 to 100 |
| **Smooth** | Smooths the camera's path first. Raise it when the removal adds tremble | 0 ms | 0 to 2000 |
| **Camera from** | What counts as background. Used by **move**, **zoom** and **rot** | static points | static points, all points |

A shot marked as a turntable, as a POV or as riding the stroke starts at **off**. There the motion of the picture is the stroke, or the bodies turn. **Default** goes back to that.

### Strokes

| Setting | What it does | Default | Range |
|---|---|---|---|
| **Min stroke** | Smallest turn that counts, as a share of the strokes around it. Too high loses small strokes, and too low keeps tremble | 4 % | 0 to 30 |
| **Min length** | Shorter strokes are merged. Steady fast ones stay | 120 ms | 0 to 400 |
| **Max speed** | Faster strokes are made shallower. 0 turns it off, and a device may then not keep up | 600 /s | 0 to 1000 |

**Advanced (next track ↻)**
: Holds the values that the tracker itself makes strokes with. They apply to the next track with the tracker chosen in the panel, and the open run keeps its own. They rarely need changing, because the settings above do the same on a finished run.

| Value | What it changes | Default | Range |
|---|---|---|---|
| **Smoothing window** | Smoothing before the turns are found | 150 ms | 0 to 2000 |
| **Min stroke size** | Smallest turn that counts | 0.04 | 0 to 1 |
| **Local range window** | Time over which strokes are scaled together. 0 uses the whole shot | 3000 ms | 0 to 60000 |
| **Local range floor** | Keeps an almost still stretch from being scaled up. 0 turns it off | 0.75 | 0 to 2 |
| **Output min pos**, **Output max pos** | The ends of the script | 0, 100 | 0 to 100 |
| **Simplify tolerance** | How many points stay between turns. 100 keeps only the turns | 100 | 0 to 100 |
| **Min hold at a turn** | Shortest rest that becomes a hold. 0 turns holds off | 0 ms | 0 to 10000 |
| **Min point spacing** | Shortest time between two points | 60 ms | 0 to 2000 |
| **Max speed** | Speed limit. 0 turns it off | 500 /s | 0 to 5000 |
| **Turning points on frame timestamps** | Puts each turn exactly on a frame | off | on, off |
| **Fill strokes the tracker missed** | Adds strokes from the rhythm of the picture | off | on, off |
| **Remove the camera trend** | Takes out slow pans, zooms and orbits | on | on, off |

### Fusion

> **Reference**  
> Panel: **Inspector**, **Adjust**, **Fusion**  

The **Fused** signal is a mix of relationships, each of which is a part on its own or one part against another. The header gives the confidence of the mix, and **Reset** returns everything to automatic.

[![The handle of the fusion pad is dragged, then the depth is taken from the shaft, and the line changes](img/loop-mix.webp)](img/loop-mix.mp4)

*The line changes while the mix is dragged.*

**The pad**
: Weighs the mix. Drag to move the handle, hold `Shift` for small steps, and double-click to return to the automatic mix. The handle starts on the faint ring, where the automatic mix sits. The further it is from the ring, the more the parts around it take over, and at an edge only they play.
  - **relative**, at the left, favors parts measured against each other. Move toward it when the camera or both bodies move.
  - **absolute**, at the right, favors parts on their own.
  - **core**, at the bottom, favors hips, thighs and torso. Move toward it when an arm or a head disturbs.
  - **extremities**, at the top, favors hands and heads. Move toward it for a handjob or fellatio.

If a line under the pad says that the parts on a side move like the automatic mix, moving the handle there changes little. Paint another part of that kind and track it, or weigh the relationships instead.

**smooth**
: Smooths the signal between the turns. On by default. Turns, impacts and holds keep their place.

**direction**
: Reads everything along one stroke direction. Off by default. Try it where bodies sway sideways.

**Relationships**
: What the mix is made of, with the share of each. Drag a bar to weigh one from 0 to 8 times, and double-click it to reset. **pin** uses only the pinned ones, and **×** leaves one out. **↺** returns a weight to automatic. A star marks one that the action raises.

**Anchors**
: Shown when the shot has [anchors or depth marks](fix-tracking.md#what-an-anchor-does). Says what each one did to the mix.

**Fusion details** is folded, and holds the rest:

**Act tags**
: How much the action leads the mix, from 0 to 100 %. A click on an action ignores it for this shot. Ignore one that is wrong, because it raises the wrong parts.

**How**
: Shows the type of each stroke, the rests at the turns and the impacts. Strokes of one type have one color, a tick is a rest at a turn, and a red dot is an impact. [Detail](#detail) places holds from it.

**The parts**
: Shows how far each part leads or lags the stroke, and its share. A part marked **in** moves with the stroke, while **+80 ms** comes 80 ms after it. **pin** uses only the pinned parts, and **×** leaves the part out of every relationship at once. [How much each part counts](how-it-works.md#how-much-each-part-counts) explains the shares.

## Detail

> **Reference**  
> Tab: **Track**  
> Panel: **Inspector**, the **Detail** chip beside **Adjust**  
> Mouse: right-click the stroke lane, **Detail**  

How many points a tracked shot has between its turns. The turns themselves never move, and strokes that are alike get the same layout.

![The same stroke with each of the five choices](img/detail-choices.png)

*The dashed line is the tracked motion, and the dots are the points of the script.*

| Choice | Points |
|---|---|
| **Turns only** | Tops and bottoms |
| **+ Midpoint**, **+ mid** | One more on the way, where a move changes its speed |
| **+ Midpoint + Hold**, **+ mid + hold** | Also the start and the end of a hold |
| **Device curve** | Points where the device's own curve would leave the tracked motion. This is the default |
| **Free** | As the motion needs. It can feel jerky |

**Detail applies to**
: Whether a choice is for every shot, for this shot, or for an **area**, which is the range or the loop. A shot or an area with a choice of its own no longer follows the default. **Clear** removes that choice, and so does **Shot: follow the default** in the right-click menu.

**The Detail chip**
: Shows the choice of the shot in short words such as **+ mid + hold**, and how many points it added. A click opens all of the controls.

**Sensitivity**
: How readily points are placed, from 0 to 100, 50 by default. Higher places more holds and midpoints. It has no effect on **Turns only**.

**Simplify to this detail…**
: Reduces points that are already there, such as those of an imported script. The result is shown in gold first; **Use** takes it and **Cancel** drops it. Tracked strokes are left alone, because Detail sets their points. Lower **Sensitivity** for fewer.

## What is kept

| Step | Kept | Changed |
|---|---|---|
| Track again after changing a tracker setting or a cut | Direction, source, anchors, depth marks and shot settings | The newest run plays where the two overlap |
| Track with another tracker | The older run and all its settings | The new run plays in its range |
| Track after painting or repainting a part | The run, with everything set on it | Only that part is tracked and added |
| Flow track after Fusion track | Every shot that already plays a run | Only empty places are filled |
| **Split** | The tracked motion | Each half gets settings of its own |
| Delete a piece | The run, in the Tracking panel | The place no longer plays it |
| Delete a run | Nothing. `Ctrl+Z` brings it back | The run and its pieces are gone |
| Move or delete a cut | The tracked motion of every run | Each side of a new cut gets settings of its own. Flow runs and **Flow timing** are measured again for the new shots, from the motion that was kept |

If nothing was painted or changed since the last track, `T` says so and does nothing.

## Live and baked

> **Reference**  
> Menu: **Track > Bake**  
> Key: `Shift+B`  

A live shot follows every change at once. A baked shot has fixed points. `Shift+B` bakes, and **Unbake** in the Track menu makes it live again. On the Shots row, the line under a live shot is dashed and the line under a baked one is solid.

A point moved by hand leaves the shot live. The change is kept as a [hand edit](modifiers-reference.md#hand-edits) on top of the run, unless **Hand edits stay live** is off in Settings. If it is off, the edit bakes that piece of the shot. Publish and Export write live and baked shots alike, so baking is never required.

## Marks on the lane and the runs

| Mark | Meaning |
|---|---|
| Orange hatching | The Flow run is doubtful there: confidence from 0.1 to 0.3 |
| Red hatching | Confidence under 0.1. Look here first |
| `?` on the Shots row | The penis, the balls or the hips that the tagger found were lost there for a second or longer. On a Flow run of 3D animation, the shot may be upside down. The tooltip says which |
| Small triangle beside the line | An anchor: red under a bottom, blue over a top |
| Diamond on the lane | A depth mark: red fully in, blue fully out. A green one in the middle comes from `Alt+M` |
| Thin colored line | The signal of a run |
| Gray line over a live shot | Another run, or the script before a change |
| Dashed line | The depth that the strokes follow, with **where** on **auto** or **knots** |
| Hatched piece in the run strip | The run does not play there. The tooltip says what does |

Only a Flow run that reads the motion of the picture has the hatching. The strokes of the [picture model](live-action.md) have none, and every shot needs a look there.

**Go to the next low-confidence stretch** in the Track menu visits the hatched places, and the shots that may be upside down, in order. It has no key by default. **Checked: hide this** in the right-click menu hides a hatch that is fine.

A click on a `?` for lost parts opens painting on the first frame of the stretch. `T` then tracks only that stretch. A click on a `?` for the direction selects the shot. `F` flips it, and **Checked: the right way up** in the right-click menu keeps it as it is. Either one removes the `?`, and a new track keeps that direction. An anchor, a depth mark or a flipped stretch in the shot removes it too.

### Ghosts

> **Reference**  
> Mouse: right-click the stroke lane, **Ghosts**  
> Key: `Alt+G`  

A ghost is a line drawn behind the points for comparison, such as another run or a script from a file. It never plays. Compare it with the points to see where a run has a stroke that yours lacks. The menu decides which are drawn, and its last part has a switch for each run and reference.

**Show ghosts**
: Turns the ghosts of all lanes on and off. The line of what plays stays, because it is no ghost.

**Ghosts on this lane**
: Turns them on and off for one lane, for example to see only the points of a lane that has many runs.

**Only the run that plays here**
: Hides every other run, reference and signal line. Use it when several runs lie over each other.

**Tracker runs**, **Flow track**, **SAM**, **References**, **Signal lines**, **Machine**
: Hide or show one kind. **SAM** is the runs of Track part. **Signal lines** are the thin lines a run was read from, and **Machine** is what the simulated machine does.

**A run or a reference**
: The list at the end has a check mark for each one. The run that plays here comes first. Without its check mark, its line is hidden and it still plays.

### Keep a stretch as a reference

> **Reference**  
> Mouse: right-click the stroke lane, **Use as a reference…**  

**Use as a reference…**
: Saves a stretch of a run whose strokes are right, as a small file in the data folder. The file is meant for measuring a tracker against later. It changes nothing in the script, and Pawscript itself does not read it for a track.

The stretch is the range, or the shot under the pointer. Drag over a bad place to strike it out, then press `Enter` to save or `Esc` to cancel. **saved** lists the stretches kept for this video, and can remove one. The project must be saved first.

## What the tracker sees

> **Reference**  
> Tab: **Track**  
> Place: over the video, with the list of parts at its left edge  

**Run overlay** in Settings under **Tracking** decides what a run draws over the video.

| Choice | What is drawn |
|---|---|
| **Tracker view** | Each part with its color, center and points. The default |
| **Groups** | A trail behind each point, in the color of its group |
| **Direction** | A trail behind each point, colored by its direction |
| **Points only** | The points |

With **Tracker view**, a column at the left of the video lists the parts.

![The video with the tracker view and its column, with numbers from 1 to 5](img/tracker-view.png)

| | What it is |
|---|---|
| 1 | A part. A click hides it, and `Ctrl` with a click shows only that part |
| 2 | How much the part moves. A line under the bar is the share of its points that were lost, shown from 15 % |
| 3 | How closely the part follows the stroke. `1` is exactly |
| 4 | The buttons that turn the layers on and off |
| 5 | The options, with the opacity of each layer |

Look here when a line is wrong. A part with a low number or a long line of lost points is the one to paint again. A click on a label in the picture shows that part alone.

The buttons under the list turn the layers on and off:

| Button | What it draws |
|---|---|
| **Pick a pair** | Nothing. Click two parts on the video to measure one against the other |
| **Points** | Every visible point, as a dot in the color of its part |
| **Center paths** | The path of each center, 2 seconds back and ahead. A path that ends early means that its points were lost or placed anew there |
| **Part outlines** | The painted parts, as their points carry them along. A faint outline is a doubtful one |
| **Heatmap** | A glow where the points are, and where they move |
| **Labels** | The names. Hold `Alt` to see them in full |
| **Camera motion** | The camera's motion, as an arrow and a grid. Compare it with the picture if the strokes follow the camera |
| **Stroke axis + pair** | The line that counts as the direction of the stroke. A wrong one makes strokes small and uneven |
| **Fusion view** | How much each part adds to the fused signal, as a ring and a percentage. The shot has to play **Fused** |
| **Info card** | A card with the numbers of the run beside the column. Off by default |
| **Skeleton** (`Shift+Y`) | A skeleton through the painted parts. It is only a drawing, and the stroke is not read from it |

**Tracker view options** at the top of the column has a switch and an opacity for each layer, and these:

**Show trackers of**
: **Selection**, the default, draws only the selected shots. **Playhead** draws whatever is at the playhead.

**Overlay opacity**
: The opacity of all layers together. Default 100 %.

**Heat size**
: Size of the glow around each point, 0.5 to 4 times. Default 1.6. Larger merges the points of a part into one area.

**Heat shows**
: Where the points are (**density**), what moves (**speed**), or **both**, the default.

**Occluded points**
: Draws hidden points as small squares. Off by default. Turn it on to see where a part went behind another.

**Sparkline**
: Adds the last 3 seconds of the signals to the info card.

**Heatmap opacity**, **Points opacity**, **Parts opacity**, **Bodies opacity**, **Camera opacity**
: The opacity of one layer. **Overlay opacity** then applies to all of them. **Bodies** are the center paths and the rings of the characters. Lower a layer that hides the picture.

**The switches of the layers**
: Turn a layer on and off, as its button under the list does.

**The length of the labels**
: How much the labels on the picture say. **short**, the default, has the name. **full** adds the numbers, as holding `Alt` does.

### Marks on the picture

With **Tracker view**, these are drawn while a shot with a run is under the playhead.

**A tracked point**
: One place in the picture that the tracker follows from frame to frame, in the color of its part. A ring around it means that it belongs to a painted part. A hollow point was lost a moment ago, for example behind a hand.

**The outline of a part**
: The painted part, carried along by its points. The cross is its center, and the small scale beside it is its position along the stroke. A faint outline means that too few points agree, so look there first when a stroke is wrong.

**The label of a part**
: The name of the part. A number such as **.02** after it counts the pieces that were painted of the same part. A click shows that part alone, and another click shows all of them again. **primary** marks what the stroke comes from, with its value from 0 to 1.

**A motion group**
: Points that move together and belong to no painted part. Older projects used them for the stroke. Paint the part if its motion is wanted.

**The other labels**
: These name what is not a part:
  - **axis** is the line that counts as the direction of the stroke.
  - **cam** is the motion of the camera, with an arrow. The faint grid moves with the background.
  - **fused** is the stroke that all parts make together, from 0 to 1.
  - A percentage is the share of one part in the fused stroke.
  - **B** and **T** are the centers of **Bottom** and **Top**.

**The shaft on the picture**
: The shaft at its full length, dashed where it is inside. Drag the tip for the length, the base to move it, a side for the width, and the grip past the tip for the angle. `Shift` makes a drag finer, and `Ctrl` snaps the angle.

**The marks beside the shaft**
: Two marks beside the shaft. **tracked** is the position that the tracker reads in the picture, and **script** is the position of the script. If they are more than 10 apart, a line in the warning color joins them. Click **tracked** for the depth marks of [The shaft](#the-shaft).

**What a running track draws**
: The points or masks of the frame that is worked on, with the progress along the lower edge of the picture. A denser mask means that SAM is surer of it. Turn it off with **Show tracking activity on the video** in the View menu.

**What the tagger sees**
: The tags of this frame, each with a box and a score, and the heat of each part. Strong ones named an action or a part, and faint ones did not. `Alt+Shift+H` turns it on and off.

**The buttons of the stroke axis**
: Show while the stroke axis is drawn. **auto** finds the axis, **vert** counts up as out, **horiz** counts right as out, and **arrow** takes the drawn one. **Clear** removes the arrow. The next track uses the choice.

**Still**, **Unassigned**
: Rows of the list for the points that belong to no part. **Still** ones do not move, and **Unassigned** ones move with nothing else. Hide them to see the parts better.

**The numbers in the info card**
: **primary** is the signal that the stroke comes from, and **why** is the rule that chose it. **direction** says whether the signal was turned over. Point at a part to add its own numbers.
: **camera confidence**, **points visible** and **tracker confidence** go from 0 to 1. A low one means a doubtful stretch.

## What Suggest sees

> **Reference**  
> Tab: **Track**, with the video paused  
> Menu: **View > Show what Suggest sees**  
> Key: `Alt+Shift+S`  

A view that shows how **Suggest** reads the frame on screen. Use it when Suggest leaves out a part or puts it in the wrong place. Nothing is painted, and no setting changes. The same switch is **What Suggest sees** under **Overlays** in the right-click menu of the video.

Each part's heat is drawn in the part's color. The denser the dots, the surer Suggest is that the part is there. The panel at the right lists the parts with their peak from 0 to 100, and a click on a part shows that part alone. Another click shows all of them again. The arrow at the top of the panel folds the list, so the picture under it shows.

Under each part are the spots Suggest found, with their confidence:

| Outline | Meaning |
|---|---|
| Solid | Suggest offers it |
| Long dashes | Held back, because it is under the confidence set in the groups list |
| Dots, name struck through | Dropped. The line below gives the reason. Spots of a part dropped for the same reason share a line, with their number and the best one's confidence |

The parts under **Too faint** have heat, but never enough for a spot. **Reads more like the torso** means that another part is hotter in the same place. **Rough outline** means that SAM drew something unusable, so the outline comes from the heat.

**A part in the list**
: The part with its strongest heat, from 0 to 100. A click shows the heat of this part alone, and another click shows all of them again.

**Read this frame again**
: Asks Suggest again for the frame on the screen. The button is gray while the video plays.

**All parts**
: Shows the heat of every part again after one was picked.

**Fold the part list**, **Open the part list**
: Hides or shows the list, so that the picture under it can be seen.

**Close the Suggest view**
: Turns the view off, as `Alt+Shift+S` does.

The painted parts of the frame count as context, so press the refresh button in the panel after painting or changing a setting. **Suggest** can pick another frame at the start of a shot; this view always reads the one on screen. If Pawscript is opened with the view left on, it reads nothing until the refresh button is pressed.

## Files of a run

| File | What is in it | If it is deleted |
|---|---|---|
| `<project>.pawruns`, beside the `.pawproj` | Every run of the project. A track of 60 seconds with 256 points takes about 3 MB | The runs are gone and must be tracked again. Baked points stay in the project |
| `.cache\flow` in the models folder | The measured motion of Flow track, up to 4 GiB. The oldest is removed first | The next change to a cut asks for a new Flow track |

Runs are written when the project is saved. To make the file smaller, remove runs in the Tracking panel and save. Keep the `.pawruns` file beside the project when the project is moved. [Files and folders](files.md) lists every folder and what to back up.

> **See also:** [Tracking](tracking.md), [When a track is wrong](fix-tracking.md), [Every setting](settings-reference.md#tracking), [Messages](messages.md)

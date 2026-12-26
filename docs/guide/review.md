# Review

The Review tab finds what is wrong with a script before somebody plays it.

> **Reference**  
> Tab: **Review**  
> Key: `Ctrl+4`  

It marks problems on the timeline, counts the strokes and compares the script with another one. For example, a red tick at 3:12 in the overview marks a move far over the speed limit, and its right-click menu selects the points.

The checks read the script as it plays, with Autorange and the modifiers in it, and they run again after every edit.

[![Select its points brings the lane to a move that is too fast, and the red tick goes away once the move is corrected](img/loop-review.webp)](img/loop-review.mp4)

*Find a problem, go to it, correct it.*

> **Note:** No check can tell whether a stroke goes the wrong way or comes late. Before going through the numbers, watch the whole video once with the script. [Check before you publish](good-script.md#check-before-you-publish) lists what to look for.

## Problems

A problem is a small tick at the bottom of the overview and of the stroke lane. Its color says how serious it is: red is an error, amber a warning, and blue only information.

![The overview with a red and an amber tick shown larger above it, the right-click menu of the red one, and the count in the status bar](img/problems.png)

1. A red tick, which is an error.
2. An amber tick, which is a warning.
3. The number of errors and warnings, in the status bar. If there are none, the triangle is gone.

To go through them:

1. Zoom the lane with the wheel until single strokes can be seen. The overview above it still shows the whole video.
2. Hold the pointer on the first red tick in the overview to read what is wrong.
3. Right-click it and pick **Select its points**.
4. Click the time ruler a little before the spot, and play it.
5. Correct it with the table below. The tick goes away when it is right.
6. Go on with the next red tick, and look at the amber ones after that.

The ticks in the overview belong to the lane you work on. The right-click menu of a tick has a short name of the problem at the top, such as **Problem: speed limit**, and two entries:

**Select its points**
: Selects the points of the problem and moves the lane there if they are out of view. The playhead stays where it is. If the problem is on another lane, that lane becomes the active one.

**Copy message**
: Copies the sentence that the tick shows, for example for a question to somebody else.

Correct every error, look at every warning once, and leave the warnings that match the video. The count does not have to reach 0.

### Errors and warnings

Under the pointer, a tick in the overview shows a sentence with the numbers and the time of the problem. If several problems lie under one tick, it shows the most serious one. The tables below list the words to look for, and `…` stands for the rest.

| Tick | What it means | What to do |
|---|---|---|
| **Peak … pos/s is over the 800 pos/s ceiling** | A move is faster than 800 pos/s. Over 1200 it is an error | Select its points and press `Alt+L` (**Limit speed**). If no point on the lane gets selected, a modifier makes the move, so make the modifier weaker or longer |
| **… shorter than 20 ms** | Two points are less than 20 ms apart, and the position changes | Delete one of the two |
| **… s with no points between …** | 5 seconds or more without a point, with strokes before and after | Watch it. If something moves, [track the shot](tracking.md#track-a-shot). If nothing moves, leave it, or mark the shot as **Idle** |
| **Position jumps … units across the cut** | The position changes by 50 or more across a cut | Watch the strokes on both sides. If one side goes the wrong way, press `F` there. If both are right, leave it |
| **… after the end of the media** | Points after the end of the video | Delete them |
| **… without a usable time or position**, **… outside 0..100**, **… before time 0**, **… out of time order**, **… share a timestamp** | A broken point: no number, outside 0 to 100, before 0:00, or in the wrong order | These come from an imported file. Delete the point, or import a good copy |

Long, even strokes give many warnings about a jump across a cut, because a cut falls in the middle of a stroke. If the direction is right on both sides, they need no correction.

**A cut too fast to play**
: A message in the status bar. Points that were placed by hand at a cut ask for more than 800 pos/s, and the join at a cut never moves such points. **Show** goes to the first one. Move one of the points closer to the other in depth, or further away in time.

### Information

Blue ticks are not counted in the status bar, and a script can be published with all of them.

| Tick | What it means | What to do |
|---|---|---|
| **… in a flat hold at … add nothing** | Points in the middle of a flat line | Nothing |
| **Rhythm continues unbroken across the cut** | The rhythm goes on over a cut without a break | Nothing, if the picture goes on too. If the new shot has another pace, correct its strokes |
| **… tiny reversals** | Three or more turns in a row of 2 or less | If the device would tremble in a hold, select the points and press `Shift+S` (**Simplify**) |
| **Micro glitch** | A wiggle of less than 6 units within 60 ms, often where two parts meet | Delete the point in the middle |

### What is checked

> **Reference**  
> Panel: **Settings**, under **Playback & device**  
> Key: `Ctrl+,`  

**Review checks**
: Which lanes are checked. **Focused lane** checks the one you work on, and **Every lane** also checks roll, twist and the others.

**Check the device profile**
: Also checks the limits of the chosen [device profile](#device-profiles). Off by default. The checks for fast moves and close points then use the figures of the profile, or the limit for a script where that one is stricter. If your own profile has a narrower **Range low** or **Range high**, the points outside it are marked too. For the Nucleus Capstan, a blue tick with **The planner will reshape this** marks the strokes that the machine will round off. The ticks for fast moves and close points are then only blue too. A move over 800 pos/s is then easy to miss, so turn the check off again before you publish. Leave it off for a script that is going to be shared.

> **See also:** [Usual faults and what their repair costs](good-script.md#the-usual-faults), [When a track is wrong](fix-tracking.md)

## The speed limit

A script is held to 800 pos/s. That is a full stroke in 125 ms, about as fast as a body or a hand moves. A faster move is a fault in the script, for example a point at the wrong frame.

Many devices are slower than that, but the script does not have to be made for them. The player fits it to the device when it plays. A script that is slowed down for one device has lost its fast strokes for everybody whose device could play them.

For a player that cannot do this, [**Export funscripts…**](publish.md#export) (`Ctrl+E`) has **Device safe**. It writes a separate copy, held to the limits of the chosen profile.

## Statistics

> **Reference**  
> Tab: **Review**  
> Panel: **Statistics**  

The Statistics panel shows numbers and charts of the lane you work on, as it plays. Use them to find a part to look at, because a number alone does not make a script good or bad.

![The Statistics panel over the whole script, with the numbers at the top and the Position and Speed charts below them](img/statistics.png)

**Whole**, **Range**, **Selection**
: What is counted: the whole script, the range set with `I` and `O`, or the selected points. If there is no range or no selection, the panel says so and shows the whole script.

**Copy as text**
: Writes the numbers to the clipboard, for a release post or a note.

These numbers point to a fault:

| Number | What it is | When to look closer |
|---|---|---|
| **Over the ceiling** | The share of moves over 800 pos/s | Above 0 %. The red bars in the Speed chart are the same moves |
| **Time at rest** | The share of the time with no motion | Higher than the video explains, which often means a forgotten shot |
| **Longest gap** | The longest time between two points | Longer than any pause in the video, for the same reason |
| **Typical range (p5–p95)** | The depth used most of the time, without the few extremes | Much smaller than 0 to 100 in a video with deep strokes. See [Autorange](autorange.md) |
| **Mean amplitude** | The average depth of one move, from turn to turn | Small in a part with long strokes |
| **Strokes/min (active)** | The pace, without the pauses | Twice or half the pace that you count in the video |
| **Peak speed** | The fastest move | Over 800 pos/s |

The others describe the script and need no correction:

| Number | What it is |
|---|---|
| **Duration** | The time covered |
| **Points that play** | All points, with those that modifiers add |
| **Strokes (cycles)** | How many strokes there are. A stroke is one down and up together |
| **Strokes/min** | The pace, with the pauses in it. It is counted from the first point to the last |
| **Avg speed** | The average speed of all moves. It says how hard a device has to work, and nothing about the pace |
| **Median speed** | Half of the moves are slower than this, and half are faster |
| **90th pct speed** | 9 of 10 moves are slower than this. If **Peak speed** is far above it, a few single moves are the fast ones |
| **Mean move time** | The average time of one move, from turn to turn. Two moves make a stroke |
| **Up / down speed** | The average speed out, and the average speed in. If the first is higher, it pulls out faster than it goes in |

To check the pace of a part:

1. Set a range with `I` and `O` over ten seconds.
2. Count the strokes in the video, and multiply by 6.
3. Choose **Range** in the panel and compare the result with **Strokes/min (active)**. Moves smaller than 10 positions are not counted.

If the script has half the strokes you counted, the tracker joined two into one. [When a track is wrong](fix-tracking.md) says what to do.

### Charts

**Position**
: The share of the time spent at each depth. 0 is deepest and 100 is out. A tall bar at either end means that the script sits at its limit there.

**Speed**
: The moves sorted by speed. The mark is the limit of 800 pos/s, and the bars past it are red.

**Strokes per minute**
: The pace over time. A flat line over many minutes means that every part has the same pace. If the video does not, the script misses its build-up.

**Amplitude**
: The average depth of the moves over time. If it is flat, every part feels equally deep. [Autorange](autorange.md) gives each action its own depth, and a [modifier](modifiers.md) changes one part.

## Heatmap

> **Reference**  
> Tab: **Review**  
> Panel: **Heatmap**  
> Key: `H` (**Speed colors** on the lane)  

The heatmap colors the script by speed, from slow to fast. The overview always shows it, and `H` turns the same colors on and off on the lane you work on.

The overview shows the whole video at once, so these can be seen without playing it:

- An empty stretch has no motion. Check that nothing was forgotten there.
- One color from start to end means no build-up. Compare it with the video.
- A thin, bright line in a slow part is often a single bad point.
- The thin line at half the height of the overview is the top of the scale, 800 pos/s unless you change it. A bar that reaches above the line is faster than that.

**Color scale**
: **Heat**, **Viridis**, **Cividis** or **Gray**. Viridis and Cividis are easier to tell apart for people who are color blind.

**The color bar**
: Which color stands for which speed, from no motion at the left to the top of the scale at the right. The white tick marks the limit of 800 pos/s. Moves at the top of the scale or faster all have the last color.

**Follow the speed ceiling**
: Ends the scale at 800 pos/s, the limit for a script. On by default.

**Top of scale**
: The speed that gets the last color, 50 to 2000 pos/s. It can be set while **Follow the speed ceiling** is off. A lower value, such as 400, shows the differences in a slow video. A higher one leaves more colors for the fast parts.

## Compare

> **Reference**  
> Tab: **Review**  
> Panel: **Compare**  

The Compare panel puts the script beside a second one, called a ghost. It is drawn behind the strokes and does not play. A ghost can be an earlier version, a script from somebody else or a tracker run of the same video.

![The Compare panel with an agreement of 87 % and the list of Regions below, and the ghost as a dashed line behind the strokes on the lane](img/compare.png)

### Compare with an earlier version

This shows what changed since the last publish.

> **Note:** The ghost holds the baked points, the tracked shots and the hand edits of that version. Its modifiers, **Autorange** and **Gap fill** are left out.

1. Open **Checkpoints** in the File menu.
2. Find the version and press **Compare** in its row. Its script appears on the lane.
3. Open the Compare panel in the Review tab and pick the version at the top.
4. Press **Compare** in the list again to take it away.

### Compare with a script from someone else

1. Press `Ctrl+Shift+O` and pick the funscript.
2. Choose **Add as reference ghost**. **Replace stroke** would overwrite the script.
3. Open the Compare panel and pick the file at the top.

If the other script lies beside the video, choose **Reference** when Pawscript asks about it at the first open. See [Scripts beside the video](library.md#scripts-beside-the-video).

### Read the result

1. Set **Compare over** to the whole script or to the selected range.
2. Look at **Agreement**, and then at **Timing bias** below it. If the bias is above 0, your turns come later than the ghost's. A steady difference in every shot is often an offset between two copies of the video.
3. Choose **Regions** under **Differences** and click a row to go there.
4. Play it and decide which script is right.
5. If the ghost is right, press the button in the row.

**Ghost to compare with**
: The second script. The list has only ghosts of the active axis, so a roll lane is never compared with a stroke.

**Compare over**
: **Whole script**, or **Selected range** for the range set with `I` and `O`.

**Agreement**
: The share of turns that both scripts have within 150 ms. It is green from 80 % and red under 55 %. Two scripts can agree and both be late, and a low score can mean that yours is better. Use it to find the places that differ, then watch them.

**Quick numbers**
: The comparison in figures, worked out at once after each change. [The numbers in full](#the-numbers-in-full) explains each of them.

**Full score**
: The same figures from the tracker, after a press on **Score with tracker**. It says whether the score is for your script the right way up, and finds the shift that fits best.

**Differences**
: Where the two scripts part, as a list of **Regions** or of **Extremes**. The list shows the worst places first, and a click on a line goes there.

**Score with tracker**
: Works out the agreement again and also checks the direction. If your script fits better the other way up, **Direction** says **Upside down** and **Agreement** shows the score of the script turned over. Press `F` on the shot to turn it over. The tracker has to be running.
: The direction is decided once for everything under **Compare over**. To check a single shot, set the range to it first.

**Regions**
: The stretches of 2 seconds that differ most, the worst first. **Mean** is the average difference in position there, and **Peak** the largest.

**Extremes**
: Single turns that only one of the scripts has. A click on a row goes there.

**Nothing to compare with**
: No ghost is loaded. Import a script with `Ctrl+Shift+O` and **Add as reference ghost**, or track a shot, and pick it at the top.

**Adopt this region**
: The button in a row of **Regions**. It takes the ghost's points for that stretch, and `Enter` on the row does the same. One undo step.

**Adopt in range**
: Takes the ghost's points for the range set with `I` and `O`. One undo step.

**Clear markers**
: Removes the marks of the differences from the timeline. The script does not change.

**Copy as text**
: Writes the numbers to the clipboard.

In a tracked shot, adopted strokes lie on the **Hand edits** row above the track, and the shot stays live. See [Editing](editing.md).

> **Note:** Ask the author before another person's points go into a script that will be published.

### The numbers in full

| Number | What it is |
|---|---|
| **Matched / extra / missing** | Turns in both scripts, only in yours, only in the ghost. Many extra ones mean that yours has more strokes, or that the ghost left some out |
| **Turning-point F1** | Precision and recall in one number. It is the same as **Agreement** |
| **Precision** | The share of your turns that the ghost has too. A low number means that your script has strokes the ghost does not |
| **Recall** | The share of the ghost's turns that you have too. A low number means that strokes are missing in yours |
| **Direction** | **Upside down** if your script fits the ghost better the other way up, **Right way up** if not. Only under **Full score** |
| **F1 as it is** | The score of your script without turning it over. Only shown when the direction is **Upside down** |
| **Timing error (median)** | How far matched turns lie apart. Half of them are closer than this. One frame is 33 ms at 30 fps |
| **Timing error (90th pct)** | 9 of 10 matched turns lie closer than this. A high number beside a low median means that single places are off |
| **Timing bias** | The usual difference of matched turns. Above 0, yours are late |
| **Best lag** | The shift that would line the two scripts up best. Above 0, yours is late. If every shot shows the same shift, the two copies of the video may start at different times |
| **Position correlation** | 1 when both scripts move the same way, 0 when they have nothing in common, below 0 when one is upside down. Under **Full score** it is measured the better way up, so read it under **Quick numbers** |
| **Velocity correlation** | The same for the speed of the moves in place of the position. It leaves out how deep each script sits |

### Show the differences on the lane

A reference also has a strip of its own under the lane. Right-click the lane, open **References** and the name of the file. The entries there are for that file alone:

**Diff**
: Draws the strip. It is solid where the turns agree and faint where a turn is missing or extra, and it is empty where the reference has no points. A click on a faint place goes to that turn. Hover the strip to read the counts, for the whole script or for the range.

**Color**
: The color of the reference line and of its strip.

**Remove**
: Takes the reference out of the project. The file on the disk stays as it is, and **Undo** in the message brings the line back.

> **See also:** [Checkpoints](library.md#go-back-to-an-earlier-state), [Bring in an existing script](library.md#bring-in-an-existing-script)

## Device profiles

> **Reference**  
> Panel: **Device**, under **Profile**  

A device profile holds the limits of one device. It changes three things: how the script plays on a connected device, the **Device safe** export, and the preview on the lane. The project and the published script stay as they are.

| Profile | Fastest move | Shortest gap | Moves sent earlier by |
|---|---|---|---|
| Generic stroker (conservative), the default | 250 pos/s | 80 ms | 0 ms |
| Generic stroker (fast) | 400 pos/s | 50 ms | 0 ms |
| The Handy | 360 pos/s | 60 ms | 100 ms |
| Kiiroo Keon | 300 pos/s | 80 ms | 150 ms |
| OSR2 / SR6 (DIY) | 330 pos/s | 60 ms | 50 ms |
| Nucleus Capstan | From its stroke window, 1200 pos/s at 100 mm | 20 ms | 0 ms |

The speed of the Nucleus Capstan comes from its maker. Every other figure in the table is an estimate.

If your device is not in the list, use **Generic stroker (conservative)**. To set your own limits, press **Duplicate** and change **Max speed** and **Min interval** in the copy.

**Device profile**
: The profile in use. The same choice is in Settings under **Playback & device**.

**Duplicate**, **New**, **Delete**
: Copy the profile, start one from the conservative values, or remove one of your own. A built-in profile can be neither changed nor deleted.

**Name**
: The name in the list of profiles. Name a copy after your device, so it can be told from the built-in one.

**Stroke window**
: The length that the machine travels between position 0 and 100, for the Nucleus Capstan only, 100 to 300 mm. A longer window lowers the fastest move in pos/s, because the same speed covers a smaller share of it.

**Max speed**
: The fastest move that is sent, in pos/s. Too high, and the device falls behind or skips. Too low, and fast strokes get shorter than they have to.

**Min interval**
: The shortest time between two commands. A slow connection needs a longer one, because a device that gets commands faster than it takes them falls behind.

**Range low**, **Range high**
: The part of the stroke the device can use. The script is fitted between them on the device and in **Device safe**.

**Latency**
: The time the device needs from a command to the motion, in ms. Moves are sent that much earlier, so a larger value makes the device move earlier. For a correction by eye use **Latency offset** under [**Playback**](playback.md#adjust-the-playback), where a larger value makes the device move later.

**Interpolation**
: How the device is led from point to point. **PCHIP** follows a smooth curve through each point and never goes past it. **Linear** goes straight, with a harder turn. The Nucleus Capstan has no such choice, because it plans its own curve.

### See what the device will do

> **Reference**  
> Menu: **View > Device preview**  

**Device preview** draws the motion of the device as a second line on the lane. Where it stays inside the strokes, the device is too slow for them.

It needs a profile that knows how fast the device can start and stop. The two generic profiles do not, and the command is gray with them. Pick the Handy, the Keon, the OSR2 / SR6 or the Capstan.

If the strokes get too small on the device, that is the limit of the device, and the script needs no change.

## Next

- [Preview and devices](playback.md) for the last watch, on the screen or on a device.
- [Save, publish and export](publish.md) when the script is ready.

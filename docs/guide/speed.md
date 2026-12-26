# How fast it is

This page lists how long a track takes, what decides it and what makes it faster.

For example, a video of one hour takes about 6 minutes to divide into shots and under 2 minutes for **Flow track** on an NVIDIA RTX 4090. A video of 6 minutes takes about 45 seconds for both. After that, only the shots that need more care are painted and tracked with `T`.

![One hour of video as a long bar. Under it, to scale, Detect takes 6 minutes and Flow track less than 2 more](img/speed-hour.png)

## How long it takes

| Job, for one hour of video | NVIDIA RTX 4090 | Radeon RX 9070 XT |
|---|---|---|
| **Detect**, finding the shots | 6 minutes, 10 times real time | 10 minutes, 6 times real time |
| **Flow track**, the quick pass | Under 2 minutes, 37 times real time | 4 minutes, 15 times real time |

**Fusion track** (`T`) is used on single shots. It takes about as long as the shot plays, or a few times that.

Real time is the time the video takes to play. The times were measured on live action videos with the picture model on: six videos on the Radeon and four of them on the 4090, about one hour together each time. Another card gives other times.

A shot of 12 seconds takes **Fusion track** from some seconds to a minute. The time depends on the card, on the number of points and on the painted parts.

> **Note:** The table gives the time that the program needs. Watching the result, correcting it and shaping it come on top. They usually take longer than the tracking, and they decide how good the script is.

## Read the speed of your own PC

> **Reference**  
> Panel: **Status bar**

![The status bar while a track runs, with the percentage, the time left and the speed](img/speed-status.png)

While a track runs, the status bar shows the part that is done, the time left and the speed. A reading such as `42 fps · 1.75× realtime` means that 42 frames are tracked each second, and that the video would take 1.75 times as long to play.

The first track of a session starts later than the next ones, because the model has to be read from the disk. It then stays loaded. After 10 minutes without a track it is unloaded, and the next track reads it again.

If the status bar reads **Tracking on CPU**, the graphics card is not used. [Tracking is slow](troubleshooting.md#tracking-is-slow) says what to do.

## What decides the time

### Flow track

| What | Effect |
|---|---|
| Length and size of the video | Every frame has to be read from the file and decoded. A 4K video takes longer than a 1080p one, although both are measured on the same small copy |
| **Detect** before it | Detect also measures the motion that Flow track needs. If the Flow track settings are at their defaults, that measurement is used again |
| The picture model | On live action and on 3D animation, it looks through the video as well. The 4 minutes above include it |
| Graphics card | The motion is measured on the card if there is a supported one, and on the processor if there is not |
| **Flow width** | Twice the width is four times the work |

If you move, add or delete a cut after Flow track, its strokes are made again for the new shots from the motion that was kept. The video is not read again.

### Fusion track

| What | Effect |
|---|---|
| Number of frames | A 60 fps video has twice the frames of a 30 fps one. On drawings that are held for two or three frames, only the new ones are tracked |
| **Model input size** | The 512 model takes 3.6 times as long as the 256 model. **Auto** picks it when a painted part is small |
| **Points** | More points take more time and more video memory |
| Masks | A part whose depth is measured with SAM needs a pass of its own after the points |
| Other programs | A game, a video or a browser on the same card takes a share of it |

The points are followed on a reduced copy of the picture. A larger video therefore takes longer to read from the file, but not longer to track.

## Make it faster

Start at the top. Steps 1 to 5 avoid work. Steps 6 to 8 change the tracker, and their values are in the cog beside **Fusion track** in the Track tab.

1. **Run the quick pass first.** Watch its result, then paint and press `T` only where it is not good enough.
2. **Track a shot at a time.** Click the shot, then press `T`. If a range is set with `I` and `O`, only that range is tracked.
3. **Leave out what has no strokes.** `Alt+C` marks a shot as a cutaway, and **Fusion track** skips it.
4. **Paint two or three parts.** They are enough for most shots, and each further part is more to paint and to check.
5. **Script one pass of a loop.** Mark the loop and lay it over the others with `Ctrl+L`. [Loops](timeline.md#loops) has the steps.
6. **Keep Model input size at 256**, the default. Choose **Auto** only for shots with a tiny part.
7. **Lower Points.** Try 256 on a shot with two large parts. If a small part gets lost, go back to 512.
8. **Measure fewer drawings.** Raise **Shaft: SAM on every Nth drawing** to 2, which can miss a quick stroke. For drawn animation, turn on **Shaft: skip held frames** instead.
9. **Close other programs that use the card.**

A [proxy](troubleshooting.md#playback-or-scrubbing-stutters) makes playback smooth and does not change the time of a track. Tracking always reads the original video.

> **Tip:** If a track is clearly going wrong, press the cross beside its progress in the status bar. What was tracked so far is kept, and you can judge it without waiting for the rest.

> **See also:** [Settings of the trackers](tracking-reference.md#settings-of-the-trackers), [Video memory](tracking-reference.md#video-memory)

## Flow or Fusion

Flow is the faster of the two, and it is not a replacement for the other. It covers the whole video in one pass and follows the largest motion in the picture. **Fusion track** follows the parts you named in the shots you choose, which takes a painted frame and more time. [Choose Flow or Fusion](tracking.md#choose-flow-or-fusion) has a row for each kind of shot.

## From the download to the first script

Pawscript itself is about 83 MB, with the whole guide and its films in it. The first start then downloads the runtime, which runs the trackers, and the models. This happens once.

| Connection | NVIDIA card, 5.4 GB | AMD card, 6.7 GB | No supported card, 2.4 GB |
|---|---|---|---|
| 50 Mbit/s | 14 minutes | 18 minutes | 6 minutes |
| 100 Mbit/s | 7 minutes | 9 minutes | 3 minutes |
| 500 Mbit/s | 1.5 minutes | 2 minutes | Under a minute |

These times are calculated from the size alone, so a busy line or server takes longer. The runtime is then unpacked, which takes about a minute.

While it downloads, read the [quick start](quick-start.md). It ends with a published script.

## Next

- [Quick start](quick-start.md): from a video to a script.
- [How it works](how-it-works.md): what happens during a track.
- [Out of video memory](troubleshooting.md#out-of-video-memory): when a job does not fit on the card.

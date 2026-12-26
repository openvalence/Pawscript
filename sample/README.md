# The Pawscript sample project

A finished project to look around in, for a person who has no video at hand. A sleeve slides over a rod for 46 seconds.
**Help > Open the sample project** copies these files to `Videos\Pawscript sample` (or to `Documents`, if there is no Videos
folder) and opens the copy on the Track tab. The files here are never opened or changed.

| File | What it is |
|---|---|
| `Pawscript sample.mp4` | The clip: 46 s, 1280 x 720, 30 fps, H.264, no sound |
| `Pawscript sample.pawproj` | The project |
| `Pawscript sample.pawruns` | The Fusion track: TAPNext++ with a grid of 128 points over the whole video |
| `Pawscript sample.pawhistory\` | One commit with a note, and the published v1 |
| `Pawscript sample.funscript` | The published v1 |

The project has three shots. In shot 1 the sleeve moves, in shot 2 the rod moves, and in shot 3 both move. In each one the rod is
painted as the Top's penis and the sleeve as the Bottom's torso. SAM measures how much of the rod can be seen. Position 100 is the
free rod, and 0 is the rod all the way in.

Shots 1 and 2 play Fused, with the depth from the visible part of the rod. Shot 3 plays the motion of the Bottom, because the
sleeve moves most there.

Shot 1 is also baked. Shot 2 has an anchor on a deep stroke. Shot 3 has two hand edits.

Autorange is on. Its band is 70 to 100 for Teasing, 0 to 100 for the Penetration actions and 98 to 100 for Idle.

The Actions row shows what happens in the clip. Penetration is the entry **Penetration (other part)** of the Add menu
(`Shift+A`). Each modifier lies on the passage it suits:

| Time | On the Actions row | In the clip |
|---|---|---|
| 0:00.0 | Teasing | Small quick strokes at the end of the rod |
| 0:05.1 | Penetration | Slow strokes that get deeper |
| 0:05.1 | Reshape (Rounded) | The slow strokes, with soft turns at both ends |
| 0:13.2 | Humanize (Natural) | Steady strokes that are all the same |
| 0:16.7 | Pull out (In stages) | The rod comes out in three stages |
| 0:20.1 | Idle | The rod rests at the rim of the sleeve |
| 0:21.8 | Penetration | Strokes that get faster and deeper, then one slow stroke all the way in |
| 0:21.8 | Wriggle (One catch) | The first strokes of the build-up |
| 0:35.5 | Tremolo (Rocking) | The sleeve stays deep and rocks |
| 0:44.4 | Idle | The rod rests at the rim of the sleeve |

The clip is drawn by `dev/sample/scene.frag` and `dev/sample/make-clips.mjs`. The project is made by
`dev/sample/build-project.mjs`, through the app's own code and the real tracker. Because the clip is drawn, its true motion is
known. It is in `dev/sample/truth.json`, and `test/sample-project.test.mjs` compares the published script with it.

## License

Sample clip and project: CC0 1.0 Universal, a public domain dedication
(https://creativecommons.org/publicdomain/zero/1.0/). To the extent possible under law, the authors have waived all
copyright and related rights to these files and to `dev/sample/truth.json`. Use them for anything, no credit needed.

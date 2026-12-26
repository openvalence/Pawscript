# .pawproj

Specification text: CC BY 4.0; implementing it needs no license ([README](README.md)).

A Pawscript project: one UTF-8 JSON file, by default beside the video with the same stem (`clip.mp4` ->
`clip.pawproj`). Pawscript writes it continuously (about a second after each change), atomically (a temp file in the
same folder, then a rename).

## Shape (version 5)

The smallest file Pawscript opens (only `format`, `version` and `axes` are required on read; every other key is
optional):

```json
{ "format": "pawproj", "version": 5, "axes": { "stroke": [[0, 100], [500, 0], [1000, 100]] } }
```

The core keys, as Pawscript writes them:

| key | what |
|---|---|
| `format` | `"pawproj"` |
| `version` | integer, now 5 |
| `app` | `{"name": "Pawscript", ...}`; other keys a file had there are kept |
| `createdAt`, `savedAt` | ISO 8601 times |
| `media` | the video, or `null`: `{path, relativePath?, name, size, hash: {algo, value} \| null, durationMs, fps, isVfr, width, height, hasAudio, frameCount, fpsRational: {num, den} \| null, startMs?}` (unknown numbers `null`) |
| `axes` | `{axis: [[at, pos], ...]}` |
| `activeAxis` | the axis being edited; written only when it has a script in `axes` |
| `playheadMs` | written only when known (a pack's project); Save leaves it out (where you were is kept per user, not in the file) |
| `chapters` | read from an older file only, never written: `[{id, t0, t1, name, color, kind?}]`. On load a `climax` (by kind or name; an old `finish` that owns an orgasm effect too) becomes an Orgasm modifier with its id and span, a `finish` a Finish modifier, and `foreplay`, `action` (`buildup`), `after` and `repeat` are dropped; the load note says which |
| `bookmarks` | `[{id, at, note}]` |
| `loops` | `[{id, t0, t1, tiledTo?}]` |
| `ghosts` | `[{id, name, color, visible, source, script: [[at, pos], ...], pinned?, ...}]`: the overlay scripts (tracker runs' points, the reference copy of an opened funscript); previews are never written |
| `profileId` | string or `null` |
| `settings` | the project's own settings object (`{}` when none); never the app's settings |
| `view` | `{start, span}` or `null` (Save writes `null`; a pack writes the view of the moment) |

- Times are milliseconds from the start of the video (`at`, `t0`, `t1`, `playheadMs`, `durationMs`).
- `axes`: one array per axis, keyed by axis name (`stroke`, `roll`, `pitch`, `twist`, `surge`, `sway`, `vib`, ...; T-code
  ids such as `L0` are accepted on read). Each point is `[at, pos]`, integers, `at` >= 0 in ms, `pos` 0..100 where **0
  is deepest and 100 is fully out** (the funscript convention). Points are sorted by `at`, one per `at`.
- On read, `chapters` (an older file's), `bookmarks`, `loops` and `ghosts` entries need a non-empty, unique string `id`; spans
  need `t0` <= `t1`.
- `plan` (the plan segments, removed with the Plan row) is read and dropped, never written: an older file that has one
  still opens, and its next save leaves it out.
- `media.path` is absolute on the machine that wrote it; `relativePath` is relative to the project file. A reader
  should try `relativePath` first, then `path`, then a file with the same `name` and `size` (and `hash`, when present)
  beside the project.
- `bookmarks` are the marks Pawscript writes into a funscript's `metadata` (see [funscript-metadata.md](funscript-metadata.md)).
- Not saved: selection, play state, undo history (that lives in `.pawhistory`, below).

## Other top-level keys

Every other top-level key is a block. On load Pawscript keeps every key it does not know, unchanged, and writes it back
on every save (a writer must do the same); a block of a feature that is there replaces its own key on save, and is
removed when the feature has nothing to keep. Pawscript's own blocks (their inner shape is Pawscript's working data, not
fixed by this document; a reader may ignore them):

| key | what |
|---|---|
| `shots` | the shots, tiling the video (detected or edited hard cuts; always written, `[]` with no video; a video starts as one whole shot): `[{start_ms, end_ms, type?, cutaway?, tags?, groups?, describe?, ...}]`. `type` the shot's camera: `static` \| `moving` \| `turntable` \| `povTop` \| `povBottom` \| `reciprocal` (an older file's camera ranges, `moves`, and its `handheld` / `sway` types convert on load, docs/timeline-model.md); `cutaway` `scene` (carried from the shots around it) \| `timing` (its own motion gives the turn times); `tags` only `internal`, `-internal` (his X-ray off over the X-ray Describe saw) and the angle tags; `groups` the painted groups, each on the shot holding its frame. `cutAuto` where Detect put the cut before the shot (equal to `start_ms`: untouched; absent: his), `cutsGone` Detect cuts he merged away inside it (a re-Detect lays none there). `typeBeforeLive` the shot's `type` before Live action set the camera kind on every shot (`null`: none); Live action off puts it back. Other keys (Detect's `kind`, `transition`, `camera`; `describe`, `cum`, `anchors`, `derive(s)`, `verdict`, ...) are the shot's working data |
| `marks` | the action line (`{v: 1, list}`): `[{id, kind, t0, t1?, tag?, path?, label?, family?, mode?, range?, tease?, auto?}]`, `kind` `base` (what is happening, from t0 to its `t1` or the next base; `range` / `tease`, the depth band settings, live on a base; `tease` lists the shots teased whole `[{t0, t1}]` (an older `true`: the whole action); `auto`: Describe laid it, the mark as it made it, so a re-describe replaces it only while it is untouched; tag `act` with no path: unnamed, the "?"), `second`, `mod` (`mode` `blend` \| `override` \| `ignore`) or `moment` (`tie`, `untie`, `spurt`) |
| `detail` | the stroke Detail: `{shape?, sens?, spans: [{t0, t1, shape, sens}]}` (the default, then overrides); written only when it holds anything |
| `signal` | the signal source overrides: `{spans: [{t0, t1, source?, against?, cam?}]}`; written only when it holds any |
| `modifiers` | the modifiers on the timeline (`[{id, kind, t0, t1, params?, muted?, label?, on?}]`; `on`: the mark id it follows, and goes with) |
| `knots` | `"cycles"`, always written: a `knotting` modifier with no `params.mode` plays knot cycles. Absent: saved before Knotting became knot cycles (below) |
| `refound` | `"his"`, always written: a group re-found after a cut (`unconfirmed`, `prior`) says it is a copy of his group with `his: true`. Absent: saved before (below) |
| `finish` | the finishing stack's settings (`{autorange, strength, policy, applied?}`); always written |
| `repeats` | the frame picked per repeated-frame loop, and hand edits of fades |
| `runRanges` | which tracker run plays where (`[{id, run, t0, t1, layer}]`) |
| `runCuts` | the halves of split runs, by run id (`{[runId]: {of, part, t0, t1}}`): run number `of` split into `#4a`, `#4b`, ... (`part`), each half drawing and playing only its tracked data from `t0` to `t1` (`null`: open at that end). A half's ghost holds only that part: its `script` is its points from `t0` to `t1`, and its `source.range` is its tracked range cut to `t0`..`t1`. Without the `.pawruns`, a split run is rebuilt from all of its halves' ghosts. Undone and redone with the ranges; absent: no run is split |
| `renorm` | the re-normalize markers, in ms of document time (`[t]`, sorted; absent: none). At each one the tracked signal is normalized separately on either side, up to the next marker or the shot's edge, as if each side were its own run. They belong to the document, not to a run: a re-track or another run playing there keeps them |
| `bakedEmpty` | live run pieces whose every point was deleted: baked with nothing in them, nothing plays there (`[{axis, t0, t1}]`; absent: none) |
| `liveAction` | the project is live action, with its camera kind (`{camera: 'static' \| 'handheld' \| 'pov'}`; absent: animation) |
| `cleared` | the low-confidence hatches the owner cleared with **Checked: hide this** (`{kind: 'unsure', run, t0, t1}`, that run's hatch lying mostly inside it is hidden), and the Describe sections he deleted (`{kind: 'act', auto}`, the mark's `auto` signature: Describe never lays that act over its time again); absent: none |
| `graphs` | the removed script node graph's graphs: an old project's block is dropped on load |
| `timeline` | the ruler mode |
| `transitions` | the fades and dissolves found in the video |
| `tracking` | the tracking axis and the run counter (`{axis, axisMode, runSeq?}`; `runSeq`: the highest run number given, never given again) |
| `links` | which run carries which scene (`{v, scenes}`) |
| `loopLinks` | loop pairs found and compared (`{v, done, pairs}`) |
| `review` | review marks set aside (`{ignore}`) |
| `roster` | the characters (`{v: 1, added?, cards?, swaps?, act?}`; undoable like the shots): `added` the entity ids the owner added with a plus (the first Bottom and Top, and every entity a group names, are always on the roster); `cards` per entity id a character card: `anatomy` `{part: 'present' \| 'absent'}` for penis, balls, sheath, knot, slit, clit, breast (a part not listed: unknown), `body` anthro / feral, `build` canine / feline / equine / draconic / other, `stance` digitigrade / plantigrade, `housing` slit / sheath / none (choosing one sets the anatomy toggles: sheath: sheath and balls present; slit: slit present, balls absent; none: sheath and slit absent, balls present; `slit` covers a vulva and a male genital slit), `shaft` humanoid / canine / tapered / equine / pegging / other / none with `shaftOther` the typed text for other (stored as typed; canine expects the knot, the others no knot unless one is painted, none no penis), `toy` the Toy entity a pegging character's shaft is, `species` free text (the tagger's species tags are suggestions), `palette` named slots: `main` (body), `counter` (countershade), `accents` (a list), `penis` (`glans` for humanoid; equine: `penisBase`, `medial`, `penisTip`), `balls`, `sheath`, `pawpads`; a slot is a color range in OKLab `{c: [L, a, b] (the center), spread?: [dL, da, db] (half the range per channel; absent: one color), samples?: [[L, a, b]] (the eyedropper samples, at most 8), name? (accents)}`, `null` when the owner cleared it, absent: unknown (a bare `[L, a, b]` from before ranges reads as `{c}`). `swaps` `[{a, b, level: 'cards' | 'genitals' | 'colors'}]`: the card swaps made, in order (a guess follows the values it was made for). Only the owner's choices are stored; the guesses are shown, never written. A labeled picture's label carries the same `roster`. A part marked absent is never suggested for that character, and decides Bottom / Top assignment (trackers/PROTOCOL.md `cards`) |
| `scriptFiles` | the funscripts beside the video as Pawscript last wrote them (`{v, files: [{path, sha256}]}`) |
| `published` | the published version (`{v, version, commit, at, key, adopted?}`, see funscript-metadata.md `publish`) |
| `pawscriptAutosaveOf` | autosave copies only: the base path of the document the copy belongs to (or `null`) |
| `pawscriptAutosaveLib` | autosave copies only: a document not yet written that goes into the library (`{source}`, the video's source.json entry) |
| `taxonomy` | the part names' meaning in the shots' painted groups: `3` (written whenever a shot has painted groups). Absent: before v3 (below) |

Read but no longer written: `fx` (version 2's effects, turned into `modifiers` on load); `scenes`, `acts`, `shotKinds` (version 4's timeline, below).

## Painted groups: parts and inner sections

A painted group (`shots[].groups[]`) names an entity and a part (`who_part_side`: `c1_torso`, `c2_thigh_l`, `y1_penis`, a piece's number
at the end: `c1_thigh_l2`). Entity ids (`who`): `c1` the first Bottom, `c2` the first Top, `b2`, `b3` ... further Bottoms, `t2` ... further
Tops, `y1` ... toys, `e1` ... tentacles. `x` (Extra, before entities) is converted on load: to `y1` when the project's x groups are only
penis / balls / sheath / knot, else to the next Top. Stored runs keep the channel names they were tracked with (`sem_x_*` still reads). Taxonomy 3
parts: head, neck, torso, breast, taint, shoulder, forearm, hand, thigh, calf, foot, penis, balls, sheath, slit, clit, anus, tail,
body, other, and the secondaries below; a toy has penis, balls, sheath (knot its secondary); a tentacle has the one part `tentacle`; paired (`_l` / `_r`, the character's own side): shoulder, forearm, hand, thigh, calf,
foot, breast. torso is the whole trunk, cut at the clavicle; the neck runs from the clavicle to the chin line and the back of
the head; thigh is hip to knee, calf knee to the foot, foot the part on the ground; taint is the perineum (between the genitals
and the anus).

A **secondary** (one per owner part: penis `knot`, torso `stomachbulge`, neck `neckbulge`, hand `fingers`, foot `toes`, breast
`nipple`, head `tongue`) is stored on its owner group under its id, `{w, h, rle}` (the mask encoding); it may reach outside the
owner's mask. Track sends the owner's outline without the secondary and the secondary as a group of its own
(`who_secondary_side`, e.g. `c1_tongue`, `c2_fingers_r`). The bulges are zones (painted where a bulge would appear on the
Bottom, shown or not); the knot only where one shows. A secondary may also be a group of its own (named with A) with no owner.

A project without `taxonomy` is converted on load, once: per character and frame its `hips` and `torso` become one `torso`
(the union of the two masks, the outline fitted again), `thighs` / `shin` / `paws` become `thigh` / `calf` / `foot`, and a
`knot`, `stomachbulge`, `neckbulge` or `tongue` group touching its owner of the same character and frame becomes that owner's
secondary (with none it stays a group of its own). The image labels of the seeder are never converted (a v3 dataset starts
empty).

A project without `refound` is converted on load, once: a re-found group (`unconfirmed`, with a `prior`) whose prior names a
group of his (painted, accepted or copied, or a re-found copy of one) on the nearest other shot of its action gets `his: true`, so
Track keeps its timing there; a copy of a proposal he never accepted stays a proposal.

A project without `knots` is converted on load, once. A `knotting` modifier is knot cycles, and one knot in or out is a Tie or
Untie moment (`params.mode` `single` or `unknot`, owned by the moment). A `knotting` stored as `single` with no other params
(the old 8 s rule wrote it) and one with no `mode` (the old auto rule) play knot cycles. One whose knot was set by hand becomes a
Tie or Untie at its pop, with its id, flags and levels: an `unknot`, a `single` with any param off its default, or one with no
`mode` and a knot-in param (`push`, `popAt`, `settle`, ...) off its default that the old auto rule played as one knot. The rule
counts the turns in its span on the stroke as it played (the baked points, and where a piece has none, its run's, by
`runRanges` or the shots' links): 6 or more, or 2 or more over a span longer than 8 s, played knot cycles, and it stays a
`knotting`. Every leg it played (`push`, `pressTakes`,
`settle`, `pullOut`, or `pull` and `settle`; stored or default) is rescaled to the same ms on the moment's 3 s span, its pop at
0.5. When the push is longer than the 1.5 s before the pop, or the settle and pull-out than the 1.5 s after it, the timing is
the Tie's own. Pushes and pulls (`mode` `none`) and a Tie or Untie stay as they are.

## Versions

Older versions (0, 1, 2, 3, 4) are migrated on read; a newer one is refused ("update Pawscript"). Version 5 differs from 4 in
the timeline: `shots`, `marks` and `detail` replace `scenes`, `acts` and `shotKinds`. A version 4 file's cuts, shot
facts and painted groups become shots, and its chapters convert as above. Its actions become marks over their old spans: the
`acts` regions when the file has them (a main act is a base with its own end, a secondary a `second` with `mix` `ignore` kept as
`ignore`, `positioning` a Line up base, `idle` / `rest` an Idle base, a proposal (`auto`) and `intro` / `after` / `outro` none), else
each scene run's act tags (the same act on touching runs is one base). A label that names an act today gets it; any other is the
unnamed "?" (tag `act`, no path). The marks carry no `auto`, and a toast says how many came across and how many are "?". A
scene's Detail becomes `detail` spans over that scene, a scene's range override (`signal`) a shot of its own with that source, and
`range` / `tease` stay on the base. A Knotting that played one knot becomes a Tie or
Untie, and the Tie carries `free: true`, so it does not hold the strokes after it. `finish.joins` is `{off: true}`, and the live points
of its tracked shots are written into `axes` as they were saved ([project-compat.md](../project-compat.md) says why). The first write over an older file copies that file into `<stem>.pawhistory/` first ([project-compat.md](../project-compat.md)). Version 4 differs from 3 in
the modifier kinds: an `insertion` / `pullout` modifier is read as a `knotting` with `params.mode` `none` (its `from`,
`to`, `push` kept, `arrive` as `popAt`), a `climax` modifier is dropped, and a toast says so. Version 3 differs from 2 in
keeping effects (`fx`) and modifier spans apart (both become `modifiers`), and 2 from 1 in what plan kind `climax` means.

## Beside it

- `<stem>.pawruns`: the tracker runs ([pawruns.md](pawruns.md)).
- `<stem>.pawhistory/`: `undo.json` (the undo stack), `index.json` (`{v: 1, checkpoints: [{id, at, label, auto, keep?,
  key}]}`) and `<id>.pawproj` (the project at each checkpoint). Pawscript's private working data: not a public format.
- `name.bak`: the previous version of a file Pawscript replaced but had not written itself.

Reference implementation: `src/lib/io/project.js`, `src/app/project-logic.js` (`projectDoc`, `appDocFrom`)
(GPL-3.0-or-later). Conformance: `test/format-specs.test.mjs`.

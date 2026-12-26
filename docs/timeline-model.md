# The timeline model (T)

The document stores the timeline as independent lists, and nothing else. Together they are the timeline context **T**:

```
T = { shots, marks, detail, signal, fx, dur }
```

- **shots**: the camera spans, tiling the video (`app.doc.shots`, `timeline/shotlist.js`).
- **marks**: the action line: what is happening, from when (`app.doc.marks`, `timeline/marks.js`).
- **detail** and **signal**: the stroke Detail and the signal source overrides, over time (`app.doc.detail`,
  `app.doc.signal`).
- **fx**: the effects (`app.doc.fx`, `timeline/mods.js`); one with `on` belongs to a mark.
- **dur**: the video's length in ms.

`app.doc.timeline` returns T for the document. The timeline rows draw `timelineOf(app)` (`timeline/state.svelte.js`): the
same lists with a drag's drafts in. Tests build T with `test/timeline-fixtures.mjs`.

A cut never moves a mark, and a mark never moves a cut. There is no stored scene: what a reader used to ask of a scene
(which shots belong together, what act is on screen, is it a cutaway, is it the ending) is answered from T by `read.js`.

## Reading T (`timeline/read.js`)

Every reader takes T. The answers are worked out once per T and cached, so asking per shot costs nothing extra.

| Reader | Answer |
|---|---|
| `actionRuns(T)`, `runOf(T, i)`, `shotBase(T, i)` | the action runs `[[lo, hi]]`: consecutive shots whose middles lie in the same base span. A split base starts a new run, and a shot under no base is its own run. Every shot is in exactly one run |
| `actionParts(T)` | T for whatever works on a span after tracking (Autorange, fusion, a modifier's parts): a shot that holds more than one action is cut at them, and `of` gives the shot (its index in `T.shots`) of each part. Every per-shot reader here then answers for the part. A shot with one action stays whole, and T itself comes back when no shot is cut (paw-t09g) |
| `shotActs(T, i)`, `shotActIds(T, i)`, `runDescribe(T, i)` | the acts on shot i (from the marks; a second action in mode `ignore` adds none), and what the tagger saw over its run |
| `shotRoles(T, i)` | who gives on shot i, from its base's path (paw-85px): `{B, T}` = `{c2, c1}` where the Bottom gives to the Top, else null (as labeled: c1 receives, c2 gives). runDerives passes it as the derive's `roles`: fusion's B / T rows and a modifier's parts to paint (mod-runs.js `armOf`) follow it |
| `shotView(T, i)` | `internal` \| `offscreen` (a cutaway carried from the shots around it) \| `cutaway` (muted, nothing carried) \| `blank` (Detect's kind) \| null |
| `shotCarried`, `shotKind`, `shotFill`, `shotSkip` | is a cutaway carried; the kind word the shot shows (`cutaway`, `blank`, intro / outro / after); how a cutaway is filled; why Track skips the shot, or '' |
| `markEnding(T, i)`, `endingAuto(T)`, `shotEnding(T, i)` | the ending (intro / outro / after / idle): marked, derived, or marked else derived. Marked: the owner's pick on the shot (`shot.ending`: `intro`, `outro`, `after` or `none`, which sticks: no ending at all; the kind word's menu, or Ending on the shot's right-click, which also reaches a shot that shows no word), else an Idle base. Derived only on shots that are not his: an action of his over the shot's middle (a base, secondary or modifier, an Orgasm or a Finish too; Describe's sections count, its "?" too: something happens there) makes it busy and never guessed. Orgasm effects and his None count as busy. A guess is a word he can take or leave (`endingGuessed`): Track (`shotSkip`, `tagSpansOf`) follows his pick only; until a run plays there a guessed intro / outro holds at rest and a guessed after plays nothing (`restEnding`, Autorange too) |
| `repositionsIn`, `idleSpansIn`, `tagSpansOf` | spans inside a range: repositioning, idle, and the span labels Track sends |

## Shots

| Field | Notes |
|---|---|
| `start_ms`, `end_ms` | the shots tile the video with no gaps; a video starts as one whole shot |
| `type` | the camera over the whole shot, one per shot (paw-d0cd8, `SHOT_TYPES`): `static` \| `moving` (Track removes the camera: `proj_cam`, or fused over two painted parts) \| `turntable` (the camera stays in: the orbit pick) \| `povTop` \| `povBottom` \| `reciprocal` (Rides the stroke: the camera carries the stroke, no camera removal); absent: Detect's / Describe's camera reads through (`shotCamera`), and the chip names it muted (`typeShown`). Where only a part of a shot moves, the shot is cut there. Live action sets it on every shot (Handheld = `moving`, pov = `povTop`). An older project's `handheld` / `sway` loads as `moving` |
| `moves`, `cam_moves` | gone (paw-d0cd8): an older project's camera ranges and what Detect proposed. On load a range he made or edited over at least half its shot becomes the shot's `type` when it has none (Camera move and the older pan / zoom / ... = `moving`, Turntable and arc = `turntable`; the longest one wins); every other one is dropped (`shotlist.js typeOfMoves`). What plays over such a shot is what played before (test/camera-types.test.mjs) |
| `cutaway` | `scene` (not tracked, carried from the shots around it) \| `timing` (not tracked for depth, its own motion gives the turn times); absent: the act on screen. A cutaway carries on where a base mark covers it, else it goes quiet. Alt+C and the right-click set it |
| `tags` | only `internal` (the X-ray view) and the angle tags; the act tags come from the marks |
| `groups` | the painted groups, each on the shot holding its frame (`t_ms`). A shot shows the groups of its whole action run |
| `kind` (`blank` / `still`), `transition`, `camera` | Detect's scenes (its hard cuts only) |
| `cutAuto`, `cutsGone` | `cutAuto`: where Detect put the cut before the shot; equal to `start_ms` = untouched (`untouchedCut`), any cut edit makes it his, a split's new cut and an old project's cuts have none (his). `cutsGone`: Detect's cuts merged away inside the shot. A re-Detect (`shots.js applyDetected`) puts its cuts on frames, replaces only untouched ones (a cut it no longer sees goes, unless the shot after it has a fact of his the merge would lose: cutaway, type, ending, tags, `nothing`; that cut stays and is his), keeps his, and lays none within 20 ms of a merged one or of where Detect first put a cut he moved (`cutAuto`), nor within 250 ms of his |
| `describe` | what the tagger saw; Describe lays its sections on the Actions row from it (auto-acts.js: base marks with `auto`, an unsure shot an unnamed `act` base, the "?"); a shot under no base still reads its describe's act tags |
| `loop`, `cum`, `anchors`, `derive` / `derives`, `polarity`, `linkfill` | per-shot working data, kept through cut edits |
| `verdict` | the owner's verdict on the reference script over the shot (`exact` \| `flair`; set by the paint queue, removed 2026-12-13: kept in the file, nothing sets or shows it now) |
| `nothing` | `true` = nothing to paint in the shot |

A write to `app.doc.shots` goes through `shotlist.js normShots`, which keeps only shot facts: `join`, `split`,
`scene_describe`, `structure`, `carried`, `continues`, `fill` and the other old scene fields (`VIEW_ONLY`) are dropped.

A take is one shot. There are no camera splits: a moving camera is the shot's `type`, never a boundary.

Cut edits (`shotlist.js`): `splitShotAt` (K), `removeCutAt` (Delete, merge: both shots' groups, camera and cum kept,
the first shot's other facts, a Detect cut remembered in `cutsGone`), `moveCut` / `dragCut` (a drag, clamped so no shot gets shorter than 250 ms by it), `nudgeCut`
(, and .). Merging a selection folds every cut inside it with `removeCutAt`.

## Marks

`{id, kind, t0, t1?, tag?, path?, label?, family?, mode?, range?, tease?}`:

| kind | what |
|---|---|
| `base` | what is happening, from `t0` to its own `t1` or the next base. The shots under one base span are one action run. `range` (the Autorange band) and `tease` (the gap fill mark) live on a base: with no base under a shot there is nowhere to keep them, and the command says "Mark an action here first" |
| `second` | a second action over part of a base (`mode` `blend` \| `override` \| `ignore`) |
| `mod` | a modifier span over the action (Tied, Knotting, Orgasm, Finish ...; the Modifiers lane of the Actions row) |
| `moment` | `tie`, `untie`, `spurt`: one instant |

An effect with `on` (a mark id) follows its owner and goes when the owner goes (`timeline/owned-fx.js`).

## Orgasm and Finish

The chapters went on 2026-12-14 (owner: "the whole thing can go and orgasm and finish go to the modifiers"). **Orgasm** is a
modifier over the cumming: it owns a muted orgasm effect (`owned-fx.js ownedFxFor`), its span is the `climax` label Track
sends (`read.js climaxSpans`, `tagSpansOf`), and the U spurts sit inside it. **Finish** is a modifier over the time after the
cumming while he is still in: it owns no effect and shapes nothing; like any modifier it makes the shots under it busy, so
they are tracked and never guessed as an ending. Aftercare after the pullout has no mark: it is tracked like normal, and a
quiet shot at the end is still guessed after.

An older project's `chapters` are converted once on load (`project-logic.js chapterMods`): a Climax (or an old Finish that
owns an orgasm effect) becomes an Orgasm modifier with the chapter's id and span, so its orgasm effect and params stay on
it; a Finish becomes a Finish modifier; Foreplay, Action, After and Round n are dropped. The load note says what was
converted and what was dropped. Autorange and Track give such a project the same output as before (`test/chapters-gone.test.mjs`).

## Detail and signal

- `detail`: `{shape?, sens?, spans: [{t0, t1, shape, sens}]}` (`lib/detail.js`): shape / sens = the default for the video
  (absent: + Midpoint + Hold, 50), spans = overrides with absolute times; one with exactly a shot's times is that shot's
  override, any other an area. `setDetailIn(detail, span, setting)` writes it.
- (paw-o3o6t) `signal`, the range overrides of the run's signal, is gone: part of a run is set by splitting it; an old
  project's block is dropped on load.

## How a cut looks (paw-p2p0)

A cut reads by shape, in the row's own gray inks and no new color, one ink quieter (`--tx-mut`). Code: shots.js
`boundaryTimes`, `blockShade`, `boundaryWord`; draw.js `drawGrip`.

| Where | Cut |
|---|---|
| Shots row | solid line, filled gray grip |
| Shots (frames) row, Scenes tab | solid line, filled gray grip |
| Ruler | filled triangle on the bottom edge |
| Script lanes (guides), overview, waveform | ticks / hairline (the start of an action run: a faint line) |

## Saved shape

`.pawproj` version 5 writes `shots` (always), `marks` (`{v: 1, list}`), `detail` and `signal` (when they hold anything),
never `chapters`, `scenes`, `acts` or `shotKinds` (see [formats/pawproj.md](formats/pawproj.md)).
An older project still opens: its cuts, shot facts and groups become shots (`shotlist.js shotsFromSaved`: a camera split
joins the shot before it, a fill or offscreen tag becomes a cutaway). Its actions (its `acts` regions, else its scenes' act
tags) become marks over their old spans (`old-acts.js oldActions`), named where the old label names an act today and a "?"
where it does not. Its intro / outro / after (its `acts` regions of those kinds, else its scenes' structure tags) become `shot.ending` on the shots they cover (`old-acts.js oldEndings`). Its other scene facts are dropped, and a toast says how many actions came across and how many are "?".

## Tracking across shots

- Track plans one item per action run: its trackable shots in segments (one track request each), cutaways and blank
  shots skipped inside it (bridged or held), internal-view shots their own item (SAM).
- Every shot start inside a request is a hard cut (the tracker restarts from the ROI; `protocol.js trackCuts`); camera moves
  make no cuts.
- The script's level carries across every cut inside an action run and resets between runs (runs-channel stitch `smart`).

## For tests and dev scripts

`timeline/from-scenes.js fromScenes(list, fx)` builds T from an old-style scene list (act tags become base marks); dev
scripts reach it as `__pawDev.setScenes(list, fx)`. Nothing in the app calls it.

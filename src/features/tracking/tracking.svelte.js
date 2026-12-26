// tracking.svelte.js -- the tracking feature's state, one store per app (trackingFor(app)).
// Migrated from the bench (src/lib/bench.svelte.js): tracker list, params, ROI, scenes (+ describe / loop),
// span labels, runs, scores. The video, transport, range and undo come from the app.
// Every finished run is kept here in full (samples, channels, frames, scenes, flips) and mirrored into
// app.doc.ghosts as {id, name, color, script, visible, source:{kind:'tracker', ...}} -- the doc is replaced, never
// mutated. A project keeps every run beside its .pawproj in <stem>.pawruns (lib/runs-file.js): written after each
// save, read on open; a run only goes when the user removes it. Every sidecar process goes through job(): one at a time, in order (the Rust side allows only one).
// The class holds the state, the $derived fields, the effects and the short accessors; the work is in one module per part, plain functions
// that take the store (tr): plays-, runs-, direction-, signal-, shaft-, fills-, offers-, jobs-store.js, track-store.svelte.js,
// track-adds.svelte.js, shot-edits.js, shot-jobs.js, shot-links.js (README.md). _name: state or a helper for those modules only.

import { refToggle } from '../../lib/analyze/refdiff.js';
import { rooted } from '../../lib/rooted.svelte.js';
import { untrack } from 'svelte';
import { playheadFrameStart, gridOf } from '../../lib/lane.js';
import { suggestGroupsRequest, scoreRequest, roiOk, roiAccepts, NC_BADGE } from '../../lib/protocol.js';
import { dirPatch } from '../../lib/rescene.js';
import { PALETTE, cycleMarks, pointsList, sceneAt, spansForRequest, effSign, sceneForRun, runForScene, runName, colorKey, runNo } from '../../lib/runs.js';
import { channelPatch, keepOf, ownPass, stitchPoints, decisionsOf } from '../../lib/runs-channel.js';
import { tlFor, timelineOf, onRunDrop } from '../timeline/state.svelte.js';
import { normalize } from '../../lib/core/script.js';
import { defaultTrackerFor, INTERNAL_TRACK } from '../../lib/scenes-continue.js';
import { loopStore } from '../../lib/crop-match.js';   // paw-0zwb
import { progressText } from '../../lib/progress.js';
import { tagSpansOf, shotView, xraySpans, shotSkip } from '../timeline/read.js';
import { runDerives, trackedAxis } from '../../lib/rederive.js';
import { detailClean } from '../../lib/detail.js';
import { picturesOf } from '../timeline/repeats.svelte.js';
import { overlayPick, selectionSpan } from './overlay-pick.js';
import { paintedParts, partBox, roiTracker } from './roi-part.js';   // paw-x8we
import { HELD } from '../../lib/held.js';
import { shaftOverlay, insertedAt, shaftDirection, partOf, isShaftSource } from '../../lib/shaft.js';
import { strike, unstrike } from '../../lib/references.js';   // paw-qynw
import { hasIn } from '../../lib/script-of.js';
import { fromLinks, liveRanges, removeRange, rangesIn, rangeAt } from '../../lib/run-ranges.js';   // paw-1ysd   // paw-x7w7: the live script, Bake / Unbake
import { addMark, moveMark, removeMark } from '../../lib/renorm.js';
import { cleanMicroOpts } from '../../app/settings.svelte.js';
import { repeatsOf } from '../timeline/repeats.svelte.js';
import { landAt } from '../timeline/transitions.svelte.js';
import { exportFunscript, basename, stem } from './export.js';
import { askReplacePublished } from '../../app/export-where.js';
import { sectionsOf } from '../../lib/provenance.js';
import { joinPath, dirName, heldPaths, pathKey } from '../../app/project-logic.js';
import { lazyFrames, dropHeld } from '../../lib/runs-file.js';
import { axisClean, axisParams, axisTool } from './axis.js';
import { quietScript, motionStats, statWindows } from './motion.js';
import { trackGroups, priorFor, suggestedGroups, setTakeGroups, encodeMask, rasterPoly, maskSize } from './groups.js';
import { refreshAxes, isAxesGhost } from './axes-derive.js';   // paw-2pcf: the secondary axes as ghosts
import { carryLevel, fillId } from '../../lib/link-fill.js';   // paw-ef73.33: linked shots fill each other

import { FLOW_ID } from './flow-pass.js';   // paw-s9kq
import { hatchesOf } from '../timeline/low-confidence.js';   // paw-s9kq
import { clearFlag } from '../../lib/cleared.js';   // paw-hrsk
import { lostOf } from './lost-parts.js';   // paw-xe4w
import { doubtsOf } from './way-doubt.js';   // paw-7v261
import { actSpans, chipsOf, quietChips } from './act-chips.js';   // paw-s1mb9
import { shotLabel } from '../timeline/shots.js';
import { liveOf, liveTrackParams } from './live-action.js';
import { anchorsOf } from '../../lib/anchors.js';
import * as playsStore from './plays-store.js';
import * as runsStore from './runs-store.js';
import { halfRange, halfOf } from './runs-store.js';
import * as directionStore from './direction-store.js';
import * as signalStore from './signal-store.js';
import * as shaftStore from './shaft-store.js';
import { motionOf } from './shaft-store.js';
import * as shotEdits from './shot-edits.js';
import { SMART_AB } from './shot-edits.js';
import { fillKeys } from '../../app/commands.js';
import * as fillsStore from './fills-store.js';
import * as trackAdds from './track-adds.svelte.js';
import * as offersStore from './offers-store.js';
import * as linkScan from './shot-links.js';
import * as jobsStore from './jobs-store.js';
import { firstLine, TITLES, live } from './jobs-store.js';
import * as shotJobs from './shot-jobs.js';
import * as trackStore from './track-store.svelte.js';
import { fitPool } from './fitpool.js';
import { taggerMissing } from '../models/boot.js';
import { models, runtimeInUse } from '../models/store.svelte.js';
import { gpuNote, gpuWhy } from './errors.js';
export { FOLLOW_MS, stageFollow } from './track-store.svelte.js';
export { ANCHOR_CMD } from './shot-edits.js';

export { gpuNote };
const BRIDGE = 'scene-bridge';
/** paw-hci9m: the as-opened stroke file ([[at, pos]], project extra.opened) as a scoring target; one object per copy. */
export const OPENED_REF = 'opened';
const openedRefs = new WeakMap();
function openedRef(packed) {
  if (!Array.isArray(packed) || !packed.length) return null;
  if (!openedRefs.has(packed)) openedRefs.set(packed, { id: OPENED_REF, name: 'the file as opened', script: packed.map(([at, pos]) => ({ at, pos })), source: { kind: 'opened', axis: 'stroke' } });
  return openedRefs.get(packed);
}

class Tracking {
  // trackers
  trackers = $state.raw([]);
  listed = $state(false);          // a list request succeeded
  queued = $state('');             // paw-ws19: 'grid' while a Track (T) pressed before the list came waits for it
  bandOpen = $state(false);        // paw-p8o2: the run piece's Adjust unfolded in the Inspector (paw-igadz: the shot's Adjust lives there only)
  runBar = $state.raw(null);       // paw-k8pe: the Track lane's run controls, drawn by the row under the run strip (TrackingLane runRow) and the Inspector's run piece (paw-igadz): {on, here, chip, pol, groups, band}
  sceneParams = $state.raw([]);
  loopParams = $state.raw([]);
  loopSearching = false;   // paw-ef73.10: the background loop search is running
  describeParams = $state.raw(null);   // null = describe not installed
  gpu = $state.raw(null);          // paw-k97q: the sidecar's list.gpu (v4.56) {state, name?, reason?}; null from an older sidecar
  cpu = $state(false);             // paw-eeod: the running job said it runs on the CPU (v4.56 progress device "cpu")
  trackerId = $state('');
  paramsBy = $state({});           // trackerId -> {key: value}
  sceneVals = $state({});
  loopVals = $state({});
  describeVals = $state({});
  // the PENDING roi, set by code only (an internal-view plan, Fix's re-track, a selected run's stored box, scripts; paw-x8we: nothing
  // draws one on the video any more, Track ROI takes a painted part): cleared when a run starts, each run keeps its own.
  // {kind:'box',x,y,w,h,t_ms?} | {kind:'points',points:[[x,y]]} | null (0..1 video coords)
  roi = $state.raw(null);
  partHover = $state(null);        // paw-x8we: the painted part the Track ROI pick menu points at (outlined on the video)
  lastPart = new Map();            // paw-x8we: shot start -> the part last tracked there (the pick menu's default row)
  // stroke axis (axis.js), per video (settings 'tracking.axis:<path>') and in the project (block 'tracking')
  axis = $state.raw(null);         // {x0,y0,x1,y1}: out end -> in end, 0..1 | null
  axisMode = $state('');           // '' (tracker default) | auto | vertical | horizontal | custom
  axisOn = $state(false);          // the axis tool owns the pointer on the video
  axisTarget = $state(-1);         // -1: the tool edits the next Track's axis; a shot index: that shot's axis after tracking (paw-a3n)
  deriveScope = $state('shot');    // an adjustment after tracking reaches 'shot' or the whole 'scene' (DeriveStrip)
  camPeek = $state(false);         // a camera control is being dragged: the lane draws the signal without camera removal too
  axisTick = $state(0);            // the tool's draft changed (repaint)
  axisMap = null;                  // env.map of the last overlay paint (the tool's px hit test)

  // the shots live in the document (app.doc.shots, T.shots: [{start_ms, end_ms, sign?, loop?, describe?, ...}], undoable, saved
  // in the .pawproj; the timeline edits the cuts); only the per-shot job state is local: sceneUi[i] = {busy, error}. `scenes` is
  // the shots (the name stays for its many readers); a scene (an action run) is read.js runOf on app.doc.timeline
  sceneUi = $state.raw([]);
  get scenes() { return this.app.doc.shots || []; }
  get sceneInfo() { return this.scenes.map((s, i) => ({ describe: s.describe, loop: s.loop, ...(this.sceneUi[i] || {}) })); }
  shownBoxes = $state.raw({});     // "sceneIdx:tag" -> true: draw that tag's box on the video
  batch = $state.raw(null);        // {done,total} while "Describe all" runs

  // work
  busy = $state('');               // '' | 'list' | 'scenes' | 'track' | 'describe' | 'loop' | 'score'
  owner = '';                      // who started the current job: '' = the panel, 'api' = api.js (another feature)
  taskJob = false;                 // the current job shows a status-bar task (job's task): only such a job takes Esc (track.cancel)
  epochs = {};                     // owner -> n; cancelOwner bumps it, so that owner's queued jobs never start
  progress = $state.raw({ done: 0, total: 0, stage: '', rate: 0 });   // the sidecar's last progress event (+ the rate EMA, lib/progress.js)
  busyRange = $state.raw(null);    // {t0, t1} the running job covers (a track's range, a scene job's scene), else null
  // paw-svg5: what the running job streams for the timeline's progress field (progress-field.js), kept until the next job
  // starts: trace {t, v} (progress `trace`: frame change / tags seen per frame), cuts [{t, at}] (progress `cuts`, `at` = when
  // it came, performance.now()), done [{range, at}] (Describe all's `described` scenes). Plain (the field repaints on its clock).
  feed = { trace: { t: [], v: [] }, cuts: [], done: [] };
  jobSpans = null;                 // the last job's scenes when it walks several (Describe all: [{start_ms, end_ms}]), else null
  clock = $state(0);               // Date.now(), every second while a job runs (time left / elapsed)
  #error = $state('');
  /** What went wrong last. Setting it takes away the notice: that is what an earlier run made (a notice set after it belongs to the
   *  same job and stays: 'Tracked 2 of 3'). */
  get error() { return this.#error; }
  set error(v) { this.#error = v; if (v) this.notice = ''; }
  notice = $state('');
  /** paw-b4iv.5: the shots the last T left out, grouped by kind (lib/track-plan.js leftOutGroups), shown as chips under the notice; null = none. */
  leftOut = $state.raw(null);
  stopping = $state(false);        // cancel() was asked; the job has not ended yet
  _waits = false;                  // a Track waits for the last job to end (track-store.svelte.js jobOver)
  hasFrames = false;               // it is past its preparations (jobs-store.js BEFORE): there is something to keep
  keeps = false;                   // the running job can stop and keep what it has (paw-0z9: a Track of his)
  startedAt = $state(0);           // Date.now() when the current job started (elapsed time in the panel)
  lastLog = $state('');            // what the current job waits for before its first frame, in words (progress.js logText)

  // runs: full records; their ghosts live in app.doc.ghosts under the same id
  runs = $state.raw([]);
  selectedId = $state('');         // a ghost id (any ghost: tracker run, reference, imported)
  live = $state.raw(null);         // {frames} while a track is running
  tick = $state(0);                // bumped when live frames arrive
  hoverGroup = $state(0);          // a legend chip under the pointer: that motion group is highlighted on the overlay (0 = none)
  scores = $state.raw({});         // ghostId -> {busy} | {overall, scenes} | {error} (against the reference)
  // scene -> run channel links (project block 'links' {v:1, scenes}): [{t0, t1, run: ghostId, channel, fit?}], never
  // dropped when a run / ghost goes (a link whose ghost is gone is just not live)
  links = $state.raw([]);
  // "Track tagged scenes" (lib/track-plan.js): the dialog, its force toggle, and the batch while it runs ({stop, k, n})
  planOpen = $state(false);
  planForce = $state(false);
  planBusy = $state.raw(null);
  origExists = $state(false);      // a same-name .funscript sits next to the video
  // the project's runs file (<stem>.pawruns): fileRuns = its runs (restoreRuns merges them in), runsFile = {path, ok}
  // (ok: read cleanly or absent, or written by us: replacing it needs no copy), runsLoad = the read in flight
  fileRuns = [];
  runsFile = null;
  runsLoad = null;
  runsSeq = 0;
  runsDirty = false;               // runs changed since the last runs write (project or autosave): the next autosave writes them

  chain = Promise.resolve();
  stop = false;
  scoreSeq = 0;
  timers = {};
  path = null;                     // the video the state above belongs to

  #offWin = [];
  constructor(app) {
    this.app = app;
    live.add(this);
    // the axis tool edits the next Track's axis, or (axisTarget = a shot, paw-a3n) that shot's axis after tracking: live
    // while dragged (derivePreview), one undo step on release
    const shotAxis = () => { const a = this.shotAxis(this.axisTarget); return a?.mode === 'custom' ? { x0: a.x0, y0: a.y0, x1: a.x1, y1: a.y1 } : null; };
    this.axisPointer = axisTool({
      get: () => (this.axisTarget >= 0 ? shotAxis() : this.axis),
      set: (a) => (this.axisTarget >= 0 ? this.setDerive(this.axisTarget, { axis: { mode: 'custom', ...a } }, { scope: this.deriveScope, label: 'Stroke axis (after tracking)' }) : this.setAxis(a)),
      done: () => { this.axisOn = false; this.axisTarget = -1; },
      editable: () => this.axisEditable, map: () => this.axisMap,
      changed: () => {
        this.axisTick++;
        if (this.axisTarget < 0) return;
        const a = this.axisPointer?.state().axis, cur = shotAxis();
        if (a && axisClean(a) && JSON.stringify(axisClean(a)) !== JSON.stringify(cur && axisClean(cur))) this.setDerive(this.axisTarget, { axis: { mode: 'custom', ...a } }, { commit: false, scope: this.deriveScope });
        else this.cancelDerive();
      },
    });
    app.liveOf ??= (axis) => this.liveOf(axis);
    app.laneRunItems ??= (axis) => this.laneRunItems(axis);   // paw-m477k: the lane menu's Runs submenu (lanes/commands.js)   // paw-x7w7: lib/script-of.js scriptOf (and app.edit's settle) read the live script here
    // paw-zu4h: no undo / redo while a track runs: its landing is a new step that would drop the redo branch (a held Ctrl+Z lost work);
    // nor while Detect or a groups job (Suggest, a Track's re-find) runs: they land a step too. The long background landings (the
    // loop search, Describe's sections) wait instead when he undid while they ran (_held)
    app.undoBlock ??= () => (this.busy === 'track' || this.planBusy ? 'a track is running (it lands first, then undo works again)'
      : this.busy === 'scenes' ? 'shots are being detected (they land first, then undo works again)'
      : this.busy === 'groups' ? 'groups are being found (they land first, then undo works again)' : '');
    app.beforeWrite ??= () => this.dropPreviews();   // paw-cfaz: what is written never reads a drag's preview
    app.looking ??= () => !!this.derivePreview?.pick || !!this.run(this._owed);   // paw-g5hio: a menu row is being tried (project.svelte.js: its write waits); paw-0apju: or a fusion drag's points are being made
    app.runSource ??= (id, t) => { const r = this.run(id); return r ? this.shotSource(r, sceneAt(this.scenes, t)) : null; };   // paw-myi2: the section log's signal pick (lib/provenance.js)
    const hint = this.axisPointer.hint;
    this.axisPointer.hint = () => (this.axisTick, hint());   // reactive for the video pane's hint line
    this._stop = $effect.root(() => {
      $effect(() => { const p = app.doc.media?.path || null; untrack(() => this.openVideo(p)); });
      $effect(() => { void app.doc.timeline; void app.doc.media?.path; void repeatsOf(app); untrack(() => linkScan.queueScan(this)); });   // repeats: the loops a crop link joins (paw-3uyu)
      // the stitching reads the action runs (the shots, the bases): composed runs re-stitch when they change
      // (only where the points change: opening a project must not dirty it)
      $effect(() => { void app.doc.timeline; untrack(() => this.restitch()); });
      // paw-a3n: a shot's derive (camera / axis after tracking) or a drag's preview changed: the runs under it recompose
      $effect(() => { void app.doc.timeline; void this.derivePreview; void this.detailPreview; void this.detailDraft; void this.flipPreview; void this.fuseLive; void picturesOf(app); void app.doc.loops; void app.doc.renorm; void app.doc.runRanges; untrack(() => signalStore.rederive(this)); });
      $effect(() => { void app.doc.timeline; untrack(() => this.restitchSeeds()); });   // paw-o74b.1: a part's seed deleted / back (undo): its runs re-stitched
      $effect(() => { void app.doc.runRanges; void app.doc.runCuts; void app.doc.fx; void app.doc.runEdits; untrack(() => this.syncShelf()); });   // paw-p07s: an undo / redo of a re-track (paw-m477k: or a split; paw-xwnl: a modifier's too; a run edit or a Remove)
      $effect(() => { void app.doc.runAdds; untrack(() => this.syncAdds()); });   // paw-oqwb3: an undo / redo of a part added to a run
      $effect(() => { void app.doc.timeline; untrack(() => refreshAxes(app, this)); });   // paw-2pcf: a view / axis flip changed: re-derive
      $effect(() => shotEdits.publishSimplify(this));
      $effect(() => shotEdits.publishSmartAB(this));
      $effect(() => { const plan = this.internalPlan, id = this.trackerId; untrack(() => this.#autoPick(plan, id)); });
      // paw-ef73.33: a run, the shots, the loops, the repeats or the crop links changed: the linked shots' derived runs follow
      $effect(() => { void this.runs; void app.doc.timeline; void app.doc.loops; void repeatsOf(app); void this.shotLinks; void this.links; void this.derivePreview; void this.detailPreview; void this.detailDraft; void this.flipPreview; void this.fuseLive; void app.doc.renorm; untrack(() => fillsStore.queueFills(this)); });
      $effect(() => { void app.history?.index; void app.history?.canRedo; untrack(() => this.landHeld()); });   // a redo or an edit: what waited (_held) lands
    });
    if (typeof window !== 'undefined') {   // paw-o60v.1: the shot-link scan waits while a pointer is down (a drag, a scrub)
      const down = (v) => () => { this._down = v; };
      for (const [t, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['blur', false]]) {
        const f = down(v);
        window.addEventListener(t, f, true);
        this.#offWin.push(() => window.removeEventListener(t, f, true));
      }
    }
    app.registerBlock?.('tracking', {
      save: () => (this.axis || this.axisMode || this.runSeq ? { axis: this.axis, axisMode: this.axisMode, ...(this.runSeq ? { runSeq: this.runSeq } : {}) } : null),
      // the project's axis wins over the settings' one for its video (moved, another drive: none there); the blocks load before the
      // media effect's openVideo, so for another video it is applied there (#projAxis), never put under the previous video's key
      load: (_, v) => {
        this._held = [];   // what waited was the previous document's
        if (this.shotLinks.scanned) this.shotLinks = { ...this.shotLinks, scanned: false };   // nor is its scan this one's (its saved crop fills wait for it)
        const a = v && axisClean(v.axis), m = v && typeof v.axisMode === 'string' ? v.axisMode : '';
        this.#projAxis = v && this.path !== this.videoPath ? { path: this.videoPath, axis: a, mode: m } : null;
        this.#loading = this.path !== this.videoPath;   // the openVideo that follows is this load's, not a relink
        if (v) { if (this.#projAxis) { this.axis = a; this.axisMode = m; } else this.#putAxis(a, m); }
        this.runSeq = Number.isInteger(v?.runSeq) && v.runSeq > 0 ? v.runSeq : 0;   // paw-1fd3
      },
    });
    // no block in the .pawproj: the runs live in <stem>.pawruns beside it (read on every load, written after every save);
    // registered before 'links', whose load runs restoreRuns(): the previous project's file runs are gone by then
    // paw-abi2: saving = before the .pawproj is written (every run it can name, discarded ones too), saved = after (o.keep:
    // the ghost ids of the text just written: a run discarded since it was taken stays in the file until the next write)
    app.registerBlock?.('runs', { save: () => null, load: (_, __, ctx) => this.loadRunsFile(ctx?.autosaveDir), saving: (_, p) => this.saveRunsFile(p, { keep: true }), saved: (_, p, o) => this.saveRunsFile(p, o), autosaved: (_, dir) => this.autosaveRuns(dir),
      refs: () => this.runRefs(), revive: (refs) => runsStore.reviveRuns(this, refs), asThen: (refs, sec) => runsStore.runsAsThen(this, refs, sec), unremove: (ids) => this.unremove(ids), compact: () => runsStore.compactRunsFile(this),   // paw-ee14 / paw-s49h
      copyTo: (p) => runsStore.copyRunsTo(this, p) });   // paw-f4i2: Save a copy to…
    // no block either: after each save the learned seeder retrains in the background when the painted groups changed
    app.registerBlock?.('seeder', { save: () => null, load: () => {}, saved: () => { import('./groups.svelte.js').then((m) => m.groupsFor(app).afterSave()).catch(() => {}); } });
    app.registerBlock?.('links', {
      save: () => (this.links.length ? { v: 1, scenes: this.links } : null),
      load: (_, v) => {
        const ok = (l) => l && Number.isFinite(l.t0) && Number.isFinite(l.t1) && l.t1 > l.t0 && typeof l.run === 'string' && typeof l.channel === 'string';
        this.links = v?.v === 1 && Array.isArray(v.scenes) ? v.scenes.filter(ok) : [];
        this.knotSel = null;
        this.restoreRuns();
        fillsStore.repairFillRanges(this);
      },
    });
    // paw-0zwb: the loop-pair crop links found and the loops compared (crop-match.js loopStore); null = none (old projects)
    app.registerBlock?.('loopLinks', {
      save: () => (this._far.pairs.length || this._far.done.size ? { v: 1, done: [...this._far.done], pairs: this._far.pairs } : null),
      load: (_, v) => { const s = loopStore(v); this._far = { path: '', pairs: s.pairs, done: s.done, cache: new Map(s.pairs.map((p) => [`${p.A.id}|${p.B.id}`, p.r])) }; },
    });
  }

  // ---- derived ----
  get videoPath() { return this.app.doc.media?.path || null; }
  get tracker() { return this.trackers.find((t) => t.id === this.trackerId) || null; }
  get params() { return this.paramsBy[this.trackerId] || {}; }
  /** paw-059jm: a background throb job (timeline/throb-mask.js) locks none of his commands: his job stops it (yieldThrob). */
  get locked() { return (!!this.busy && this.owner !== 'throb') || !!this.batch || !!this.planBusy; }
  /** How a track splits its range into scenes (settings 'tracking.scenes'): document | detect | one (protocol.js trackCuts). */
  get scenesMode() { return this.app.settings.get('tracking.scenes', 'document') || 'document'; }
  /** The range a track / span uses: paw-p07s, paw-qkji: selection.js trackSpan, the rule Track's commands use too (commands.js
   *  spanOf: the I-O range, else the selected shots, else the action run under the playhead). Without the timeline (a test):
   *  app.doc.range, else the whole video. */
  get span() { const r = this.app.timelineSel?.track() ?? this.app.doc.range; return r ? { t0: r.t0, t1: r.t1 } : { t0: 0, t1: this.app.durationMs }; }
  get axisEditable() { return this.app.mode === 'track' && !!this.app.doc.media && this.busy !== 'track'; }
  /** Does this tracker take a stroke axis (its schema has `axis`)? */
  hasAxis(t = this.tracker) { return !!t?.params?.some((p) => p.key === 'axis'); }
  get aspect() { const m = this.app.doc.media; return m?.width && m?.height ? m.width / m.height : 16 / 9; }
  /** The params a run of tracker t sends: params + the Scenes section's cut_* options (their one home: the tracker panel
   *  shows no copy) + the stroke axis (axis.js axisParams). */
  withAxis(t, params) {
    const lmc = this.loopVals.loop_min_confidence, own = lmc != null && t.params?.some((p) => p.key === 'loop_min_confidence');   // the Scenes panel's loop option (loop_fold auto)
    return { ...params, ...$state.snapshot(this.sceneVals), ...(own ? { loop_min_confidence: lmc } : {}), ...axisParams(t.params, this.axisMode, this.axis, params, this.aspect), ...liveTrackParams(liveOf(this.app), t.params) };
  }
  /** The span labels a Track over [a, b) sends: derived from the timeline (read.js tagSpansOf: an ending / blank -> idle, a
   *  carried cutaway -> carry, an orgasm -> climax), the old manual span labels winning where they overlap. */
  spansFor(a, b) { return spansForRequest(tagSpansOf(this._committed(), [], a, b), a, b); }   // E16: the labels come from the timeline only
  get cycleMarks() { return cycleMarks(this.scenes, this.sceneInfo); }
  get ghosts() { return (this.app.doc.ghosts || []).filter((g) => g.source !== 'device-preview' && g.id !== BRIDGE && g.id !== SMART_AB && g.source?.kind !== 'autorange-preview'); }   // the machine preview, the bridge and the Autorange gap fills are not runs
  ghost(id) { return this.ghosts.find((g) => g.id === id) || null; }
  run(id) { return this.runs.find((r) => r.id === id) || null; }
  get selectedGhost() { return this.ghost(this.selectedId); }
  /** The selected ghost's full run record (tracker runs made in this session), else null. */
  get selected() { return this.selectedGhost ? this.run(this.selectedId) : null; }
  /** The scoring target: the first reference on the stroke lane that is not a file shown to compare; without one, the stroke
   *  file as it was opened for editing (paw-hci9m: project extra.opened, no ghost of its own any more; id OPENED_REF, never a
   *  row); null when there is neither. */
  get reference() {
    return this.ghosts.find((g) => g.source?.kind === 'reference' && !g.source.compare && (g.source.axis || 'stroke') === 'stroke') || openedRef(this.app.doc.project?.extra?.opened?.stroke);
  }
  get canTrack() { return this._canTrackWith(this.tracker); }
  _canTrackWith(t) {
    const s = this.span;
    return !!(this.videoPath && t && (!this.locked || this.preempt) && s.t1 > s.t0 && roiOk(t.roi, this.trackRoi));
  }
  /** The roi the next panel Track uses: the pending one (set by code), else an internal view's box, else the whole frame when
   *  groups are painted (they carry the seeding). */
  get trackRoi() {
    const plan = this.internalPlan, box = plan && this.trackerId === plan.tracker ? plan.box : null;
    return this.roi || box || this.groupsBox;
  }
  /** paw-x8we: the parts painted in the range (roi-part.js paintedParts); of picked shots (spans): in those only. */
  paintedParts(s = this.span) {
    const by = new Map();
    for (const x of s.spans || [s]) for (const p of paintedParts(this._committed(), x.t0, x.t1)) if (!by.has(p.name)) by.set(p.name, p);
    return [...by.values()];
  }
  /** Track ROI can start (what is tracked is decided when it runs: a painted part, else a box set by code). */
  get canPart() { return !!(this.videoPath && this.listed && this.trackers.length && (!this.locked || this.preempt) && this.span.t1 > this.span.t0); }
  /** The bounds box (+ its frame) of the earliest part painted in [t0, t1), for the code paths that want a box: Fix's re-track,
   *  Track tagged scenes' internal views. */
  partRoiIn(t0, t1) { const p = paintedParts(this._committed(), t0, t1)[0], b = p && partBox(p.group.poly); return b ? { ...b, t_ms: p.group.t_ms } : null; }
  /** Groups drawn in the range and nothing drawn: the whole frame is the box (the groups carry the seeding). */
  get groupsBox() {
    const t = this.tracker, s = this.span;
    return (t?.params?.some((x) => x.key === 'sem_groups') || t?.id === 'sam2_mask') && roiAccepts(t.roi, 'box') && trackGroups(this._committed(), s.t0, s.t1).length ? { kind: 'box', x: 0, y: 0, w: 1, h: 1 } : null;   // paw-ef73.26: SAM tracks the painted outlines (sidecar v4.39)
  }
  /** Drop the pending roi (Re-track, another video). */
  clearRoi() { this.roi = null; }
  /** The panel's own camera check runs: a new Track may stop it. */
  get preempt() { return ((this.busy === 'camera' && !this.owner) || this._seederBusy || this.owner === 'throb') && !this.batch && !this.planBusy; }
  /** The background seeder training after a save (groups.svelte.js retrain auto): any panel job preempts it. */
  get _seederBusy() { return this.busy === 'seed' && this.owner === 'seeder'; }
  /** Why Track is disabled ('' = it is not). */
  get trackBlock() { return this._blockOf(this.tracker); }
  _blockOf(t) {
    if (!this.videoPath) return 'Open a video first.';
    if (!t) return this.listed ? 'No tracker selected.' : 'Trackers not loaded.';
    if (this.locked && !this.preempt) return 'Busy: ' + (this.planBusy ? 'tracking every action' : TITLES[this.busy] || this.busy || 'describing') + '.';
    if (!roiOk(t.roi, this.trackRoi) && this.internalPlan?.tracker === t.id) return fillKeys(this.app, 'Internal view: paint the inserted part with Groups ({tracking.groups}) first.');
    if (!roiOk(t.roi, this.trackRoi) && this.paintedParts().length) return `${t.name || t.id} tracks one part at a time: pick it in Track part.`;   // paw-j9b8: a box tracker that takes no painted groups
    if (!roiOk(t.roi, this.trackRoi)) return fillKeys(this.app, 'Paint the part with Groups ({tracking.groups}) first.');
    return '';
  }

  // ---- sidecar jobs ----
  busyScene = $state(-1);          // the scene index of the running scene job (describe / loop), -1 otherwise
  /** The running job's progress in words ('43 % · 1:20 left', 'reading the model weights', ...): panel, status bar, timeline. */
  get progressLabel() { if (this.stopping) return 'stopping'; const p = this.progress, t = progressText({ ...p, startedAt: this.startedAt, now: this.clock || Date.now(), lastLog: this.lastLog, busy: this.busy }); return this.cpu ? `running on CPU: slow · ${t}` : t; }
  /** paw-k97q: the GPU state in plain words ('' = nothing to say). */
  get gpuNote() { return gpuNote(this.gpu, { probe: models.gpu, runtime: runtimeInUse(this.app) }); }
  /** Only why, and what to do about it. */
  get gpuWhy() { return gpuWhy(this.gpu, { probe: models.gpu, runtime: runtimeInUse(this.app) }); }
  /** A tracker the GPU state turns off (grayed in the pickers, with gpuNote as the reason). */
  gpuOff(t) { return !!(t?.gpu && this.gpuNote); }
  /** The tracker pickers' options: the GPU-only ones grayed when the GPU is off. */
  get trackerChoices() { return this.trackers.map((x) => ({ value: x.id, label: x.name, ...(x.id === 'cotracker_points' && { hint: NC_BADGE }), ...(this.gpuOff(x) && { disabled: true, hint: 'needs a GPU' }) })); }
  // ---- sidecar jobs and the tracker list (jobs-store.js) ----
  get progressFrac() { return jobsStore.progressFrac(this); }
  job(label, request, opts) { return jobsStore.job(this, label, request, opts); }
  cancel(now) { return jobsStore.cancel(this, now); }
  cancelOwner(owner) { return jobsStore.cancelOwner(this, owner); }
  /** paw-059jm: a job of his (a Track, Suggest, a paint prompt) stops the background throb job (timeline/throb-mask.js): it
   *  counts the stop (throbYields) and runs again when the tracker is free, never queued ahead of his job. */
  throbYields = 0;
  yieldThrob() { if (this.owner !== 'throb') return; this.throbYields++; this.cancelOwner('throb'); }
  /** paw-wzxu: drop `owner`'s queued jobs (they resolve as canceled, never start); its running job goes on. */
  dropQueued(owner) { this.epochs[owner] = (this.epochs[owner] || 0) + 1; }

  // ---- video ----
  openVideo(path) {
    if (path === this.path) return;
    // paw-rwp3t: the same document pointed at another file (Locate video, Replace the video): its axis goes with it
    const relink = !this.#loading && !!this.path && !!path, keep = relink && { axis: this.axis, mode: this.axisMode };
    this.#loading = false;
    // a job on the previous video would keep Track blocked and show its progress on this one: stop it
    if (this.busy && this.busy !== 'list' && this.path) { this.cancel(true); this.app.toast(`${TITLES[this.busy] || 'The tracker job'} on ${basename(this.path)} was stopped: ${path ? 'another video was opened' : 'its video was closed'}`, 'info'); }
    this.path = path; this._held = [];
    Object.assign(this, { sceneUi: [], shownBoxes: {}, runs: [], selectedId: '', roi: null, partHover: null, error: '', notice: '', origExists: false, scores: {}, live: null });
    this.restoreRuns();
    const ax = (path && this.app.settings.get('tracking.axis:' + path, null)) || null, own = path && this.#projAxis?.path === path ? this.#projAxis : null;
    this.#projAxis = null;
    if (own) this.#putAxis(own.axis, own.mode);   // the project just loaded has its own
    else if (keep && (keep.axis || keep.mode)) this.#putAxis(keep.axis, keep.mode);
    else { this.axis = axisClean(ax?.axis); this.axisMode = typeof ax?.mode === 'string' ? ax.mode : ''; }
    this.axisOn = false; this.axisPointer?.cancel();
    if (path) this.app.backend.exists(stem(path) + '.funscript').then((x) => { if (this.path === path) this.origExists = !!x; }, () => {});
  }

  // ---- stroke axis ----
  #loading = false;   // a document load is waiting for its openVideo (paw-rwp3t)
  #projAxis = null;   // {path, axis, mode}: a project's axis loaded before openVideo(path) ran (its 'tracking' block)
  #putAxis(axis, mode) {
    this.axis = axis; this.axisMode = mode;
    if (this.path && this.path === this.videoPath) this.app.settings.set('tracking.axis:' + this.path, axis || mode ? { axis, mode } : null);   // never under another video's path
  }
  /** The drawn arrow ({x0,y0,x1,y1}, out -> in, 0..1) or null. Drawing one selects custom; clearing it leaves custom. */
  setAxis(a) {
    const axis = axisClean(a);
    this.#putAxis(axis, axis ? 'custom' : this.axisMode === 'custom' ? '' : this.axisMode);
  }
  setAxisMode(mode) { this.#putAxis(this.axis, mode || ''); }
  /** Axis tool on / off (Track mode, a video). */
  toggleAxisTool(on = !this.axisOn, target = -1) {
    if (on && !this.axisEditable) { this.app.toast(this.app.mode !== 'track' ? 'The stroke axis is drawn in the Track tab' : 'Open a video first', 'quiet'); return; }
    this.axisPointer.cancel();
    this.cancelDerive();
    this.axisTarget = on ? target : -1;
    this.axisOn = on;
  }

  // ---- trackers ----
  /** First use: ask the sidecar once (the panel and the commands call this). */
  ensureListed() { if (!this.listed && this.busy !== 'list' && !this._listing) this.list(); }
  #listP = null;
  /** paw-ws19: settles when the list request in flight (if any) has ended. */
  listingNow() { return this.#listP ?? Promise.resolve(); }
  list() { return (this.#listP ??= jobsStore.list(this).finally(() => { this.#listP = null; })); }
  applyPrefs(key) { return jobsStore.applyPrefs(this, key); }
  _noted = false;
  _ncToasted = false;
  selectTracker(id, remember) { return jobsStore.selectTracker(this, id, remember); }

  // ---- range ----
  setRange(t0, t1) { this.app.timelineSel?.clear({ points: false }); this.app.doc.range = t1 > t0 ? { t0: Math.round(t0), t1: Math.round(t1) } : null; }   // as I / O: the pill never names an old shot
  rangeToScene(s) { this.setRange(s.start_ms, s.end_ms); this.app.player.seek(landAt(this.app, s.start_ms, s.end_ms)); }   // a shot that fades in: its first clean frame
  /** Range = the detected scene under the playhead. */
  rangeToSceneAtPlayhead() { const i = sceneAt(this.scenes, playheadFrameStart(this.app.player)); if (i >= 0) this.rangeToScene(this.scenes[i]); }

  // ---- jobs on shots: detect, describe, loops (shot-jobs.js) ----
  detectScenes(opts) { return shotJobs.detectScenes(this, opts); }
  patchScene(i, opts) { return shotJobs.patchScene(this, i, opts); }
  sceneJob(i, kind, opts) { return shotJobs.sceneJob(this, i, kind, opts); }
  describeActs(scope, at) { return shotJobs.describeActs(this, scope, at); }
  // paw-zu4h: a background landing is a new step, and a new step drops the redo branch. One started after an undo lands as any
  // edit does; one he undid under while it ran waits here (_held) until a redo or an edit leaves nothing of that to drop.
  _held = [];   // [{at, land}]
  landHeld() { return shotJobs.landHeld(this); }
  /** Queued behind whatever runs (the job chain is serial); a scene already waiting or running is not queued twice. */
  describeScene(i) { this.app.usage?.note('tracking:describe', i); return this.sceneUi[i]?.busy === 'describe' ? Promise.resolve({ error: 'already queued' }) : this.sceneJob(i, 'describe'); }
  searchLoopAt(i, opts) { return shotJobs.searchLoopAt(this, i, opts); }
  searchLoops(group) { return shotJobs.searchLoops(this, group); }
  describeAll() { return shotJobs.describeAll(this); }
  // ---- scenes that continue behind a cutaway (lib/scenes-continue.js) ----
  // paw-3uyu: links between nearby shots that show the same footage re-framed (lib/crop-match.js), session-only, keyed
  // by span so a later model can read them directly: {links: [{a, b: {start_ms, end_ms}, kind 'crop', score, scale,
  // tighter 'a' | 'b', box {x, y, w, h} (the tighter frame inside the wider, 0..1), loops: crop-match.js loopLinks}]}.
  // Task 2.2: links only; nothing is proposed from them (a matched shot between two others is never made a cutaway)
  // scanned: this video's scan has finished (until then a saved crop fill is kept, not taken for one whose link went)
  shotLinks = $state.raw({ links: [] });
  _prints = new Map(); _printsPath = null; _scrub = null; _scrubKey = ''; _scrubRe = 0; _links = new Map();
  framesWhy = $state('');   // paw-trxk: why the shot links' frames come from the player's stills (no WebCodecs decoder for this file), '' = they do not
  /** The committed timeline (the Doc's): its shots are this.scenes, so the shot indices are the same. */
  _committed() { return this.app.doc.timeline; }
  // ---- the shot-link scan: crops and loops of one another (shot-links.js) ----
  // paw-o60v.1: the scan never competes with playback or a drag (idle before every frame read and every comparison), compares
  // in a Worker (shot-scan.js offMain) and keeps its results per video in IndexedDB (scanCacheGet / Put), keyed by the shots'
  // spans: _links = linkShots' cache, _loopsAt = each linked pair's loop links. A shot whose pairs are all known is not
  // decoded at all; a shot with a frame missing is not saved.
  _loopsAt = new Map(); _partial = new Set(); _cacheKey = null; _down = false;
  scanInfo = null;
  // ---- paw-0zwb: loops matched as whole cycles, anywhere in the video (crop-match.js matchCycles). The owner's rule: loops of
  // the SAME frame count only; every frame of one pass of each matched under one transform over every phase shift; seeded
  // random frames of every other pass spot-checked. Saved in the project (block 'loopLinks': the loop pairs found and the
  // loops compared), so a reopened project has its links (and its fills) at once and only new loops are compared. ----
  _far = { path: null, pairs: [], done: new Set(), cache: new Map() };   // path '' = loaded with the project, the next video's
  /** paw-j3to: the picture shown at ms as a gray print ({w, h, d}: crop-match.js PRINT_W wide, 0..1), for "Tile loop"'s match;
   *  null = not decoded, undefined = frames cannot be read. Not kept in the shot links' cache. */
  async printAt(ms) { if (this._printsPath !== this.videoPath) linkScan.framesFor(this, this.videoPath); const p = await linkScan.print(this, Math.round(ms), this.videoPath, false); return p ? p.pyr[0] : p; }
  // ---- what plays: bridges and fills, run ranges, the live script, Bake (plays-store.js) ----
  /** Bridges on the active axis ($derived): [{t0, t1, script, mode}] with no linked run and no points of the axis inside:
   *  each continuation of cutaways only (no internal view; mode 'carry' = carried strokes, 'hold' when every cutaway is
   *  blank: the viewer sees nothing), then each other blank scene ('hold': the level before, easing into the next) and
   *  structure scene (mode = its tag: intro holds at rest and eases into the next scene's first point, idle holds at
   *  rest, outro eases to rest and holds, after = the afterglow recipe) and an untracked scene with a Push in / Pull out
   *  or a Tie over it (mode 'insertion': ONE push / pull, or one knot-in, over its span from where the scene
   *  before left the script, else 100, held; lib/fx.js insertionScript). A neighbor's points:
   *  the axis's where it has some in that scene, else its linked run's. A filled span (`fills`) is mode 'fill' and wins
   *  over every other bridge that touches it. paw-2lp7.1: and each positioning range (mode 'positioning': easeScript, one slow
   *  move from the level before to the first stroke after). */
  bridges = $derived(playsStore.bridgesOn(this, 'stroke'));   // paw-x7w7: on the stroke, live in the script (lib/script-of.js)
  /** Fills on the stroke axis ($derived, the shots' `fill`): [{lo, hi, a, c, t0, t1, mode, script, need}] per run of shots
   *  with the same fill (lib/scenes-continue.js fillSpans / fillScript), from the script of the shots a / c around the run:
   *  the axis's points there, else its linked run's, else a visible run ghost's. script [] when a side has too few turns
   *  (need) or Accept would change nothing (the fill is in). Points inside the span do not hide it: Accept replaces them. */
  fills = $derived.by(() => this.fillsOn('stroke'));
  fillsOn(axis) { return playsStore.fillsOn(this, axis); }
  // ---- paw-x7w7: the live script, Bake / Unbake (lib/script-of.js is the rule) ----
  // ---- paw-1ysd: run ranges, which run plays where (lib/run-ranges.js is the rule) ----
  /** The ranges from the shots' links: what a project before ranges played (no selection: what plays on open). */
  _linkRanges = $derived.by(() => fromLinks(this.scenes, (i) => this.sceneLink(i)?.runId || null));
  /** Which run plays where: doc.runRanges, else (a project before ranges) the links' ranges; ranges of a removed run left out. */
  get runRanges() { return this.#runRanges; }
  #runRanges = $derived.by(() => { const d = this.app.doc.runRanges, ids = new Set(this.ghosts.map((g) => g.id)); return liveRanges(d ?? this._linkRanges, (id) => ids.has(id)); });   // paw-3ga3: once per change, not per shot
  setRanges(next, label, play, cuts) { return playsStore.setRanges(this, next, label, play, cuts); }
  adoptOldRanges(runId) { return playsStore.adoptOldRanges(this, runId); }
  rangeSel = $state('');   // the selected range's id (the strip)
  polSel = $state.raw(null);   // the strip's selected flipped stretch {rid (its range), st ([a, b, a0, b0]: drawn, then whole)}
  /** The undo words for range rid's piece: '#4', '#4b'. */
  pieceNo(rid) { const r = this.runRanges.find((x) => x.id === rid); return `#${this.noOf(this.run(r?.run)) || '?'}`; }
  /** paw-o3o6t: the run piece the control row under the run strip acts on: the selected range, else the one playing at the
   *  playhead held inside the selected shot (ctlTime; null: none plays there). The strip outlines it. */
  get piece() { return (this.rangeSel && this.runRanges.find((x) => x.id === this.rangeSel)) || rangeAt(this.runRanges, this.ctlTime) || null; }
  get ctlTime() { return playsStore.ctlTime(this); }
  heard = $derived.by(() => playsStore.heard(this));
  /** The run pieces that are heard, as ranges ({run, t0, t1}): what the Runs panel and the lane's Runs menu say plays. */
  playing = $derived(this.heard.flat().filter((x) => x.by === 'run').map(({ run, t0, t1 }) => ({ run, t0, t1, layer: 0 })));
  silent = $derived.by(() => playsStore.silent(this));
  /** The first stretch of shot s where run id is set to play but is not heard (silent), else null. */
  silentIn(id, s) { return [...this.silent.values()].flat().find((x) => x.run === id && x.t0 < s.end_ms && x.t1 > s.start_ms) ?? null; }
  /** Would Use here on the silent segment x play its run: over a hold with points of it there, or a slow move it tracked (its points there
   *  are left out until he picks it). */
  canPlay(x) { const r = this.run(x.run); return x.by === 'held' ? hasIn(this.ghost(x.run)?.script || [], x.t0, x.t1) : x.by === 'moving' && !x.pick && !!r && !r.restored && r.range.start < x.t1 && r.range.end > x.t0; }
  whyHere(x, i) { return playsStore.whyHere(this, x, i); }
  rangeDraft = $state.raw(null);   // D11: {id, t0, t1} while a range end is dragged (the strip's handle; the run boxes follow it)
  useRun(id, t0, t1, label) { return playsStore.useRun(this, id, t0, t1, label); }
  takeRange(id, t0, t1, opts) { return playsStore.takeRange(this, id, t0, t1, opts); }
  moveRangeEnd(rid, end, t, opts) { return playsStore.moveRangeEnd(this, rid, end, t, opts); }
  editExtent(id) { return playsStore.editExtent(this, id); }
  invertRange(rid, t0, t1) { return playsStore.invertRange(this, rid, t0, t1); }
  removeRange(rid) { const cur = playsStore.rangesToEdit(this); if (cur.some((x) => x.id === rid)) { this.setRanges(removeRange(cur, rid), `Delete ${this.pieceNo(rid)} piece`); if (this.rangeSel === rid) this.rangeSel = ''; } }
  runExtent(id) { return playsStore.runExtent(this, id); }
  /** The runs not playing anywhere (no range left): "not in use". */
  get unusedRuns() { const used = new Set(this.runRanges.map((r) => r.run)); return this.runs.filter((r) => !used.has(r.id) && !r.tag); }
  liveSpansOn(axis) { return playsStore.liveSpansOn(this, axis); }
  /** What plays in each shot on `axis` (lib/plays.js segmentsOf), [segments] per shot (no shots: one, the whole timeline): the composer
   *  (liveSpansOn), the bridges and Bake take the runs' pieces from it. `join`: a split run's halves (composeLive). */
  segmentsOn(axis) { return this.#segments.get(axis) ?? playsStore.segmentsFor(this, axis); }
  #segments = $derived.by(() => new Map([...new Set(['stroke', ...Object.keys(this.app.doc.axes)])].map((axis) => [axis, playsStore.segmentsFor(this, axis)])));
  _liveMemo = new Map();   // axis -> {base, ck, spans, out}: the same object while the inputs are equal by content
  liveAll = $derived.by(() => playsStore.liveAll(this));
  /** {script, spans} on `axis` | null (nothing live): what app.liveOf / scriptOf read. */
  liveOf(axis = this.app.doc.activeAxis) { return this.liveAll.get(axis) ?? null; }
  bakeState(i, axis) { return playsStore.bakeState(this, i, axis); }
  bake(scope) { return playsStore.bake(this, scope); }
  unbake(scope) { return playsStore.unbake(this, scope); }

  // ---- internal views track with SAM area (lib/scenes-continue.js defaultTrackerFor) ----
  pickedFor = $state.raw(new Set());   // start_ms of scenes the user picked a tracker for (session): no internal default there
  _autoFrom = null;                    // the tracker an internal-view default replaced (back to it after the scene)
  /** The internal-view default for the range: {tracker, params, label, box} when the range is inside one internal-view
   *  scene the user picked no tracker for and sam2_mask is installed; else null. */
  get internalPlan() {
    const sp = this.span, i = sceneAt(this.scenes, sp.t0), s = this.scenes[i];
    if (!s || sp.t0 < s.start_ms || sp.t1 > s.end_ms || this.pickedFor.has(s.start_ms)) return null;
    const d = defaultTrackerFor(s, { internal: () => shotView(this.app.doc.timeline, i) === 'internal' });
    return d && this.trackers.some((t) => t.id === d.tracker) ? d : null;
  }
  /** The tracker the user picked (an internal-view auto pick does not count): what Track tagged scenes uses for the action scenes. */
  get userTrackerId() { return this._autoFrom ?? this.trackerId; }
  #autoPick(plan, id) {
    if (plan && id !== plan.tracker) {
      this._autoFrom = id; this.selectTracker(plan.tracker, false);
      this.notice = fillKeys(this.app, `Internal view: ${plan.label} (more mask pixels = deeper)${plan.box ? ', box from describe' : ': paint the inserted part with Groups ({tracking.groups}), then Track part'}. Pick another tracker to override.`);
    } else if (!plan && this._autoFrom != null && id === INTERNAL_TRACK.tracker) { const back = this._autoFrom; this._autoFrom = null; this.selectTracker(back, false); }
  }

  toggleBox(i, tag) { const k = i + ':' + tag; this.shownBoxes = { ...this.shownBoxes, [k]: !this.shownBoxes[k] }; }

  // ---- tracking ----
  // ---- Track (track-store.svelte.js) ----
  track(over, opts) { return trackStore.track(this, over, opts); }
  // ---- paw-s9kq: the Flow pass (the Scenes panel's button, track.flowPass; flow-pass.js) ----
  /** The Flow field tracker when the sidecar lists it, else null. */
  get flowTracker() { return this.trackers.find((x) => x.id === FLOW_ID) || null; }
  flowPass() { return trackStore.flowPass(this); }
  /** paw-s9kq: the low-confidence hatches on the stroke (low-confidence.js): where a Flow field run plays and its confidence is low. */
  lowConf = $derived.by(() => hatchesOf(this.liveOf('stroke')?.spans, (id) => (trackStore.isFlowRun(this, id) ? this.run(id)?.confidence : null), this.app.doc.cleared));
  /** paw-hrsk: Checked over a hatch {t0, t1, run}: one undo step, kept in the project. */
  checkHatch(h, label = 'Checked: low-confidence stretch hidden') { const app = this.app; app.transact(label, () => { app.doc.cleared = clearFlag(app.doc.cleared, h.t0, h.t1, h.run); }); }
  // ---- what the lanes offer: low-confidence hatches, "?"s, act chips (offers-store.js) ----
  hatchItems(t) { return offersStore.hatchItems(this, t); }
  /** paw-xe4w: the "?"s over the stroke (lost-parts.js): where the run that plays lost the parts it pins. */
  lost = $derived.by(() => lostOf(this.liveOf('stroke')?.spans, (id) => this.run(id), this.app.doc.cleared));
  paintLost(q) { return offersStore.paintLost(this, q); }
  /** paw-7v261: the shots the Flow run that plays may have upside down (way-doubt.js): the same "?". */
  wayDoubts = $derived.by(() => doubtsOf(this.liveOf('stroke')?.spans, (id) => this.run(id), (r) => this.flipsOf(r), this.scenes));
  wayChecked(q) { return directionStore.wayChecked(this, q); }
  // ---- paw-s1mb9: the act chips (act-chips.js): an action whose stroke-carrying parts no run follows gets "Track the hand" ----
  actChips = $derived.by(() => { const d = this.app.doc, sp = this.liveOf('stroke')?.spans, runOf = (id) => this.run(id); return [...chipsOf(actSpans(d.marks, d.timeline?.dur ?? this.app.durationMs ?? 0), sp, runOf, d.axes?.stroke, d.cleared), ...quietChips(d.marks, sp, runOf, d.cleared)].sort((x, y) => x.t0 - y.t0); });   // paw-g4lel: + a Blend that fills nothing
  _chipSeen = new Set();       // chip keys noted as shown this session
  _chipAsked = new Map();      // key -> the chip he clicked, until a run follows its span (the group he ended with goes to the log)
  noteChips(list) { return offersStore.noteChips(this, list); }
  modeWhy(m) { return offersStore.modeWhy(this, m); }
  dismissChip(c) { return offersStore.dismissChip(this, c); }
  paintChip(c) { return offersStore.paintChip(this, c); }
  /** Grid -- a point grid over the whole picture (settings 'tracking.gridPoints'), offline,
   *  through the panel's Track (range, spans, ghost, overlays). Selects the tracker and sets the whole-frame box. */
  get canGrid() { return !!(this.videoPath && this.gridTracker && (!this.locked || this.preempt) && this.span.t1 > this.span.t0); }
  get gridTracker() { return trackStore.gridTracker(this); }
  /** Track ROI's tracker (paw-bunr): always SAM (a CPU install: the first box tracker, roi-part.js roiTracker). */
  get partTracker() { return roiTracker(this.trackers, '', (x) => this.gpuOff(x)); }
  gridFrame(opts) { return trackStore.gridFrame(this, opts); }
  trackPart(name, span) { return trackStore.trackPart(this, name, span); }
  trackRange(opts) { return trackStore.trackRange(this, opts); }
  /** paw-8sy52: the X-ray shots in range (his X-ray, else Describe's) -> the track request's `xray`. */
  xraySpans(range) { return xraySpans(timelineOf(this.app), range.start, range.end); }
  runTrack(t, range, params, roi, spans, opts) { return trackStore.runTrack(this, t, range, params, roi, spans, opts); }
  // ---- parts added to a run, and planned tracking (track-adds.svelte.js) ----
  addPlan(span, tracker, params) { return trackAdds.addPlan(this, span, tracker, params); }
  // ---- paw-oqwb3: an add is one undo step: doc.runAdds (undoable) lists the adds in effect, _adds holds each one's runs before / after ----
  _adds = new Map();      // add id -> {path, runs: [{id, diff (lib/runs-add.js addDiff), added, removed (its links)}]}
  _addsOn = new Set();    // the adds the runs show now
  _addSeq = 0;
  syncAdds() { return trackAdds.syncAdds(this); }
  restitch() { return trackAdds.restitch(this); }
  /** paw-o74b.1: the runs' multi-seed parts follow the seeds the document has: a seed deleted or hidden in the Groups tool
   *  (or brought back by an undo) re-stitches the part from the tracks the run keeps (lib/runs-add.js restitch), no tracking. */
  _seedsWas = null;   // paw-oqwb3: every seed the document had at a restitch / track since this video opened (restitch `was`)
  _seedsPath = '';
  restitchSeeds() { return trackAdds.restitchSeeds(this); }
  plan(opts) { return trackAdds.plan(this, opts); }
  trackShots(shots) { return trackAdds.trackShots(this, shots); }
  openPlan() { return trackAdds.openPlan(this); }
  goToItem(it) { return trackAdds.goToItem(this, it); }
  runPlanned(items) { return trackAdds.runPlanned(this, items); }
  patchRun(id, patch) { this.runs = this.runs.map((x) => (x.id === id ? { ...x, ...dirPatch(x, patch) } : x)); this.runsDirty = true; }

  checkCamera(id, opts) { return trackStore.checkCamera(this, id, opts); }
  /** paw-1fd3: the highest run number this project ever gave (the 'tracking' block keeps it): a discarded run's number is never
   *  given again, so nothing that still names it (its ranges in an undo step, a history entry's runs) meets a new run. */
  runSeq = 0;
  nextRunNumber() { return trackStore.nextRunNumber(this); }
  /** paw-m477k: the run's one name (lib/runs.js runName: '#4 TAPNext++', a split half '#4b'), the same in every place. */
  titleOf(run) { return runName(run, this.cutOf(run?.id)); }
  /** paw-m477k: the run's number as named ('4', a split half '4b'). */
  noOf(run) { return runNo(run, this.cutOf(run?.id)); }
  /** paw-m477k: run id's split cut {of, part, t0, t1} (doc.runCuts: undoable, so every undo / redo / jump has its own), null = whole. */
  cutOf(id) { return (id && this.app.doc.runCuts?.[id]) || null; }
  /** The name of ghost id: its run's (titleOf), else the ghost's own (a reference, an imported script). */
  nameOf(id) { const r = this.run(id); return r ? this.titleOf(r) : this.ghost(id)?.name || id; }
  /** paw-m477k: run r's line as the document's cut has it at this moment (cutOf): its script clipped to the cut, and source.range
   *  from that same cut. Every write of a run's ghost script takes both from here (ghostOf, applyRunPatch, composeFill, syncShelf),
   *  so no line outlives an undo / redo / jump of its cut. */
  // a run that barely moved (lowMotion) plays at the size of that motion, never its jitter stretched to 0..100 (motion.js quietScript)
  _line(r) { const c = this.cutOf(r.id); return { script: r.mod ? [] : halfOf(quietScript(normalize(pointsList(r.points)), r.lowMotion, r.levels || r.scenes?.some((s) => s.levels) ? (t) => ownPass(r, Math.max(0, sceneAt(r.scenes || [], t))) : undefined), c), range: r.range ? halfRange(r, c) : undefined }; }
  ghostOf(run, visible = true) {
    const { script, range } = this._line(run);
    return {
      id: run.id, name: this.titleOf(run), color: run.color, script, visible,
      source: { kind: run.mod ? 'modrun' : 'tracker', ...(run.mod ? { mod: run.mod } : {}), tracker: run.tracker, runId: run.id, range, params: run.params, ...(run.tag ? { tag: run.tag } : {}), ...(run.derived ? { derived: { from: run.derived.from, kind: run.derived.kind, j: run.derived.j } } : {}) },   // paw-ef73.33: derived: its link; a modifier's run: no shot / plan / lane takes it
    };
  }
  patchGhost(id, patch) { this.app.doc.ghosts = this.ghosts.map((g) => (g.id === id ? { ...g, ...patch } : g)); }

  // ---- score against the reference (sidecar `score`, no video decode) ----
  /** Scores a ghost's script (flips included) against the reference, over its run's range (or its own extent). */
  async scoreGhost(id, { click = false } = {}) {
    const ref = this.reference, g = this.ghost(id);
    if (!ref || !g || g.id === ref.id || !g.script?.length || !ref.script?.length) return;
    const run = this.run(id), a = run ? run.range.start : g.script[0].at, b = run ? run.range.end : g.script[g.script.length - 1].at;
    const seq = ++this.scoreSeq;
    this.scores = { ...this.scores, [id]: { busy: true, seq } };
    const req = scoreRequest({ candidate: g.script, reference: ref.script, start_ms: a, end_ms: b, fps: this.app.doc.media?.fps,
      scenes: this.scenes.map((s) => ({ start_ms: s.start_ms, end_ms: s.end_ms })) });
    const r = await this.job('score', req, { task: false, tell: click });   // clicked: another tab's job says why it waits
    if (this.scores[id]?.seq !== seq) return;   // a newer score of this ghost superseded this one
    this.scores = { ...this.scores, [id]: r.canceled ? undefined : r.error ? { error: firstLine(r.error) } : { overall: r.result.overall, scenes: r.result.scenes || [] } };
  }
  /** Rescore soon (a burst of flips costs one sidecar call). */
  queueScore(id) {
    clearTimeout(this.timers[id]);
    this.timers[id] = setTimeout(() => this.scoreGhost(id), 300);
  }

  // ---- direction: flips and flipped stretches (direction-store.js) ----
  flipScene(i, r) { return directionStore.flipScene(this, i, r); }
  runShotText(r, i) { return directionStore.runShotText(this, r, i); }
  flipAtPlayhead() { return directionStore.flipAtPlayhead(this); }
  // ---- paw-57ve: polarity stretches (lib/polarity.js): [t0, t1) of a run scene flipped relative to the rest of it, at the
  //      signal (channelPatch ctx.flips: mirrored, the joins continuous). Stored on the shots per run (shot.polarity =
  //      {[runId]: [[t0, t1]]}, each stretch on the shot under its middle): undoable, in the .pawproj. flipPreview = a
  //      drag's live list (no history) ----
  flipPreview = $state.raw(null);   // {run, list} | null
  _flipSeen = new Map();
  flipsOf(r) { return directionStore.flipsOf(this, r); }
  setRunFlips(id, list, opts) { return directionStore.setRunFlips(this, id, list, opts); }
  /** A compose's patch of run r with the points that play: points0 at its source's level, stitched at the cuts. */
  _played(r, patch) {
    if (patch.points0 && r.derived) patch = { ...patch, points0: carryLevel(patch.points0, r.derived.levelRef) };   // paw-ef73.33: the source's level
    if (patch.points0) patch = { ...patch, points: patch.points0 };
    // a composed run (a scene on a channel of its own: lane set) is stitched at its cuts, after the flips (runs-channel.js stitchPoints)
    if (patch.points && (patch.lane !== undefined ? patch.lane : r.lane)) { const s = stitchPoints(patch.points, { ...r, ...patch }, this.links, this.channelFit, { T: this.app.doc.timeline, clean: cleanMicroOpts(this.app.settings) }); patch = { ...patch, points: s.points, stitches: s.stitches }; }
    else if (patch.points) patch = { ...patch, stitches: null };
    return patch;
  }
  /** look: a menu row looked at (or left): the run plays it, nothing of it is to be written (paw-g5hio). */
  applyRunPatch(r, patch, { live = false, look = false } = {}) {
    // paw-vtec: scene flips are part of the run's direction, applied to its signal when it is composed
    // (runs-channel.js channelPatch, lib/polarity.js directionOf): a change recomposes the run; points0 plays as it is
    patch = dirPatch(r, patch);   // what he turned over, as time too (lib/rescene.js)
    if (patch.flips) { const n = { ...r, ...patch }; patch = { ...patch, ...channelPatch(n, n.channel, this.channelFit, this.links, signalStore.ctx(this, n)) }; }
    patch = this._played(r, patch);
    const next = { ...r, ...patch };
    this.runs = this.runs.map((x) => (x.id === r.id ? next : x));
    if (!look) this.runsDirty = true;
    const keep = live ? null : this.#keepPatch(next);   // paw-o60v.2: a drag between rests leaves the ghost (the script lane) alone
    if (patch.points && !r.mod) { const L = this._line(next), src = keep?.source ?? this.ghost(r.id)?.source; this.patchGhost(r.id, { ...keep, script: L.script, ...(src && L.range ? { source: { ...src, range: L.range } } : keep ?? {}) }); }
    else if (keep) this.patchGhost(r.id, keep);
    if (patch.points) this.queueScore(r.id);
  }
  /** Ghost patch keeping what rebuilds the run after a reload (runs-channel.js keepOf), while it has a channel picked
   *  or a scene link; dropped (undefined) when neither is left. null = nothing to change. */
  #keepPatch(run) {
    const g = this.ghost(run.id), linked = this.links.filter((l) => l.run === run.id);
    if (g?.source?.kind !== 'tracker' || run.derived) return null;   // paw-ef73.33: a derived run keeps no channels on its ghost
    // paw-b9m: + the sources its shots (derive.source) pick over it (keepOf keeps those it can: a stored
    // channel, a rel: pair's centers; fused / shaft / a depth part need the whole SAM pass and fall back to the link channel)
    const own = runDerives(run, this.app.doc.timeline).map((d) => d?.source).filter((n) => n && n !== 'fused' && !isShaftSource(n));
    const names = [...new Set([run.channel, ...linked.map((l) => l.channel), ...own])].filter((n) => n !== 'primary');
    if (!names.length && !linked.length && !g.source.keep) return null;
    return { source: { ...g.source, keep: names.length || linked.length ? keepOf(run, names, this.channelFit) : undefined } };
  }
  /** Re-track a span: Track mode, range preset, ROI cleared, the tracker panel shown, playhead at t0. */
  retrack({ t0, t1 }) {
    const app = this.app;
    app.setMode('track');
    const r = app.doc.range;
    if (r?.t0 !== t0 || r?.t1 !== t1) app.doc.range = { t0, t1 };   // paw-suvv9: the same span keeps its object, so a range from a click stays one
    this.clearRoi();
    app.player.pause(); app.player.seek(t0);
    app.showPanel?.('tracking');
    app.toast('Paint the part with Groups (' + (app.commands.keysFor('tracking.groups')[0] || 'Tab') + '), then press ' + (app.commands.keysFor('track.run')[0] || 'Ctrl+T') + ' (Track part)', 'info');
    app.usage?.note('tracking:retrack', { t0: Math.round(t0), t1: Math.round(t1) });
  }
  /** Finished runs of this session, for other features (src/features/tracking/api.js). */
  runsInfo() {
    return this.runs.filter((r) => !r.restored && !r.derived).map((r) => ({   // (paw-ef73.33: derived runs have no frames) runs restored from a project's ghosts lack frames / samples / events
      id: r.id, n: r.n, name: r.name, tracker: r.tracker, range: { t0: r.range.start, t1: r.range.end }, roi: r.roi,
      scenes: r.scenes.map((s, i) => ({ t0: s.start_ms, t1: s.end_ms, sign: effSign(r, i) })),
      flipSpans: r.flipSpans || [], events: r.events, frames: r.frames, confidence: r.confidence, tag: r.tag || '',
      cameraMotion: r.cameraMotion ?? null, lowMotion: r.lowMotion ?? null, notes: r.notes || [], decisions: decisionsOf(r.notes),
      motion: motionStats(r.points, statWindows(this.scenes, r.range.start, r.range.end)),
    }));
  }
  // ---- the signal row and the settings of a shot after tracking (signal-store.js) ----
  setChannel(id, channel, scene, opts) { return signalStore.setChannel(this, id, channel, scene, opts); }
  inheritShots(i, r, channel) { return signalStore.inheritShots(this, i, r, channel); }

  // ---- paw-9qm: the signal row under the run (TrackingLane): source, pair, what it is measured against; per shot (its
  // derive: source / against / cam, undoable). paw-o3o6t: no range overrides any more: part of a run is set by splitting it (K).
  // API for other features (the video overlay, paw-ufv): setPair(a, b) and signalState(t); pairPick /
  // pickPairPart(key) for picking the pair by clicking two trackers on the video.
  pairPick = $state.raw(null);        // null | {first: '' | group key}: the next two tracker clicks pick a pair
  /** The run the row is about: the selected one, else the one linked to the current scene. */
  get signalRun() { return (this.piece && this.run(this.piece.run)) || this.selected || this.shotRun(this.currentScene) || null; }   // paw-o3o6t: the row's piece first   // paw-m477k: the run that plays the shot, not its link
  shotSource(r, i, flow) { return signalStore.shotSource(this, r, i, flow); }
  againstFixed(r, i) { return signalStore.againstFixed(this, r, i); }
  setSource(channel, id, via, i) { return signalStore.setSource(this, channel, id, via, i); }
  previewPick(patch, id) { return signalStore.previewPick(this, patch, id); }
  pickedScript(source, id, i) { return signalStore.pickedScript(this, source, id, i); }
  drawnScript(source, id, i) { return signalStore.drawnScript(this, source, id, i); }
  preparePick(patch, id) { return signalStore.preparePick(this, patch, id); }
  setAgainst(against, id, i) { return signalStore.setAgainst(this, against, id, i); }
  setSignalCam(patch) { return signalStore.setSignalCam(this, patch); }
  camState(i, run) { return signalStore.camState(this, i, run); }
  setPair(a, b, via) { return signalStore.setPair(this, a, b, via); }
  pickPairPart(key) { return signalStore.pickPairPart(this, key); }
  signalState(t) { return signalStore.signalState(this, t); }
  // ---- re-derive after tracking (paw-a3n): a shot's camera handling and stroke axis, recomputed from the stored points ----
  // Stored on the shot (app.doc.shots[i].derive, lib/rederive.js deriveClean shape): undoable, saved in the .pawproj.
  // While a control is dragged, derivePreview {t0, t1, derive} stands in (no history); the release writes once.
  derivePreview = $state.raw(null);
  _pieces = new Map();   // follow-cuts.js: a run's signal per scene span, as measured
  _turned = new WeakMap();   // doc.shots (the history gives the same array back) -> which of those pieces play the other way up there
  _asked = new Set();   // the runs whose changed scenes are being measured
  _saidOld = new Set();
  _deriveKeys = new Map();
  _unpicked = new Map();   // paw-g5hio: run id -> its _deriveKeys entry before the menu row he is looking at (signal-store.js rederive)
  _ahead = null;           // the preview on its way (signal-store.js ahead)
  _fused = null;           // paw-0apju: the run a fusion control was last set on, till that is composed
  _owed = null;            // ... and while its points are on their way
  fits = fitPool;
  composedWith(i, id, all) { return signalStore.composedWith(this, i, id, all); }
  shotDerive(i, run) { return signalStore.shotDerive(this, i, run); }
  /** The derive at time t (the shot there) for run id. */
  deriveAt(t, run) { return this.shotDerive(sceneAt(this.scenes, t), run); }
  // ---- the shaft: how much is inside, his marks (shaft-store.js) ----
  shaftRun(t) { return shaftStore.shaftRun(this, t); }
  /** The shaft at t for the overlay (lib/shaft.js shaftOverlay, with the shot's marks) | null. */
  shaftAt(t) { const r = this.shaftRun(t); return r ? shaftOverlay(r, t, this.deriveAt(t)?.shaft, { aspect: this.aspect, motion: motionOf(r), part: shaftStore.partAt(this, r, t), ...signalStore.maskOf(this, r) }) : null; }
  /** paw-4c48.19: the depth part shot i of run r plays as its source ('part:<name>' -> name) | null. */
  shotPart(r, i) { return r && i >= 0 ? partOf(this.shotSource(r, i)) : null; }
  railFor(t) { return shaftStore.railFor(this, t); }
  shaftReadings(r, k, i) { return shaftStore.shaftReadings(this, r, k, i); }
  shaftOffer(r, i, part) { return shaftStore.shaftOffer(this, r, i, part); }
  shaftHint(r, i) { return shaftStore.shaftHint(this, r, i); }
  /** The inserted fraction at t (lib/shaft.js insertedAt): the Machine panel's hook (api.js insertedAt). */
  insertedAt(t) { const r = this.shaftRun(t); return r ? insertedAt(r, t, this.deriveAt(t)?.shaft, null, { aspect: this.aspect, motion: motionOf(r), ...signalStore.maskOf(this, r) }) : null; }   // (the penis's: the Machine panel's hook)
  /** insertedAt on many times (ascending), each run scene's shaft looked up once (api.js insertedSeries). */
  insertedSeries(times) { const memo = new Map(); return Array.from(times, (t) => { const r = this.shaftRun(t); return r ? insertedAt(r, t, this.deriveAt(t)?.shaft, memo, { aspect: this.aspect, motion: motionOf(r), ...signalStore.maskOf(this, r) }) : null; }); }
  /** Run r's shaft direction in shot i (lib/shaft.js shaftDirection) | null. */
  shaftDirection(r, i) { const s = this.scenes[i]; return r && s ? shaftDirection(r, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2), { aspect: this.aspect }) : null; }
  markShaft(kind, t) { return shaftStore.markShaft(this, kind, t); }
  withSway(r) { return shaftStore.withSway(this, r); }
  fixShaft(t, patch, opts) { return shaftStore.fixShaft(this, t, patch, opts); }
  shaftStateOf(r, k) { return shaftStore.shaftStateOf(this, r, k); }
  shaftMarks(i, run) { return shaftStore.shaftMarks(this, i, run); }
  setShaftKnot(i, at, run) { return shaftStore.setShaftKnot(this, i, at, run); }
  setShaftMark(kind, t, from, run) { return shaftStore.setShaftMark(this, kind, t, from, run); }
  deriveRun(i) { return signalStore.deriveRun(this, i); }
  deriveBlockFor(i, needPts) { return signalStore.deriveBlockFor(this, i, needPts); }
  setDerive(i, patch, opts) { return signalStore.setDerive(this, i, patch, opts); }
  useShotSetting(i, key, opts) { return signalStore.useShotSetting(this, i, key, opts); }
  sceneSignal(r, i) { return signalStore.sceneSignal(this, r, i); }
  get camCompare() { return signalStore.camCompare(this); }
  fuseInfo(i, r) { return signalStore.fuseInfo(this, i, r); }
  toggleFusePart(i, id, kind) { return signalStore.toggleFusePart(this, i, id, kind); }
  /** paw-iasp: the fusion controls (lib/fusion.js derive.fuse: pad, prior, w, pin, exclude) of shot i for run id. */
  fuseControls(i, run = this.deriveRun(i)?.id) { return this.shotDerive(i, run)?.fuse || {}; }
  setFuse(i, patch, opts) { return signalStore.setFuse(this, i, patch, opts); }
  /** paw-o60v.2: a fusion control (the pad, the panel's sliders) dragged and moved within the last REST_MS: {run} (that run;
   *  null id = any) composes for the trace only (runs-channel.js ctx.live: no HOW, no Detail) and the linked fills wait.
   *  The pointer resting REST_MS, the release or a cancel compose everything exactly, as a direct set would. */
  fuseLive = $state.raw(null);

  // ---- paw-qynw: reference stretches (lib/references.js): Tracker row right-click › Use as a reference… opens a review
  // strip over the stretch (ReferenceStrip.svelte); drag strikes out bad regions, Enter saves the record to
  // <data folder>/references/ (nothing beside the video), Esc cancels. score.mjs reads them as an unbiased score set. ----
  refEdit = $state.raw(null);   // {runId, t0, t1, struck} while the strip is open
  refList = $state.raw([]);     // this video's saved records [{path, rec}]
  // ---- edits of a shot (shot-edits.js) ----
  refDir() { return shotEdits.refDir(this); }
  referenceStretch(t) { return shotEdits.referenceStretch(this, t); }
  startReference(t) { return shotEdits.startReference(this, t); }
  strikeRef(a, b) { const e = this.refEdit; if (e) this.refEdit = { ...e, struck: strike(e.struck, a, b, e.t0, e.t1) }; }
  unstrikeRef(t) { const e = this.refEdit; if (e) this.refEdit = { ...e, struck: unstrike(e.struck, t) }; }
  cancelReference() { this.refEdit = null; }
  saveReference() { return shotEdits.saveReference(this); }
  removeReference(path) { return shotEdits.removeReference(this, path); }
  setSmart(i, on) { return shotEdits.setSmart(this, i, on); }
  // ---- paw-f498: Where (the level, DC, attack) and Size (ott / comp / agc) of shot i's strokes: its derive.strokes, undo steps ----
  knotSel = $state.raw(null);      // {i: shot, j: knot index, id: run}: the knot the Tracker row last clicked (Delete removes it)
  laneFocused = $state(false);     // the Tracker row's canvas has DOM focus (the knot keys only fire then)
  whereOf(i, id) { return shotEdits.whereOf(this, i, id); }
  levelPatch(i, m, id) { return shotEdits.levelPatch(this, i, m, id); }
  whereBlock(i, id, m) { return shotEdits.whereBlock(this, i, id, m); }
  setStrokes(i, patch, opts) { return shotEdits.setStrokes(this, i, patch, opts); }
  deleteKnot(sel) { return shotEdits.deleteKnot(this, sel); }
  smartABRun(i) { return shotEdits.smartABRun(this, i); }
  _smartHand = $state(new Set());   // run id @ shot start, switched on by hand (not saved)
  heldAt(i) { return shotEdits.heldAt(this, i); }
  /** The twos / threes retime on shot i on / off (the default writes nothing): one undo step. */
  setHeld(i, on) { this.setDerive(i, { held: on === HELD.DEFAULT ? undefined : on }, { scope: this.deriveScope, label: `Twos / threes retime ${on ? 'on' : 'off'}` }); }
  /** Points of the selected / shot run: why each exists at `at` ('turn' | 'detail' | 'end' | 'clamped'), '' unknown. */
  whyAt(r, at) { const w = r?.whys; if (!w) return ''; const k = w.at.indexOf(at); return k >= 0 ? w.why[k] : ''; }
  pointWhyText(at) { return shotEdits.pointWhyText(this, at); }
  /** Drop a drag's preview (Esc / a canceled drag). */
  cancelDerive() { if (this.derivePreview) this.derivePreview = null; if (this.detailPreview) this.detailPreview = null; if (this.detailDraft) this.detailDraft = null; signalStore.liveEnd(this); }
  dropPreviews() { return shotEdits.dropPreviews(this); }

  // ---- stroke Detail (paw-izk, lib/detail.js): a default, shot and area overrides, stored in app.doc.detail (Task 2.4) ----
  detailPreview = $state.raw(null);   // the shots as an anchor drag would leave them (no history); the release writes once
  detailDraft = $state.raw(null);     // the document's Detail as a Detail drag would leave it (runDerives reads it: derivesT)
  detailLevel = $state('scene');      // what the Strokes section edits: 'scene' (default) | 'shot' | 'area'
  detailArea(i) { return shotEdits.detailArea(this, i); }
  detailShown(i, level) { return shotEdits.detailShown(this, i, level); }
  setDetailAt(i, level, setting, opts) { return shotEdits.setDetailAt(this, i, level, setting, opts); }
  detailOverrides(i) { return shotEdits.detailOverrides(this, i); }
  /** Every override in the document (for the Tracker row's marker strip). */
  get allDetailOverrides() { return detailClean(this.app.doc.detail)?.spans || []; }

  // ---- paw-wg2d: anchors (lib/anchors.js): a frame of a shot marked fully in / fully out / middle; fusion solves the shot
  // backwards to them. Stored on the shot (undoable, kept through a re-track). A drag's steps go through detailPreview (the
  // scenes as the drag leaves them) with the fusion drag's trace-only compose; the release is one undo step ----
  /** The anchors as drawn (a drag's preview while one moves): [{shot, ms, pos}]. */
  get anchors() { return anchorsOf({ shots: this.detailPreview || this.scenes }); }
  anchorAt(pos, t, o) { return shotEdits.anchorAt(this, pos, t, o); }
  depthAt(kind, t) { return shotEdits.depthAt(this, kind, t); }
  setAnchorDepth(a, on) { return shotEdits.setAnchorDepth(this, a, on); }
  moveAnchor(a, toMs, opts) { return shotEdits.moveAnchor(this, a, toMs, opts); }
  clearAnchors(i) { return shotEdits.clearAnchors(this, i); }

  // Simplify to this detail: existing points re-fitted to the stroke-shape model (lib/detail.js simplifyScript),
  // previewed as a ghost, one undo step on accept
  simplify = $state.raw(null);   // {t0, t1, what, axis, n0, n1} while the preview shows
  simplifyPreview(scope) { return shotEdits.simplifyPreview(this, scope); }
  simplifyAccept() { return shotEdits.simplifyAccept(this); }
  simplifyCancel() { this.simplify = null; }
  /** The stroke axis shot i uses now: its derive's, else its run's as tracked ({mode, x0..y1}), else null. */
  shotAxis(i) { const d = this.shotDerive(i), r = this.deriveRun(i); return d?.axis || (r ? trackedAxis(r) : null); }
  // ---- the video overlay's run frame (overlay-pick.js): only data of the frame on show ----
  /** {run, fr, i, tMin, tMax} the overlay draws at t, or null. Selected shots (tl.shots) limit it unless settings
   *  tracking.blobs.follow is 'playhead'. */
  overlayFrame(t) {
    const tl = tlFor(this.app);
    return overlayPick({ runs: this.runs, selected: this.selected, linked: this.runAtTime(t), visible: (r) => this.ghost(r.id)?.visible !== false, cut: (r) => this.cutOf(r.id),
      t, frameMs: this.app.player.frameMs, follow: this.app.settings.get('tracking.blobs.follow', 'selection'), span: selectionSpan(this.scenes, tl.shots.length ? tl.shots : tl.scene >= 0 ? [tl.scene] : []) });
  }

  /** Each shot in [a, b) without groups of its own whose action run has groups drawn on another shot (read.js runOf: one base
   *  span; a split base starts another run) gets them re-found on its first frame (suggest_groups with prior, PROTOCOL v4.13): same
   *  names (so the channels continue), stored unconfirmed (the Groups tool shows them dotted: Accept or repaint). Needs the tagger
   *  (GPU); a failure only means the shot is tracked without them. -> number of shots re-found; null: canceled (Esc: no Track). */
  async refindGroups(a, b, { owner = '' } = {}) {
    if (taggerMissing()) return 0;
    let n = 0;
    for (let i = 0; i < this.app.doc.shots.length; i++) {
      const T = this.app.doc.timeline, s = T.shots[i];   // read again each time: a shot re-found before is a clue too
      if (s.end_ms <= a || s.start_ms >= b) continue;
      const prior = priorFor(T, i);
      if (!prior.length || shotSkip(T, i, a, b)) continue;
      const r = await this.job('groups', suggestGroupsRequest({ video: this.videoPath, start_ms: s.start_ms, end_ms: s.end_ms, params: { seed_frame: this.params?.seed_frame || 'first' }, prior }),
        { owner, title: 'Finding the groups again after a cut', scene: i, range: { t0: s.start_ms, t1: s.end_ms } });
      if (r.canceled || r.error) { if (r.error) console.info('[tracking] re-find groups:', r.error); this.app.usage?.note('tracking:groupsRefind', { auto: true, error: !!r.error }); if (r.canceled) return null; continue; }
      const res = r.result || {}, t = Number.isFinite(res.t_ms) ? res.t_ms : s.start_ms, size = maskSize(this.aspect);
      const found = suggestedGroups(res, t, [], (poly) => encodeMask(rasterPoly(poly, size)), prior).filter((g) => g.unconfirmed);   // a copy of his group stays his (groups.js isHis)
      this.app.usage?.note('tracking:groupsRefind', { auto: true, prior: prior.length, refound: found.length, missing: res.missing?.length || 0 });
      // the shot by its span (the shots may have changed during the job), still with no groups of its own
      const k = this.app.doc.shots.findIndex((x) => x.start_ms === s.start_ms && x.end_ms === s.end_ms);
      if (!found.length || k < 0 || !priorFor(this.app.doc.timeline, k).length) continue;
      this.app.transact('Groups: re-found after a cut', () => { this.app.doc.shots = setTakeGroups(this.app.doc.shots, k, found); }, { apart: true });
      n++;
      this.app.toast(`Shot at ${(s.start_ms / 1000).toFixed(1)} s: ${found.length} of ${prior.length} groups found again after the cut (unconfirmed)${res.missing?.length ? `, not found: ${res.missing.join(', ')}` : ''}`, 'quiet');
    }
    return n;
  }
  /** The scene a pick on run r goes to: the current scene if r overlaps it, else the scene r overlaps most; -1 none. */
  // paw-o3o6t: for the run piece the control row acts on (tracking piece), the shot of that piece: a split or trimmed run keeps its
  // whole range, so every setter that goes through here edits the piece's shot, not one of the run's others
  sceneOf(r) { const p = this.piece, sp = p && p.run === r.id ? p : { t0: r.range.start, t1: r.range.end }; return sceneForRun(this.scenes, sp, this.currentScene); }
  // paw-igadz: what the run piece's controls (the row under the run strip, the Inspector's run piece) act on. A selected piece is
  // edited in its own shot wherever the playhead is; nothing selected: the current scene and the playhead, as before.
  /** The shot the controls edit (Adjust, Detail): the selected piece's, else the current scene. */
  get editScene() { const p = this.rangeSel ? this.piece : null, r = p && this.run(p.run); return r ? this.sceneOf(r) : this.currentScene; }
  /** The time the band's facts read (the orgasm, the shaft note): the playhead, or the selected piece's middle while the playhead
   *  is outside the shot it edits. */
  get editTime() {
    const t = playheadFrameStart(this.app.player), p = this.rangeSel ? this.piece : null, s = this.scenes[this.editScene];
    if (!s || (t >= s.start_ms && t < s.end_ms)) return t;
    return p ? (Math.max(p.t0, s.start_ms) + Math.min(p.t1, s.end_ms)) / 2 : this.ctlTime;
  }
  /** What the direction button flips: {r, i (r's scene), t}: the selected piece's run in its shot, else the run that plays at the
   *  playhead (flipAtPlayhead, F); null when none. */
  get flipTarget() {
    const p = this.rangeSel ? this.piece : null, t = p ? this.editTime : this.ctlTime, at = p || rangeAt(this.runRanges, t), r = at && this.run(at.run), i = r ? sceneAt(r.scenes, t) : -1;
    return i >= 0 ? { r, i, t } : null;
  }
  channelFor(r, i) { return signalStore.channelFor(this, r, i); }
  /** The re-normalize markers (document time): add one at t, move one, remove one; one undo step each. */
  get renormMarks() { return this.app.doc.renorm || []; }
  addRenorm(t) { if (Number.isFinite(t) && !this.renormMarks.includes(t)) this.app.transact('Re-normalize here', () => { this.app.doc.renorm = addMark(this.renormMarks, t); }); }
  moveRenorm(from, to) { if (Number.isFinite(to) && from !== to && this.renormMarks.includes(from)) this.app.transact('Move a re-normalize marker', () => { this.app.doc.renorm = moveMark(this.renormMarks, from, to); }); }
  removeRenorm(t) { if (this.renormMarks.includes(t)) this.app.transact('Remove a re-normalize marker', () => { this.app.doc.renorm = removeMark(this.renormMarks, t); }); }
  /** paw-ef73.5: what averaging a loop's passes needs (lib/loop-average.js averagedRun / loopStates). */
  get loopAvg() { return { loops: this.app.doc.loops || [], ix: repeatsOf(this.app), fm: gridOf(this.app.player) || 1000 / 30 }; }
  sceneLink(i) { return signalStore.sceneLink(this, i); }
  linkScene(i, runId, channel) { return signalStore.linkScene(this, i, runId, channel); }
  // ---- the runs: their file, the shelf, split, undo (runs-store.js) ----
  restoreRuns() { return runsStore.restoreRuns(this); }
  loadRunsFile(autosaveDir) { return runsStore.loadRunsFile(this, autosaveDir); }
  // paw-3xif: while a project's runs file is read, its source runs are missing (or only rebuilt from their ghosts): a fill pass
  // then dropped the saved fills (no source) and announced them again once the runs landed
  _runsPending = false;
  autosaveRuns(dir) { return runsStore.autosaveRuns(this, dir); }
  // paw-o60v.3: runs writes one at a time (an older snapshot never lands after a newer one), each encoded in slices and
  // skipped when the file there is the one this session last wrote and the runs encode to it again
  _runsWrites = Promise.resolve();
  _written = new Map();   // pathKey -> {key, mtime}
  // ---- paw-p07s: the runs a re-track of their kind replaced (this session) ----
  _replaced = new Map();  // id -> the run that replaced it
  _shelf = new Map();     // id -> {run, file, ghosts, links, at, removed}: replaced and playing nowhere (or removed: his Remove), so out of every list until a range names it again
  syncShelf() { return runsStore.syncShelf(this); }
  /** paw-xwnl: a modifier's re-track replaced its run id with run `by` (once its src names `by`): shelved, so an undo of
   *  that src step brings it back. */
  retire(id, by) { this._replaced.set(id, by); this.syncShelf(); }
  /** The run colors run id may take (PALETTE: its own and those no other run, reference or the script uses). */
  freeColors(id) { const used = new Set(runsStore.takenColors(this, id).map((x) => colorKey(x.color))); return PALETTE.filter((c) => !used.has(colorKey(c))); }
  recolor(id, c) { return runsStore.recolor(this, id, c); }
  splitPoint(id, t) { return runsStore.splitPoint(this, id, t); }
  /** Why Split at the playhead cannot run ('' = it can). */
  splitBlock(t = playheadFrameStart(this.app.player)) { const r = this.runAtTime(t); return r ? this.splitPoint(r.id, t).why || '' : 'No run plays at the playhead'; }
  splitRun(id, t, opts) { return runsStore.splitRun(this, id, t, opts); }
  laneRunItems(axis) { return runsStore.laneRunItems(this, axis); }
  removeRun(id) { return runsStore.removeRun(this, id); }
  axesStep(ids) { return runsStore.axesStep(this, ids); }
  // ---- run edits are undo steps (the owner, Dec 19: "run changes aren't undone, and deleting a run is permanent"). The runs live
  //      outside the document, so doc.runEdits (undoable; saved in undo.json only, savedEdits) lists the edits in effect and _edits holds what each changed:
  //      a Remove ({gone}: the run shelved while its step is in effect, syncShelf), the secondary axes made by hand ({axes: run ids}), else the RUN_FIELDS of each run it changed and
  //      the links it put / took, put back or again by syncEdits on any walk through the history. ----
  _edits = new Map();     // key -> {path, gone: id} | {path, axes: ids} | {path, runs: [{id, f: {field: [before, after]}}], added: [links], removed: [links]}
  _editsOn = new Set();   // the field / link edits the runs show now
  _editSeq = 0;
  _inStep = false;
  unremove(ids) { return runsStore.unremove(this, ids); }
  savedEdits() { return runsStore.savedEdits(this); }
  /** Is run `id` out of what a reopen brings: replaced or removed, waiting in memory only (the shelf)? */
  runGone(id) { return !this._runsPending && !this.run(id) && !this.ghost(id); }
  takeEdits(edits) { return runsStore.takeEdits(this, edits); }
  _gone = new Map();      // paw-abi2: id -> a run discarded since the .pawruns was last written without it (saveRunsFile keep)
  _dropped = new Set();   // ids discarded while the .pawruns is read: kept out of what the read brings
  _cow = new Map();   // pathKey -> what is known of a copy-on-write runs file there (runs-cow.js state + ids: the runs' ids)
  runRefs() { return runsStore.runRefs(this); }
  // paw-wzxu: a deleted modifier's own runs are not written (orphans: kept in memory until then, so an undo of the delete
  // brings them back with it and the next save writes them again). A run with a ghost: its visible / color, the same
  // record while they and the run stay the same (the encoder keeps each record's encoding)
  _merged = new WeakMap();
  /** The runs a save writes to the .pawruns (app/pack.js packs them, app/clean.svelte.js strips their frames). */
  runsToSave() { return runsStore.runsToWrite(this); }
  saveRunsFile(projectPath, opts) { return runsStore.saveRunsFile(this, projectPath, opts); }
  /** The scene the panel and the quick bar work on: the timeline's selected scene, else the one at the playhead; -1 none. */
  get currentScene() { const tl = tlFor(this.app); return this.scenes[tl.scene] ? tl.scene : sceneAt(this.scenes, playheadFrameStart(this.app.player)); }
  get channelFit() { return this.app.settings.get('tracking.channelFit', {}) || {}; }

  // ---- ghosts / runs ----
  select(id) { this.selectedId = id; }
  /** A scene was selected (scenes lane click, quick bar): the run that plays it (shotRun: its ranges), else the newest run
   *  covering it, becomes the selected run, so the panel, the lane picker and Shift+A act on it. -> the run id | null (selection unchanged). */
  selectSceneRun(i) { const id = this.shotRun(i)?.id || runForScene(this.scenes[i], [], this.ghosts); if (id) this.select(id); return id; }
  /** paw-m477k: THE run that plays shot s ({start_ms, end_ms}): the one whose ranges cover most of it (a project before ranges:
   *  its link's, which is what runRanges reads there); null = none plays. Every "the run in this shot" reads this. */
  shotRunOf(s) {
    const R = s ? rangesIn(this.runRanges, s.start_ms, s.end_ms) : [], by = new Map();
    for (const x of R) by.set(x.run, (by.get(x.run) || 0) + x.b - x.a);
    let best = null, n = 0;
    for (const [id, d] of by) if (d > n) { best = id; n = d; }
    return best ? this.run(best) : null;
  }
  /** The run that plays shot i (shotRunOf). */
  shotRun(i) { return this.shotRunOf(this.scenes[i]); }
  /** The run that plays at t (its range there), else null. */
  runAtTime(t) { const r = rangeAt(this.runRanges, t); return r ? this.run(r.run) : null; }
  toggleVisible(id) { this.app.doc.ghosts = refToggle(this.app.doc.ghosts, id, 'visible'); }   // paw-2wtr: that ghost alone (patchGhost would drop the previews)
  /** Removes a ghost (and its run record), not an undo step: the shelf's (syncShelf) and the api's. The owner's Remove is removeRun
   *  (one undo step). Pinned ghosts (the reference) are never removed. */
  remove(id, shelf = false) {
    const g = this.ghost(id);
    if (g?.pinned) return;
    this.app.usage?.note('tracking:discard', { run: id, tracker: this.run(id)?.tracker || g?.source?.kind || '' });
    this.runSeq = Math.max(this.runSeq, this.nextRunNumber() - 1);   // paw-1fd3: its number stays taken (an old project's too)
    // paw-1fd3: its run ranges go with it, from every state the undo history holds too (not an undo step, like the discard)
    const rr = this.app.doc.runRanges, mine = (v) => (Array.isArray(v) && v.some((r) => r.run === id) ? v.filter((r) => r.run !== id) : v);
    // (also when it plays nowhere now: an earlier state's range of it would be a box for a run that is gone). Shelved (shelf): it
    // plays nowhere now and an undo may want it back where it played, so the history keeps its ranges
    if (rr?.some((r) => r.run === id)) { this.app.doc.runRanges = mine(rr); this.app.history?.markDirty?.(); }
    if (!shelf) this.app.history?.rebase?.('runRanges', mine);
    this.app.doc.ghosts = this.ghosts.filter((x) => x.id !== id && !(isAxesGhost(x) && x.source.runId === id));   // its secondary axes go with it
    const was = this.runs.find((r) => r.id === id);
    if (was && !was.ref) this._gone.set(id, was);   // paw-abi2: in the .pawruns until a written .pawproj no longer names it
    if (this._runsPending) this._dropped.add(id);   // the runs file still being read: its record of it stays out when it lands
    this.runs = this.runs.filter((r) => r.id !== id);
    this.fileRuns = this.fileRuns.filter((r) => r.id !== id);   // gone from the .pawruns at the next save
    // paw-orm2: its shot links and its compose memo go with it. The next run took the freed number then (no more, paw-1fd3): with
    // them left, a discard + Track again got a run1 that met run1's old links (Track's defaults skipped every linked shot,
    // so it was never composed: the sidecar's pick played while the source chip said Fused) and rederive's memo of the
    // old run1 (equal keys: no recompose either). The shots' own settings for it (derives[id]) stay, as before.
    if (this.links.some((l) => l.run === id)) { this.links = this.links.filter((l) => l.run !== id); this.knotSel = null; this.app.history?.markDirty?.(); }
    this._deriveKeys.delete(id); this._unpicked.delete(id); this._flipSeen.delete(id);
    this.runsDirty = true;
    if (this.selectedId === id) this.selectedId = '';
    const { [id]: _, ...rest } = this.scores; this.scores = rest;
  }

  /** Why a ghost cannot be exported ('' = it can). */
  exportBlock(g) {
    if (!g) return 'Nothing selected.';
    if (!this.videoPath) return 'No video: the export goes next to it.';
    if (g.source?.kind === 'reference') return 'The reference script is read-only.';
    if (!g.script?.length) return 'This run has no points.';
    return '';
  }
  /** Writes the ghost's points next to the video (policy: export.js -- never replaces a file without a .bak). */
  async exportGhost(id = this.selectedId, overwrite = false) {
    const app = this.app, g = this.ghost(id), block = this.exportBlock(g), video = this.videoPath;
    if (block) { app.toast(block, 'warn'); return null; }
    try {
      // paw-myi2: the run's own points, per shot (no modifiers, no joins: the export is the run as tracked)
      const s = g.script, log = g.source?.kind === 'tracker' ? sectionsOf({ live: { spans: [{ t0: s[0].at, t1: s[s.length - 1].at + 1, kind: 'run', id: g.id }] }, ghosts: this.ghosts, scenes: this.scenes, signalOf: app.runSource }) : null;
      // paw-tghb8: a library project writes nothing beside the video: the save dialog says where
      let to = null;
      if (app.project?.isLibrary) {
        to = await app.backend.saveDialog({ title: 'Export the run', defaultPath: joinPath(app.doc.project?.extra?.exportDir || dirName(video), basename(stem(video)) + '.funscript'), filters: [{ name: 'Funscript', extensions: ['funscript'] }] });
        if (!to) return null;
      }
      // paw-hci9m: the guarded backend (project.svelte.js be): a file held as a reference is never the target (export.js)
      // a published file is replaced only after a question; exportOverwrite and the save dialog have asked already
      const ask = to || (overwrite && this.replaces) ? null : (name, v) => askReplacePublished(app, [name], v, 'The run alone takes its place, without modifiers. The old file is kept as a .bak.');
      const out = await exportFunscript(app.project?.be ?? app.backend, video, g.script, overwrite, app.doc.project?.path ? basename(app.doc.project.path) : null, log, to, ask);
      if (!out) return null;
      const { path, note } = out;
      if (path === stem(video) + '.funscript') this.origExists = true;
      this.notice = `Exported ${g.name} to ${basename(path)}${note}`; this.error = '';
      app.toast(this.notice, 'ok');
      return path;
    } catch (e) { this.error = 'Export failed: ' + (e?.message || e); app.toast(this.error, 'error'); return null; }
  }
  /** The .funscript beside the video can be replaced by a run: it is there, and not a reference of this project (those are never written). */
  get replaces() { return this.origExists && !!this.videoPath && !heldPaths(this.app.doc.ghosts).has(pathKey(stem(this.videoPath) + '.funscript')); }
  async exportOverwrite(id = this.selectedId) {
    if (this.origExists && !this.replaces) return this.exportGhost(id, true);   // a reference: another name is written, nothing is replaced, nothing to ask (paw-9muwo)
    const name = this.videoPath ? basename(stem(this.videoPath)) + '.funscript' : 'the original';
    const ok = await this.app.confirm({ title: 'Overwrite ' + name + '?', message: 'The current file is copied to a .bak first and its other keys are kept.', ok: 'Overwrite', danger: true });
    if (ok) return this.exportGhost(id, true);
    return null;
  }

  // ==== paw-ef73.33: linked shots fill each other (lib/link-fill.js) ==================================================
  // A shot that holds the same loop footage as a tracked shot (exact repeats; a crop link's loop pair) gets a derived run,
  // id fill-<shot start>, "looped from shot 42": its signals are the source's over one cycle laid over the shot's frames by
  // phase, composed like any run (its shot's Adjust settings, else the source shot's), its level and range carried. It is
  // recomputed here whenever its source changes and never written to the .pawruns while it follows (its ghost and its shot's
  // link keep it in the project). The only state the owner sets is the shot's `linkfill` flag (undoable): 'off' = dismissed
  // (not refilled until asked), 'on' = asked (fills past the guard), 'detached' = an independent copy, stored like a run.
  fillOffers = $state.raw([]);   // [{i, j, why}]: shots the guard held back (passes that differ...): the palette offers them
  _fillKeys = new Map(); _fillStamp = new WeakMap(); _fillN = 0; _fillSeen = new Set(); _fillWas = new Map();
  // ---- linked shots fill each other (fills-store.js) ----
  /** The shot whose derived run is r (or id), else -1. A detached copy keeps its id when the cut before its shot moves: the detached shot it lies in. */
  fillShot(r) {
    const id = typeof r === 'string' ? r : r?.id, i = id ? this.scenes.findIndex((s) => fillId(s) === id) : -1, x = i < 0 && id ? this.run(id) : null, m = x?.derived ? (x.range.start + x.range.end) / 2 : NaN;
    return x?.derived ? this.scenes.findIndex((s) => s.linkfill === 'detached' && s.start_ms <= m && s.end_ms > m) : i;
  }
  /** A derived run that follows its source (not detached). */
  isLiveFill(r) { return !!r?.derived && this.scenes[this.fillShot(r)]?.linkfill !== 'detached'; }
  syncFills() { return fillsStore.syncFills(this); }
  /** The Runs list ×: a derived run is dismissed (its shot stays empty until "Fill from shot N"). */
  dismissFill(id) { const i = this.fillShot(id), r = this.run(id); return i >= 0 && fillsStore.setFillFlag(this, i, 'off', `Dismiss the run looped from shot ${r ? shotLabel(this.scenes, r.derived.j) : ''}`.trim()); }
  detachFill(id) { return fillsStore.detachFill(this, id); }
  /** "Fill from shot N": shot i fills again (past the guard, or after a dismiss / detach), following its source. */
  refill(i) { const j = fillsStore.fillSourceOf(this, i); return fillsStore.setFillFlag(this, i, 'on', j >= 0 ? `Fill from shot ${shotLabel(this.scenes, j)}` : 'Fill from its linked shot'); }
  // ==== end paw-ef73.33 =================================================================================================

  /** paw-shgb: about how much of the heap its runs hold (MB): their per-frame points at ~120 bytes a point, what a window with
   *  the owner's 24 runs measured (1.73 GB for 14.7 M points, paw-o60v.4). The tabs park a hidden document past their budget.
   *  Frames read from the .pawruns keep their points in the file's bytes (lib/runs-file.js lazyFrames): not counted. */
  get heapMB() {
    let n = 0;
    for (const r of this.runs) { const ov = r.frames?.ov, k = ov?.length || 0; if (k) n += k * ((lazyFrames(r.frames) ? 0 : ov[k >> 1]?.pts?.length ?? ov[k >> 1]?.points?.length ?? 0) + 8); }
    return Math.round((n * 120) / 2 ** 20);
  }
  /** Its tab closed (paw-shgb) or a test is done: its job stops (only its own: the sidecar queue's owner), its effects, timers and
   *  window listeners end, so the closed document's runs can go. */
  _dead = false;   // paw-vt22: destroyed: a job still queued in the chain never starts
  destroy() {
    this._dead = true;
    live.delete(this);
    if (this.busy) this.cancel(true);
    this._stop?.(); for (const k in this.timers) clearTimeout(this.timers[k]); this._scrub?.then((x) => x?.dispose());
    for (const f of this.#offWin.splice(0)) f();
    dropHeld();
  }
}

const stores = new WeakMap();
/** The tracking store of an app (created on first use). */
export function trackingFor(app) {
  let s = stores.get(app);
  if (!s) { s = rooted(() => new Tracking(app), app); stores.set(app, s); onRunDrop(dropPiece); }   // paw-b7da: its own root (boot makes it; a test or a facade may ask first)
  return s;
}
/** Give an app-like object (the labeling workspace's still-image facade, paw-714j) a stand-in store instead of a real one. */
export const adoptTracking = (app, store) => { stores.set(app, store); return store; };
/** The store if it exists (cheap, never creates: for command `when` predicates). */
export const peekTracking = (app) => stores.get(app) || null;
// one selection at a time (timeline/state.svelte.js selectOnly): picking anything else on the timeline drops the strip's piece.
// Handed in when a store is made: the two modules import each other, so not at load
function dropPiece(app) { const s = app && peekTracking(app); if (s?.rangeSel) s.rangeSel = ''; if (s?.polSel) s.polSel = null; }

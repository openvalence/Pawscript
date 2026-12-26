// state.svelte.js -- the timeline's own UI state, shared by its lanes, panels and commands (one instance per app, `tl` the
// shown app's: the lanes are separate components the shell mounts). Document data lives in app.doc; this holds
// only what is not saved: selections, focus, hover, snap feedback, drag drafts, previews, lane options.
//
// Drafts: while a drag is in progress a lane writes the would-be list to tl.draft[key] ('loops' | 'shots' | 'marks' | 'fx')
// and commits ONE app.transact on release. Every surface draws listOf(app, key), so the overview, the lanes and the
// panels all follow the drag live.
import { repairIntervals } from './intervals.js';
import { cleanSel, NO_SEL } from './shots.js';
import { runOf } from './read.js';
import { sceneIndexAt, sceneAtPlayhead, edgesOnFrames } from './scenes.js';
import { gridOf } from '../../lib/lane.js';
import { finishEnv } from './commands-range.js';
import { splitAt } from './loop-marks.js';
import { shown } from '../../lib/shown.svelte.js';
import { followCutEdit } from '../../lib/script-of.js';

class TimelineState {
  // selection (ids)
  loop = $state(null);              // selected loop id
  // paw-llaa: where a set of pictures plays, highlighted (a click on a caret, a loop, a chain): {spans: [{t0, t1}], color,
  // text, shots?: [indices]} until Esc or a click elsewhere
  match = $state.raw(null);
  seek = $state.raw(null);          // paw-llaa: the last "same frame" step {t, text, at}: the ruler's readout
  scene = $state(-1);               // the active shot (index in app.doc.shots; the anchor of a Shift+click run), -1 = none
  shots = $state.raw([]);           // the selected shots, sorted indices (paw-k2u: shots are first-class; shots.js selShot / selExtend / ...)
  cut = $state(null);               // paw-ef73.18: the selected cut (a click on its grip): its time (the start of the shot after it), null = none
  hotCut = $state(null);            // the cut whose grip is under the pointer, in any row: its time, null = none (, and . move it)
  hint = $state.raw(null);          // paw-ef73.18: the Scenes tab's hint line {lane, text}: what a click and a drag do on the thing under the pointer
  dropping = $state(null);          // the effect being dragged in from the library (not laid yet: it has no row of its own)
  fx = $state(null);                // selected hand edit id (the Hand edits row, doc.fx)
  fxSel = $state([]);               // hand edits multi-selection (Shift+click / a box on their row)
  fade = $state(null);              // the selected fade: its start (ts; transitions.svelte.js finds it again after an edit)
  renorm = $state(null);            // the selected re-normalize marker: its time (doc.renorm; selection.js selectedRenorm)
  rangeKey = $state(null);          // the selected Autorange key's id (doc.finish.keys, autorange-env.js keyId; selection.js selectedRangeKey)
  mark = $state(null);              // the selected mark id (app.doc.marks; the Actions row): the active one of several
  markSel = $state.raw([]);         // the marks selected together (selection.js markIds, pickMarks); one picked (tl.mark = id) empties it
  openMark = $state.raw(null);      // the range the add menu left open {id}: a range picked inside it ends it
  actCard = $state.raw(null);       // the card on the Actions row (Task 4.6): {id} = the act picker on that base; {as, family, t} = New tag… adding there
  rangeAsk = $state(0);             // paw-z1b9: bumped to show the Range page in the Inspector (the policy, live / off, the gap fills)
  rangeGaps = $state.raw([]);   // the Autorange gap fills now (RangeOverlay), for the Range page's gaps list
  rangePolicy = $state.raw(null);   // the Autorange policy while its curve is dragged (null = the project's, doc.finish.policy)

  /** Which timeline lane last took a pointer press ('fx', 'loops', 'scenes', 'ruler', ...) or null
   *  when the press landed elsewhere. Commands that reuse a core key (Delete, 1-9, Ctrl+D) check it in `when`. */
  focus = $state(null);

  hover = $state.raw(null);         // {t, x, y, lane} while the pointer is over a timeline lane (x, y: client px)
  snap = $state.raw(null);          // {t, label} while a drag is snapped: every lane draws the guide line
  draft = $state.raw({});           // {loops?, shots?, marks?, fx?} during a drag
  region = $state.raw(null);        // {lane, t0, t1}: a drag on a row's empty space, then its add menu (interact.js regionDrag)

  timeMode = $state('time');        // ruler labels: 'time' | 'frames'
  loopMark = $state(null);          // pending loop in-point (ms) between the two presses of the mark command
  themeTick = $state(0);            // bumped on a theme / density switch: every CanvasLane repaints
}
// paw-shgb: one state per app (a tab each). `tl` is the shown app's (lib/shown.svelte.js): the lanes, panels and key commands
// read it; what runs for a document that may be hidden (its load, its write, a track landing) uses tlFor(app).
const per = new WeakMap(), loose = new TimelineState();   // loose: no app (pure helpers in tests)
export const tlFor = (app) => { if (!app) return loose; let s = per.get(app); if (!s) per.set(app, (s = new TimelineState())); return s; };
// paw-168y.6: one selection at a time (owner: selection is confusing). Selecting one kind (shots, a cut, a loop, modifiers, a run
// piece on the run strip) drops the others and the points. Done here, on the shown app's `tl`,
// so every lane, command and panel that sets one gets it; selection.js clearSelection / hasSelection read the result.
const KINDS = ['shots', 'cut', 'loop', 'fx', 'mark', 'fade', 'renorm', 'rangeKey', 'run'];
const DROP = Object.fromEntries(KINDS.map((k) => [k, KINDS.filter((x) => x !== k)]));
const KIND = { shots: 'shots', cut: 'cut', loop: 'loop', fx: 'fx', fxSel: 'fx', mark: 'mark', markSel: 'mark', fade: 'fade', renorm: 'renorm', rangeKey: 'rangeKey' };
const picked = (v) => v != null && !(Array.isArray(v) && !v.length);
/** paw-suvv9: the I-O ranges a click on a timeline item set (selection.js clickRange). A range he sets (I / O, a ruler drag, a
 *  dialog) is a new object, so it is never in here. Owner's call 4: a click-made range goes with the selection. */
export const byClick = new WeakSet();
// the run strip's piece lives in the tracking store, which imports this file: it hands its drop in (tracking.svelte.js)
var runDrop = null;   // var: the tracking store may hand it in while this module still loads (they import each other)
export function onRunDrop(f) { runDrop = f; }
/** A run piece is being selected (the run strip): the timeline's own kinds and the points drop. */
export const selectRun = () => selectOnly(tlFor(shown.app), 'run');
// H11: picking an item brings the Inspector forward when this tab docks it behind another tab or in a folded area
const INSP = 'timeline.inspector';
function inspectorFront(a) { const L = a?.layout; if (L?.dockOf?.({ id: INSP }) && !L.shows?.(INSP)) a.showPanel?.(INSP); }
function selectOnly(S, kind) {
  const d = DROP[kind], a = shown.app;
  inspectorFront(a);
  if (d.includes('run')) runDrop?.(a);
  // a cut, a loop, a fade, a marker, an Autorange key and a run piece set no range of their own: the one a click on a shot or an action made goes
  if (['cut', 'loop', 'fade', 'renorm', 'rangeKey', 'run'].includes(kind) && a?.doc && byClick.has(a.doc.range)) a.doc.range = null;
  if (d.includes('shots') && S.shots.length) { S.shots = []; S.scene = -1; }
  for (const k of ['cut', 'loop', 'fade', 'renorm', 'rangeKey']) if (d.includes(k) && S[k] != null) S[k] = null;
  if (d.includes('fx') && (S.fx != null || S.fxSel.length)) { S.fx = null; S.fxSel = []; }
  if (d.includes('mark') && S.mark != null) { S.mark = null; S.markSel = []; }
  if (a?.doc?.selection?.ats?.size) a.select([]);
}
export const tl = new Proxy({}, {
  get: (_, k) => tlFor(shown.app)[k],
  set: (_, k, v) => { const S = tlFor(shown.app); S[k] = v; if (k === 'mark') S.markSel = []; if (KIND[k] && picked(v)) selectOnly(S, KIND[k]); return true; },
});

/** The list to draw for an undoable doc key: the drag draft if one is active, else the document's. */
export const listOf = (app, key) => tlFor(app).draft[key] ?? app.doc[key] ?? [];
export const setDraft = (key, list) => { tl.draft = { ...tl.draft, [key]: list }; };
export const clearDraft = (key) => { if (key in tl.draft) { const d = { ...tl.draft }; delete d[key]; tl.draft = d; } };

/** The timeline (read.js Timeline) the surfaces draw: the document's, a drag's drafts (shots, marks, fx) in. */
export function timelineOf(app) {
  const d = app.doc, D = tlFor(app).draft, shots = D.shots ?? d.shots ?? [];
  return { shots, marks: D.marks ?? d.marks ?? [], detail: d.detail, fx: D.fx ?? d.fx ?? [],
    dur: d.media?.durationMs || shots.at(-1)?.end_ms || 0 };
}
/** Replace the shots (a list built from app.doc.shots by a shotlist.js edit). Call inside app.transact (or an app.begin group) so
 *  the gesture is one undo step. The marks never move with the cuts; an automatic loop over a cut (one added or moved inside it)
 *  becomes one per shot, in the same undo step (paw-llaa); a Join override, baked join, fade edit or baked-empty edge follows
 *  its cut (script-of.js followCutEdit, paw-v5mu; cap: how far a cut may move and stay the same cut, Detect's). */
export const setShots = (app, list, cap) => {
  followCutEdit(app.doc, app.doc.shots || [], list, cap);
  app.doc.shots = list;
  const loops = splitAt(app.doc.loops || [], app.doc.shots.slice(1).map((s) => s.start_ms), gridOf(app.player));
  if (loops !== app.doc.loops) app.doc.loops = loops;
};

const onFramesFor = new Map();   // media path -> the clock its edges were put on
/** paw-kxz4: once per video, when the player's clock becomes the file's frame table (its frames are not where the probed rate
 *  puts them: a start offset, a dropped frame, VFR), the stored cuts / modifier / loop edges onto the real frames' starts
 *  (scenes.js edgesOnFrames; points untouched). Housekeeping, not an edit (QA walk 2026-12-13: opening a project made an undo
 *  step and a toast): no undo step, no toast, the document not made unsaved; every stored undo state is put on the frames too
 *  (history.rebase), so no undo brings an edge back off them. -> edges moved. */
export function edgesToFrames(app) {
  const p = app.player, path = app.doc?.media?.path;
  // only on a frame-table clock: the grid the file's frames are on differs from n x 1000 / fps there (a regular file's grid never
  // changed, its edges stay as stored: an effect may sit off the frames on purpose, Shift)
  if (!path || !p?.url || p.clock?.kind !== 'table' || (p.media?.proxyOf || p.media?.path) !== path || onFramesFor.get(path) === p.clock) return 0;
  onFramesFor.set(path, p.clock);
  const grid = gridOf(p), r = edgesOnFrames(app.doc, grid);
  if (!r?.moved) return 0;
  const d = app.doc;
  if (r.loops) d.loops = r.loops;
  if (r.shots) setShots(app, r.shots);
  if (r.fx) d.fx = r.fx;
  if (r.marks) d.marks = r.marks;   // after the fx: the owned ones follow their mark
  for (const k of ['shots', 'loops', 'fx', 'marks']) app.history?.rebase?.(k, (v) => (Array.isArray(v) ? edgesOnFrames({ [k]: v }, grid)?.[k] ?? v : v));
  app.usage?.note?.('timeline:edgesOnFrames', { n: r.moved, maxMs: Math.round(r.maxMs * 10) / 10, clock: p.clock.kind });
  return r.moved;
}
/** The selection as {active, shots} (shots.js). */
export const selOf = () => ({ active: tl.scene, shots: tl.shots });
/** Replace the selection ({active, shots}: shots.js selShot / selExtend / selToggle / selBox ...). */
export const setSel = (sel = NO_SEL) => { tl.scene = sel.active; tl.shots = sel.shots; };
/** Every shot of shot i's action run (read.js runOf), i the active one: the pick of a whole run (Alt+click). */
export function selRun(T, i) {
  const r = runOf(T, i);
  return r ? { active: i, shots: Array.from({ length: r[1] - r[0] + 1 }, (_, k) => r[0] + k) } : NO_SEL;
}
/** The selected shots that exist in `list` (sorted). */
export const selectedShots = (list) => cleanSel(list, selOf()).shots;
/** [lo, hi] of the selection's first and last shot in `list`, or null. */
export const selected = (list) => { const s = selectedShots(list); return s.length ? [s[0], s[s.length - 1]] : null; };
/** Is shot i selected? */
export const sceneSelected = (i) => tl.shots.includes(i);
/** The shot a single-shot command acts on: the active shot, else the shot at the playhead (-1: none). */
export function targetShot(app, t = null) {
  const l = listOf(app, 'shots'), T = tlFor(app);
  return l[T.scene] && T.shots.includes(T.scene) ? T.scene : t == null ? sceneAtPlayhead(l, app.player) : sceneIndexAt(l, Math.round(t));
}
/** The shots a command acts on: the selection, else the shot at the playhead ([] with no shots). */
export function targetShots(app, t = null) {
  const l = listOf(app, 'shots'), s = selectedShots(l);
  if (s.length) return s;
  const p = t == null ? sceneAtPlayhead(l, app.player) : sceneIndexAt(l, Math.round(t));
  return p >= 0 ? [p] : [];
}
/** Cut times (shot starts after the first). */
export const cutsOf = (app) => (app.doc.shots || []).slice(1).map((s) => s.start_ms);

let seq = 0;
/** Fresh id with a prefix: 'seg', 'ch', 'bm', 'lp'. */
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

// ---- per-project persistence (app.registerBlock: a top-level `timeline` block in the .pawproj) ----
// loops (and bookmarks, kept but unused: paw-qbvj) are core doc fields (saved by the shell).
// Shots are the core doc.shots now, the Autorange policy is doc.finish.policy (older blocks' rangePolicy moves there on
// load: app/project-logic appDocFrom). This block keeps what is timeline-only: the ruler mode. Older blocks also
// carried scene boundaries: appDocFrom reads those too (app.load lays a whole shot before the blocks load).
export const blockSave = (app) => { const T = tlFor(app); return T.timeMode !== 'time' ? { v: 2, timeMode: T.timeMode } : null; };
export function blockLoad(app, v) {
  const tl = tlFor(app);   // the document's own: a tab opened in the background never resets the shown one's
  tl.timeMode = v?.timeMode === 'frames' ? 'frames' : 'time';
  tl.rangePolicy = null;
  tl.loop = tl.fx = null; tl.fxSel = []; tl.scene = -1; tl.shots = []; tl.renorm = tl.rangeKey = tl.mark = tl.openMark = tl.actCard = null; tl.markSel = []; tl.draft = {};
  const notes = repairLoaded(app);
  if (notes.length) app.toast?.(`Repaired on open: ${notes.join('; ')}`, 'warn', { timeout: 12000 });
  const conv = app.doc.project?.converted;   // app/project-logic.js modsFromV2: what an older project's effects and spans became
  if (conv) app.toast?.(`Converted on open. ${conv}`, 'warn', { timeout: 20000 });
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** Load-time repair of the interval lists every timeline surface assumes valid (sorted, t0 < t1, no overlaps):
 *  the project parser only rejects t1 < t0. Not an undo step (like the scene migration). -> notes for a toast. */
export function repairLoaded(app) {
  const notes = [];
  for (const [key, what] of [['loops', 'loop']]) {
    const cur = app.doc[key];
    if (!Array.isArray(cur)) continue;
    const r = repairIntervals(cur);
    if (r.list === cur) continue;
    app.doc[key] = r.list;
    if (r.dropped) notes.push(`removed ${plural(r.dropped, `empty or covered ${what}`)}`);
    if (r.trimmed) notes.push(`trimmed ${plural(r.trimmed, `overlapping ${what}`)}`);
  }
  return notes;
}
const bound = new WeakSet();
/** Register the block once per app (called by every lane on mount). */
export function bindApp(app) {
  if (!app || bound.has(app) || typeof app.registerBlock !== 'function') return;
  bound.add(app);
  app.registerBlock('timeline', { save: blockSave, load: blockLoad });
  app.finishEnv ??= () => finishEnv(app);   // what lib/finish.js finalOf needs from the app (profile, policy, speed limit)
}

/** Duration to lay things out against. */
export const durOf = (app) => Math.max(1, Math.round(app.durationMs || app.doc.media?.durationMs || 1));

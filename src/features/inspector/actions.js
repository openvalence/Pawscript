// Side-effecting helpers that act on the `app` object (still plain JS, node-testable with a mock app).
import { resolveScope, runOp, diffScripts, coerceParams, batchEdit, movePoint, placeSnippet } from './logic.js';
import { clipToEnd } from '../lanes/cmdlogic.js';
import { cssVar } from '../../ui/kit/color.js';
import { scriptOf, axesOf } from '../../lib/script-of.js';   // paw-x7w7: baked + live
import { pointRange } from '../../lib/point-range.js';   // paw-suvv9: never a click range
import { playheadFrameStart } from '../../lib/lane.js';

export const PREVIEW = 'inspector-preview';
// --intent is the kit's "pending / ghost" color, read per call so the theme in force is used (previews are
// recomputed on every edit). Node tests have no document: the dark theme's value stands in.
const ghostColor = () => (typeof document !== 'undefined' && cssVar('--intent')) || '#A78BFA';

/** Replace our preview ghosts in doc.ghosts (others untouched). Empty list removes them. */
export function setPreview(app, list) {
  const keep = (app.doc.ghosts || []).filter((g) => g.source !== PREVIEW);
  const color = list.length ? ghostColor() : '';
  const mine = list.map(({ axis, script }) => ({ id: `${PREVIEW}:${axis}`, name: 'Preview', color, script, visible: true, source: PREVIEW, axis }));
  if (!mine.length && keep.length === (app.doc.ghosts || []).length) return;
  app.doc.ghosts = [...keep, ...mine];
}

export const select = (app, axis, ats) => { app.doc.selection = { axis, ats: new Set(ats) }; };

/** paw-kxz4: Quantize to frames at the live frame length snaps to the player's real frames (a frame table's are not n x frameMs,
 *  and a rounded length drifts over a long video); a frame length or origin typed in stays that grid. Past the video's last frame
 *  (an audio tail) the clock goes on in whole frames, so points there keep their own frames. */
function onClock(app, op, params) {
  const c = app.player?.clock;
  if (op.id !== 'quantize' || !(c?.count < Infinity) || params.origin || Math.abs(params.frameMs - c.frameMs) > 0.001) return params;
  return { ...params, grid: c };
}

/** Run `op` over a scope WITHOUT touching the document. -> {sc, results:[{axis, before, script, ats}], error?} */
export function computeScope(app, op, params, scopeId) {
  params = onClock(app, op, params);
  const d = app.doc, range = pointRange(app);
  const sc = resolveScope({ activeAxis: d.activeAxis, axes: axesOf(app), selection: d.selection, range }, scopeId, playheadFrameStart(app.player));
  if (sc.empty) return { sc, results: [] };
  const results = [];
  for (const t of sc.targets) {
    if (!t.ats.size) continue;
    const before = scriptOf(app, t.axis);
    const r = runOp(op, before, t.sel, params);
    if (r.error) return { sc, results: [], error: `${op.title}: ${r.error}` };
    results.push({ axis: t.axis, before, script: r.script, ats: r.ats });
  }
  return { sc, results };
}

/** The lane is locked (or another one is on Solo): its points stay as they are. -> true, said in a toast. */
const lockedWhy = (axis) => `${axis} is locked, or another lane is on Solo`;
const locked = (app, axis) => app.laneEditable?.(axis) === false;
const refused = (app, axis) => locked(app, axis) && (app.toast?.(lockedWhy(axis), 'quiet'), true);

/** The video's end (ms), 0 without a video (lanes/commands.js videoEnd): no point goes past it, it would play nowhere. */
const videoEnd = (app) => (app.doc.media && app.durationMs) || 0;
/** r {script, ats} without the points it put past the video's end (as the lane's own paste and stretch), n = how many went. */
function inVideo(app, before, r) {
  const c = clipToEnd(r.script, before, videoEnd(app));
  if (!c.dropped) return { ...r, n: 0 };
  const have = new Set(c.script.map((a) => a.at));
  return { ...r, script: c.script, ats: r.ats.filter((t) => have.has(t)), n: c.dropped };
}
const sayDropped = (app, n) => { if (n) app.toast?.(`${n} point${n === 1 ? '' : 's'} past the end of the video dropped`, 'warn'); };

const isChange = (r) => { const d = diffScripts(r.before, r.script); return d.added || d.removed || d.moved; };

/** Apply a transform as ONE undo entry. -> {ok, changed, message} */
export function applyTransform(app, op, rawParams, scopeId, label = op.title) {
  const params = coerceParams(op, rawParams);
  const { sc, results, error } = computeScope(app, op, params, scopeId);
  if (error) return { ok: false, changed: false, message: error };
  if (sc.empty) return { ok: false, changed: false, message: `${op.title}: ${sc.why}` };
  if (op.selection) { // result is a new selection, the script is untouched
    const r = results.find((x) => x.axis === app.doc.activeAxis) ?? results[0];
    select(app, r.axis, r.ats);
    return { ok: true, changed: false, message: `${r.ats.length} point${r.ats.length === 1 ? '' : 's'} selected` };
  }
  const all = results.map((r) => inVideo(app, r.before, r)).filter(isChange), changed = all.filter((r) => !locked(app, r.axis));
  if (all.length && !changed.length) return { ok: false, changed: false, message: lockedWhy(all[0].axis) };
  if (!changed.length) return { ok: true, changed: false, message: `${op.title}: no change` };
  app.transact(label, () => {
    for (const r of changed) app.edit(label, r.axis, r.script);
    const mine = changed.find((r) => r.axis === app.doc.activeAxis);
    if (scopeId === 'selection' && mine && mine.ats.length) select(app, mine.axis, mine.ats);
  });
  sayDropped(app, changed.reduce((n, r) => n + r.n, 0));
  return { ok: true, changed: true, message: `${label}${scopeId === 'all' ? ` (${changed.length} axes)` : ''}` };
}

/** The span Select range selects in: the I-O range (what was set last: a click on a shot sets it to the shot, O can stretch it
 *  past), else the timeline's selection (paw-168y.6). The batch rows edit pointRange's points only (paw-suvv9). */
const spanOf = (app) => app.doc.range ?? app.timelineSel?.target({ mods: false });

/** Select every point of the active axis inside the I-O range, else the timeline's selection. */
export function selectRange(app) {
  const r = spanOf(app), ax = app.doc.activeAxis;
  if (!r) return 0;
  app.timelineSel?.clear({ points: false });   // the points are the selection now
  const ats = scriptOf(app, ax).filter((a) => a.at >= r.t0 && a.at <= r.t1).map((a) => a.at);
  select(app, ax, ats);
  return ats.length;
}

/**
 * Edit the selection (or points in the range) with a batch op. coalesce: scrubbing folds into one undo entry.
 * -> new ats or null.
 */
export function applyBatch(app, kind, v, { coalesce = false } = {}) {
  const ax = app.doc.activeAxis, script = scriptOf(app, ax);
  let ats = app.doc.selection?.axis === ax ? new Set(app.doc.selection.ats) : new Set();
  const r = pointRange(app);
  if (!ats.size && r) ats = new Set(script.filter((a) => a.at >= r.t0 && a.at <= r.t1).map((a) => a.at));
  if (!ats.size || refused(app, ax)) return null;
  const res = inVideo(app, script, batchEdit(script, ats, kind, v, videoEnd(app) || Infinity));
  if (res.script === script) return null;
  const label = { set: 'Set position', offset: 'Offset position', scale: 'Scale position', shift: 'Shift time', tscale: 'Scale time' }[kind];
  app.transact(label, () => { app.edit(label, ax, res.script); select(app, ax, res.ats); }, { coalesce });
  sayDropped(app, res.n);
  return res.ats;
}

/** Edit one point's time and/or pos. */
export function applyPoint(app, at, change, { coalesce = false } = {}) {
  const ax = app.doc.activeAxis, script = scriptOf(app, ax);
  if (refused(app, ax)) return at;
  const end = videoEnd(app);
  const res = movePoint(script, at, end && change.at > end ? { ...change, at: end } : change);
  if (res.script === script) return at;
  const label = change.pos != null && change.at == null ? 'Set point position' : 'Move point';
  app.transact(label, () => { app.edit(label, ax, res.script); select(app, ax, res.ats); }, { coalesce });
  return res.ats[0];
}

/**
 * One undo entry per gesture (a scrub, a held arrow key, a typed value): every edit made through step() lands in
 * one history group opened on the first step; end() records it (call it from the control's oncommit and from the
 * end of the pointer / key gesture, since a scrub that returns to its start value fires no oncommit). Without
 * app.begin the edits fall back to coalescing.
 */
export function gesture(app) {
  let g = null;
  return {
    step(label, fn) { if (!g && app.begin) g = app.begin(label); return fn({ coalesce: !app.begin }); },
    end() { const open = g; g = null; open?.commit(); },
    get open() { return !!g; },
  };
}

/** Paste a snippet at the playhead (or `atMs`). -> count. */
export function pasteSnippet(app, snip, opts = {}, atMs = playheadFrameStart(app.player)) {
  const ax = app.doc.activeAxis, script = scriptOf(app, ax);
  if (refused(app, ax)) return 0;
  const r = opts.fit ? pointRange(app) : null, fitMs = r ? r.t1 - r.t0 : 0;
  const at = r ? r.t0 : Math.round(atMs);
  const res = inVideo(app, script, placeSnippet(script, snip, at, { ...opts, fitMs }));
  const label = `Paste "${snip.name}"`;
  app.transact(label, () => { app.edit(label, ax, res.script); select(app, ax, res.ats); });
  sayDropped(app, res.n);
  return res.ats.length;
}

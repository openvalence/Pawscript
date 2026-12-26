// commands-range.js -- Autorange (lib/autorange.js) in the app: the live final pass of the finishing stack
// (lib/finish.js). Its settings are data in the project: doc.finish {autorange (on / off), policy (its strength and keep drive the pass)} and each
// action's own band (the base mark's range); the plan is recomputed from the timeline (state.svelte.js timelineOf: the action line,
// the shots), the stroke's points, the effects and the policy whenever any of them changes, so
// nothing is ever applied per shot, baked or un-baked.
// The band lives on the stroke lane (RangeOverlay.svelte: drawn and dragged there; its menu); the policy, live / off and the gap fills on
// the Inspector's Range page (RangePanel.svelte, showRangePanel). Flatten is the one explicit write of the final into the
// points. Every write is ONE undo step (a drag: app.begin on the first move, commit on release).
import { tl, timelineOf } from './state.svelte.js';
import { setBand } from './marks.js';
import { shotBase, actionParts } from './read.js';
import { trackingOf, acceptGhost } from './deps.js';
import { trackedOf } from './commands-fx.js';
import { joinsOn } from './library.js';
import { POLICY, rangePlan, setSceneRange, gapScript, gapRows } from '../../lib/autorange.js';
import { transitionsOf } from './transitions.svelte.js';
import { envelope, fadeEnvelopes, setFadeEnv, splitAt, splitAll, mergeWith, setPiece, resetSpan, orphans, unbaked, addBaked, bakedAt, bakedParts } from '../../lib/autorange-env.js';
import { finishOf, finalOf, finalScript, docOf, layersOf, CEILING } from '../../lib/finish.js';
import { liveFx, markBaked } from '../../lib/fx.js';
import { joinsOf, bakeJoins, liveJoinsAt } from '../../lib/join.js';
import { lowerBound } from '../../lib/core/script.js';
import { shaftOf } from '../../lib/shaft.js';
import { sceneAt } from '../../lib/runs.js';
import { quietAt } from '../tracking/motion.js';
import { gridOf, playheadFrameStart } from '../../lib/lane.js';
import { scriptOf, same as sameScript } from '../../lib/script-of.js';   // paw-x7w7: baked + live
import { guard } from '../../app/commands.js';
import { partMotionOf, rawMotionOf } from './strength-follow.js';

const lastUsed = (app) => app.settings?.get?.('autorange.policy', null) || {};
/** The policy: defaults < the app's last-used (settings) < the project's own (doc.finish.policy). */
export const policyOf = (app) => ({ ...POLICY, ...lastUsed(app), ...(app.doc.finish?.policy || {}) });
/** Inside an open group / transact: the project's finish settings patched (one undoable value). */
export function patchFinish(app, patch) {
  const f = finishOf(app.doc), on = patch.autorange && !f.autorange && f.baked;   // paw-vz02u: turned on, it ranges what was baked without it
  app.doc.finish = { ...f, ...(on && { baked: f.baked.filter((x) => x.ranged) }), ...patch };
}
/** Inside an open group: policy keys into the project (and the app's last-used, the start for a new project). */
export function setPolicy(app, p) {
  const next = { ...policyOf(app), ...p };
  patchFinish(app, { policy: next });
  app.settings?.set?.('autorange.policy', next);
}
/** What the pass needs from the app (lib/finish.js finalOf reads it through app.finishEnv). */
export const finishEnv = (app) => { const sh = shaftsOf(app); return { policy: lastUsed(app), shafts: sh?.byShot ?? null, quiet: sh?.quiet ?? null, shaftsId: sh?.id ?? 0, mods: trackedOf(app), fades: fadesOf(app), grid: gridOf(app.player), ...partMotionOf(app), ...rawMotionOf(app) }; };   // paw-5q927: partMotion, partsId
/** paw-ef73.9: the fade envelopes (soft start / stop) of the shots now (lib/autorange-env.js fadeEnvelopes). */
export const fadesOf = (app) => fadeEnvelopes(app.doc.shots || [], transitionsOf(app), app.player?.frameMs || 1000 / 30, app.durationMs || Infinity, app.doc.finish?.fades);
/** Fade envelope key's share / off set (patch), or back to its default (null): one undo step (coalesced while dragging). */
export function editFadeEnv(app, key, patch, { coalesce = false } = {}) {
  app.transact(patch?.off != null ? (patch.off ? 'Remove fade envelope' : 'Fade envelope back') : 'Fade envelope height', () => patchFinish(app, { fades: setFadeEnv(app.doc.finish?.fades, key, patch) }), { coalesce });
}
/** Per shot, its run's SAM shaft (lib/shaft.js shaftOf: confident share, the confidence channel): where the shot's
 *  strokes took their depth from the shaft (range 'shaft'), the pass keeps it (paw-b28). A shot playing flow's timing has
 *  none. quiet: shot -> how much of full size its run's motion there is worth, for a shot that barely moved (motion.js quietAt): the
 *  pass must not stretch what the run plays small. Cached per shots / runs (a run's compose is a new runs list). */
const shaftCache = new WeakMap();
let shaftSeq = 0;
export function shaftsOf(app) {
  const tr = trackingOf(app), sc = app.doc.shots || [];
  if (!tr?.shotRun || !tr.run) return null;
  const c = shaftCache.get(sc);
  if (c && c.runs === tr.runs && c.rr === tr.runRanges) return c.res;
  const byShot = {}, quiet = {};
  sc.forEach((s, i) => {
    const r = tr.shotRun(i);   // paw-m477k: the run that plays the shot (its ranges)
    const q = quietAt(r?.lowMotion, (s.start_ms + s.end_ms) / 2);
    if (q < 1) quiet[i] = q;
    if (!r?.channels || tr.shotSource?.(r, i) === 'flow') return;   // paw-2lwvl: flow's timing plays there, its depth is not the shaft's
    const sh = shaftOf(r, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2));
    if (sh) byShot[i] = { share: sh.share, conf: r.channels[`sem_${sh.name}_in_conf`] ?? null };
  });
  const res = Object.keys(byShot).length || Object.keys(quiet).length ? { byShot, quiet, id: ++shaftSeq } : null;
  shaftCache.set(sc, { runs: tr.runs, rr: tr.runRanges, res });
  return res;
}

/** paw-vz02u: the points Autorange reads: the stroke, a baked stretch as it was before the bake (lib/autorange-env.js). */
const rangedOf = (app) => unbaked(scriptOf(app, 'stroke'), app.doc.finish?.baked);

/** The plan for the document as it is (T: the timeline with a drag's drafts in; policy may be a policy-drag draft). */
export function planOf(app, { T = timelineOf(app), policy = tl.rangePolicy ?? policyOf(app), script = rangedOf(app) } = {}) {
  const tr = trackingOf(app);
  // a scene whose tracked run barely moved (tracking lowMotion): its strokes are noise, a tease fills it
  const lowMotion = (i) => { const l = tr?.sceneLink?.(i), s = T.shots[i]; return !!l && quietAt(tr.run?.(l.runId)?.lowMotion, (s.start_ms + s.end_ms) / 2) < 1; };
  return rangePlan(T, script, { policy,
    linked: (i) => !!tr?.sceneLink?.(i), lowMotion, maxSpeed: CEILING.maxSpeed, shafts: shaftsOf(app)?.byShot ?? null, quiet: shaftsOf(app)?.quiet ?? null });
}

/** Is the live pass on? */
export const autorangeOn = (app) => !!app.doc.finish?.autorange;

/** Autorange on / off (the live pass; off = the points as they are, instantly). Turning it on keeps the policy it
 *  starts with in the project (the pass is the same whatever the app settings say later). One undo step. */
export function setAutorange(app, on = !autorangeOn(app)) {
  if (on) {
    const plan = planOf(app);
    if (!plan.some((r) => r.source !== 'none' || r.tease?.length)) { app.toast('Autorange: nothing to range, track a shot first', 'quiet'); return false; }
  }
  app.transact(on ? 'Autorange on' : 'Autorange off', () => patchFinish(app, { autorange: on, ...(on && { applied: false, policy: policyOf(app) }) }));
  app.toast(on ? 'Autorange live: the stroke plays and exports through the bands' : 'Autorange off: the points play as they are', 'quiet');
  app.usage?.note?.(on ? 'timeline:autorange' : 'timeline:autorange-off');
  return true;
}
/** paw-o3o6t: Make loop (doc.finish.loop, lib/join.js loopSeam): the end of the stroke joined to its start. One undo step; off = as before. */
export const setLoop = (app, on = !app.doc.finish?.loop) => app.transact(on ? 'Make loop: on' : 'Make loop: off', () => patchFinish(app, { loop: on || undefined }));
/** paw-z1b9: the Inspector's Range page (the policy curves, live / off, the gap fills): shown on request. */
export function showRangePanel(app) { tl.rangeAsk = (tl.rangeAsk || 0) + 1; app.showPanel?.('timeline.inspector'); }

/** Inside an open group: the band of base b (the action under shot i by default: read.js shotBase) set as lib/autorange.js
 *  setSceneRange keeps it. -> false when no action is marked there (the band has nowhere to live). */
function putRange(app, i, range, b = shotBase(app.doc.timeline, i)) {
  if (!b) return false;
  const r = setBand(app.doc.marks, b.id, { range: setSceneRange([b.mark], 0, range)[0].range });
  if (r) app.doc.marks = r;
  return true;
}
/** Inside an open group: shot i's band and / or strength set by hand ({lo, hi, lo1, hi1} / {strength}: merged with
 *  what it has; null = back to the policy, {off: true} = not ranged), on the action under it. Steering a band turns the
 *  pass on. Refused (false, a toast) where no action is marked. */
export function writeSceneRange(app, i, range) {
  const cur = shotBase(app.doc.timeline, i)?.mark.range;
  if (!putRange(app, i, range && !range.off && cur && !cur.off ? { ...cur, ...range } : range)) { app.toast('Mark an action here first', 'quiet'); return false; }
  if (!autorangeOn(app)) patchFinish(app, { autorange: true, applied: false, policy: policyOf(app) });
  return true;
}
/** Leave scene i alone: its points play as they are (double-click / reset: back to the policy). */
export function clearSceneRange(app, i) {
  if (!shotBase(app.doc.timeline, i)) { app.toast('Mark an action here first', 'quiet'); return; }
  app.transact(`Autorange: leave S${i + 1} as it is`, () => putRange(app, i, { off: true }));
}


/** Inside an open group: the policy (a policy-handle drag previews through here; the pass follows live). */
export const writePolicy = (app, policy) => patchFinish(app, { policy });

/**
 * Flatten: the final (autorange + live effects) written into the points, the layers cleared there -- the one explicit
 * bake, for hand-finishing. The I/O range (snapped out to whole scenes, and to every live effect reaching into it)
 * when set: that stretch is left alone by the pass (doc.finish.baked, paw-vz02u) and the effects in it are marked baked; else the
 * whole stroke: autorange off, every live effect baked. paw-x7w7: the live runs / fills are in the points it reads
 * (scriptOf); a live shot the final changes is baked by the write (app.edit), one it leaves as it is stays live. One undo
 * step; what plays does not change. -> points written.
 */
export function flatten(app, range = app.doc.range) {
  const base0 = scriptOf(app, 'stroke'), L = layersOf(app.doc), J = joinsOf(app.doc.shots || [], finishOf(app.doc).joins).length;   // paw-1292.9: the joins are a layer too
  const sc = timelineOf(app).shots;
  let span = null;
  if (range && range.t1 > range.t0) {
    span = { t0: range.t0, t1: range.t1 };
    for (let k = 0; k < 4; k++) {   // out to whole scenes and to the live effects reaching in, until it holds still
      const was = `${span.t0}|${span.t1}`;
      for (const e of liveFx(app.doc.fx)) if (e.t0 < span.t1 && e.t1 > span.t0) span = { t0: Math.min(span.t0, e.t0), t1: Math.max(span.t1, e.t1) };
      for (const s of sc) if (s.start_ms < span.t1 && s.end_ms > span.t0) span = { t0: Math.min(span.t0, s.start_ms), t1: Math.max(span.t1, s.end_ms) };
      if (`${span.t0}|${span.t1}` === was) break;
    }
  }
  const F = { n: 0 }, base = base0;
  if (!L.autorange && !L.effects && !J) { app.toast('Bake: nothing to bake, the points are already what plays', 'quiet'); return 0; }
  // the joins reaching across the span's edges stay live: the span gets the points as they are before those act (they act once, after)
  const Jo = app.doc.finish?.joins, keep = liveJoinsAt(app.doc.shots || [], Jo, span);
  const fin = keep.length ? finalScript({ ...docOf(app), finish: { ...(app.doc.finish || {}), joins: { ...(Jo || {}), baked: [...(Jo?.baked || []), ...keep] } } }, 'stroke', app.finishEnv?.() ?? {}) : finalOf(app);
  const a = span ? lowerBound(base, span.t0) : 0, b = span ? lowerBound(base, span.t1) : base.length;
  const fa = span ? lowerBound(fin, span.t0) : 0, fb = span ? lowerBound(fin, span.t1) : fin.length;
  const script = span ? [...base.slice(0, a), ...fin.slice(fa, fb), ...base.slice(b)] : fin;
  const inSpan = span ? sc.map((s, i) => (s.start_ms >= span.t0 && s.end_ms <= span.t1 ? i : -1)).filter((i) => i >= 0) : [];
  const label = (span && inSpan.length ? `Bake S${inSpan[0] + 1}${inSpan.length > 1 ? `–S${inSpan[inSpan.length - 1] + 1}` : ''} (the final into the points)` : 'Bake (the final into the points)')
    + (F.n ? ` + ${F.n} fill${F.n === 1 ? '' : 's'}` : '');
  const had = app.doc.finish?.baked, fx = liveFx(app.doc.fx || []), baked = span && addBaked(base0, had, span.t0, span.t1, { fx: fx.filter((e) => markBaked([e], span)[0].baked).map((e) => e.id), ranged: L.autorange });
  app.transact(label, () => {
    if (script !== base0) app.edit(label, 'stroke', script, { bake: true });   // paw-1292.4: Flatten writes the points
    if (J) patchFinish(app, { joins: bakeJoins(app.doc.shots || [], finishOf(app.doc).joins, span) });
    if (app.doc.finish?.loop && (!span || script[script.length - 1].at <= span.t1)) patchFinish(app, { loop: undefined });   // the end is in the points as joined: joined once
    if (!L.autorange && !L.effects) return;
    app.doc.fx = markBaked(app.doc.fx || [], span);
    if (!span) patchFinish(app, { autorange: false, applied: true, baked: undefined });
    else {
      patchFinish(app, { baked });
      // nothing left to range: what was there before goes, unless a Join or a modifier beside the stretch still reads it
      const less = !L.autorange ? had : envOf(app).pieces.every((p) => p.off || (p.fallback && !p.hand)) ? baked.map(({ was: _w, fx: _f, ...x }) => x) : baked, now = finalOf(app);
      if (less !== baked) { patchFinish(app, { baked: less }); if (!sameScript(finalOf(app), now)) patchFinish(app, { baked }); }
    }
  });
  app.toast(`${label}: ${fb - fa} point${fb - fa === 1 ? '' : 's'}; ${F.n ? 'the fills now play as they showed' : 'what plays is unchanged'}`, 'ok', { action: { label: 'Undo', run: () => app.undo() } });
  app.usage?.note?.('timeline:flatten', { range: !!span, points: fb - fa, fills: F.n });
  return fb - fa;
}

// ---- the band envelope (lib/autorange-env.js): pieces finer than a scene, corners, keys; every edit one undo step ----
/** The envelope the pass uses for the document as it is (the timeline with a drag's drafts in). */
export function envOf(app, plan = planOf(app)) {
  const env = envelope(plan, rangedOf(app), { T: timelineOf(app), bands: app.doc.finish?.bands || [], keys: app.doc.finish?.keys || [], fades: fadesOf(app) });
  env.baked = app.doc.finish?.baked || [];
  for (const p of env.pieces) if (!p.off && bakedParts(env.baked, p).every((q) => q.off)) p.off = p.baked = true;   // baked from end to end: nothing of it to steer
  return env;
}
/** Inside an open group: the baked stretches meeting [t0, t1] are ranged again, as the points are now. */
const rangeBaked = (app, t0, t1) => { const b = app.doc.finish?.baked; if (b?.some((x) => x.t0 <= t1 && x.t1 > t0)) patchFinish(app, { baked: b.filter((x) => x.t0 > t1 || x.t1 <= t0) }); };
/** Range piece p again at t: its baked stretch there, else the piece left as it was. */
export function rangeAgain(app, p, t) {
  const b = bakedAt(app.doc.finish?.baked, t);
  if (!b) return setBandPiece(app, p, { off: null }, 'Autorange: range the piece again');
  app.transact('Autorange: range the piece again', () => rangeBaked(app, b.t0, b.t1 - 1));
  return true;
}
/** The owner's overrides now: {bands, keys}. */
export const ovOf = (app) => ({ bands: app.doc.finish?.bands || [], keys: app.doc.finish?.keys || [] });
/** Inside an open group / transact: the overrides written (steering the band turns the pass on). */
export function writeOv(app, ov) {
  patchFinish(app, { bands: ov.bands || [], keys: ov.keys || [], ...(!autorangeOn(app) && { autorange: true, applied: false, policy: policyOf(app) }) });
}
/** One undoable edit of the overrides: fn(ov, env) -> new ov (the same = nothing to do). -> changed? */
export function editOv(app, label, fn) {
  const ov = ovOf(app), next = fn(ov, envOf(app));
  if (!next || next === ov || (next.bands === ov.bands && next.keys === ov.keys)) return false;
  app.transact(label, () => writeOv(app, next));
  return true;
}
/** The depth piece holding t (null outside every tracked piece). */
export const pieceAt = (env, t) => env.pieces.find((p) => t >= p.t0 && t <= p.t1) ?? null;
const pname = (p) => `${p.why[0]} (${(p.t0 / 1000).toFixed(1)}–${(p.t1 / 1000).toFixed(1)} s)`;
/** Split the band piece at t (the playhead by default) into two that move apart. */
export function splitBand(app, t = playheadFrameStart(app.player)) {
  const env = envOf(app), p = pieceAt(env, t);
  if (!p) { app.toast('Autorange: no band piece there to split (a tracked action with Autorange)', 'quiet'); return false; }
  return editOv(app, 'Autorange: split band', (ov) => splitAt(ov, env, p, t)) || (app.toast('Autorange: too close to the piece\'s edge to split', 'quiet'), false);
}
/** One band piece per shot of the piece's scene part. */
export function splitByShots(app, p) {
  const ts = timelineOf(app).shots.map((s) => s.start_ms).filter((t) => t > p.t0 && t < p.t1);
  if (!ts.length) { app.toast('Autorange: this piece is one shot', 'quiet'); return false; }
  return editOv(app, 'Autorange: split by shots', (ov, env) => splitAll(ov, env, env.pieces.find((q) => q.t0 === p.t0) ?? p, ts));
}
/** A band piece per modifier span edge inside the piece. */
export function splitBySpans(app, p) {
  const env = envOf(app), ts = env.mods.flatMap((m) => [m.t0, m.t1]).filter((t) => t > p.t0 && t < p.t1);
  if (!ts.length) { app.toast('Autorange: no modifier span inside this piece', 'quiet'); return false; }
  return editOv(app, 'Autorange: split by modifier spans', (ov) => splitAll(ov, env, p, ts));
}
export const mergeBand = (app, p, side) => editOv(app, 'Autorange: merge with the neighbor', (ov, env) => mergeWith(ov, env, env.pieces.find((q) => q.t0 === p.t0 && q.t1 === p.t1) ?? p, side));
export const setBandPiece = (app, p, patch, label = 'Autorange: piece') => editOv(app, label, (ov, env) => setPiece(ov, env, env.pieces.find((q) => q.t0 === p.t0 && q.t1 === p.t1) ?? p, patch));
/** Back to auto: one piece, its scene (and the scene's old whole-scene band), or everything. */
export function resetBand(app, scope, p = null) {
  const T = actionParts(timelineOf(app));   // paw-t09g: each action in a shot has its own band
  if (scope === 'all') {
    app.transact('Autorange: everything back to auto', () => { patchFinish(app, { bands: [], keys: [] }); patchFinish(app, { baked: undefined }); app.doc.marks = app.doc.marks.map((m) => { if (m.range === undefined) return m; const { range: _r, ...r } = m; return r; }); });
    return true;
  }
  let [t0, t1] = [p.t0, p.t1];
  if (scope === 'scene' && p.bounds) [t0, t1] = [p.bounds[0], p.bounds[1] - 1];   // its end is the next action's first ms, which is not this one's
  app.transact(scope === 'scene' ? 'Autorange: this action back to auto' : `Autorange: ${pname(p)} back to auto`, () => {
    writeOv(app, resetSpan(ovOf(app), t0, t1, envOf(app)));
    if (scope === 'scene' || p.baked) rangeBaked(app, t0, t1);
    if (scope === 'scene') T.shots.forEach((s, i) => { const b = shotBase(T, i); if (b?.mark.range && s.start_ms >= t0 - 2 && s.end_ms <= t1 + 2) putRange(app, i, null, b); });
  });
  return true;
}
/** Hand pieces / keys whose scene is gone: dropped as one undo step, with a toast that can undo it. -> count. */
export function dropOrphans(app) {
  const r = orphans(ovOf(app), app.doc.timeline);
  if (!r.dropped) return 0;
  app.transact('Autorange: drop hand edits of a deleted shot', () => patchFinish(app, { bands: r.ov.bands, keys: r.ov.keys }));   // never writeOv: with Autorange off it would turn it on by itself
  app.toast(`Autorange: ${r.dropped} hand-made piece${r.dropped === 1 ? '' : 's'} / key${r.dropped === 1 ? '' : 's'} dropped (their action is gone)`, 'warn', { action: { label: 'Undo', run: () => app.undo() } });
  return r.dropped;
}

/** Gap suggestions: [{row, script}] -- act scenes with no points (their act's recipe) and dead gaps (a tease at the
 *  top of the band); row.t0 / t1 = the span filled (lib/autorange gapRows / gapScript). */
export function gapsOf(app, plan = planOf(app)) {
  const ctx = { maxSpeed: CEILING.maxSpeed, minGapMs: CEILING.minGapMs }, s = scriptOf(app, 'stroke');
  if (app.doc.finish?.baked?.length) plan = planOf(app, { script: s });   // the gaps of what is there now (one accepted in a baked stretch is filled)
  if (!s.length) return [];   // paw-v45s: nothing tracked yet, nothing to fill between (a fill over the whole video read like a script)
  return gapRows(plan).map((row) => ({ row, script: gapScript(row, s, ctx) })).filter((g) => g.script.length);
}
/** Accept gap fills into the stroke (all, the shots in `only`, or the one gap of theirs starting at t0): one undo step. A scene teased whole is marked on the
 *  action under it (its span in the base mark's tease: no act, no reshape there; the action's other shots as they were) so it is
 *  not offered again; with no action marked there it is refused (it would be offered again), like a band. -> points accepted. */
export function acceptGaps(app, only = null, t0 = null) {
  const all = gapsOf(app).filter((g) => (!only || only.includes(g.row.i)) && (t0 == null || g.row.t0 === t0));
  if (!all.length) { app.toast('Autorange: no gaps to fill', 'quiet'); return 0; }
  const T = actionParts(app.doc.timeline), at = (g) => g.row.p ?? g.row.i;   // a row's place among the parts (rangePlan)
  const gaps = all.filter((g) => !g.row.whole || shotBase(T, at(g)));
  if (!gaps.length) { app.toast('Mark an action here first', 'quiet'); return 0; }
  let script = scriptOf(app, 'stroke'), n = 0;
  for (const g of gaps) { const r = acceptGhost(script, g.script, { range: { t0: g.row.t0 + 1, t1: g.row.t1 - 1 }, mode: 'replace' }); script = r.script; n += r.ats.length; }
  const whole = new Set(gaps.filter((g) => g.row.whole).map(at)), ids = [...new Set(gaps.map((g) => g.row.i))];
  const label = ids.length === 1 ? `Autorange: fill gap S${ids[0] + 1}` : `Autorange: fill ${gaps.length} gaps`;
  app.transact(label, () => {
    app.edit(label, 'stroke', script);
    for (const k of whole) {
      const b = shotBase(T, k), m = b && app.doc.marks.find((x) => x.id === b.id), s = T.shots[k];
      const r = m && setBand(app.doc.marks, m.id, { tease: [...(Array.isArray(m.tease) ? m.tease : []), { t0: s.start_ms, t1: s.end_ms }] });
      if (r) app.doc.marks = r;
    }
  });
  app.toast(`${label} (${n} points)`, 'ok');
  return n;
}

const G = { menu: 'Edit', group: 'Effects' };
export default [
  { id: 'timeline.autorange', title: 'Autorange on / off', keys: ['Ctrl+Alt+R'], ...G, run: (app) => setAutorange(app) },
  { id: 'timeline.flatten', title: 'Bake Autorange and modifiers into the points', ...G,
    when: guard((app) => { const L = layersOf(app.doc); return L.autorange || L.effects > 0; }, 'Turn on Autorange or add a modifier first'), run: (app) => flatten(app) },
  { id: 'timeline.joins.on', title: 'Joins at every cut', ...G, when: guard((app) => !!app.doc.finish?.joins?.off, 'Already on: every cut has a Join'), run: (app) => joinsOn(app) },   // off in a project from 0.2.1
  { id: 'timeline.range.split', title: 'Autorange: split the band at the playhead', ...G, run: (app) => splitBand(app) },
  { id: 'timeline.range.resetAll', title: 'Reset every Autorange band to auto', ...G, when: guard((app) => (app.doc.finish?.bands?.length || app.doc.finish?.keys?.length || app.doc.finish?.baked?.length || (app.doc.marks || []).some((m) => m.range)) > 0, 'Nothing to reset: every band is auto'), run: (app) => resetBand(app, 'all') },
  { id: 'timeline.autorange.gaps', title: 'Autorange: accept every gap fill', ...G, when: guard(() => (tl.rangeGaps || []).length > 0, 'No gap fills to accept'), run: (app) => acceptGaps(app) },
  { id: 'timeline.autorange.policy', title: 'Show the Range policy in the Inspector', ...G, run: (app) => showRangePanel(app) },
];

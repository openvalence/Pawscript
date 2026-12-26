// shaft-store.js -- the tracking store's part for the shaft (lib/shaft.js): how much of it is inside at a time, the shaft strip's readings
// and offers, his marks and knot line, the fix over a stretch.
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { playheadFrameStart, gridOf } from '../../lib/lane.js';
import { sceneAt } from '../../lib/runs.js';
import { canSource } from '../../lib/signal-source.js';
import { shaftGeom, shaftState, railContext, partSource, partWord, KIND_TEXT } from '../../lib/shaft.js';
import { fixKey, fixGeom, swayChannels } from '../../lib/shaft-fix.js';
import { rosterFor } from './roster.svelte.js';
import { withShaftRatio } from './cards.js';
import { shaftScene, shaftDisagrees, PERIOD } from '../../lib/shaft-source.js';
import { maskOf } from './signal-store.js';

const railMemo = new WeakMap();   // paw-4c48.8: run -> Map(run scene | marks | aspect -> railContext)
const hintMemo = new WeakMap();
/** paw-4c48: the stroke the shaft's depth scale must agree with: the run's fused channel when it has one (lib/shaft.js depthScale). */
export const motionOf = (r) => (r?.channels?.fused?.t?.length ? r.channels.fused : null);   // paw-4c48.10: run -> Map(run scene | marks | aspect -> shaftScene, measured frames only)

// ---- shaft consumption (paw-azd, lib/shaft.js): how much is inside, the owner's marks ----
/** The run whose shaft shows at t: the selected run if it has one there, else the shot's linked run. */
export function shaftRun(tr, t) {
  const ok = (r) => r && !r.restored && t >= r.range.start && t < r.range.end && Object.keys(r.channels || {}).some((k) => /^sem_[a-z0-9_]+_in$/.test(k));
  const sel = tr.selected, lr = tr.runAtTime(t);   // paw-m477k: the run that plays at t
  return ok(sel) ? sel : ok(lr) ? lr : null;
}
export function partAt(tr, r, t) { return tr.shotPart(r, sceneAt(tr.scenes, t)); }
/** paw-4c48.8: the position bar on the shaft at t: {ctx (lib/shaft.js railContext: the shot's run scene, its marks), shot (the
 *  shot's start ms: the per-shot flip's key)} | {why}. The context is kept per run, run scene, marks and aspect. */
export function railFor(tr, t) {
  const r = tr.shaftRun(t), i = sceneAt(tr.scenes, t);
  if (!r) return { why: 'no shaft read in this shot (no run with a shaft pass here)' };
  // paw-4c48.10 / .11: the diamond draws the better-founded reading, the one the Shaft source would use (lib/shaft-source.js
  // shaftScene: the points unless SAM repeats clearly better), picked or not; where neither qualifies it is drawn unsure (faint,
  // as on a held frame): never a confident diamond from a reading that does not follow the strokes
  const k = Math.max(0, sceneAt(r.scenes || [], t)), R = tr.shaftReadings(r, k, i);   // paw-4c48.19: a depth part's rail while the shot plays it
  return { ctx: R.ctx, shot: tr.scenes[i]?.start_ms ?? 0, reading: R.reading, ...(R.part ? { part: R.part } : {}), ...(R.unsure ? { unsure: R.unsure } : {}) };
}
/** Run r's shaft readings in run scene k (the shot i calibrates it: its marks; default the shot under the scene's middle):
 *  {points, sam (each its rail context | {why}), reading (the one the diamond / the Shaft source use: the source's while the
 *  shot plays it, else the automatic choice) | null, ctx (the rail the diamond draws: that reading's, or an unsure one), unsure
 *  (why neither qualifies) | undefined, q (its periodicity)}. paw-4c48.15: the shaft's data view reads the same. */
export function shaftReadings(tr, r, k, i = -1) {
  const sc = r?.scenes?.[k], shot = i >= 0 ? i : sceneAt(tr.scenes, sc ? (sc.start_ms + sc.end_ms) / 2 : (r.range.start + r.range.end) / 2);
  // paw-4c48.19: while the shot plays a depth part ('part:<name>'), its readings (the same functions, the part by name)
  const part = tr.shotPart(r, shot), P = part ? { part } : {};
  const calib = (shot >= 0 ? tr.shotDerive(shot, r.id)?.shaft : null) || null, points = railCtx(tr, r, k, calib, 'points', undefined, undefined, part), sam = railCtx(tr, r, k, calib, 'sam', undefined, undefined, part);
  const src = shot >= 0 ? (part ? r.partSrc?.[part]?.[k] : tr.shotSource(r, shot) === 'shaft' ? r.shaftSrc?.[k] : null) : null, auto = src?.ok ? null : autoScene(tr, r, k, calib, part);
  const reading = src?.ok ? src.reading : auto.t ? auto.reading : null;
  if (reading) return { points, sam, reading, ctx: reading === 'points' ? points : sam, q: src?.ok ? src.q : auto.q, ...P };
  const base = points.G ? points : sam;
  return { points, sam, reading: null, ctx: base.G ? { ...base, conf: new Float64Array(base.conf.length), unsure: auto.why } : base, unsure: auto.why, ...P };
}
/** Run r's shaft source in run scene k with the marks calib, the reading chosen automatically (lib/shaft-source.js shaftScene),
 *  kept like the rail. */
function autoScene(tr, r, k, calib, part = null) { return railCtx(tr, r, k, calib, 'auto', hintMemo, () => shaftScene(r, k, { calib, aspect: tr.aspect, fused: r.channels?.fused, part, ...maskOf(tr, r) }), part); }
/** Run r's rail context in run scene k with the marks calib and a reading (lib/shaft.js railContext), kept per run, scene,
 *  marks, reading and aspect (memo / make: another per-scene record kept the same way). */
// paw-ptvb: the rail as the Shaft source reads it (held levels set its ends; the positioning ranges never set them, paw-2lp7.1)
function railCtx(tr, r, k, calib, reading = 'sam', memo = railMemo, make = () => railContext(r, k, calib, { aspect: tr.aspect, reading, motion: motionOf(r), part, holds: true, ...maskOf(tr, r) }), part = null) {
  const key = `${k}|${calib?.out ?? ''}|${calib?.hilt ?? ''}|${reading}|${tr.aspect.toFixed(4)}|${part ?? ''}|${fixKey(calib)}|${JSON.stringify(maskOf(tr, r).mask || null)}`;
  let m = memo.get(r);
  if (!m) memo.set(r, (m = new Map()));
  if (!m.has(key)) m.set(key, make());
  return m.get(key);
}
/** paw-4c48.10: can shot i of run r play the shaft (lib/shaft-source.js: a reading of the shaft that repeats with the strokes, or a SAM mask reading, which plays as measured)
 *  as its source? -> {ok, k (the run scene), scene (shaftScene: the reading chosen, its share and periodicity), info (the
 *  composed record while it plays)} | {ok: false, why}. Never on SAM's confidence alone (paw-72z). */
export function shaftOffer(tr, r, i, part = null) {
  const s = tr.scenes[i], W = part ? partWord(part) : 'Shaft';
  if (!r || !s) return { ok: false, why: `${W} belongs to a shot: put the playhead inside one` };
  if (r.restored || r.mod || !canSource(r, part ? partSource(part) : 'shaft')) {
    // paw-vhcd: a penis that was painted and passed over but not measured says why (the tracker's note), not "paint the penis"
    const tried = !part && (r.scenes || []).flatMap((x) => Object.values(x?.shaft || {})).find((rec) => rec && rec.role !== 'part' && rec.source === 'none');
    return { ok: false, why: part ? `no ${W} measured in this run: turn it on in the Groups tool and track again` : tried ? `the penis was not measured in this run${tried.note ? `: ${tried.note}` : ''}` : 'no shaft pass in this run: paint the penis and track again' };
  }
  const k = Math.max(0, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2)), calib = tr.shotDerive(i, r.id)?.shaft || null;
  const sc = autoScene(tr, r, k, calib, part);   // paw-4c48.19: a depth part offered by the same rules
  return sc.t ? { ok: true, k, scene: sc, info: (part ? r.partSrc?.[part] : r.shaftSrc)?.[k] || null } : { ok: false, why: sc.why };
}
/** paw-4c48.10: the quiet hint on the source chip: shot i's shaft reading repeats with the strokes (periodicity >= PERIOD.HINT)
 *  over most of the shot and run r's points (its current source, as they play) read it differently (lib/shaft-source.js
 *  shaftDisagrees) -> {r, size, share, q, reading} | null. A suggestion to look, never a verdict. */
export function shaftHint(tr, r, i) {
  const o = tr.shaftOffer(r, i), s = tr.scenes[i];
  if (!o.ok || !(o.scene.q >= PERIOD.HINT) || tr.shotSource(r, i) === 'shaft' || !r.points?.at?.length) return null;
  const d = shaftDisagrees(o.scene, r.points, Math.max(s.start_ms, r.range.start), Math.min(s.end_ms, r.range.end));
  return d && { ...d, q: o.scene.q, reading: o.scene.reading };
}
/** Mark the frame at t as where the shaft is fully out ('out') or hilted ('hilt') on its shot; null clears both. One undo step. */
export function markShaft(tr, kind, t = playheadFrameStart(tr.app.player)) {
  const i = sceneAt(tr.scenes, t);
  if (i < 0) return;
  // paw-4c48: clearing keeps the shot's knot place (its own line on the shaft strip)
  tr.setDerive(i, { shaft: kind ? { [kind]: Math.round(t) } : { out: undefined, hilt: undefined } }, { label: kind ? `Shaft: ${kind === 'out' ? 'fully out' : 'hilted'} here` : 'Shaft: clear the marks' });
}
/** paw-wc45: run r with its shafts' sway (lib/shaft-fix.js swayChannels: sem_<name>_sway / _sway_conf, the receiver off the axis) against
 *  each scene's corrected axis (the shot's derive.shaft.fix), in its channels: saved with the run and listed with its other channels.
 *  r itself without frames, without a shaft or rebuilt from its ghost. */
export function withSway(tr, r) {
  if (!r?.frames?.t?.length || r.restored) return r;
  const names = [...new Set((r.scenes || []).flatMap((sc) => Object.keys(sc?.shaft || {}).filter((n) => sc.shaft[n] && sc.shaft[n].role !== 'part')))];
  if (!names.length) return r;
  const fixOf = (k) => { const sc = r.scenes?.[k], i = sc ? sceneAt(tr.scenes, (sc.start_ms + sc.end_ms) / 2) : -1; return i >= 0 ? tr.shotDerive(i, r.id)?.shaft?.fix : null; };
  const add = {};
  for (const n of names) Object.assign(add, swayChannels(r, n, (k) => fixGeom(shaftGeom(r, k, n, { aspect: tr.aspect }), fixOf(k)), tr.aspect));
  return Object.keys(add).length ? { ...r, channels: { ...r.channels, ...add } } : r;
}
/** paw-wc45: the owner's correction of the drawn shaft at frame t (lib/shaft-fix.js fixAt: a / da / bx / by / w / L), merged into the
 *  shot's key at that frame (within half a frame; a field set undefined is dropped); null removes every correction on the shot.
 *  commit false: a drag's live step (no history). ratio {who, lw, lb}: the entity's own length ratios, set on its card in the same
 *  undo step (the next shot of that toy or character starts from them). */
export function fixShaft(tr, t, patch, { commit = true, ratio = null } = {}) {
  const i = sceneAt(tr.scenes, t);
  if (i < 0) return null;
  const cur = tr.shotDerive(i)?.shaft?.fix || [], half = (tr.app.player?.frameMs || 1000 / 30) / 2, key = cur.find((f) => Math.abs(f.t - t) <= half);
  const fix = patch === null ? undefined : [...cur.filter((f) => f !== key), { ...(key || {}), ...patch, t: Math.round(key ? key.t : t) }];
  const label = patch === null ? 'Shaft: corrections removed' : 'Shaft: corrected by hand';
  if (!commit) return tr.setDerive(i, { shaft: { fix } }, { commit: false, label });
  return tr.app.transact(label, () => {
    const out = tr.setDerive(i, { shaft: { fix } }, { label });
    const sr = tr.shaftRun(t);   // paw-wc45: the sway is measured against the corrected axis (the commit only, never a drag's preview)
    if (sr) { const w = tr.withSway(sr); if (w !== sr) tr.patchRun(sr.id, { channels: w.channels }); }
    if (ratio?.who && (ratio.lw > 0 || ratio.lb > 0)) { const ro = rosterFor(tr.app); ro.setCard(ratio.who, withShaftRatio(ro.card(ratio.who), ratio.lw, ratio.lb), label); }
    return out;
  });
}
// ---- paw-4c48: the shaft strip (lib/shaft.js shaftState): the knot line per shot (derive.shaft.knot: nothing that makes
//      the script reads it) and the out / hilt marks. ----
/** Run r's shaft reading in its run scene k, with the calibration of the shot under the scene's middle | null. */
export function shaftStateOf(tr, r, k) {
  const sc = r?.scenes?.[k], m = sc ? (sc.start_ms + sc.end_ms) / 2 : (r?.range.start + r?.range.end) / 2, i = sceneAt(tr.scenes, m);
  return r ? shaftState(r, k, { calib: i >= 0 ? tr.shotDerive(i, r.id)?.shaft : null, aspect: tr.aspect, grid: gridOf(tr.app.player), part: tr.shotPart(r, i) }) : null;   // paw-4c48.19
}
/** Shot i's calibration marks (out / hilt) for run id: [{k, t}], by time. */
export function shaftMarks(tr, i, run = tr.deriveRun(i)?.id) {
  const s = tr.scenes[i], sh = i >= 0 ? tr.shotDerive(i, run)?.shaft : null;
  if (!s) return [];
  // a calibration mark belongs to the shot it sits in: a shot that only inherits the run's derive (shotDerive falls back to
  // another shot's) must not list it again (two shots listed hilt 135400 and the strip's keyed #each crashed)
  const own = (t) => t >= s.start_ms && t < s.end_ms;
  return ['out', 'hilt'].filter((k) => Number.isFinite(sh?.[k]) && own(sh[k])).map((k) => ({ k, t: sh[k] })).sort((a, b) => a.t - b.t);
}
/** The knot place on shot i (a raw share of the full length, lib/shaft.js knotAt; null = automatic). One undo step. */
export function setShaftKnot(tr, i, at, run = tr.deriveRun(i)?.id) {
  return tr.setDerive(i, { shaft: { knot: at == null ? undefined : at } }, { run, label: at == null ? 'Shaft: knot place automatic' : 'Shaft: knot place' });
}
/** A calibration mark (kind out / hilt, markShaft's) on the shot under t: at t (frame start; null = remove), `from` = where it was
 *  (a drag; null = add). One undo step. */
export function setShaftMark(tr, kind, t, from = null, run = undefined) {
  const at = t ?? from, i = sceneAt(tr.scenes, at);
  if (i < 0) return false;
  const label = `Shaft mark: ${KIND_TEXT[kind]}${t == null ? ' removed' : from != null ? ' moved' : ''}`;
  tr.setDerive(i, { shaft: { [kind]: t == null ? undefined : Math.round(t) } }, { label, ...(run ? { run } : {}) });
  return true;
}

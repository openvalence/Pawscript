// shot-edits.js -- the tracking store's part for what he sets on a shot's strokes: reference stretches (lib/references.js), Smart stroke,
// Where and Size, knots, Detail (lib/detail.js), anchors (lib/anchors.js) and Simplify.
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { untrack } from 'svelte';
import { playheadFrameStart } from '../../lib/lane.js';
import { pointsList, sceneAt } from '../../lib/runs.js';
import { channelPatch } from '../../lib/runs-channel.js';
import { tlFor, timelineOf } from '../timeline/state.svelte.js';
import { runOf, shotActIds } from '../timeline/read.js';
import { runDerives } from '../../lib/rederive.js';
import { detailAt, detailClean, detailSpans, setDetailIn, simplifyScript } from '../../lib/detail.js';
import { shapeAt, SHAPE_NAMES } from '../../lib/stroke-shape.js';
import { STROKES, WHERE, OTT } from '../../lib/strokes.js';
import { partLabel, whoName } from './groups.js';
import { heldScenes, heldText, heldOn } from '../../lib/held.js';
import { referenceRecord, referenceClean, referenceName, REF_DIR } from '../../lib/references.js';
import { hasIn, scriptOf } from '../../lib/script-of.js';
import { rangesIn, rangeAt } from '../../lib/run-ranges.js';
import { runsPath } from '../../lib/runs-file.js';
import { shotLabel } from '../timeline/shots.js';
import { putAnchor, moveAnchor as anchorMoved, anchorDepth as depthSet, shotAnchors, anchorEffect, anchorWord } from '../../lib/anchors.js';
import { fmtTime } from '../../lib/funscript.js';
import { halfRange } from './runs-store.js';
import { derivesT, renormOf, trackSource, rederive, liveDrag, liveEnd, fuseMade } from './signal-store.js';

const STROKE_DEFAULT = { ...WHERE, ott: OTT.depth };   // paw-f498: Where / ott values that are the default are not stored
const WHY_SHORT = { turn: 'a turn', mid: 'the half-stroke\'s midpoint (Detail)', shoulder: 'a shoulder: a slow transition at the turn (Detail)', hold: 'a hold at the turn (Detail)', detail: 'a Free detail point', clamped: 'a turn shortened by max speed', end: 'the signal\'s end' };
const SIMPLIFY = 'detail-simplify';   // paw-izk: Simplify to this detail's preview (a preview ghost, never saved)
export const SMART_AB = 'smart-ab';    // paw-e3i: the shot's points without Smart stroke, drawn over them for an A/B (a preview, never saved)   // the bridge ghost (source kind 'bridge-preview': drawn as a preview, never saved)
/** paw-wg2d: the command of each anchor kind (its key goes in the toast). */
export const ANCHOR_CMD = { 0: 'tracking.anchorIn', 50: 'tracking.anchorMid', 100: 'tracking.anchorOut' };
const DEPTH_CMD = { 0: 'tracking.shaftHilt', 100: 'tracking.shaftOut' };
/** The command that sets (and takes off) an anchor like a. */
export const anchorCmd = (a) => (a.pos === 50 || a.turn ? ANCHOR_CMD : DEPTH_CMD)[a.pos];

/** The folder the records live in (null outside the app). */
export async function refDir(tr) {
  try { const d = (await tr.app.backend?.appPaths?.())?.data_dir; return d ? d.replace(/[\\/]+$/, '') + (d.includes('\\') ? '\\' : '/') + REF_DIR : null; } catch { return null; }
}
/** The stretch a reference at t covers: the I-O range when t is inside it, else the shot at t, clipped to the ONE run
 *  that plays over it (its ranges) -> {run, t0, t1} | {why}. */
export function referenceStretch(tr, t) {
  const g = tr.app.doc.range, s = tr.scenes[sceneAt(tr.scenes, t)], inR = g && t >= g.t0 && t < g.t1;
  const a = inR ? g.t0 : s && s.start_ms <= t && s.end_ms > t ? s.start_ms : null, b = inR ? g.t1 : s?.end_ms;
  if (a == null || !(b > a)) return { why: 'Use as a reference: right-click a shot (or inside the I-O range)' };
  const ids = new Set();
  for (const r of rangesIn(tr.runRanges, a, b)) if (tr.run(r.run) && hasIn(tr.ghost(r.run)?.script, r.a, r.b)) ids.add(r.run);   // paw-m477k: what plays there (its ranges)
  if (ids.size !== 1) return { why: ids.size ? 'Use as a reference: these shots use more than one tracker run (pick shots of one run)' : 'Use as a reference: no tracker run plays here' };
  const run = tr.run([...ids][0]), h = run?.range ? halfRange(run, tr.cutOf(run.id)) : null, t0 = Math.max(a, h?.t0 ?? a), t1 = Math.min(b, h?.t1 ?? b);
  return run && t1 - t0 >= 1000 ? { run, t0, t1 } : { why: 'Use as a reference: less than a second of the run here' };
}
/** Open the reference strip at t (the stretch above). -> true | false (why toasted). */
export function startReference(tr, t) {
  const st = tr.referenceStretch(t);
  if (st.why) { tr.app.toast(st.why, 'warn'); return false; }
  tr.refEdit = { runId: st.run.id, t0: st.t0, t1: st.t1, struck: [] };
  loadReferences(tr);
  return true;
}
/** The open strip -> its record (lib/references.js referenceRecord: self-describing), null when none. */
function referenceOf(tr, e = tr.refEdit) {
  const run = e && tr.run(e.runId), proj = tr.app.doc.project?.path || '';
  if (!run) return null;
  const T = tr.app.doc.timeline, shots = T.shots.flatMap((x, k) => (x.end_ms > e.t0 && x.start_ms < e.t1 ? [{ t0: x.start_ms, t1: x.end_ms, tags: [...new Set(shotActIds(T, k))] }] : []));
  return referenceRecord({ project: proj, runsFile: proj ? runsPath(proj) : '', mediaHash: tr.app.doc.media?.hash?.value || '', run, t0: e.t0, t1: e.t1, struck: e.struck,
    points: scriptOf(tr.app, 'stroke').map((q) => [q.at, q.pos]), axis: 'stroke', tags: shots.flatMap((x) => x.tags), shots });
}
/** Enter: write the record to <data folder>/references/<name>.json. -> its path | null. */
export async function saveReference(tr) {
  const rec = referenceOf(tr), be = tr.app.backend, dir = await tr.refDir();
  if (!rec) return null;
  if (!dir || typeof be?.writeText !== 'function') { tr.app.toast('References are saved by the app (its data folder)', 'warn'); return null; }
  if (!rec.project) { tr.app.toast('Save the project first: a reference points at its .pawproj and .pawruns', 'warn'); return null; }
  try {
    if (typeof be.makeDir === 'function') await be.makeDir(dir);
    const path = dir + (dir.includes('\\') ? '\\' : '/') + referenceName(rec);
    await be.writeText(path, JSON.stringify(rec, null, 1));
    tr.refEdit = null;
    const kept = Math.round((rec.t1 - rec.t0 - rec.struck.reduce((x, [a, b]) => x + b - a, 0)) / 100) / 10;
    tr.app.toast(`Reference saved: ${kept} s kept of run #${tr.run(rec.run)?.n ?? '?'}${tr.runsDirty ? ' (save the project too: the run must be in its .pawruns)' : ''}`, 'quiet');
    tr.app.usage?.note('tracking:reference', { run: rec.run, t0: rec.t0, t1: rec.t1, struck: rec.struck.length });
    await loadReferences(tr);
    return path;
  } catch (err) { tr.app.toast('Could not save the reference: ' + (err?.message || err), 'error'); return null; }
}
/** This video's saved records (by media hash, else by project) -> refList. */
async function loadReferences(tr) {
  const be = tr.app.backend, dir = await tr.refDir();
  if (!dir || typeof be?.listDir !== 'function') { tr.refList = []; return []; }
  const hash = tr.app.doc.media?.hash?.value || '', proj = tr.app.doc.project?.path || '', out = [];
  try {
    if (!(await be.exists(dir))) { tr.refList = []; return []; }
    for (const f of await be.listDir(dir, { ext: '.json' })) {
      try { const rec = referenceClean(JSON.parse(await be.readText(f.path))); if (rec && ((hash && rec.mediaHash === hash) || (proj && rec.project === proj))) out.push({ path: f.path, rec }); } catch { /* not a record */ }
    }
  } catch { /* no folder yet */ }
  tr.refList = out.sort((x, y) => x.rec.t0 - y.rec.t0);
  return tr.refList;
}
/** Remove a saved record (its file). */
export async function removeReference(tr, path) {
  try { await tr.app.backend.remove(path); tr.app.toast('Reference removed', 'quiet'); } catch (err) { tr.app.toast('Could not remove the reference: ' + (err?.message || err), 'error'); }
  return loadReferences(tr);
}
/** paw-e3i A/B: while the current shot has Smart stroke on, its points without it (the run recomposed with smart /
 *  strokes off there) as the preview ghost 'smart-ab', so both show over each other in the script lane. paw-89bd: only
 *  on a shot the owner switched on by hand in this session (smartABRun), not on every new run arriving with it on. */
export function publishSmartAB(tr) {
  const i = tr.currentScene, s = tr.scenes[i], d = s ? tr.shotDerive(i) : null, r = d?.smart ? tr.smartABRun(i) : null;
  void tr.runs; void tr.links;
  if (tr.fuseLive) return;   // paw-o60v.2: a fusion drag between rests: the A/B follows at the rest
  untrack(() => {
    const app = tr.app, rest = (app.doc.ghosts || []).filter((g) => g.id !== SMART_AB);
    let script = [];
    if (r) {
      const off = { ...d }; delete off.smart; delete off.strokes;
      const p = channelPatch(r, r.channel, tr.channelFit, tr.links, { aspect: tr.aspect, derives: runDerives(r, derivesT(tr), { t0: s.start_ms, t1: s.end_ms, derive: off }), flips: tr.flipsOf(r), ...renormOf(tr, r) });
      script = pointsList(p.points0).filter((q) => q.at >= s.start_ms && q.at < s.end_ms);
    }
    const cur = (app.doc.ghosts || []).find((g) => g.id === SMART_AB), key = JSON.stringify(script);
    if ((!cur && !script.length) || (cur && cur.key === key)) return;
    app.doc.ghosts = script.length ? [...rest, { id: SMART_AB, key, name: 'Without Smart stroke', color: '#9AA3B2', axis: app.doc.activeAxis, script, visible: true, source: { kind: 'bridge-preview' } }] : rest;
  });
}
/** Smart stroke on shot i (fused parts + new strokes) on / off: one undo step. paw-lji3: off is kept (false), so it sticks
 *  on a run that arrived with it on. */
export function setSmart(tr, i, on) {
  const r = tr.deriveRun(i), s = tr.scenes[i];
  if (on && r && s) tr._smartHand = new Set(tr._smartHand).add(`${r.id}@${s.start_ms}`);   // paw-89bd: the A/B ghost may show
  // a source that is what Smart decided (Fused on, the link's channel off: offFlow writes it so) moves with the toggle; a
  // source he picked otherwise wins over Smart, as it always did
  const d = r && tr.shotDerive(i, r.id), was = r && trackSource(tr, r, i, d), now = r && trackSource(tr, r, i, { smart: !!on });
  tr.setDerive(i, { smart: !!on, ...(d?.source && d.source === was && was !== now ? { source: now } : {}) }, { scope: tr.deriveScope, label: on ? 'Smart stroke on' : 'Smart stroke off' });
}
/** Shot i's strokes sit on a measured level (fusion's depth chip seats them: lib/depth-seat.js). */
function seatedAt(tr, i) { return !!tr.fuseInfo(i)?.depth?.used; }
/** Shot i's Where for run id: {level ('off' | 'auto' | 'knots'; unset: auto where seated, else off), knots [[ms, pos]], dc, attackMs}. */
export function whereOf(tr, i, id = tr.deriveRun(i)?.id) {
  const st = tr.shotDerive(i, id)?.strokes || {};
  return { level: st.level ?? (seatedAt(tr, i) ? 'auto' : 'off'), knots: st.knots || [], dc: st.dc ?? WHERE.dc, attackMs: st.attackMs ?? WHERE.attackMs };
}
/** What a click on Where's level chip m writes. A lit chip he set goes off again, as Size's do: nothing left, so a shot on the tracker's own
 *  points plays them again (owner, 2026-12-26: after "center" nothing took him back). null: m is the level already, nobody set it. */
export function levelPatch(tr, i, m, id = tr.deriveRun(i)?.id) {
  const own = tr.shotDerive(i, id)?.strokes?.level;
  if (own === m) return { level: undefined, knots: null };
  return own == null && m === 'auto' && whereOf(tr, i, id).level === 'auto' ? null : { level: m };
}
/** '' or why shot i's Where moves nothing (level m given: why that level is off). */
export function whereBlock(tr, i, id = tr.deriveRun(i)?.id, m = null) {
  const r = tr.run(id);
  if (!tr.scenes[i]) return 'Put the playhead inside a shot';
  if (!r) return 'No run plays this shot';
  const st = tr.shotDerive(i, id)?.strokes;
  if (st?.range === 'ott' && (st.ott ?? OTT.depth) >= 1) return 'ott 100 %: every stroke full';
  if (m === 'auto' && !seatedAt(tr, i)) return tr.sceneSignal(r, i) === 'fused' ? 'needs a depth chip' : 'needs Fused';
  return '';
}
/** Shot i's strokes options for run id patched (a key set to undefined / null or to its default: back to the default; none
 *  left: no strokes options, so a shot on the sidecar's points plays them again). commit false: a drag's preview. One undo step. */
export function setStrokes(tr, i, patch, { commit = true, label = 'Strokes', id = tr.deriveRun(i)?.id, scope = 'shot' } = {}) {
  const all = { ...(tr.shotDerive(i, id)?.strokes || {}), ...patch }, out = {};
  for (const [k, v] of Object.entries(all)) out[k] = v == null || v === STROKE_DEFAULT[k] ? undefined : v;
  const next = tr.setDerive(i, { strokes: Object.values(out).some((v) => v !== undefined) ? out : null }, { commit, label, run: id, scope });
  if (commit) tr.app.usage?.note('tracking:strokes', { shot: i, keys: Object.keys(patch) });
  return next;
}
/** Delete the selected knot (tracking.knotDelete); the last one sets the level back to its default. */
export function deleteKnot(tr, sel = tr.knotSel) {
  const knots = sel ? tr.whereOf(sel.i, sel.id).knots : [];
  if (!knots[sel?.j]) return;
  tr.knotSel = null;
  const rest = knots.filter((_, j) => j !== sel.j);
  tr.setStrokes(sel.i, rest.length ? { level: 'knots', knots: rest } : { level: undefined, knots: null }, { id: sel.id, label: 'Where: knot removed' });
}
/** paw-89bd: shot i's run when Smart stroke was switched on there by hand in this session (the gray "Without Smart
 *  stroke" ghost compares against it), else null: a new run arrives with it on (paw-lji3) and shows no ghost. */
export function smartABRun(tr, i) {
  const r = tr.deriveRun(i), s = tr.scenes[i];
  return r && s && tr._smartHand.has(`${r.id}@${s.start_ms}`) ? r : null;
}
/** paw-rnv1: shot i's characters drawn on twos / threes (lib/held.js) in its run scene: {text (plain words, '' = none
 *  found), on (the retime applies), own (chosen on this shot)} | null (no run). */
export function heldAt(tr, i) {
  const r = tr.deriveRun(i), s = tr.scenes[i];
  if (!r || !s || r.restored) return null;
  const k = Math.max(0, sceneAt(r.scenes || [], (s.start_ms + s.end_ms) / 2)), d = tr.shotDerive(i, r.id);
  const sc = heldScenes(r, tr.aspect).find((x) => x.k === k);
  return { text: heldText(sc?.chars, (w) => (w.startsWith('sem_') ? partLabel(w.slice(4)) : whoName(w))), on: heldOn(d), own: typeof d?.held === 'boolean' };
}
/** Why the run point at `at` exists, as a short phrase for the script lane's hover ('' when no strokes-step run made a
 *  point there): the run linked to the shot at `at`, else the selected run. */
export function pointWhyText(tr, at) {
  const k = sceneAt(tr.scenes, at), r = (k >= 0 ? tr.deriveRun(k) : null) || tr.selected, w = tr.whyAt(r, at);
  return w ? `from the run: ${WHY_SHORT[w] || w}` : '';
}
/** paw-cfaz: nothing that writes (Save / Publish / Export / pack: lib/finish.js finalAxes through app.beforeWrite; Bake)
 *  reads a drag's preview (flip, derive, Detail, fusion): every one is dropped and the runs recompose
 *  without them, now. -> true when one was set. */
export function dropPreviews(tr) {
  if (!(tr.flipPreview || tr.derivePreview || tr.detailPreview || tr.detailDraft || tr.fuseLive || tr.run(tr._owed))) return false;
  fuseMade(tr);   // (a release on its way is composed below, there and then)
  tr.flipPreview = null;
  tr.cancelDerive();
  tr._deriveKeys.clear();   // every run composes again (a run composed straight from a preview has no key of it)
  rederive(tr);
  tr.syncFills();
  return true;
}
/** The area an area override set from shot i covers: the I-O range, else the loop under the playhead; null when there is
 *  none, it misses shot i's action run (read.js runOf) or there is no shot i. */
export function detailArea(tr, i) {
  const app = tr.app, now = playheadFrameStart(app.player), T = timelineOf(app), k = T.shots[i] ? runOf(T, i) : null;
  const r = app.doc.range || (app.doc.loops || []).find((l) => now >= l.t0 && now < l.t1);
  if (!k || !r) return null;
  const t0 = Math.round(r.t0), t1 = Math.round(r.t1);
  return t1 > t0 && t1 > T.shots[k[0]].start_ms && t0 < T.shots[k[1]].end_ms ? { t0, t1 } : null;
}
/** The span `level` means on shot i: null (the default), the shot, or the area (null when there is none). */
function detailSpan(tr, i, level) { const s = tr.scenes[i]; return !s || level === 'scene' ? null : level === 'shot' ? { t0: s.start_ms, t1: s.end_ms } : tr.detailArea(i); }
/** The setting shown at `level` on shot i: the override there if one covers it all, else what it inherits. */
export function detailShown(tr, i, level = tr.detailLevel) {
  if (!tr.scenes[i]) return null;
  const det = tr.detailDraft ?? tr.app.doc.detail, d = detailClean(det), sp = detailSpan(tr, i, level);
  if (!sp) { const { shape, sens } = detailSpans(det)[0]; return { shape, sens, own: !!d?.shape }; }
  const o = (d?.spans || []).findLast((x) => x.t0 <= sp.t0 && x.t1 >= sp.t1), m = detailAt(det, (sp.t0 + sp.t1) / 2);
  return o ? { shape: o.shape, sens: o.sens, own: o.t0 === sp.t0 && o.t1 === sp.t1 } : { shape: m.shape, sens: m.sens, own: false };
}
/**
 * Set the Detail at `level` on shot i (setting null = clear there: back to what it inherits). commit false = a drag's
 * live step (detailDraft); true = one undo step. Only the Detail changes: the shots keep the path their
 * points come from, and so their turns (paw-otoh: it used to turn the strokes step on, which re-made every stroke). ->
 * whether anything changed.
 */
export function setDetailAt(tr, i, level, setting, { commit = true, span = undefined } = {}) {
  const sp = span !== undefined ? span : detailSpan(tr, i, level);
  if (level === 'area' && !sp) return false;
  const det = tr.app.doc.detail, next = setDetailIn(det, sp, setting);   // Task 2.4: the document's Detail (null span: its default)
  if (!commit) { tr.detailDraft = next; return true; }
  tr.detailPreview = null; tr.detailDraft = null;
  if (next === det) return false;
  const where = sp ? (level === 'shot' ? 'shot' : 'area') : 'default';
  tr.app.transact(setting ? `Detail: ${SHAPE_NAMES[setting.shape] || setting.shape} (${where})` : `Detail: back to the default (${where})`, () => { tr.app.doc.detail = next; });
  tr.app.usage?.note('tracking:detail', { shot: i, level: where, shape: setting?.shape ?? 'clear', sens: setting?.sens ?? null });
  return true;
}
/** The overrides that meet shot i's action run (read.js runOf), whole: [{t0, t1, shape, sens, shot (the shot whose times
 *  they have exactly, else -1)}]. */
export function detailOverrides(tr, i) {
  const T = timelineOf(tr.app), r = runOf(T, i);
  if (!r) return [];
  const t0 = T.shots[r[0]].start_ms, t1 = T.shots[r[1]].end_ms;
  return tr.allDetailOverrides.filter((s) => s.t1 > t0 && s.t0 < t1).map((s) => ({ ...s, shot: T.shots.findIndex((x) => x.start_ms === s.t0 && x.end_ms === s.t1) }));
}
/** An anchor of pos at the playhead's frame; the same kind there again takes it off. One undo step. depth: the stroke is fully in / out there
 *  (the shot's scale follows); without it the anchor marks where a stroke turns. */
export function anchorAt(tr, pos, t = playheadFrameStart(tr.app.player), { depth = false } = {}) {
  const app = tr.app, at = rangeAt(tr.runRanges, t), half = at && tr.cutOf(at.run), r = putAnchor(tr.scenes, t, pos, (app.player.frameMs || 1000 / 30) / 2, half && [half.t0 ?? null, half.t1 ?? null], depth);
  if (!r) { app.toast('Anchors go on a shot: put the playhead on a frame inside one', 'warn'); return false; }
  const like = { pos, turn: !depth && pos !== 50 }, word = anchorWord(like), n = shotAnchors(r.list[r.shot]).length, key = app.commands?.keysFor?.(anchorCmd(like))?.[0] || '';
  const id = (at && tr.run(at.run) ? at.run : tr.deriveRun(r.shot)?.id);
  app.transact(r.did === 'remove' ? `Anchor removed (${word})` : `Anchor: ${word}`, () => { app.doc.shots = r.list; });
  app.usage?.note('tracking:anchor', { pos, depth, did: r.did, shot: r.shot, n });
  const fused = !!id && tr.shotSource(tr.run(id), r.shot) === 'fused';   // the run playing at the anchor's frame
  // paw-tymw: anchors act per section and change nothing where the automatic mix already agrees (paw-ze8n): composed now
  // (the effect then finds it done), so the toast says when this one changed nothing, and why
  // (any other source: its points are held to the anchors, lib/anchors.js anchorPoints, paw-d9t29)
  let why = '';
  if (r.did !== 'remove' && fused) { rederive(tr); why += anchorEffect(tr.fuseInfo(r.shot, tr.run(id))?.anchors, t, (app.player.frameMs || 1000 / 30) / 2); }
  app.toast(r.did === 'remove' ? `Anchor taken off (${n} left on shot ${shotLabel(tr.scenes, r.shot)})` : `${word[0].toUpperCase() + word.slice(1)} at ${fmtTime(t)} · ${n} anchor${n === 1 ? '' : 's'} on shot ${shotLabel(tr.scenes, r.shot)}${why}${key ? ` · ${key} here again takes it off` : ''}`, 'quiet');
  return true;
}
/** Anchor a ({ms, pos}) moved to toMs (frame-snapped, inside its shot): commit false = a drag's step (the fused trace follows,
 *  no history), true = one undo step. null toMs = removed. */
export function moveAnchor(tr, a, toMs, { commit = true } = {}) {
  const ms = toMs == null ? null : tr.app.player.snap(toMs), list = anchorMoved(tr.scenes, a, ms);
  if (!commit) { tr.detailPreview = list; liveDrag(tr, null); return; }
  tr.detailPreview = null; liveEnd(tr);
  if (list === tr.scenes || JSON.stringify(list) === JSON.stringify(tr.scenes)) return;
  tr.app.transact(ms == null ? `Anchor removed (${anchorWord(a)})` : `Anchor moved (${anchorWord(a)})`, () => { tr.app.doc.shots = list; });
}
/** Fully in ('hilt') / fully out ('out') at the playhead's frame: the depth of the shot; the same there again takes it off. An anchor that says
 *  a depth, on the lane; the Shaft source has its own two marks (the shaft's calibration, on its strip). */
export function depthAt(tr, kind, t = playheadFrameStart(tr.app.player)) {
  const r = tr.shaftRun(t), i = tr.scenes.findIndex((s) => s.start_ms <= t && s.end_ms > t), src = r && i >= 0 ? tr.shotSource(r, i) : null;
  const mark = src ? tr.shotDerive(i, r.id)?.shaft?.[kind] : null;
  if (mark != null && Math.abs(mark - t) <= (tr.app.player.frameMs || 1000 / 30) / 2) { tr.setDerive(i, { shaft: { [kind]: undefined } }, { label: 'Depth mark removed' }); return true; }
  if (src === 'shaft') { tr.markShaft(kind, t); return true; }
  return anchorAt(tr, kind === 'hilt' ? 0 : 100, t, { depth: true });
}
/** Anchor a says a depth as well (on), or marks its turn alone: one undo step. */
export function setAnchorDepth(tr, a, on) {
  tr.app.transact(on ? 'Anchor: sets the depth too' : 'Anchor: marks the turn alone', () => { tr.app.doc.shots = depthSet(tr.scenes, a, on); });
}
/** Every anchor of shot i off: one undo step. */
export function clearAnchors(tr, i) {
  const s = tr.scenes[i];
  if (!s?.anchors) return;
  const { anchors: _, ...rest } = s;   // eslint-disable-line no-unused-vars
  tr.app.transact('Anchors of the shot removed', () => { tr.app.doc.shots = tr.scenes.map((x, k) => (k === i ? rest : x)); });
}
/** The span Simplify acts on: the selected points (3 or more), else the selected shots, else the current scene. */
function simplifyScope(tr) {
  const app = tr.app, sel = app.doc.selection, ats = sel?.axis === app.doc.activeAxis ? [...(sel.ats || [])] : [];
  if (ats.length >= 3) return { t0: Math.min(...ats), t1: Math.max(...ats), what: `${ats.length} selected points` };
  const L = tr.scenes, sh = (tlFor(tr.app).shots || []).filter((k) => L[k]);
  if (sh.length) return { t0: L[sh[0]].start_ms, t1: L[sh[sh.length - 1]].end_ms, what: sh.length === 1 ? 'the selected shot' : `${sh.length} selected shots` };
  const i = tr.currentScene, r = i >= 0 ? runOf(tr.app.doc.timeline, i) : null;
  return r ? { t0: L[r[0]].start_ms, t1: L[r[1]].end_ms, what: 'this action' } : null;
}
/** The active axis with [t0, t1] simplified to the Detail there. Tracked strokes stay as they are: Detail makes their points, live. (Written, they
 *  became a Patch over the shot, and no setting of the run and no new track showed under it: owner 2026-12-26.) */
function simplified(tr, t0, t1) {
  const cur = scriptOf(tr.app), out = simplifyTo(tr, cur, t0, t1), live = out === cur ? [] : tr.liveSpansOn(tr.app.doc.activeAxis).filter((s) => s.kind === 'run' && s.t0 <= t1 && s.t1 > t0);
  if (!live.length) return out;
  const on = (p) => live.some((s) => p.at >= s.t0 && p.at < s.t1), next = [...out.filter((p) => !on(p)), ...cur.filter(on)].sort((a, b) => a.at - b.at);
  return next.length === cur.length && next.every((p, i) => p.at === cur[i].at && p.pos === cur[i].pos) ? cur : next;
}
function simplifyTo(tr, cur, t0, t1) {
  return simplifyScript(cur, t0, t1, shapeAt({ shapes: detailSpans(tr.app.doc.detail, t0, t1 + 1) }), { minIntervalMs: STROKES.minIntervalMs, maxSpeed: STROKES.maxSpeed });
}
/** Show the preview (a ghost) for the scope. -> the preview or null (nothing to do). */
export function simplifyPreview(tr, scope = simplifyScope(tr)) {
  const app = tr.app;
  if (!scope) { app.toast('Simplify: select points or shots first', 'quiet'); return null; }
  const cur = scriptOf(app), next = simplified(tr, scope.t0, scope.t1);
  const n0 = cur.filter((p) => p.at >= scope.t0 && p.at <= scope.t1).length, n1 = next.filter((p) => p.at >= scope.t0 && p.at <= scope.t1).length;
  if (next === cur) { app.toast(`Simplify: ${scope.what} already fit this detail (tracked strokes already play at it; its sensitivity sets how many points they get)`, 'quiet'); tr.simplify = null; return null; }
  tr.simplify = { t0: scope.t0, t1: scope.t1, what: scope.what, axis: app.doc.activeAxis, n0, n1 };
  app.toast(`Simplify ${scope.what}: ${n0} → ${n1} points (the gold ghost)`, 'quiet', { action: { label: 'Use', run: () => tr.simplifyAccept() } });
  return tr.simplify;
}
/** Write the simplified points (recomputed from the axis as it is now): one undo step. -> points written. */
export function simplifyAccept(tr) {
  const s = tr.simplify, app = tr.app;
  if (!s) return 0;
  tr.simplify = null;
  const cur = scriptOf(app, s.axis), next = s.axis === app.doc.activeAxis ? simplified(tr, s.t0, s.t1) : cur;
  if (next === cur) return 0;
  app.edit(`Simplify to this detail (${s.what})`, s.axis, next);
  app.usage?.note('tracking:simplify', { n0: s.n0, n1: s.n1 });
  return next.length;
}
export function publishSimplify(tr) {
  const s = tr.simplify, app = tr.app;
  void app.doc.axes; void app.doc.timeline; void app.doc.activeAxis;
  untrack(() => {
    const rest = (app.doc.ghosts || []).filter((g) => g.id !== SIMPLIFY);
    const script = s ? simplified(tr, s.t0, s.t1).filter((p) => p.at >= s.t0 && p.at <= s.t1) : [];
    const cur = (app.doc.ghosts || []).find((g) => g.id === SIMPLIFY), key = JSON.stringify(script);
    if ((!cur && !script.length) || (cur && cur.key === key)) return;
    app.doc.ghosts = script.length ? [...rest, { id: SIMPLIFY, key, name: 'Simplified to the detail', color: '#E0B04A', axis: s.axis, script, visible: true, source: { kind: 'bridge-preview' } }] : rest;
  });
}

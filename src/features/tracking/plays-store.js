// plays-store.js -- the tracking store's part that decides what plays on an axis: the bridges and fills between shots, the run
// ranges (which run plays where: lib/run-ranges.js), the segments and the live script made of them (lib/plays.js, lib/script-of.js),
// Bake and Unbake. Functions of the store (tr); its state and $derived fields are on the class (tracking.svelte.js).
import { playheadFrameStart } from '../../lib/lane.js';
import { pointsList, sceneAt } from '../../lib/runs.js';
import { tlFor } from '../timeline/state.svelte.js';
import { normalize, lowerBound, posAt } from '../../lib/core/script.js';
import { bridgeRuns, bridgeScript, holdScript, afterScript, easeScript, REST, fillSpans, fillScript } from '../../lib/scenes-continue.js';
import { markLabel, behaviorOf } from '../timeline/families.js';
import { baseAt } from '../timeline/marks.js';
import { restEnding, shotView, shotSkip, repositionsIn, heldSpansIn, silentSpansIn, idleSpansIn, runOf } from '../timeline/read.js';
import { deriveOf } from '../../lib/rederive.js';
import { detailSpans } from '../../lib/detail.js';
import { shapeAt, layoutOf, dressScript } from '../../lib/stroke-shape.js';
import { STROKES } from '../../lib/strokes.js';
import { acceptGhost } from './accept.js';
import { liveSpans, composeLive, bakeSpans, unbakeRanges, hasIn, emptyIn, unmarkEmpty, clipEmpty } from '../../lib/script-of.js';
import { keptBaked } from '../../lib/autorange-env.js';
import { putRange, moveEnd, removeRange, playsAll } from '../../lib/run-ranges.js';
import { segmentsOf, heardOf, whyOf } from '../../lib/plays.js';
import { cleanMicroOpts } from '../../app/settings.svelte.js';
import { liveFx, insertionScript, isPushFx, fxParams, PULSED } from '../../lib/fx.js';
import { xorFlips } from '../../lib/polarity.js';
import { isAxesGhost } from './axes-derive.js';
import { shotLabel } from '../timeline/shots.js';
import { rederive } from './signal-store.js';

/** paw-x7w7: two live span lists equal by content (scripts by identity first: a ghost keeps its script while it does not change). */
const sameSpans = (a, b) => a.length === b.length && a.every((s, k) => s.t0 === b[k].t0 && s.t1 === b[k].t1 && s.kind === b[k].kind && s.id === b[k].id
  && (s.script === b[k].script || (s.script.length === b[k].script.length && s.script.every((p, j) => p.at === b[k].script[j].at && p.pos === b[k].script[j].pos))));

export function bridgesOn(tr, axis) {
  const T = tr._committed(), sc = T.shots, base = tr.app.doc.axes[axis] || [], out = [];
  const fl = axis === 'stroke' ? tr.fills : tr.fillsOn(axis), filled = (t0, t1) => fl.some((f) => f.t0 < t1 && f.t1 > t0);
  for (const f of fl) if (f.script.length) out.push({ t0: f.t0, t1: f.t1, script: f.script, mode: 'fill', fill: f.mode });
  const has = (s, t0, t1) => { const k = lowerBound(s, t0); return k < s.length && s[k].at < t1; };
  // paw-v45s: the run that plays in shot i on this axis (run ranges decide, paw-1ysd; a project before ranges: its links'
  // ranges; one with points there first). Shot links alone missed every range-played shot: a knotting over tracked shots
  // built its push / knot-in bridge over the runs (the walk: a hold at rest, the knot, a flat tie to the cut)
  const segs = tr.segmentsOn(axis);
  const runIn = (i) => { const ps = segs[i].filter((x) => x.g); return (ps.find((x) => x.by !== 'nopoints') || ps[0])?.g || null; };
  const src = (i) => { const l = whole(tr, runIn(i)); return has(base, sc[i].start_ms, sc[i].end_ms) || !l ? base : l.script || []; };
  const linked = (k0, k1) => { for (let k = k0; k <= k1; k++) if (runIn(k)) return true; return false; };
  // paw-2lp7.4: bridgeRuns = the continuations, one-sided where the action ends at a cut or at the video's edge
  for (const { a, b0, b1, c, internal } of bridgeRuns(T)) {
    const t0 = sc[b0].start_ms, t1 = sc[b1].end_ms, A = a >= 0 ? src(a) : [], C = c >= 0 ? src(c) : [];
    if (internal.length || has(base, t0 + 1, t1) || filled(t0, t1)) continue;   // ponytail: a span with an internal view is not bridged at all (its motion is tracked); per-cutaway bridges inside it if mixed spans show up
    const hold = sc.slice(b0, b1 + 1).every((_, k) => shotView(T, b0 + k) === 'blank');
    let script = linked(b0, b1) ? [] : bridgeScript(A, C, t0, t1, { from: a >= 0 ? sc[a].start_ms : t0, to: c >= 0 ? sc[c].end_ms : t1, mode: hold ? 'hold' : 'carry' });
    if (!hold) script = dress(tr, script, [A, C], t0, t1);
    if (script.length) out.push({ t0, t1, script, mode: hold ? 'hold' : 'carry' });
  }
  // the last point of scene i-1 / the first of scene i+1 (their own points or linked run), else null
  const lastOf = (i) => { if (i < 0) return null; const s = src(i), k = lowerBound(s, sc[i].end_ms) - 1; return k >= 0 && s[k].at >= sc[i].start_ms ? s[k].pos : null; };
  const firstOf = (i) => { if (i >= sc.length) return null; const s = src(i), k = lowerBound(s, sc[i].start_ms); return k < s.length && s[k].at < sc[i].end_ms ? s[k].pos : null; };
  // the script reaches past both ends of s (baked points, or a run playing a shot before and one after): the live modifier
  // shapes it there; a bridge as well would be the knot twice
  const before0 = (s) => (base.length && base[0].at <= s.start_ms) || sc.some((x, i) => x.end_ms <= s.start_ms && runIn(i));
  const after0 = (s) => (base.length && base[base.length - 1].at >= s.end_ms) || sc.some((x, i) => x.start_ms >= s.end_ms && runIn(i));
  const fx = liveFx(tr.app.doc.fx), spans = (s) => before0(s) && after0(s);
  const pushOf = (s) => fx.find((x) => (isPushFx(x) || (x.kind === 'knotting' && x.params?.mode === 'single')) && x.t0 < s.end_ms && x.t1 > s.start_ms);
  const insertion = (s, before) => {
    const e = pushOf(s);
    if (axis === 'stroke' && spans(s)) return [];   // the live modifier does it on the stroke itself (lib/finish.js): not twice
    return insertionScript(s.start_ms, s.end_ms, e.t0, e.t1, { kind: e.kind, params: e.params, from: before ?? REST });
  };
  const open = (k) => !filled(sc[k].start_ms, sc[k].end_ms) && !has(base, sc[k].start_ms + 1, sc[k].end_ms) && !runIn(k);
  const stOf = (i) => (shotView(T, i) === 'offscreen' ? null : restEnding(T, i));   // a carried cutaway is bridged, not generated
  for (let i = 0; i < sc.length; i++) {
    const s0 = sc[i], st = stOf(i), blank = shotView(T, i) === 'blank', ins = !blank && !st && !!pushOf(s0);
    if ((!blank && !st && !ins) || !open(i) || out.some((b) => b.t0 <= s0.start_ms && b.t1 >= s0.end_ms)) continue;
    // scenes contain shots: an insertion / structure scene of several shots is generated ONCE over them (one push, one
    // hold); a blank is a shot's own view (held per shot)
    let j = i;
    if (!blank) while (j + 1 < sc.length && runOf(T, j + 1) === runOf(T, j) && shotView(T, j + 1) !== 'blank' && stOf(j + 1) === st && !!pushOf(sc[j + 1]) === ins && open(j + 1)) j++;
    const s = j > i ? { ...s0, end_ms: sc[j].end_ms } : s0;
    const before = lastOf(i - 1), next = firstOf(j + 1);
    const script = ins ? insertion(s, before) : blank ? (before ?? next) == null ? [] : holdScript(s.start_ms, s.end_ms, { level: before ?? next, end: next })
      : st === 'after' ? afterScript(s.start_ms, s.end_ms)
        : holdScript(s.start_ms, s.end_ms, { start: st === 'intro' ? null : before, level: REST, end: st === 'outro' ? null : next });
    if (script.length) out.push({ t0: s.start_ms, t1: s.end_ms, script, mode: ins ? 'insertion' : blank ? 'hold' : st });
    i = j;
  }
  // owner Dec 18: a held base (read.js heldSpansIn: Presenting) where no run plays, no points and no fill: a hold at rest as an
  // Idle's, from the level before to the level after (the run's points at its edges inside the shot, else the shots around). A
  // Throbbing / Winking over it that swells (goes up) has no room at rest: the hold sits its amount lower, so its pulses play
  const room = (t0, t1) => Math.max(0, ...fx.filter((e) => PULSED.has(e.kind) && e.t0 < t1 && e.t1 > t0).map((e) => fxParams(e)).filter((p) => p.dir === 'swell').map((p) => +p.amount || 0));
  const plays = (i, t0, t1) => segs[i].some((p) => p.g && p.t0 < t1 && p.t1 > t0 && has(p.g.script || [], Math.max(t0, p.t0), Math.min(t1, p.t1)));
  sc.forEach((s, i) => {
    // paw-t09g: an Idle over part of the shot rests there the same way
    for (const [t0, t1, mode] of [...heldSpansIn(T, s.start_ms, s.end_ms).map((x) => [...x, 'held']), ...idleSpansIn(T, s.start_ms, s.end_ms).map((x) => [...x, 'idle'])]) {
      if (has(base, t0 + 1, t1) || filled(t0, t1) || out.some((b) => b.t0 < t1 && b.t1 > t0) || plays(i, t0, t1)) continue;
      const p = src(i), k = lowerBound(p, t0), j = lowerBound(p, t1);
      const before = k > 0 && p[k - 1].at >= s.start_ms ? p[k - 1].pos : t0 === s.start_ms ? lastOf(i - 1) : null;
      const next = j < p.length && p[j].at < s.end_ms ? p[j].pos : t1 === s.end_ms ? firstOf(i + 1) : null;
      const script = holdScript(t0, t1, { start: before, level: Math.max(0, REST - room(t0, t1)), end: next });
      if (script.length) out.push({ t0, t1, script, mode });
    }
  });
  // paw-2lp7.1: a positioning range (read.js repositionsIn): one slow move from where the script is before it to the first
  // stroke's start after it (the run's own points there are left out: runs-channel.js channelPatch). Only where the axis
  // has no points inside: the owner's points there never change. Neighbors: the shot's points (src), else a visible run
  // ghost over the shot; none before it in the shot: the shot before's last point, none after: the next shot's first
  const own = (i) => { const s = src(i); return has(s, sc[i].start_ms, sc[i].end_ms) ? s : tr.ghosts.find((g) => g.source?.kind === 'tracker' && g.visible !== false && (g.axis ?? 'stroke') === axis && has(g.script || [], sc[i].start_ms, sc[i].end_ms))?.script || s; };
  // paw-d9pz: one range across cuts is split per shot (withPositioning); its pieces that meet at a cut ease ONCE over the
  // whole extent, each piece its slice of that one curve (not each from the same start: a drop at every cut)
  const pieces = [], picked = (i, t0, t1) => segs[i].some((p) => p.pick && p.by === 'run' && p.t0 < t1 && p.t1 > t0 && has(p.g.script, Math.max(t0, p.t0), Math.min(t1, p.t1)));   // his Use here plays through it
  sc.forEach((s, i) => { for (const [t0, t1] of repositionsIn(T, s.start_ms, s.end_ms)) if (!has(base, t0 + 1, t1) && !filled(t0, t1) && !out.some((b) => b.t0 < t1 && b.t1 > t0) && !picked(i, t0, t1)) pieces.push({ t0, t1, i }); });
  for (let a = 0, b; a < pieces.length; a = b + 1) {
    for (b = a; b + 1 < pieces.length && pieces[b + 1].i === pieces[b].i + 1 && pieces[b + 1].t0 === pieces[b].t1;) b++;
    const P = pieces[a], Q = pieces[b], p = own(P.i), q = own(Q.i), k = lowerBound(p, P.t0), j = lowerBound(q, Q.t1);
    const curve = easeScript(P.t0, Q.t1, k > 0 && p[k - 1].at >= sc[P.i].start_ms ? p[k - 1].pos : lastOf(P.i - 1), j < q.length && q[j].at < sc[Q.i].end_ms ? q[j].pos : firstOf(Q.i + 1));
    if (!curve.length) continue;
    for (let m = a; m <= b; m++) {
      const { t0, t1 } = pieces[m], mid = curve.filter((x) => x.at > t0 && x.at < t1);
      // at a cut the piece ends / starts on the curve's level there, so a short piece between two curve points still moves
      const head = m > a && !(mid[0]?.at === t0 + 1) ? [{ at: t0 + 1, pos: Math.round(posAt(curve, t0 + 1)) }] : [];
      const tail = m < b && !(mid.at(-1)?.at === t1 - 1) ? [{ at: t1 - 1, pos: Math.round(posAt(curve, t1 - 1)) }] : [];
      const script = [...head, ...mid, ...tail];
      if (script.length) out.push({ t0, t1, script, mode: 'positioning' });
    }
  }
  return out.sort((x, y) => x.t0 - y.t0);
}
/** Generated strokes over [t0, t1] dressed like the points around them (paw-uiu, paw-e82: lib/stroke-shape.js
 *  layoutOf / dressScript): their midpoint / hold layout, where the Detail there allows it. */
function dress(tr, script, sides, t0, t1, ctx = 10000) {
  if (script.length < 3) return script;
  const near = (s) => s.filter((p) => (p.at >= t0 - ctx && p.at <= t0) || (p.at >= t1 && p.at <= t1 + ctx));
  return dressScript(script, layoutOf(sides.map(near)), shapeAt({ shapes: detailSpans(tr.app.doc.detail, t0, t1 + 1) }), { minGapMs: STROKES.minIntervalMs });
}
/** The fills for `axis` (see fills). 'timing' (paw-b26): its own points are the span's linked run's (else the run
 *  covering it), the signal the owner picked under the run. */
export function fillsOn(tr, axis) {
  const T = tr._committed(), sc = T.shots, base = tr.app.doc.axes[axis] || [], clean = cleanMicroOpts(tr.app.settings);
  const inS = (s, i) => { const k = lowerBound(s, sc[i].start_ms); return k < s.length && s[k].at < sc[i].end_ms; };
  const src = (i) => {
    if (!sc[i] || inS(base, i)) return base;
    const l = whole(tr, tr.ghost(tr.shotRun(i)?.id));   // paw-m477k: the run that plays the shot (its ranges)
    if (l && (l.axis ?? 'stroke') === axis) return l.script || [];
    return tr.ghosts.find((g) => g.visible !== false && (g.axis ?? 'stroke') === axis && inS(g.script || [], i))?.script || base;
  };
  const same = (a, b) => a.length === b.length && a.every((p, k) => p.at === b[k].at && p.pos === b[k].pos);
  return fillSpans(T).map(({ lo, hi, a, c, mode }) => {   // a, c: the nearest shots around that are not filled (paw-sxu)
    const t0 = sc[lo].start_ms, t1 = sc[hi].end_ms;
    const own = mode === 'timing' ? ownPoints(tr, lo, hi, axis) : null;
    let { script, need } = fillScript(src(a), src(c), t0, t1, { mode, from: sc[a]?.start_ms, to: sc[c]?.end_ms, own });
    script = dress(tr, script, [src(a), src(c)], t0, t1);
    if (script.length && same(acceptGhost(base, script, { range: { t0, t1 }, mode: 'replace', clean }).script, base)) script = [];
    return { lo, hi, a, c, t0, t1, mode, script, need };
  });
}
/** paw-m477k: ghost g with a split run's halves joined back into the one line the run played (each half's ghost is
 *  clipped at the cut: a reader of one half lost the other's turns). Not a split run: g as it is. */
function whole(tr, g) {
  const id = (x) => (isAxesGhost(x) ? x.source.runId : x.id), of = g && tr.cutOf(id(g))?.of, ax = g?.axis ?? 'stroke';
  if (of == null) return g;
  const all = tr.ghosts.filter((x) => (x.axis ?? 'stroke') === ax && tr.cutOf(id(x))?.of === of).flatMap((x) => x.script || []).sort((p, q) => p.at - q.at);
  return { ...g, script: all.filter((p, k) => !k || p.at !== all[k - 1].at) };
}
/** Shots lo..hi's tracked points on `axis`: each shot's linked run ghost, else the run covering it (deriveRun). */
function ownPoints(tr, lo, hi, axis) {
  const out = [];
  for (let k = lo; k <= hi; k++) {
    const s = tr.scenes[k], l = whole(tr, tr.ghost(tr.shotRun(k)?.id)), r = !l && tr.deriveRun(k), g = l || (r && tr.ghost(r.id));
    if (!s || !g || (g.axis ?? 'stroke') !== axis) continue;
    for (const p of g.script || []) if (p.at >= s.start_ms && p.at < s.end_ms) out.push(p);
  }
  return out;
}
/** Ranges written (one undo step). The first write of a project before ranges starts from the links' ranges. play {run,
 *  ranges [{t0, t1}]}: that run now plays there, so those ranges come out of the baked-empty spans on its axes in the same
 *  step (paw-68kqx). */
export function setRanges(tr, next, label = 'Run range', play = null, cuts = null) {
  const app = tr.app, cur = app.doc.runRanges, be = app.doc.bakedEmpty, empty = play?.ranges.length ? clipEmpty(be, axesOf(tr, play.run), play.ranges) : be;
  if (next === cur && empty === be && !cuts) return;
  app.transact(label, () => { if (next !== cur) app.doc.runRanges = next; if (empty !== be) app.doc.bakedEmpty = empty; if (cuts) app.doc.runCuts = cuts; });
  app.usage?.note('tracking:ranges', { label, n: next?.length ?? 0 });
}
/** paw-05cg: a project from before ranges with no shots played (and Save / Export / Publish wrote) the run selected in the
 *  Runs list. At open (project.svelte.js #resume, once the selection is back) it gets ranges once from what reopening it
 *  played: runId (the run the resume entry selects) over what it tracked, else nothing; from then on only ranges decide.
 *  Not an undo step and not a change (the output is the same); the next save writes them. */
export function adoptOldRanges(tr, runId = '') {
  const d = tr.app.doc;
  if (d.runRanges != null || tr.scenes.length > 1 || tr.links.length || !tr.ghosts.some((g) => g.source?.kind === 'tracker')) return;   // one shot without links: as a video opens now
  const ext = runId && tr.ghost(runId) && tr.runExtent(runId);
  d.runRanges = ext ? putRange([], { run: runId, t0: Math.round(ext.t0), t1: Math.round(ext.t1), layer: 0 }) : [];
}
/** The stored list to edit (a project before ranges: its links' ranges, materialized). */
export function rangesToEdit(tr) { return tr.app.doc.runRanges ?? tr._linkRanges; }
/** The time the run piece's controls read with no piece selected: the playhead, held inside the selected shot (the current
 *  scene, tlFor scene) when it is outside it. The row, Adjust, the flip button and the Inspector then name one shot (Dec 17: shot 11
 *  selected and the playhead two frames before its cut, the row's fusion pad wrote shot 10 while Adjust edited shot 11). */
export function ctlTime(tr) {
  const t = playheadFrameStart(tr.app.player), s = tr.scenes[tlFor(tr.app).scene];
  return !s || (t >= s.start_ms && t < s.end_ms) ? t : t < s.start_ms ? s.start_ms : s.end_ms - 1;
}
/** What is heard on the stroke, [segments] per shot (lib/plays.js heardOf): the segments the script is composed from with the bridges
 *  that play laid over them. The run strip, the Inspector and the Runs panel read what plays, and why, from it. */
export function heard(tr) {
  const T = tr._committed(), fills = (tr.liveOf('stroke')?.spans || []).filter((x) => x.kind === 'fill');
  return shotsOrWhole(tr).map((s, i) => heardOf(tr.segmentsOn('stroke')[i], fills.filter((f) => f.t0 < s.end_ms && f.t1 > s.start_ms), repositionsIn(T, s.start_ms, s.end_ms)));
}
/** The stretches where a range's run is not heard: Map range id -> [segments, each with why: [why, what he can do], can: Use here plays it]. */
export function silent(tr) {
  const m = new Map();
  tr.heard.forEach((l, i) => { for (const x of l) if (x.rid && x.by !== 'run') m.set(x.rid, [...(m.get(x.rid) || []), { ...x, can: tr.canPlay(x), why: tr.whyHere(x, i) }]); });
  return m;
}
/** Why segment x of shot i plays what it plays, in words (lib/plays.js whyOf). */
export function whyHere(tr, x, i) {
  const T = tr._committed(), s = shotsOrWhole(tr)[i], r = tr.run(x.run), at = baseAt(T.marks, x.t0, T.dur)?.mark, acts = x.by === 'held' || (x.by === 'moving' && behaviorOf(at) === 'positioning');
  return whyOf(x, { run: r ? `#${tr.noOf(r)}` : tr.nameOf(x.run), tag: acts ? markLabel(at) || at?.tag || '' : '', part: x.t0 > Math.round(s.start_ms) || x.t1 < Math.round(s.end_ms), can: tr.canPlay(x),
    own: hasIn(tr.app.doc.axes.stroke, x.t0, x.t1), cut: s.cutaway ?? null, muted: shotSkip(T, i).startsWith('cutaway: muted') });
}
/** Run id plays over [t0, t1) (trims / splits what was there). -> the new range. */
export function useRun(tr, id, t0, t1, label = 'Use run here') {
  if (!tr.ghost(id) || !(t1 > t0)) return null;
  const r = { run: id, t0: Math.round(t0), t1: Math.round(t1), layer: 0, pick: true }, cur = rangesToEdit(tr);
  const T = tr._committed(), still = silentSpansIn(T, r.t0, r.t1).length > 0 || repositionsIn(T, r.t0, r.t1).length > 0;   // over a hold or a slow move only his pick plays
  const next = playsAll(still ? cur.filter((x) => x.pick === true) : cur, id, r.t0, r.t1) ? tr.app.doc.runRanges : putRange(cur, r);   // it plays there already: no range write (paw-68kqx)
  tr.setRanges(next, label, { run: id, ranges: [r] });
  if (still) rederive(tr);   // the run composed with its points there, at once
  return (next || cur).find((x) => x.run === id && x.t0 <= r.t0 && x.t1 >= r.t1) || null;
}
/** A range a track or a fill takes: no undo step (the run is none), and folded into every state the history holds
 *  (history.rebase), so undoing an earlier range edit never drops it. Already playing all of it: nothing written. */
export function takeRange(tr, id, t0, t1, { unEmpty = false, pick = false } = {}) {
  const r = { run: id, t0: Math.round(t0), t1: Math.round(t1), layer: 0, ...(pick ? { pick } : {}) };
  if (unEmpty && r.t1 > r.t0) dropEmpty(tr, id, [r]);   // paw-68kqx: a track's range (a fill's is taken where nothing was emptied)
  if (!(r.t1 > r.t0) || playsAll(rangesToEdit(tr), id, r.t0, r.t1)) return;
  tr.app.doc.runRanges = putRange(rangesToEdit(tr), r);
  const links = tr._linkRanges;   // a state from before ranges: its links' ranges (as they are now) with this one in
  tr.app.history?.rebase?.('runRanges', (v) => putRange(Array.isArray(v) ? v : links, r));
  tr.app.history?.markDirty?.();
}
/** paw-68kqx: a track put run `id` to play over ranges [{t0, t1}]: they come out of the baked-empty spans on its axes, else
 *  nothing would play. No undo step (a track is none): folded into every state the history holds, as takeRange's range, so a
 *  baked-empty span only an undo or a redo still holds never comes back over the new run. */
function dropEmpty(tr, id, ranges) {
  const d = tr.app.doc, axes = axesOf(tr, id), fn = (v) => clipEmpty(v, axes, ranges), next = fn(d.bakedEmpty);
  tr.app.history?.rebase?.('bakedEmpty', fn);
  if (next === d.bakedEmpty) return;
  d.bakedEmpty = next;
  tr.app.history?.markDirty?.();
}
/** The axes run `id` has a script for: its ghost's and its axes ghosts' (deriveAxes). */
export function axesOf(tr, id) { return new Set(tr.ghosts.filter((g) => g.id === id || (isAxesGhost(g) && g.source.runId === id)).map((g) => g.axis ?? 'stroke')); }
/** One end of a range moved (end 0 / 1), never past what its run tracked (its ghost's points). */
export function moveRangeEnd(tr, rid, end, t, { label = `Resize ${tr.pieceNo(rid)} ${end ? 'end' : 'start'}` } = {}) {
  const cur = rangesToEdit(tr), r = cur.find((x) => x.id === rid), ext = r && tr.editExtent(r.run);
  if (!r || !ext) return;
  const next = moveEnd(cur, rid, end, t, { lo: ext.t0, hi: ext.t1, minMs: Math.max(1, Math.round(tr.app.player?.frameMs || 33)) }), n = next.find((x) => x.id === rid);
  // paw-68kqx: what the end now reaches over plays (a baked-empty span there is cut back)
  const gained = n ? [{ t0: n.t0, t1: Math.min(n.t1, r.t0) }, { t0: Math.max(n.t0, r.t1), t1: n.t1 }].filter((x) => x.t1 > x.t0) : [];
  // the end's own piece baked (an edit or a Ctrl+X there): baked goes per piece (liveSpans), so grown into one piece the gained
  // part went silent with it. The dragged range is the gained part (its handle stays where he dropped it, a second drag moves
  // it on) and the baked piece is split off as a range of its own: the run plays where it reaches, the baked part stays as it was.
  const g = gained[0], out = g && bakedAt(tr, r, end) ? putRange(putRange(removeRange(cur, rid), { run: r.run, t0: r.t0, t1: r.t1, layer: r.layer | 0 }), { ...r, t0: g.t0, t1: g.t1 }) : next;
  const cuts = n ? cutsPast(tr, r.run, end, end ? n.t1 : n.t0) : null;
  tr.setRanges(out, label, { run: r.run, ranges: gained }, cuts);
  if (cuts) tr.syncShelf();
}
/** Where range ends may take run id: what it tracked (runExtent); a split half anywhere its run tracked, short of the far end
 *  of the half next to it (its cut follows the end: cutsPast). */
export function editExtent(tr, id) {
  const c = tr.cutOf(id), r = c && tr.run(id), s = r ? normalize(pointsList(r.points)) : [];
  if (!s.length) return tr.runExtent(id);
  const { prev, next } = halvesBeside(tr, id), f = Math.max(1, Math.round(tr.app.player?.frameMs || 33));
  return { t0: prev ? (prev[1].t0 ?? s[0].at) + f : s[0].at, t1: next ? (next[1].t1 ?? s.at(-1).at + 1) - f : s.at(-1).at + 1 };
}
/** The halves of split run id's run on each side of it: [id, cut] | null. */
function halvesBeside(tr, id) {
  const cuts = tr.app.doc.runCuts || {}, c = cuts[id], o = Object.entries(cuts).filter(([k, x]) => k !== id && x.of === c.of);
  const prev = o.filter(([, x]) => x.t1 != null && (c.t1 == null || x.t1 < c.t1)).sort((a, b) => b[1].t1 - a[1].t1)[0] || null;
  const next = o.filter(([, x]) => x.t0 != null && (c.t0 == null || x.t0 > c.t0)).sort((a, b) => a[1].t0 - b[1].t0)[0] || null;
  return { prev, next };
}
/** doc.runCuts with split half id's cut moved out to t when its range end (0 / 1) went past it, and the half beside it giving
 *  way, each line kept over where its half plays (cuts sit on points; the halves share the segment over t) -> cuts | null. */
function cutsPast(tr, id, end, t) {
  const c = tr.cutOf(id), r = c && tr.run(id);
  if (!r || (end ? c.t1 == null || t <= c.t1 : c.t0 == null || t >= c.t0)) return null;
  const s = normalize(pointsList(r.points)), up = (s.find((p) => p.at >= t) || s.at(-1)).at, down = (s.findLast((p) => p.at <= t) || s[0]).at;
  const cuts = { ...tr.app.doc.runCuts }, { prev, next } = halvesBeside(tr, id);
  if (end) { cuts[id] = { ...c, t1: up }; if (next) cuts[next[0]] = { ...next[1], t0: Math.max(next[1].t0, down) }; }
  else { cuts[id] = { ...c, t0: down }; if (prev) cuts[prev[0]] = { ...prev[1], t1: Math.min(prev[1].t1, up) }; }
  return cuts;
}
/** Is range r's piece at its end (0 / 1) baked on an axis its run plays: points in it, or a baked-empty span over it? */
function bakedAt(tr, r, end) {
  const t = end ? r.t1 - 1 : r.t0, s = shotsOrWhole(tr).find((x) => t >= x.start_ms && t < x.end_ms);
  const a = Math.max(r.t0, Math.round(s?.start_ms ?? r.t0)), b = Math.min(r.t1, Math.round(s?.end_ms ?? r.t1));
  return [...axesOf(tr, r.run)].some((ax) => hasIn(tr.app.doc.axes[ax], a, b) || emptyIn(emptyOn(tr, ax), a, b));
}
/** Range rid (or [t0, t1) of it) played the other way round: its run's stretches toggled there (xor; one undo step). */
export function invertRange(tr, rid, t0 = null, t1 = null) {
  const R = tr.runRanges.find((x) => x.id === rid), r = R && tr.run(R.run);
  if (!r?.scenes?.length) { tr.app.toast?.('Nothing to invert here', 'quiet'); return null; }
  const a0 = t0 ?? R.t0, b0 = t1 ?? R.t1;
  let list = tr.flipsOf(r), any = false;
  for (const s of r.scenes) { const a = Math.max(a0, s.start_ms, r.range.start), b = Math.min(b0, s.end_ms, r.range.end); if (b > a) { list = xorFlips(list, a, b); any = true; } }
  return any ? tr.setRunFlips(r.id, list, { label: 'Flip a run piece' }) : null;
}
/** What run id tracked: [first point, last point + 1) of its ghost, else its range. */
export function runExtent(tr, id) {
  const g = tr.ghost(id), s = g?.script;
  if (s?.length) return { t0: s[0].at, t1: s[s.length - 1].at + 1 };
  const r = tr.run(id);
  return r ? { t0: r.range.start, t1: r.range.end } : null;
}
/** The live spans on `axis` (script-of.js liveSpans): the stroke and every axis that has a lane. */
export function liveSpansOn(tr, axis) {
  const app = tr.app, base = app.doc.axes[axis] || [];
  if (axis !== 'stroke' && !(axis in app.doc.axes)) return [];
  const bridges = axis === 'stroke' ? tr.bridges : [], empty = emptyOn(tr, axis);
  // no shots: the ranges over the whole timeline (paw-05cg: never the Runs list's selection; adoptOldRanges)
  const segs = tr.segmentsOn(axis);
  return liveSpans({ shots: shotsOrWhole(tr), base, runOf: (i) => segs[i].filter((x) => x.by === 'run'), bridges, empty });
}
/** paw-q8jh: axis's baked-empty spans (doc.bakedEmpty). */
export function emptyOn(tr, axis) { return (tr.app.doc.bakedEmpty || []).filter((m) => m.axis === axis); }
/** The shots; none: one shot over the whole timeline (the run ranges decide what plays there). */
export function shotsOrWhole(tr) { return tr.scenes.length ? tr.scenes : [{ start_ms: 0, end_ms: Math.max(tr.app.durationMs || 0, ...tr.runRanges.map((r) => r.t1)) }]; }
export function segmentsFor(tr, axis) {
  const T = tr._committed(), ranges = tr.runRanges, gs = tr.ghosts, base = tr.app.doc.axes[axis] || [], empty = emptyOn(tr, axis);   // paw-3ga3: read once, not per shot
  const ghostOf = (id) => { const g = gs.find((x) => x.id === id) || null; return g && (g.axis ?? 'stroke') !== axis ? gs.find((x) => isAxesGhost(x) && x.source.runId === g.id && x.axis === axis) || null : g; };
  return shotsOrWhole(tr).map((s) => segmentsOf(s, { ranges, base, empty, ghostOf, held: silentSpansIn(T, s.start_ms, s.end_ms), chosen: (r) => !!deriveOf(s, r.run)?.source })
    .map((x) => { const join = x.g && tr.cutOf(x.run)?.of; return join != null ? { ...x, join } : x; }));
}
const NO_POINTS = Object.freeze([]);   // one array: an axis with nothing baked is the same base each time, so the memo below holds (a new [] made a
// new script on every key press, and G / S / R / E, which place only on the script they started from, dropped the edit)
/** Every axis's live script ($derived): Map axis -> {script, spans} | null. */
export function liveAll(tr) {
  const m = new Map(), ck = JSON.stringify(cleanMicroOpts(tr.app.settings));
  for (const axis of new Set(['stroke', ...Object.keys(tr.app.doc.axes)])) {
    const base = tr.app.doc.axes[axis] || NO_POINTS, spans = tr.liveSpansOn(axis), c = tr._liveMemo.get(axis);
    if (c && c.base === base && c.ck === ck && sameSpans(c.spans, spans)) { m.set(axis, c.out); continue; }
    const r = spans.length ? composeLive(base, spans, JSON.parse(ck)) : null, out = r?.spans.length ? r : null;
    tr._liveMemo.set(axis, { base, ck, spans, out });
    m.set(axis, out);
  }
  return m;
}
/** paw-40ps: shot s's pieces whose run has points there on `axis`: [{t0, t1, run, state: 'baked' (the axis has points in
 *  it, or it is baked empty) | 'live'}]. A project before ranges: one piece, the whole shot. */
function pieceStates(tr, i, axis) { return tr.segmentsOn(axis)[i].filter((x) => x.g && x.by !== 'nopoints').map((x) => ({ t0: x.t0, t1: x.t1, run: x.g.id, state: x.by === 'run' ? 'live' : 'baked' })); }
/** Shot i on `axis`: 'baked' (the axis has points in it and no piece of it is live), 'live' (a run, fill... plays there),
 *  '' (neither). canUnbake: a piece is baked and its run still has points there. pieces: pieceStates (the Scenes row
 *  draws each piece's line). */
export function bakeState(tr, i, axis = tr.app.doc.activeAxis) {
  const s = shotsOrWhole(tr)[i];   // paw-j89h: no shots: 0 = the whole video (as bake / unbake scope it)
  if (!s) return { state: '', canUnbake: false, pieces: [] };
  const base = tr.app.doc.axes[axis] || [], pieces = pieceStates(tr, i, axis), run = (pieces[0]?.run ?? tr.segmentsOn(axis)[i].find((x) => x.g)?.g.id) || '';
  const canUnbake = pieces.some((p) => p.state === 'baked'), livePiece = pieces.some((p) => p.state === 'live');
  if (!livePiece && (hasIn(base, s.start_ms, s.end_ms) || emptyIn(emptyOn(tr, axis), s.start_ms, s.end_ms))) return { state: 'baked', canUnbake, run, pieces };
  return { state: (tr.liveOf(axis)?.spans || []).some((x) => x.t0 < s.end_ms && x.t1 > s.start_ms) ? 'live' : '', canUnbake, run, pieces };
}
/** The shots a Bake / Unbake scope names: {shots: [i]} | {run: id} | {all: true} | {range: {t0, t1}} | none = the selected
 *  shots (timeline), else the I/O range, else the shot under the playhead. -> [{t0, t1}] time ranges. */
function bakeScope(tr, scope = {}) {
  if (scope.all) return [{ t0: -Infinity, t1: Infinity }];
  const sc = tr.scenes, of = (ks) => ks.filter((k) => sc[k]).map((k) => ({ t0: sc[k].start_ms, t1: sc[k].end_ms }));
  if (Array.isArray(scope.shots)) return of(scope.shots);
  if (scope.range?.t1 > scope.range?.t0) return [scope.range];
  if (scope.run) return null;   // by run id (below)
  const tl = tlFor(tr.app);
  if (tl.shots?.length) return of(tl.shots);
  const r = tr.app.doc.range;
  if (r?.t1 > r?.t0) return [r];
  const k = sceneAt(sc, playheadFrameStart(tr.app.player));
  return k >= 0 ? of([k]) : sc.length ? [] : [{ t0: -Infinity, t1: Infinity }];
}
/** Bake: the live points in scope become permanent (doc.axes, what Accept wrote before), on every axis, one undo step.
 *  -> the number of live spans baked. */
export function bake(tr, scope = {}) {
  tr.dropPreviews();   // paw-cfaz
  const app = tr.app, ranges = bakeScope(tr, scope), axes = [...new Set(['stroke', ...Object.keys(app.doc.axes)])], writes = [];
  const hit = (s) => (ranges ? ranges.some((r) => s.t0 < r.t1 && s.t1 > r.t0) : s.id === scope.run || s.id?.startsWith(scope.run + '~'));
  for (const axis of axes) {
    const live = tr.liveOf(axis), spans = (live?.spans || []).filter(hit), base = app.doc.axes[axis] || [];
    const next = bakeSpans(base, live, spans);
    if (next !== base) writes.push([axis, next, spans]);
  }
  if (!writes.length) { app.toast?.('Nothing live to bake here', 'quiet'); return 0; }
  // paw-vhcd: counted in shots (one shot carried by three run pieces is one shot), else in spans
  const all = writes.flatMap((w) => w[2]), n = all.length, inShots = !!tr.scenes.length && all.every((s) => s.shot >= 0);   // paw-40ps: no shots: spans
  const units = inShots ? [...new Set(all.map((s) => s.shot))] : [...new Set(all.map((s) => s.t0))];
  const what = scope.all ? 'the script' : scope.run ? (tr.ghost(scope.run)?.name || 'the run') : inShots && units.length === 1 ? `shot ${shotLabel(tr.scenes, units[0])}` : `${units.length} ${inShots ? 'shot' : 'span'}${units.length === 1 ? '' : 's'}`;
  app.transact(`Bake ${what}`, () => { for (const [axis, next] of writes) app.doc.axes = { ...app.doc.axes, [axis]: next }; });
  app.usage?.note('tracking:bake', { spans: n, axes: writes.map((w) => w[0]).join(','), scope: scope.all ? 'all' : scope.run ? 'run' : 'shots' });
  return n;
}
/** Unbake: the baked points of the pieces in scope go where their run still has points, so the run plays there live
 *  again (paw-40ps: per piece; a project before ranges: per shot); one undo step. -> the number of shots unbaked. */
export function unbake(tr, scope = {}) {
  const app = tr.app, ranges = bakeScope(tr, scope), writes = [], ks = new Set();
  let empty = app.doc.bakedEmpty || [];
  for (const axis of [...new Set(['stroke', ...Object.keys(app.doc.axes)])]) {
    const spans = [], base = app.doc.axes[axis] || [];
    shotsOrWhole(tr).forEach((s, k) => {
      for (const p of pieceStates(tr, k, axis)) {
        const inScope = ranges ? ranges.some((r) => p.t0 < r.t1 && p.t1 > r.t0) : p.run === scope.run || p.run.startsWith(scope.run + '~');
        if (inScope && p.state === 'baked') { spans.push(p); ks.add(k); }
      }
    });
    const next = unbakeRanges(base, spans);
    if (next !== base) writes.push([axis, next]);
    empty = unmarkEmpty(empty, axis, spans);   // paw-q8jh: a piece baked empty plays its run again
  }
  const dropEmpty = empty !== (app.doc.bakedEmpty || []);
  if (!writes.length && !dropEmpty) { app.toast?.('No baked shot with a run here', 'quiet'); return 0; }
  const k0 = [...ks][0];
  app.transact(`Unbake ${!tr.scenes.length ? 'the script' : ks.size === 1 ? `shot ${shotLabel(tr.scenes, k0)}` : `${ks.size} shots`}`, () => { for (const [axis, next] of writes) app.doc.axes = { ...app.doc.axes, [axis]: next }; if (dropEmpty) app.doc.bakedEmpty = empty; const f = keptBaked(app.doc.finish, app.doc.axes.stroke); if (f !== app.doc.finish) app.doc.finish = f; });
  app.usage?.note('tracking:unbake', { shots: ks.size, axes: writes.map((w) => w[0]).join(',') });
  return ks.size;
}

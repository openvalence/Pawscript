// refdiff.js -- paw-2wtr / paw-hci9m: our script against a reference script, for the agreement strip under a lane.
//   - turns (util.js turns, 10 pos prominence) of both lines; direction first (card.py dir_video): turns paired ignoring kind
//     within 150 ms, more opposite than same = the whole reference is inverted, and it is diffed flipped;
//   - the reference's constant offset is removed: turns paired by kind within OFFSET_MS (500 ms), their median dt (ours -
//     reference) taken as a first guess, then refined the same way within 150 ms of it; it is added to every reference turn;
//   - then turns are paired one to one by kind within max(75 ms, 2 frames), closest first: a pair is matched, a reference
//     turn left over is missing in ours, one of ours left over is extra;
//   - only where the reference has points (its own span, split at gaps of COVER_GAP_MS or more): nothing is said elsewhere.
// Everything is on our time line (reference times + offset).
import { clipped, turns, median } from './util.js';
import { match } from './compare.js';

export const PAIR_MS = 150, OFF_MS = 75;
// ponytail: half a 1 s stroke; a reference further off than that pairs each turn with its neighbor's, and reads as all misses
export const OFFSET_MS = 500;
export const COVER_GAP_MS = 5000;   // ponytail: a fixed hole size; a reference with slower strokes than this reads as holes
const MIN_DIR = 4;   // paired turns needed before the reference is called inverted

/** The matching tolerance: 75 ms, or 2 frames when that is more. */
export const tolOf = (fps) => Math.max(OFF_MS, fps > 0 ? Math.round(2000 / fps) : 0);

const turnsOf = (script, minProm) => {
  const A = clipped(script), t = turns(A.at, A.pos, minProm);
  return { T: t.idx.map((i) => A.at[i]), K: t.kind };
};

/** Where a script has points: [[t0, t1]], split at gaps of COVER_GAP_MS or more. */
export function coverOf(script, shift = 0) {
  const out = [];
  for (let i = 0; i < script.length; i++) {
    const t = script[i].at + shift, last = out[out.length - 1];
    if (last && t - last[1] < COVER_GAP_MS) last[1] = t; else out.push([t, t]);
  }
  return out;
}

/**
 * refDiff(ours, ref, {fps}) -> { inverted, offsetMs, tol, cover: [[t0, t1]], events: [{at, kind 'match' | 'missing' | 'extra', dt?}] }
 * ours / ref: [{at, pos 0..100}]. events in time order, inside cover only; a match's dt = our time - the reference's (raw).
 */
export function refDiff(ours, ref, { minProm = 10, fps = 0 } = {}) {
  const c = turnsOf(ours, minProm), r = turnsOf(ref, minProm), z = (a) => a.map(() => 0);
  const dm = match(c.T, z(c.T), r.T, z(r.T), PAIR_MS);
  const same = dm.filter(([i, j]) => c.K[i] === r.K[j]).length;
  const inverted = dm.length >= MIN_DIR && same * 2 < dm.length;
  const rK = inverted ? r.K.map((k) => -k) : r.K;
  const medDt = (m) => (m.length ? median(m.map((p) => p[2])) : 0);
  const guess = medDt(match(c.T, c.K, r.T, rK, OFFSET_MS));
  const offsetMs = Math.round(guess + medDt(match(c.T, c.K, r.T.map((t) => t + guess), rK, PAIR_MS)));
  const tol = tolOf(fps), rT = r.T.map((t) => t + offsetMs), cover = coverOf(ref, offsetMs);
  const m = match(c.T, c.K, rT, rK, tol), usedC = new Set(m.map((p) => p[0])), usedR = new Set(m.map((p) => p[1]));
  const inCover = (t) => cover.some(([a, b]) => t >= a && t <= b);
  const events = [
    ...m.map(([i, j]) => ({ at: c.T[i], kind: 'match', dt: c.T[i] - r.T[j] })),
    ...rT.flatMap((at, j) => (usedR.has(j) ? [] : [{ at, kind: 'missing' }])),
    ...c.T.flatMap((at, i) => (usedC.has(i) || !inCover(at) ? [] : [{ at, kind: 'extra' }])),
  ].sort((a, b) => a.at - b.at);
  return { inverted, offsetMs, tol, cover, events };
}

/** The counts over [t0, t1] (the whole script by default): {matched, missing, extra, medianMs (ours - reference over the
 *  matched turns; null without any), inverted}. */
export function diffCounts(d, t0 = -Infinity, t1 = Infinity) {
  const ev = d.events.filter((e) => e.at >= t0 && e.at <= t1), n = (k) => ev.filter((e) => e.kind === k).length, dts = ev.filter((e) => e.kind === 'match').map((e) => e.dt);
  return { matched: dts.length, missing: n('missing'), extra: n('extra'), medianMs: dts.length ? Math.round(median(dts)) : null, inverted: d.inverted };
}

/** The strip's tooltip, 60 characters at most, "I-O: " first when inRange (the counts cover the I-O range). Long counts
 *  (thousands of turns) shorten it a word at a time: "ours" goes, then "matched" becomes "ok", then the offset is signed. */
export function countsText(s, inRange = false) {
  const m = Math.abs(s.medianMs || 0), side = s.medianMs > 0 ? 'late' : 'early';
  const forms = [[`${s.matched} matched`, `ours ${m} ms ${side}`], [`${s.matched} matched`, `${m} ms ${side}`], [`${s.matched} ok`, `${m} ms ${side}`],
    [`${s.matched} ok`, `${s.medianMs > 0 ? '+' : '-'}${m} ms`]];
  const say = ([hit, off]) => (inRange ? 'I-O: ' : '') + [hit, `${s.missing} missing`, `${s.extra} extra`, m ? off : '', s.inverted ? 'flipped' : ''].filter(Boolean).join(', ');
  return (forms.map(say).find((t) => t.length <= 60) ?? say(forms[forms.length - 1]).slice(0, 60));
}

/**
 * The strip: [{t0, t1, ok, ats}] over the cover. Each turn owns the time from the midpoint with the turn before it to the
 * midpoint with the turn after it; a matched turn's time is solid (ok), a missing or extra one's a gap (ats: its turns).
 * Neighbors that say the same are merged. A cover stretch with no turns at all is solid.
 */
export function stripSegs(d) {
  const out = [];
  for (const [a, b] of d.cover) {
    const ev = d.events.filter((e) => e.at >= a && e.at <= b);
    let s = null;
    for (let k = 0; k <= ev.length; k++) {
      if (k === ev.length) { if (s) s.t1 = b; else out.push({ t0: a, t1: b, ok: true, ats: [] }); break; }
      const e = ev[k], t0 = k === 0 ? a : (ev[k - 1].at + e.at) / 2;
      const ok = e.kind === 'match';
      if (s && s.ok === ok) { if (!ok) s.ats.push(e.at); continue; }
      if (s) s.t1 = t0;
      s = { t0: k === 0 ? a : t0, t1: b, ok, ats: ok ? [] : [e.at] };
      out.push(s);
    }
  }
  return out.filter((x) => x.t1 > x.t0 || !x.ok);
}

/** The theme series colors references take, in order (the stroke's own sky is left out). */
// yellow is the final line's color (lanes render T.machine), so it comes last
export const REF_SERIES = ['orange', 'green', 'pink', 'violet', 'vermilion', 'blue', 'lime', 'yellow'];
export const isRef = (g) => g?.source?.kind === 'reference';
/** The first series color no reference uses yet (all taken: they cycle). */
export function nextRefColor(ghosts = []) {
  const refs = ghosts.filter(isRef), used = new Set(refs.map((g) => g.color));
  return REF_SERIES.find((k) => !used.has(k)) ?? REF_SERIES[refs.length % REF_SERIES.length];
}

/** paw-2wtr: a reference ghost's own toggle ('visible' | 'diff'), that one only; any number of references can be diffed.
 *  -> the new ghosts list. */
export function refToggle(ghosts, id, key) {
  const g = ghosts.find((x) => x.id === id);
  if (!g) return ghosts;
  return ghosts.map((x) => (x === g ? { ...x, [key]: key === 'visible' ? x.visible === false : !x.diff } : x));
}

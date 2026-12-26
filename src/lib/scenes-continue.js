// scenes-continue.js -- "the action continues behind a cutaway", pure, on the timeline T (timeline/read.js). A continuation is a
// stretch of members (an internal view: the act itself, tracked; a cutaway the action carries through: bridged; a blank: a black /
// white screen, its bridge holds) between two visible shots of ONE action run, so the same act marked again is a tracker split,
// never joined. The bridge fills a carried cutaway with `follow` strokes carried from the turns on both sides (gen README). Shots
// with an ending (intro / idle / after / outro, read.js shotEnding) get a generated ghost the same way: holdScript (intro, idle,
// outro) or afterScript (after). Also: the shot fingerprints' times and distance, the timing fill, the internal-view tracker default.
import { GENERATORS, finish } from './gen/generators.js';
import { actionRuns, shotView, shotCarried } from '../features/timeline/read.js';
import { resolveSegment, CLIMAX_FIT } from './gen/recipes.js';
import { turns, turnsIn } from './edit/strokes.js';

const INTERNAL = (s) => !!s?.tags?.includes('internal');

const MEMBERS = new Set(['internal', 'offscreen', 'blank']);
/** Is shot i of T a member (an internal view, a carried cutaway, a blank)? */
const memberAt = (T, i) => MEMBERS.has(shotView(T, i));
/** The continuations of timeline T: each stretch of members strictly inside an action run (read.js actionRuns), {a, b0, b1, c,
 *  internal: [its internal views]} with a / c the visible shots around it. A stretch at a run's edge continues nothing. */
export function continuations(T) {
  const out = [];
  for (const [lo, hi] of actionRuns(T)) {
    for (let i = lo; i <= hi; i++) {
      if (!memberAt(T, i)) continue;
      let j = i;
      while (j < hi && memberAt(T, j + 1)) j++;
      if (i > lo && j < hi) out.push({ a: i - 1, b0: i, b1: j, c: j + 1, internal: Array.from({ length: j - i + 1 }, (_, k) => i + k).filter((k) => shotView(T, k) === 'internal') });
      i = j;
    }
  }
  return out;
}
/**
 * paw-2lp7.4: what the bridge fills on timeline T, {a, b0, b1, c, internal} with a / c = -1 for a side it does not read: every
 * continuation, then each run of carried cutaways no continuation holds (at the edge of its action run), from the visible shots
 * around it that exist, in its run or the next (both sides, as off-screen always was: reading only the action the shot sits in
 * lost on the owner's shots, experiments/cutaway/RESULTS.md); one-sided at the video's start or end. A one-sided bridge carries
 * that side's rate on.
 */
export function bridgeRuns(T) {
  const out = continuations(T), n = (T?.shots || []).length;
  const held = new Set(out.flatMap((x) => Array.from({ length: x.b1 - x.b0 + 1 }, (_, k) => x.b0 + k)));
  const off = (i) => shotCarried(T, i) && !held.has(i);
  for (let i = 0; i < n; i++) {
    if (!off(i)) continue;
    let j = i;
    while (j + 1 < n && off(j + 1)) j++;
    const a = i > 0 && !memberAt(T, i - 1) ? i - 1 : -1, c = j + 1 < n && !memberAt(T, j + 1) ? j + 1 : -1;
    if (a >= 0 || c >= 0) out.push({ a, b0: i, b1: j, c, internal: [] });
    i = j;
  }
  return out.sort((x, y) => x.b0 - y.b0);
}

// ---- fingerprints ----

/** Mean absolute difference of two fingerprints (0 = same picture, 1 = black vs white); NaN if one is missing. */
export function printDist(a, b) {
  if (!a || !b) return NaN;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}
/** Where a scene's fingerprints are taken: a little inside it (cuts and fades sit on the edges). -> [first, last] ms;
 *  k > 2: k times evenly from first to last (the crop matcher's frame set, paw-3uyu). */
export function printTimes(s, k = 2) {
  const inset = Math.min(120, (s.end_ms - s.start_ms) / 4), a = s.start_ms + inset, b = s.end_ms - inset;
  return Array.from({ length: k }, (_, i) => Math.round(a + ((b - a) * i) / (k - 1)));
}
// ---- the bridge ----

const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * mode 'hold' (a blank cutaway): holdScript at the last position of `before` (within contextMs), easing into the first
 * of `after`; [] when neither side has points. mode 'carry' (default, off-screen):
 * Strokes for a cutaway [t0, t1]: the `follow` generator with `carry` over the turns of `before` (inside [from, t0],
 * at most contextMs back) and of `after` (inside [t1, to]), depth = the median top / bottom there. The gap between
 * the last turn before and the first after is filled at the local rate with the parity that lands on that turn, so it
 * runs phase-continuous into A'; with no turns after, the rate is carried forward. -> Script strictly inside (t0, t1)
 * ([] when fewer than two turns are near or the gap is shorter than a stroke).
 */
export function bridgeScript(before, after, t0, t1, { from = -Infinity, to = Infinity, contextMs = 10000, maxSpeed = 450, minGapMs = 20, mode = 'carry' } = {}) {
  if (mode === 'hold') {   // the viewer sees nothing (a blank): ease to the level before, stay, ease into the level after
    const b = (before || []).filter((p) => p.at <= t0 && p.at >= Math.max(from, t0 - contextMs)), a = (after || []).filter((p) => p.at >= t1 && p.at <= Math.min(to, t1 + contextMs));
    const lvl = b.length ? b[b.length - 1].pos : a.length ? a[0].pos : null;
    return lvl == null ? [] : holdScript(t0, t1, { level: lvl, end: a.length ? a[0].pos : null, minGapMs });
  }
  const turns = [...turnsIn(before || [], Math.max(from, t0 - contextMs), t0), ...turnsIn(after || [], t1, Math.min(to, t1 + contextMs))];
  if (turns.length < 2 || !(t1 > t0)) return [];
  const tops = turns.filter((x) => x.kind === 'top').map((x) => x.pos), bots = turns.filter((x) => x.kind === 'bottom').map((x) => x.pos);
  const all = turns.map((x) => x.pos), hi = Math.round(tops.length ? median(tops) : Math.max(...all)), lo = Math.round(bots.length ? median(bots) : Math.min(...all));
  // gapFactor 1.5 / gapMinMs 800 (the schema's defaults are 3 / 1500): a short cutaway still gets its strokes
  const s = GENERATORS.follow.gen(t0, t1, { lo, hi, carry: true, gapFactor: 1.5, gapMinMs: 800, contextMs }, { turns, maxSpeed, minGapMs });
  return s.filter((p) => p.at > t0 && p.at < t1);
}

// ---- the bridge's one option: timing from the shot's own motion (paw-b26) ----
// paw-2lp7.4: the fills before / after / both are gone (one bridge: bridgeScript carries the action across, one-sided at an
// edge; measured on the owner's shots, experiments/cutaway/RESULTS.md). What is left of `fill` is the option 'timing' on an
// off-screen shot (or a cutaway under an action): tracked for its turn times only (an off-screen cut to a flapping dick:
// the timing is right there, the depth is not), the depth from the shots around it.
export const FILL_MODES = ['timing'];
/** Turns a side needs: three = two half-strokes, so a rate and a depth both come from it. */
export const FILL_MIN_TURNS = 3;
/** Runs of consecutive carried cutaways with the timing option on timeline T -> [{lo, hi, a, c, mode: 'timing'}]; a, c = the
 *  nearest shots before lo / after hi without it (-1 / shots.length when none). A timing cutaway with no action under it (muted,
 *  not bridged) does nothing. */
export function fillSpans(T) {
  const scenes = T?.shots || [], out = [], filled = (k) => scenes[k]?.cutaway === 'timing' && shotCarried(T, k);
  scenes.forEach((s, i) => {
    if (!filled(i)) return;
    const last = out[out.length - 1];
    if (last && last.hi === i - 1) last.hi = i; else out.push({ lo: i, hi: i, mode: 'timing' });
  });
  for (const f of out) {
    let a = f.lo - 1, c = f.hi + 1;
    while (a >= 0 && filled(a)) a--;
    while (c < scenes.length && filled(c)) c++;
    Object.assign(f, { a, c });
  }
  return out;
}
/** A side's turns -> {h (median half-stroke ms), hi, lo (median top / bottom)}. */
function sideOf(turns) {
  const d = turns.slice(1).map((x, i) => x.at - turns[i].at), tops = turns.filter((x) => x.kind === 'top').map((x) => x.pos), bots = turns.filter((x) => x.kind === 'bottom').map((x) => x.pos);
  const all = turns.map((x) => x.pos);
  return { h: Math.max(1, median(d)), hi: tops.length ? median(tops) : Math.max(...all), lo: bots.length ? median(bots) : Math.min(...all) };
}
const lerp = (a, b, f) => a + (b - a) * Math.min(1, Math.max(0, f));
/**
 * The timing option over [t0, t1]: the turns of `own` (the span's tracked points) keep their times and kinds; a top takes
 * the before side's median top (turns of `before` inside [from, t0], at most contextMs back) easing to the after side's
 * (`after` inside [t1, to]) across the span, a bottom the same, so both ends join without a jump; one side alone gives
 * both. -> {script (strictly inside (t0, t1)), need: '' | 'timing' (fewer than two turns of its own) | 'both' (no side with
 * FILL_MIN_TURNS turns)}.
 */
export function fillScript(before, after, t0, t1, { from = -Infinity, to = Infinity, contextMs = 10000, maxSpeed = 450, minGapMs = 20, own = null } = {}) {
  const tb = turnsIn(before || [], Math.max(from, t0 - contextMs), t0), ta = turnsIn(after || [], t1, Math.min(to, t1 + contextMs));
  const o = (own || []).filter((p) => p.at > t0 && p.at < t1), ps = o.map((p) => p.pos).sort((x, y) => x - y);   // its ends are turns too (the shot's first / last stroke)
  const T = o.length < 2 ? [] : turns(o, Math.max(4, 0.1 * (ps[Math.floor(0.95 * (ps.length - 1))] - ps[Math.floor(0.05 * (ps.length - 1))]))).map((x) => ({ at: o[x.i].at, kind: x.kind })), okB = tb.length >= FILL_MIN_TURNS, okA = ta.length >= FILL_MIN_TURNS;
  const need = T.length < 2 ? 'timing' : !okB && !okA ? 'both' : '';
  if (need || !(t1 > t0)) return { script: [], need };
  const B = okB ? sideOf(tb) : sideOf(ta), A = okA ? sideOf(ta) : B, f = (t) => (t - t0) / (t1 - t0);
  const keys = T.map((x) => ({ t: x.at, p: x.kind === 'top' ? lerp(B.hi, A.hi, f(x.at)) : lerp(B.lo, A.lo, f(x.at)) }));
  const hi = Math.max(...keys.map((x) => x.p)), lo = Math.min(...keys.map((x) => x.p));
  const s = finish(keys, t0, t1, { lo, hi, anchor: 'hi', shape: 'linear' }, { maxSpeed, minGapMs });
  return { script: s.filter((p) => p.at > t0 && p.at < t1), need: '' };
}

/** Rest = out (pos 100): the old idle recipe's hold (gen/recipes.js RECIPES.hold). */
export const REST = 100;
/**
 * A hold over [t0, t1]: from `start` (where the motion before it ends; null = none) ease to `level` over easeMs, stay,
 * then ease to `end` (where the motion after it starts; null = none) over the last easeMs. -> Script strictly inside
 * (t0, t1); [] when the span is shorter than 3 frames' worth (minGapMs x 3). Positions rounded.
 */
export function holdScript(t0, t1, { start = null, level = REST, end = null, easeMs = 600, minGapMs = 20 } = {}) {
  if (!(t1 - t0 >= 3 * minGapMs) || !Number.isFinite(level)) return [];
  const e = Math.min(easeMs, (t1 - t0) / 3), out = [], put = (at, pos) => { at = Math.round(at); if (at > t0 && at < t1 && (!out.length || at > out[out.length - 1].at)) out.push({ at, pos: Math.round(pos) }); };
  if (Number.isFinite(start) && Math.round(start) !== Math.round(level)) put(t0 + 1, start);
  put(t0 + e, level);
  put(t1 - e, level);
  if (Number.isFinite(end) && Math.round(end) !== Math.round(level)) put(t1 - 1, end);
  return out;
}
/**
 * paw-2lp7.1: a positioning range [t0, t1]: one slow move (smoothstep, a point every ~stepMs) from `from` (the level the
 * script is at before it; null = none: `to` held) to `to` (the first stroke's start level after it; null = none: `from` held).
 * No strokes. -> Script strictly inside (t0, t1); [] when neither level is known or the span is under 3 x minGapMs.
 */
export function easeScript(t0, t1, from, to, { stepMs = 400, minGapMs = 20 } = {}) {
  const a = Number.isFinite(from) ? from : to, b = Number.isFinite(to) ? to : from;
  if (!Number.isFinite(a) || !(t1 - t0 >= 3 * minGapMs)) return [];
  const n = Math.round(a) === Math.round(b) ? 1 : Math.max(2, Math.round((t1 - t0) / stepMs)), out = [];
  for (let k = 0; k <= n; k++) {
    const u = k / n, at = Math.round(t0 + 1 + u * (t1 - t0 - 2)), pos = Math.round(a + (b - a) * u * u * (3 - 2 * u));
    if (at > t0 && at < t1 && (!out.length || at > out[out.length - 1].at)) out.push({ at, pos });
  }
  return out;
}
/** The old afterglow recipe (gen/recipes.js KINDS.afterglow: slow, shallow strokes easing to rest) over the first
 *  CLIMAX_FIT.afterglowMs of [t0, t1], then a hold where it ends. -> Script strictly inside (t0, t1). */
export function afterScript(t0, t1, { maxMs = CLIMAX_FIT.afterglowMs } = {}) {
  if (!(t1 > t0)) return [];
  const r = resolveSegment({ kind: 'afterglow' }), te = Math.min(t1, t0 + maxMs);
  const s = r.gen(t0, te, r.params, {}).filter((p) => p.at > t0 && p.at < t1);
  if (s.length && te < t1 - 1) s.push({ at: Math.round(t1 - 1), pos: s[s.length - 1].pos });
  return s;
}

// ---- internal views: what tracks them ----
// An x-ray / cross-section shows the inserted part of the shaft inside the body: more mask pixels = deeper. SAM's
// `area` (mask pixels / frame) is oriented larger = higher = out (PROTOCOL.md), so the sign is flipped: pipe_invert true.
export const INTERNAL_TRACK = { tracker: 'sam2_mask', params: { primary: 'area', pipe_invert: true }, label: 'SAM · area' };
// describe.py LOCALIZABLE tags that box the shaft, best first; then the internal view itself (its box covers the x-ray)
const SHAFT_RUNGS = [['penis', '*_penis'], ['knot'], ['internal*', 'x-ray*', 'cross_section', 'cutaway_view']];
const like = (pat, n) => (pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : pat.startsWith('*') ? n.endsWith(pat.slice(1)) : n === pat);
/** describe -> the ROI box ({kind:'box', x, y, w, h}, 0..1) of the best-scoring shaft tag with a box on the first rung
 *  that has one (score >= minScore), else null. */
export function shaftBox(describe, minScore = 0.5) {
  const tags = (describe?.tags || []).filter((t) => t?.box?.length === 4 && t.score >= minScore).sort((a, b) => b.score - a.score);
  for (const rung of SHAFT_RUNGS) {
    const t = tags.find((x) => rung.some((p) => like(p, x.tag)));
    if (t) return { kind: 'box', x: t.box[0], y: t.box[1], w: t.box[2], h: t.box[3] };
  }
  return null;
}
/** The tracker an internal-view scene defaults to: {tracker, params, label, box (shaftBox | null)}; null for any other scene. */
export function defaultTrackerFor(scene, { internal = INTERNAL, minScore = 0.5 } = {}) {
  if (!scene || !internal(scene)) return null;
  return { ...INTERNAL_TRACK, params: { ...INTERNAL_TRACK.params }, box: shaftBox(scene.describe, minScore) };
}

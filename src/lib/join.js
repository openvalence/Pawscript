// join.js -- the Join modifier (paw-1292.9): how the stroke crosses a cut. One sits on EVERY cut by itself (virtual:
// built from the cuts each time, never stored), from the project's defaults (doc.finish.joins.all) and the owner's
// per-cut overrides (doc.finish.joins.at {[cutMs]: params}). An override follows its cut: a cut edit re-keys it onto the
// moved cut and puts it aside with a removed one till a cut comes back there (followCuts): never lost, never on a neighbor; a
// key a little off its cut (an older project) applies to the nearest cut within SNAP_MS; one with no cut near is dormant.
// What it replaces: the static stitching at cuts (runs-channel stitchPoints' level carry and midpoint insert, only on
// composed runs) and nothing at all on runs that play the sidecar's points (raw concatenation). The data edges, the
// warm-up wiggle after a cut and the half-stroke stubs are tidied here, on every cut, live.
//   tidy   drop the stub at the end of shot A (its last turns under 3/4 of A's stroke) and the warm-up at the start
//          of shot B (turns before B's first full-size stroke): no stray points, no half-strokes
//   match  amplitude matching: A's band (its last `strokes` strokes) and B's band (its first) meet at the cut on a band
//          `meet` of the way from A's to B's (0 = B takes A's depth, 1 = A takes B's), each side bending over its fade
//          (fadeL before the cut, fadeR after it); `match` scales how far (0 = each side keeps its own depth)
//   type   crossfade = the last turn of A onto the first of B, full-depth turns on the meeting band between them where
//          the shots turn there (paw-l2we5 gapTurns: never a shallow bump, never strokes made up over a ramp or a hold; two
//          same-kind ends get one turn halfway when a half-stroke fits); hold = A's last level held until B moves; hard = tidy only, no depth
//          matching; bridge = strokes through any gap at the two shots' own pace, on the meeting band
// Defaults (the owner: "match the next shot's depth to the previous one, or blend over N strokes"): B starts on A's
// depth (meet 0) and eases back to its own over fadeR (1.2 s, about 3-4 strokes); A is left alone (fadeL 0).
// Pure; points outside [cut - fadeL - reach, cut + fadeR + reach] come back as the same objects. pos 0 = deepest.
import { lowerBound } from './core/script.js';
import { baseTurns } from './fx.js';
import { clamp, median, allowedStep, DEFAULTS } from './gen/util.js';
import { frameLen } from './lane.js';

const N = (key, label, dflt, min, max, step, unit) => ({ key, label, type: 'number', default: dflt, min, max, step, ...(unit ? { unit } : {}) });
export const JOIN_TYPES = Object.freeze(['crossfade', 'hold', 'hard', 'bridge']);
export const JOIN = [
  { key: 'type', label: 'Join', type: 'choice', default: 'crossfade', choices: JOIN_TYPES },
  N('fadeL', 'Fade before the cut', 0, 0, 60000, 10, 'ms'), N('fadeR', 'Fade after the cut', 1200, 0, 60000, 10, 'ms'),
  N('meet', 'Depth meets at (0 = before, 1 = after)', 0, 0, 1, 0.01, 'x'), N('match', 'Depth matching', 1, 0, 1, 0.01, 'x'),
  { key: 'tidy', label: 'Clean up stray points and half-strokes', type: 'bool', default: true },
  { key: 'strokes', label: 'Strokes measured each side', type: 'int', default: 3, min: 1, max: 8, step: 1 },
];
/** An override keyed at this ms applies to the nearest cut within SNAP_MS (cuts move a frame or two when snapped). */
export const SNAP_MS = 1000;
/** How far a cut moves with no cut edit to re-key what hangs on it (followCuts): a frame snap, a re-Detect re-time, an undo
 *  across the frame grid. A fade edit applies this far off its cut; a cut put back this near one taken away gets its things back. */
export const DRIFT_MS = 100;
/** How far past its fades a join may tidy (the warm-up after a cut, the stub before it). */
const REACH = 4000;
/** A full-size stroke: at least this share of the side's median stroke (smaller ones at the cut are stubs / warm-up). */
const FULL = 0.75;

/** The params of a join: defaults < all < this cut's override; numbers held to the schema. */
export function joinParams(...layers) {
  const p = Object.fromEntries(JOIN.map((s) => [s.key, s.default]));
  for (const l of layers) for (const [k, v] of Object.entries(l || {})) if (v !== undefined && k in p) p[k] = v;
  for (const s of JOIN) {
    if (s.type === 'choice') { if (!s.choices.includes(p[s.key])) p[s.key] = s.default; }
    else if (s.type === 'bool') p[s.key] = !!p[s.key];
    else p[s.key] = Number.isFinite(p[s.key]) ? clamp(p[s.key], s.min, s.max) : s.default;
  }
  return p;
}

/** The cuts: every shot start after the first, where it touches the shot before. -> sorted ms. */
export function cutsOf(scenes = []) {
  const out = [];
  for (let i = 1; i < scenes.length; i++) if (Math.abs(scenes[i].start_ms - scenes[i - 1].end_ms) <= 1) out.push(Math.round(scenes[i].start_ms));
  return out;
}
/** The cut an override keyed at ms belongs to (nearest within tol), or null. */
export function cutFor(cuts, ms, tol = SNAP_MS) {
  let best = null;
  for (const c of cuts) if (Math.abs(c - ms) <= tol && (best == null || Math.abs(c - ms) < Math.abs(best - ms))) best = c;
  return best;
}
/** Each cut's override key (the nearest of those cutFor gives it): Map cut -> stored ms. */
function ownKeys(cuts, at) {
  const own = new Map();
  for (const k of Object.keys(at || {})) { const c = cutFor(cuts, +k); if (c != null && (!own.has(c) || Math.abs(+k - c) < Math.abs(own.get(c) - c))) own.set(c, +k); }
  return own;
}

/** paw-v5mu: where the cuts of a went in b (sorted ms, before and after a cut edit): Map cut -> its new ms, or null (gone).
 *  Cuts in both are left out. Nearest first, one to one, never across a cut that stayed, at most cap ms (Detect: a cut seen
 *  again is re-timed a little; one it takes away is not the next one it finds): a nudge, drag or snap moves one, the frame grid
 *  moves them all a little, a re-Detect re-times some and takes others away. */
export function cutMoves(a, b, cap = Infinity) {
  const A = new Set(a), B = new Set(b), kept = a.filter((c) => B.has(c)), y = b.filter((c) => !A.has(c)), out = new Map();
  const gap = (t) => kept.filter((u) => u < t).length, pairs = [];
  for (const c of a) {
    if (B.has(c)) continue;
    out.set(c, null);
    const k = y.findIndex((d) => d >= c);
    for (const d of [y[k < 0 ? y.length - 1 : k - 1], y[k]]) if (d != null && gap(d) === gap(c) && Math.abs(d - c) <= cap) pairs.push([Math.abs(d - c), c, d]);
  }
  const used = new Set();
  for (const [, c, d] of pairs.sort((p, q) => p[0] - q[0])) if (out.get(c) === null && !used.has(d)) { out.set(c, d); used.add(d); }
  return out;
}
/** paw-v5mu: doc.finish after a cut edit (shots before -> after; cap as cutMoves): what hangs on a cut (a Join override, a baked
 *  join, a fade edit 'side:ms') follows it when it moves. When it goes they wait in finish.gone {[ms]: {at?, baked?, fades?}}, on
 *  no cut (so never on a neighbor), till a new cut comes within DRIFT_MS of it (a merge cut again at the same frame, a re-Detect
 *  that finds it again). -> finish itself when nothing changes. */
export function followCuts(finish, before, after, cap = Infinity) {
  const a = cutsOf(before), b = cutsOf(after);
  if (!finish || (a.length === b.length && a.every((c, k) => c === b[k]))) return finish;
  const mv = cutMoves(a, b, cap), J = finish.joins || {}, own = ownKeys(a, J.at), off = (c) => c != null && mv.has(c);
  const bag = new Map(), of = (c) => bag.get(c) ?? bag.set(c, {}).get(c), at = {}, fades = {};
  for (const [k, p] of Object.entries(J.at || {})) { const c = cutFor(a, +k); if (!off(c)) at[k] = p; else if (own.get(c) === +k) of(c).at = p; }
  const baked = (J.baked || []).filter((k) => { const c = cutFor(a, k); if (off(c)) of(c).baked = true; return !off(c); });
  for (const [k, e] of Object.entries(finish.fades || {})) { const [side, ms] = k.split(':'), c = cutFor(a, +ms, DRIFT_MS); if (off(c)) (of(c).fades ??= {})[side] = e; else fades[k] = e; }
  const gone = { ...finish.gone }, put = (d, x) => { if (x.at) at[d] = x.at; if (x.baked) baked.push(d); for (const [side, e] of Object.entries(x.fades || {})) fades[`${side}:${d}`] = e; };
  for (const [c, x] of bag) if (mv.get(c) != null) put(mv.get(c), x); else gone[c] = x;
  const A = new Set(a), to = new Set(mv.values());
  let back = 0;
  for (const d of b) {
    const g = A.has(d) || to.has(d) ? null : cutFor(Object.keys(gone).map(Number), d, DRIFT_MS);
    if (g != null) { put(d, gone[g]); delete gone[g]; back++; }
  }
  if (!bag.size && !back) return finish;
  const out = { ...finish, gone };
  if (finish.joins || Object.keys(at).length || baked.length) out.joins = { ...J, at, baked: baked.sort((x, y) => x - y) };
  if (finish.fades || Object.keys(fades).length) out.fades = fades;
  if (!Object.keys(gone).length) delete out.gone;
  return out;
}

/** The Join modifiers as they act now: one per cut (joins.off: none), each {id, kind 'join', at, t0, t1, params,
 *  virtual, key (the override's stored ms, or null)}. joins = doc.finish.joins {all?, at?: {[ms]: params}, off?,
 *  baked?: [ms] (the cuts Flatten wrote into the points: no join acts there again, bakeJoins)}. */
export function joinsOf(scenes, joins = null) {
  if (joins?.off) return [];   // no joins key (a project saved before them) gets the defaults too (owner 2026-12-03)
  const baked = joins?.baked || [], cuts = cutsOf(scenes).filter((c) => !baked.some((k) => Math.abs(k - c) <= SNAP_MS)), own = ownKeys(cuts, joins?.at), ends = new Map(), starts = new Map();
  const put = (m, ms, s) => { if (Number.isFinite(ms)) for (let k = Math.ceil(ms - 1); k <= ms + 1; k++) if (!m.has(k)) m.set(k, s); };   // each whole ms within 1 of it -> the first such shot (cuts are whole ms)
  for (const s of scenes) { put(ends, s.end_ms, s); put(starts, s.start_ms, s); }
  return cuts.map((c) => {
    const key = own.has(c) ? own.get(c) : null, p = joinParams(joins?.all, key != null ? joins.at[key] : null);
    // paw-bznr4: the two shots it joins (a side never reaches through a shot into the next one: an emptied shot stays empty)
    const a = ends.get(c), b = starts.get(c);
    return { id: `join@${c}`, kind: 'join', at: c, t0: c - p.fadeL, t1: c + p.fadeR, params: p, virtual: true, key, a0: a?.start_ms ?? -Infinity, b1: b?.end_ms ?? Infinity };
  });
}
/** paw-l2we5: finish with the Join j's own override's fill turned off (tidy false: the points play at its cut; Remove this stroke on
 *  a stroke only its fill draws), what it was kept beside it (tidyWas, null: no key), or back to exactly that (Fill this cut
 *  again). One turned off some other way goes back to filling. */
export function withTidy(finish, j, tidy) {
  const J = finish?.joins || {}, key = j.key ?? j.at, o = { ...(J.at?.[key] || {}) }, at = { ...(J.at || {}) };
  if (!tidy) { o.tidyWas = 'tidy' in o ? o.tidy : null; o.tidy = false; }
  else if ('tidyWas' in o) { if (o.tidyWas == null) delete o.tidy; else o.tidy = o.tidyWas; delete o.tidyWas; }
  else if (joinParams(J.all).tidy) delete o.tidy;
  else o.tidy = true;
  if (Object.keys(o).length) at[key] = o; else delete at[key];
  return { ...(finish || {}), joins: { ...J, at } };
}
/** Whether the Join j's own override turned its fill off (Fill this cut again shows on its marker). */
export const unfilled = (finish, j) => finish?.joins?.at?.[j.key ?? j.at]?.tidy === false;
/** Flatten's half for the joins: those whose whole reach (fades plus the tidy REACH) is inside the range (no range: every one) marked baked.
 *  One reaching across an edge (the edge cuts' own) stays live and adjustable (owner 2026-12-03: parametric until baked);
 *  Flatten writes the points as they are before it acts (liveJoinsAt), so it acts once. -> joins. */
export function bakeJoins(scenes, joins = null, range = null) {
  const now = joinsOf(scenes, joins).filter((j) => !range || inside(j, range)).map((j) => j.at);
  return now.length ? { ...(joins || {}), baked: [...(joins?.baked || []), ...now].sort((a, b) => a - b) } : joins;
}
// what a join may change: its fades, and the stub / warm-up it tidies up to REACH past them
const lo = (j) => j.at - j.params.fadeL - REACH, hi = (j) => j.at + j.params.fadeR + REACH;
const inside = (j, r) => lo(j) >= r.t0 && hi(j) <= r.t1;
/** The joins a Flatten of range keeps live (what they may change crosses its edges; the edge cuts' always): their cuts. -> [ms]. */
export const liveJoinsAt = (scenes, joins, range) => (range ? joinsOf(scenes, joins).filter((j) => !inside(j, range) && lo(j) < range.t1 && hi(j) > range.t0).map((j) => j.at) : []);

const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const amp = (T) => median(T.slice(1).map((x, i) => Math.abs(x.pos - T[i].pos))) || 0;
const half = (T) => median(T.slice(1).map((x, i) => x.at - T[i].at)) || 0;
const band = (T) => {
  const lo = T.filter((x) => x.kind === 'bottom').map((x) => x.pos), hi = T.filter((x) => x.kind === 'top').map((x) => x.pos);
  return lo.length && hi.length ? { lo: median(lo), hi: median(hi) } : null;
};
/** pos from band S onto band D (the stroke's place in its band kept). */
const remap = (pos, S, D) => (S.hi - S.lo > 1 ? D.lo + ((pos - S.lo) * (D.hi - D.lo)) / (S.hi - S.lo) : pos + (D.lo + D.hi - S.lo - S.hi) / 2);

/** What the join at cut c sees: {A, B (turn lists), lastA, firstB (the turns kept either side), bandA, bandB, meet
 *  (band), halfMs} or null when a side has fewer than two turns. Each side stops at its own shot: from = shot A's start,
 *  to = shot B's end (joinsOf a0 / b1). Shared by joinFx and the handles. */
export function joinGeom(cur, c, p, from = -Infinity, to = Infinity) {
  // each side's turns on its own points: a side's last / first point is a data edge, not a turn by itself...
  const W = REACH + Math.max(p.fadeL, p.fadeR), ic = lowerBound(cur, c);
  const sa = cur.slice(lowerBound(cur, Math.max(c - W, from)), ic), sb = cur.slice(ic, lowerBound(cur, Math.min(c + W, to)));
  const A = baseTurns(sa, -Infinity, Infinity), B = baseTurns(sb, -Infinity, Infinity);
  if (A.length < 2 || B.length < 2) return null;
  const aA = amp(A), aB = amp(B);
  // ...unless it finishes a full stroke (the other way from the turn before, as far as the same-kind turn before that): then
  // it is a turn, so a clean cut between two whole strokes is left exactly as it is
  const edge = (q, t, t2, a) => q && t && t2 && Math.sign(q.pos - t.pos) === (t.kind === 'top' ? -1 : 1) && Math.abs(q.pos - t2.pos) <= 0.1 * a;
  const ea = sa[sa.length - 1], eb = sb[0];
  if (ea && ea.at > A[A.length - 1].at && edge(ea, A[A.length - 1], A[A.length - 2], aA)) A.push({ at: ea.at, pos: ea.pos, kind: A[A.length - 1].kind === 'top' ? 'bottom' : 'top' });
  if (eb && eb.at < B[0].at && edge(eb, B[0], B[1], aB)) B.unshift({ at: eb.at, pos: eb.pos, kind: B[0].kind === 'top' ? 'bottom' : 'top' });
  let la = A.length - 1, fb = 0;
  if (p.tidy) {
    while (la > 1 && Math.abs(A[la].pos - A[la - 1].pos) < FULL * aA) la--;
    while (fb < B.length - 2 && Math.abs(B[fb + 1].pos - B[fb].pos) < FULL * aB) fb++;
  }
  const n = 2 * p.strokes, bandA = band(A.slice(Math.max(0, la + 1 - n), la + 1)), bandB = band(B.slice(fb, fb + n));
  if (!bandA || !bandB) return null;
  const meet = { lo: lerp(bandA.lo, bandB.lo, p.meet), hi: lerp(bandA.hi, bandB.hi, p.meet) };
  return { A, B, lastA: A[la], firstB: B[fb], bandA, bandB, meet, ampA: aA, ampB: aB, halfMs: median([half(A), half(B)].filter((x) => x > 0)) || 300 };
}

/** Turns a fill puts in stand at least this share of the shots' half-stroke apart (and from the gap's ends). */
const SPACE = 0.6;
/** A stroke in a crossfade's gap goes back at least this share of the shots' median stroke (tidy's full stroke is 0.75: that
 *  lost the owner's good 48.7 s fill and 14 more gold turns, false turns the same within 16; with SPACE the wiggles are out). */
const GAP_STROKE = 0.5;
/** Two points either side of a cut this close are the cut's jump, not motion: B's side is read from A's last level. */
const JUMP_MS = 100;

/** paw-l2we5: the turns a crossfade puts between lastA (a) and firstB (b), as [{at, kind}]: where the points between them make
 *  a real stroke (back by th or more: half a median stroke; the jump at cut c taken out) at least SPACE half-strokes (halfMs) from
 *  the turn before, at those times; a warm-up wiggle or a stub is no stroke. Where they only ramp or hold, the fewest the two
 *  ends need: none, or a same-kind pair's turn (at the motion's extreme, else halfway) when it can stand SPACE from both
 *  (paw-vtztd), else the last turn goes (b is it) or, with none, a hold. It used to fill the gap at the shots' pace rounding
 *  up: 2.98 half-strokes became 4, three turns over one top (a drawn video, 77.7 s). */
export function gapTurns(cur, a, b, c, th, halfMs) {
  const P = cur.slice(lowerBound(cur, a.at), lowerBound(cur, b.at) + 1), k = lowerBound(P, c), space = SPACE * halfMs;
  const jump = k > 0 && k < P.length && P[k].at - P[k - 1].at <= JUMP_MS ? P[k - 1].pos - P[k].pos : 0;
  const v = (i) => P[i].pos + (i >= k ? jump : 0), out = [], last = () => (out.length ? out[out.length - 1].at : a.at);
  const flip = (x) => (x === 'top' ? 'bottom' : 'top');
  let prev = 0, kind = flip(a.kind), ext = -1;   // the last turn, the kind wanted next, its best point so far
  const beyond = (i, j) => (kind === 'top' ? v(i) > v(j) : v(i) < v(j));
  for (let i = 1; i < P.length; i++) {
    if (ext < 0 || beyond(i, ext)) ext = i;
    else if (Math.abs(v(i) - v(ext)) >= th && Math.abs(v(ext) - v(prev)) >= th) {   // a stroke back: ext was a turn
      const from = ext + 1;
      if (P[ext].at - last() >= space) { out.push({ at: P[ext].at, kind }); prev = ext; kind = flip(kind); }
      ext = -1;   // a turn, or a wiggle too close to the last one: the next best is looked for after it either way
      for (let j = from; j <= i; j++) if (ext < 0 || beyond(j, ext)) ext = j;
    }
  }
  if (out.length && b.at - last() < space) { out.pop(); kind = flip(kind); ext = -1; }   // too close to b: b is that turn, or it goes again below
  if (kind === b.kind) return out;   // the end is the turn wanted next
  const t0 = last();
  if (b.at - t0 < 2 * space) { out.pop(); return out; }   // same-kind ends with no room for a turn between: b is the last one's turn (none: a hold)
  out.push({ at: ext >= 0 && P[ext].at - t0 >= space && b.at - P[ext].at >= space ? P[ext].at : Math.round((t0 + b.at) / 2), kind });
  return out;
}
/** The half-strokes a bridge draws over a gap of k0 = gap / the shots' half-stroke: the most that keep each at least a
 *  half-stroke long (never faster than the shots' pace) with the parity the ends need (same kind: even); short of that a
 *  parity fix rounds down (2.98 -> 2, 2.5 -> 1, 1.83 -> 1). 1 = no turn (same-kind ends: a hold). */
export function halves(k0, same) {
  let k = Math.floor(k0 + 1e-9);
  if ((k % 2 === 0) !== same) k -= 1;
  return Math.max(1, k);
}

/** The join at cut c applied to cur (p = joinParams; from / to as joinGeom). -> Script. It reads and writes only joinGeom's reach around
 *  the cut, so only that is worked on: with a Join on every cut of a long video, each one used to rebuild and compare the whole script. */
export function joinFx(cur, c, p, from, to) {
  const W = REACH + Math.max(p.fadeL, p.fadeR), lo = lowerBound(cur, c - W), hi = lowerBound(cur, c + W);
  const near = cur.slice(lo, hi), out = joinNear(near, c, p, from, to);
  return out === near ? cur : [].concat(cur.slice(0, lo), out, cur.slice(hi));
}
function joinNear(cur, c, p, from, to) {
  const g = joinGeom(cur, c, p, from, to);
  if (!g) return cur;
  const { lastA, firstB, bandA, bandB, meet, halfMs } = g, m = p.type === 'hard' ? 0 : p.match;
  const cutL = p.tidy ? lastA.at : c - 1, cutR = p.tidy ? firstB.at : c;
  const i0 = lowerBound(cur, cutL + 1), i1 = lowerBound(cur, cutR);
  const mapA = (q) => {
    if (!m || q.at < c - p.fadeL) return q;
    const w = p.fadeL > 0 ? smooth((q.at - (c - p.fadeL)) / p.fadeL) : 1, D = { lo: lerp(bandA.lo, meet.lo, m * w), hi: lerp(bandA.hi, meet.hi, m * w) };
    const pos = clamp(Math.round(remap(q.pos, bandA, D)), 0, 100);
    return pos === q.pos ? q : { at: q.at, pos };
  };
  const mapB = (q) => {
    if (!m || q.at > c + p.fadeR) return q;
    const w = p.fadeR > 0 ? smooth((c + p.fadeR - q.at) / p.fadeR) : 1, D = { lo: lerp(bandB.lo, meet.lo, m * w), hi: lerp(bandB.hi, meet.hi, m * w) };
    const pos = clamp(Math.round(remap(q.pos, bandB, D)), 0, 100);
    return pos === q.pos ? q : { at: q.at, pos };
  };
  const a0 = lowerBound(cur, c - p.fadeL), b1 = lowerBound(cur, c + p.fadeR + 1);
  const left = [...cur.slice(0, Math.min(a0, i0)), ...cur.slice(Math.min(a0, i0), i0).map(mapA)];
  const right = [...cur.slice(i1, Math.max(i1, b1)).map(mapB), ...cur.slice(Math.max(i1, b1))];
  const L = left[left.length - 1], R = right[0];
  if (!L || !R) return cur;
  const levelOf = (kind) => Math.round(kind === 'top' ? lerp(bandA.hi, meet.hi, m) : lerp(bandA.lo, meet.lo, m));
  const mid = [], gap = R.at - L.at, same = lastA.kind === firstB.kind;
  // paw-l2we5: tidy off = no fill of any type (his points play there; the fades and the depth matching still act)
  if (!p.tidy) { /* nothing between */ } else if (p.type === 'hold' && gap > 2 * Math.min(halfMs, gap / 2)) mid.push({ at: Math.round(R.at - Math.min(halfMs, gap / 2)), pos: L.pos });
  else if (p.type === 'crossfade') {
    // paw-l2we5: the fill follows what the two shots do between lastA and firstB: a turn where they make a real stroke, nothing over a ramp
    const th = Math.max(4, GAP_STROKE * Math.min(g.ampA, g.ampB));
    for (const x of gapTurns(cur, lastA, firstB, c, th, halfMs)) mid.push({ at: x.at, pos: levelOf(x.kind) });
  } else if (p.type === 'bridge' && (gap > 1.2 * halfMs || (same && gap >= halfMs))) {
    const k = halves(gap / halfMs, same);
    for (let j = 1; j < k; j++) mid.push({ at: Math.round(L.at + (gap * j) / k), pos: levelOf((j % 2) ^ (lastA.kind === 'top') ? 'top' : 'bottom') });
  }
  const out = [...left, ...mid.filter((q) => q.at > L.at && q.at < R.at), ...right];
  return out.length === cur.length && out.every((q, i) => q.at === cur[i].at && q.pos === cur[i].pos) ? cur : out;   // nothing to fix: the points themselves
}

/**
 * paw-o3o6t, Make loop (doc.finish.loop): the end of the video joined to its start, so the last stroke runs straight into the
 * first one when the video loops. The seam is treated as a cut (joinFx on the script followed by a copy of itself D later, D =
 * the duration, or just past the last point) with the Join's own params (joins.all) seen from the other side: the end bends to
 * the start (fades and depth meet mirrored), so the start, what plays first, stays as it is and only the end changes. Joins off,
 * a Tie hold over the first or the last point (holds: read.js tiedSpans), or nothing to fix: s itself.
 * shots: the first shot's end and the last shot's start bound the two sides, as joinsOf's a0 / b1 do.
 */
export function loopSeam(s, dur, joins = null, { holds = [], shots = [] } = {}) {
  if (joins?.off || !s || s.length < 4) return s;
  const a = s[0].at, z = s[s.length - 1].at, D = Math.max(dur || 0, z + 1);
  if (holds.some(([h0, h1]) => (a >= h0 && a <= h1) || (z >= h0 && z <= h1))) return s;
  const p0 = joinParams(joins?.all), p = joinParams({ ...p0, fadeL: p0.fadeR, fadeR: p0.fadeL, meet: 1 - p0.meet });
  const from = Math.max(D / 2, shots.length ? shots[shots.length - 1].start_ms : -Infinity), to = D + Math.min(D / 2, shots.length ? shots[0].end_ms : Infinity);
  const cur = [...s, ...s.map((q) => ({ at: q.at + D, pos: q.pos }))], r = joinFx(cur, D, p, from, to);
  if (r === cur) return s;
  const out = r.filter((q) => q.at < D), end = out[out.length - 1], into = r.find((q) => q.at >= D);
  // the tail tidied away (an end rest, a stub): never leave the device sitting on the last kept point until the video ends and
  // then jump; it moves on into the start as the joined line does, reaching it at the video's last ms
  if (end && into && end.at < z && end.at < D - 1) out.push({ at: D - 1, pos: Math.round(end.pos + ((into.pos - end.pos) * (D - 1 - end.at)) / (into.at - end.at)) });
  return out.length === s.length && out.every((q, i) => q === s[i]) ? s : out;
}

/**
 * paw-actp: the device's cap at every cut, last in the finishing chain. The limiter (lib/fx limitSpans) holds only what a
 * modifier changed, so a cut a Join judged clean (or left alone: a side with under two turns, joins off) kept the tracker's
 * jump, up to 690 u/s in an export. Every step touching [cut - 2.5 frames, cut + 1.5 frames] (GoblinScript's slew_cut_seams
 * neighborhood) is held to the cap: the points there give way in amplitude, times kept, pulled toward the point before
 * (A stays, B adapts, as a Join's defaults do) and then toward the point after; the stretch grows one point each side only
 * while its two ends are too far apart for the cap (at most REACH past the cut). The shape a Join made stays: only a step
 * over the cap moves anything. fixed (a Set of times: the owner's placed points, lib/hand.js) never move; a cut they hold
 * over the cap stays so and comes back in `held`. -> {out (s itself when nothing moved), held: [{at (the cut), speed}]}.
 */
export function capSeams(s, cuts, { maxSpeed, grid } = {}, fixed = null) {
  const cap = maxSpeed ?? DEFAULTS.maxSpeed, held = [];
  if (!(cap > 0) || s.length < 2 || !cuts?.length) return { out: s, held };
  const fr = frameLen(grid) || 1000 / 30, pinned = (p) => !!fixed?.has(p.at);
  const ok = (p, q) => Math.abs(q.pos - p.pos) <= allowedStep(q.at - p.at, cap);
  const toward = (q, p) => { const l = allowedStep(Math.abs(q.at - p.at), cap), pos = clamp(q.pos, p.pos - l, p.pos + l); return pos === q.pos ? q : { at: q.at, pos }; };
  const worst = (r) => Math.max(0, ...r.slice(1).map((q, i) => (Math.abs(q.pos - r[i].pos) * 1000) / Math.max(1, q.at - r[i].at)));
  let out = s;
  for (const c of cuts) {
    let L = Math.max(0, lowerBound(out, c - 2.5 * fr) - 1), R = Math.min(out.length - 1, lowerBound(out, c + 1.5 * fr + 1));
    if (R <= L || out.slice(L, R + 1).every((q, i, r) => !i || ok(r[i - 1], q))) continue;
    for (;;) {   // the ends are anchors: forward from L, then backward from R; grow while a step is still over
      const f = out.slice(L, R + 1), n = f.length - 1;
      for (let k = 1; k < n; k++) if (!pinned(f[k])) f[k] = toward(f[k], f[k - 1]);
      for (let k = n - 1; k > 0; k--) if (!pinned(f[k])) f[k] = toward(f[k], f[k + 1]);
      const done = f.every((q, i) => !i || ok(f[i - 1], q));
      const gl = !done && L > 0 && !pinned(out[L]) && c - out[L - 1].at <= REACH, gr = !done && R < out.length - 1 && !pinned(out[R]) && out[R + 1].at - c <= REACH;
      if (done || !(gl || gr)) {
        if (f.some((q, i) => q !== out[L + i])) { if (out === s) out = s.slice(); for (let i = 0; i <= n; i++) out[L + i] = f[i]; }   // one copy for all the cuts
        if (!done) held.push({ at: c, speed: Math.round(worst(f)) });
        break;
      }
      if (gl) L--;
      if (gr) R++;
    }
  }
  return { out, held };
}

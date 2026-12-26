// fx-keys.js -- the keys every modifier may carry beside its params (paw-bmlb6.1; docs/superpowers/specs/
// 2026-12-23-modifier-system-design.md "The data"), as pure math on plain values. lib/fx.js plays them and hands them on to the UI
// (import from there, the list is at its top). Everything read here is untrusted: a wrong value is dropped or held, never thrown at.
//   env    [[u, v], ...]     the amount over the span: 2..12 keys, monotone cubic between, held flat past the first and last
//   only   {dir, every, first, size, chance, seed}   which strokes it plays on (pickStrokes, with the ease beside them)
//   path   [[u, pos | null], ...]   a Push in / Pull out as 2..8 dots (null: the trace there)
// A stroke is one way in and the way out after it, counted from one out turn to the next (strokesUnder); its half-strokes are those two.
import { lowerBound, posAt } from './core/script.js';
import { clamp, hashSeed, mulberry32 } from './gen/util.js';
import { strokeTurnsIn } from './edit/strokes.js';
import { rdp } from './edit/density.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

/** Monotone cubic (PCHIP) through xs (rising) / ys: never past a key, flat at a peak, held outside; two keys: a straight line. */
export function monotone(xs, ys) {
  const n = xs.length, h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / h[i]); }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  const end = (h0, h1, d0, d1) => { const s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1); return s * d0 <= 0 ? 0 : d0 * d1 <= 0 && Math.abs(s) > 3 * Math.abs(d0) ? 3 * d0 : s; };
  if (n === 2) m[0] = m[1] = d[0];
  else if (n > 2) { m[0] = end(h[0], h[1], d[0], d[1]); m[n - 1] = end(h[n - 2], h[n - 3], d[n - 2], d[n - 3]); }
  return (x) => {
    if (!(x > xs[0])) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const w = (x - xs[i]) / h[i], w2 = w * w, w3 = w2 * w;
    return (2 * w3 - 3 * w2 + 1) * ys[i] + (w3 - 2 * w2 + w) * h[i] * m[i] + (3 * w2 - 2 * w3) * ys[i + 1] + (w3 - w2) * h[i] * m[i + 1];
  };
}

/** Keys [[u, x], ...] cleaned: u and x held (x by ok(x), undefined drops the key), sorted, two on one u: the later wins; null under two. */
function cleanKeys(v, max, ok) {
  if (!Array.isArray(v)) return null;
  const at = new Map();
  for (const k of v) {
    if (!Array.isArray(k) || !fin(k[0])) continue;
    const x = ok(k[1]);
    if (x !== undefined) at.set(Math.round(clamp(k[0], 0, 1) * 1e4) / 1e4, x);
  }
  const out = [...at].sort((a, b) => a[0] - b[0]).slice(0, max);
  return out.length >= 2 ? out : null;
}

// ---- env: the amount over the span ----
export const ENV_MAX = 12;
/** The keys of a drawn amount curve (e.env), cleaned -> [[u, v]] | null (none, or not a curve). */
export const envKeys = (v) => cleanKeys(v, ENV_MAX, (x) => (fin(x) ? clamp(x, 0, 1) : undefined));

// ---- only: which strokes ----
export const ONLY_EVERY = Object.freeze([2, 16]);
/** `only` cleaned: just the parts that restrict something -> {dir?, every?, first?, size?, chance?, seed?} | null (every stroke). */
export function onlyKeys(o) {
  if (!o || typeof o !== 'object') return null;
  const out = {};
  if (o.dir === 'in' || o.dir === 'out') out.dir = o.dir;
  if (fin(o.every) && Math.round(o.every) >= ONLY_EVERY[0]) { out.every = Math.min(ONLY_EVERY[1], Math.round(o.every)); out.first = clamp(fin(o.first) ? Math.round(o.first) : 0, 0, out.every - 1); }
  if (o.size === 'big' || o.size === 'small') out.size = o.size;
  if (fin(o.chance) && o.chance < 1) { out.chance = Math.max(0, o.chance); out.seed = fin(o.seed) ? Math.round(o.seed) : 1; }
  return Object.keys(out).length ? out : null;
}

const CONTEXT_MS = 3000;
/** The turns of cur over [t0 - 3 s, t1 + 3 s] and its strokes there: {turns: [{at, pos, kind}], strokes: [{k (0: the span's
 *  first; -1 before it), t0 (its out turn), at (its deep turn), t1 (the next out turn), travel, speed (pos / s)}]}. */
export function strokesUnder(cur, t0, t1) {
  const turns = strokeTurnsIn(cur, t0, t1, CONTEXT_MS), strokes = [];
  for (let j = 0; j < turns.length; j++) {
    const b = turns[j], a = turns[j - 1], c = turns[j + 1];
    if (b.kind !== 'bottom' || (!a && !c)) continue;
    const travel = ((a ? a.pos - b.pos : 0) + (c ? c.pos - b.pos : 0)) / ((a ? 1 : 0) + (c ? 1 : 0)), s = a ? a.at : Math.max(cur[0].at, b.at - (c.at - b.at)), z = c ? c.at : Math.min(cur[cur.length - 1].at, b.at + (b.at - a.at));
    strokes.push({ k: 0, t0: s, at: b.at, t1: z, travel, speed: (2000 * travel) / Math.max(1, z - s) });
  }
  // stroke 0: the first one with at least half its way in inside the span, so a span placed on a turn counts the same when a
  // re-track moves that turn a little to either side of its edge
  const k0 = strokes.findIndex((s) => (s.t0 + s.at) / 2 >= t0);
  strokes.forEach((s, i) => { s.k = i - (k0 < 0 ? strokes.length : k0); });
  return { turns, strokes };
}
/** The travel from which a stroke counts as big: where the travels split best in two (Otsu), so a stroke moves over only when the
 *  whole mix does. Strokes of one size (the two halves within 15 %): 0, all are big. */
export function bigFrom(travels) {
  const s = [...travels].sort((a, b) => a - b), n = s.length, sum = s.reduce((a, b) => a + b, 0);
  let best = 0, cut = 0, lo = 0;
  for (let i = 1, acc = 0; i < n; i++) {
    acc += s[i - 1];
    const a = acc / i, b = (sum - acc) / (n - i), v = i * (n - i) * (b - a) ** 2;
    if (v > best) { best = v; cut = i; lo = a / b; }
  }
  return cut && lo < 0.85 ? (s[cut - 1] + s[cut]) / 2 : 0;
}
/** The number (0..1) stroke k draws from seed: one per stroke, the same every time. */
export const drawOf = (seed, k) => mulberry32(hashSeed(seed, k))();

/** What `only` (onlyKeys) picks in [t0, t1] of cur: {T: the turns there, the span's own edges before and after them (kind null) where they are
 *  not turns themselves: [{at, pos, kind, leave (where its hold ends)}], on: [is T[i]..T[i + 1] picked]}. The script's own first / last
 *  point inside the span bounds a stroke too. */
export function strokesPicked(cur, t0, t1, only) {
  const { turns, strokes: S } = strokesUnder(cur, t0, t1), T = turns.filter((x) => x.at >= t0 && x.at <= t1), a = cur[0], z = cur[cur.length - 1], o = only || {};
  if (!T.length) return { T, on: [] };
  const opp = (k) => (k === 'top' ? 'bottom' : 'top');
  if (a.at >= t0 && Math.abs(a.pos - T[0].pos) >= 4) T.unshift({ ...a, kind: opp(T[0].kind) });
  if (z.at <= t1 && Math.abs(z.pos - T[T.length - 1].pos) >= 4) T.push({ ...z, kind: opp(T[T.length - 1].kind) });
  if (T[0].at > t0) T.unshift({ at: t0, pos: posAt(cur, t0), kind: null });
  if (T[T.length - 1].at < t1) T.push({ at: t1, pos: posAt(cur, t1), kind: null });
  T.forEach((x, i) => {
    let j = lowerBound(cur, x.at);
    const end = T[i + 1]?.at ?? t1;
    while (j + 1 < cur.length && cur[j + 1].at < end && Math.abs(cur[j + 1].pos - x.pos) <= 1) j++;
    x.leave = Math.max(x.at, Math.min(end, cur[j]?.at ?? x.at));
  });
  const big = o.size ? bigFrom(S.filter((s) => s.t1 > t0 && s.t0 < t1).map((s) => s.travel)) : 0, on = [];
  for (let i = 0, k = (S[0]?.k ?? 0) - 1; i + 1 < T.length; i++) {
    const A = T[i], B = T[i + 1], into = B.kind === 'bottom' || (!B.kind && A.kind === 'top');
    const s = S.find((x) => (B.kind === 'bottom' ? x.at === B.at : A.kind === 'bottom' ? x.at === A.at : into ? x.t0 === A.at : x.t1 === B.at));
    k = s ? s.k : k + (into ? 1 : 0);
    on.push((!o.dir || (o.dir === 'in') === into) && (!o.every || (((k - o.first) % o.every) + o.every) % o.every === 0)
      && (!o.size || (!!s && (s.travel >= big) === (o.size === 'big'))) && (o.chance == null || drawOf(o.seed, k) < o.chance));
  }
  return { T, on };
}

/** The turn of `out` that turn i of T became (a modifier that moves turns in time): the furthest one of its kind between the middles
 *  of the half-strokes beside it, or its own time when out has none there. */
function movedTurn(out, T, i, t0, t1) {
  const x = T[i], sg = x.kind === 'top' ? 1 : -1, a = i ? (T[i - 1].at + x.at) / 2 : t0, b = i + 1 < T.length ? (x.at + T[i + 1].at) / 2 : t1;
  let best = null;
  for (let j = Math.max(1, lowerBound(out, a)); j < out.length - 1 && out[j].at <= b; j++) {
    const q = out[j], turn = sg * (q.pos - out[j - 1].pos) >= 0 && sg * (q.pos - out[j + 1].pos) >= 0;
    if (turn && (!best || sg * (q.pos - best.pos) > 0 || (q.pos === best.pos && Math.abs(q.at - x.at) < Math.abs(best.at - x.at)))) best = q;
  }
  return best ? best.at : x.at;
}

/**
 * Which strokes: out (a modifier's whole result on cur over [t0, t1]) kept on the half-strokes `only` picks. A half-stroke owns the turn it
 * ends on, so a stroke (one way in and the way out after it) owns its deep turn and the top that ends it, and the top it starts from belongs
 * to the stroke before: "every 2nd" takes every other bottom and every other top. A picked half-stroke plays the modifier in full; where it
 * starts on a turn that is not picked, that turn keeps its place, and what the modifier does to it there (nothing, for a kind that leaves the
 * turns alone) is faded out of the half-stroke. The one after a picked half-stroke eases that turn's offset away to its own end, a hold
 * keeping it until it is left. `moves`: a kind that moves turns in time: its shift eases the same way. Everything else is cur's own points;
 * no step is added anywhere. -> {script (cur itself: nothing picked), kept: [[a, b]] where cur's points stand as they were}.
 */
export function pickStrokes(cur, out, t0, t1, only, moves = false) {
  const { T, on } = strokesPicked(cur, t0, t1, only), n = T.length;
  if (!on.some(Boolean)) return { script: cur, kept: [[t0, t1]] };
  const NONE = { dt: 0, off: 0 }, still = (s) => !s.dt && Math.abs(s.off) < 0.5, mid = [], kept = [];
  /** What the modifier makes of turn i: {dt, off}. */
  const made = (i) => { const x = T[i]; if (!x.kind) return NONE; const at = moves ? movedTurn(out, T, i, t0, t1) : x.at; return { dt: at - x.at, off: posAt(out, at) - x.pos }; };
  const inside = (s, a, b) => s.slice(lowerBound(s, a + 1), lowerBound(s, b));   // strictly between
  const own = (s, t) => { const q = s[lowerBound(s, t)]; return q?.at === t ? q : null; };
  /** Points Q with the shift s0 on them up to `leave`, gone at b. */
  const fade = (Q, leave, b, s0) => {
    for (const q of Q) {
      const f = clamp((q.at - leave) / Math.max(1, b - leave), 0, 1), at = Math.round(q.at + s0.dt * (1 - f)), pos = clamp(Math.round(q.pos + s0.off * (1 - smooth(f))), 0, 100);
      mid.push(at === q.at && pos === q.pos ? q : { at, pos });
    }
  };
  for (let i = 0; i < n; i++) {
    const x = T[i], s = on[i - 1] ? made(i) : NONE, owned = !still(s);
    const edge = !x.kind && (i ? on[i - 1] : on[0]);   // the span's own edge on a picked part: as the modifier leaves it
    if (edge) { const q = own(out, x.at); if (q) mid.push(q); }
    else if (owned) mid.push(own(out, x.at + s.dt) ?? { at: x.at + s.dt, pos: clamp(Math.round(x.pos + s.off), 0, 100) });
    else { const q = own(cur, x.at) ?? (x.kind ? { at: x.at, pos: x.pos } : null); if (q) mid.push(q); }
    if (i + 1 === n) break;
    const y = T[i + 1];
    if (on[i]) {
      const m = made(i), e = made(i + 1), Q = inside(out, x.at + m.dt, y.at + e.dt);
      if (on[i - 1] || still(m)) mid.push(...Q);
      else fade(Q, x.leave + m.dt, y.at + e.dt, { dt: -m.dt, off: -m.off });
    } else if (!owned) { mid.push(...inside(cur, x.at, y.at)); kept.push([x.at, y.at]); }
    else {   // (the span's last part: over the half-stroke before's own length at most)
      const b = y.kind || !i ? y.at : Math.min(y.at, x.leave + x.at - T[i - 1].at);
      fade(inside(cur, x.at, b), x.leave, b, s);
      if (b < y.at) { mid.push(own(cur, b) ?? { at: b, pos: Math.round(posAt(cur, b)) }, ...inside(cur, b, y.at)); kept.push([b, y.at]); }
    }
  }
  const script = cur.slice(0, lowerBound(cur, t0));
  for (const q of mid) if (!script.length || q.at > script[script.length - 1].at) script.push(q);
  script.push(...cur.slice(lowerBound(cur, t1 + 1)));
  return { script, kept };
}
/** res with cur's own points put back on `kept` (pickStrokes): what a later blend re-sampled there without changing it. */
export function keepStrokes(cur, res, kept) {
  for (const [a, b] of kept) res = [...res.slice(0, lowerBound(res, a)), ...cur.slice(lowerBound(cur, a), lowerBound(cur, b + 1)), ...res.slice(lowerBound(res, b + 1))];
  return res;
}

// ---- path: a Push in / Pull out as dots ----
export const PATH_MAX = 8;
/** The dots a move is first drawn with (dotsOf): at most this many, within PATH_TOL pos of it where that many can. */
export const PATH_DOTS = 6, PATH_TOL = 2;
/** Two dots stay at least this share of the span apart. */
export const PATH_GAP = 0.01;
/** A stored path cleaned -> [[u, pos | null]] | null (no path: the push / pull plays as it did). */
export const pathKeys = (v) => cleanKeys(v, PATH_MAX, (x) => (x === null ? null : fin(x) ? clamp(x, 0, 100) : undefined));

/** Keys [[u, pos]] (a polyline, u rising) -> the dots whose monotone cubic follows it: its ends, then a dot where the curve is furthest
 *  off, each round's dots nudged to where they fit best, until it is within tol or there are max. */
export function dotsOf(keys, max = PATH_DOTS, tol = PATH_TOL) {
  const a = keys[0][0], z = keys[keys.length - 1][0], line = keys.map(([u, pos]) => ({ at: u, pos })), N = 120;
  const us = Array.from({ length: N + 1 }, (_, i) => a + ((z - a) * i) / N), ys = us.map((u) => posAt(line, u));
  const worst = (D) => { const f = monotone(D.map((i) => us[i]), D.map((i) => ys[i])); let e = 0, at = 0; for (let i = 0; i <= N; i++) { const d = Math.abs(f(us[i]) - ys[i]); if (d > e) { e = d; at = i; } } return { e, at }; };
  let D = [0, N], w = worst(D);
  while (w.e > tol && D.length < max) {
    D = [...D, w.at].sort((x, y) => x - y); w = worst(D);
    for (let r = 0, go = true; go && r < 12; r++) {   // each inner dot a step either way while that fits better
      go = false;
      for (let i = 1; i < D.length - 1; i++) for (const s of [-6, -2, -1, 1, 2, 6]) {
        const c = D[i] + s;
        if (c <= D[i - 1] + 1 || c >= D[i + 1] - 1) continue;
        const E = D.slice(); E[i] = c;
        const v = worst(E);
        if (v.e < w.e - 1e-9) { D = E; w = v; go = true; }
      }
    }
  }
  return D.map((i) => [Math.round(us[i] * 1e4) / 1e4, Math.round(ys[i] * 10) / 10]);
}

/** Dot i moved to (u, pos; null: as tracked): never past its neighbors, the ends inside the span. -> path */
export function moveDot(path, i, u, pos) {
  const at = path[i][0], lo = i ? Math.min(at, path[i - 1][0] + PATH_GAP) : 0, hi = i + 1 < path.length ? Math.max(at, path[i + 1][0] - PATH_GAP) : 1;   // nearer than the gap already: no nearer, and it does not jump
  return path.map((d, j) => (j === i ? [Math.round(clamp(u, lo, hi) * 1e4) / 1e4, pos == null ? null : Math.round(clamp(pos, 0, 100))] : d));
}
/** A dot added at (u, pos) -> path (itself: there are PATH_MAX, or one is already there). */
export function addDot(path, u, pos, max = PATH_MAX) {
  if (path.length >= max || !(u >= 0 && u <= 1) || path.some((d) => Math.abs(d[0] - u) < PATH_GAP)) return path;
  return [...path, [Math.round(u * 1e4) / 1e4, pos == null ? null : Math.round(clamp(pos, 0, 100))]].sort((a, b) => a[0] - b[0]);
}
/** Dot i removed -> path (itself: only two are left). */
export const removeDot = (path, i) => (path.length > 2 && path[i] ? path.filter((_, j) => j !== i) : path);

/** The stretch a move's end keeps every sample over where it is off the trace: the join to the trace takes points of it only (ms). */
export const JOIN_MS = 200;
/** A path (pathKeys) over the span [s0, s1] of cur, as points between its ends that play: a null end hands over to the trace at its dot,
 *  a set one holds its level to the span's edge. -> {t0, t1, piece: [{at, pos}]} | null (nothing of it lies on [a, b], where cur has motion). */
export function pathPiece(cur, path, s0, s1, a, b) {
  const X = path.map((d) => s0 + d[0] * (s1 - s0)), Y = path.map((d, i) => d[1] ?? posAt(cur, X[i])), f = monotone(X, Y), n = path.length;
  const t0 = Math.round(Math.max(a, path[0][1] === null ? X[0] : s0)), t1 = Math.round(Math.min(b, path[n - 1][1] === null ? X[n - 1] : s1));
  if (!(t1 > t0)) return null;
  const T = [...new Set([t0, t1, ...X.map(Math.round), ...Array.from({ length: Math.floor((t1 - t0) / 25) }, (_, k) => t0 + 25 * (k + 1))])].filter((t) => t >= t0 && t <= t1).sort((x, y) => x - y);
  const v = T.map(f), keep = new Uint8Array(T.length);
  keep[0] = keep[T.length - 1] = 1;
  // a set end off the trace joins it over its last (first) points: every sample there, or the join would take the whole hold for its ramp
  T.forEach((t, k) => { if ((path[0][1] !== null && t < t0 + JOIN_MS) || (path[n - 1][1] !== null && t > t1 - JOIN_MS)) keep[k] = 1; });
  rdp(T, v, keep, 0.5);
  return { t0, t1, piece: T.flatMap((t, k) => (keep[k] ? [{ at: t, pos: clamp(Math.round(v[k]), 0, 100) }] : [])) };
}

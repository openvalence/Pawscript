// fx-kinds.js -- the modifier kinds added by the modifiers overhaul (paw-1292.3), merged into lib/fx.js FX_KINDS.
// Most are the edit library's own operations (lib/edit OPS) run live over the modifier's span instead of once over a
// selection: the same math the inspector's tools use, now parametric and non-destructive. A kind here is
//   { label, color, group, schema, apply(cur, t0, t1, p, ctx) -> Script, strength?, drive? {param: its short name} (paw-bmlb6.1: the
//     numbers that may follow something, lib/fx.js drivable), moves?: true (it moves turns in time),
//     whole?: true (it re-makes whole strokes: with `only` it runs over each picked stretch by itself), ease?: true (eased onto the trace at the span's
//     edges, lib/fx.js blendFx), retired?: true (paw-68kqx: no longer offered; an old project's still plays), tip }
// apply() only changes points inside [t0, t1] and returns cur itself when it changes nothing. pos 0 = deepest.
import { runOp, getOp } from './edit/index.js';
import { lowerBound, posAt } from './core/script.js';
import { clamp } from './gen/util.js';
import { rdp } from './edit/density.js';
import { turnsIn } from './edit/strokes.js';
import { paramsAt } from './fx-follow.js';
import { drawOf } from './fx-keys.js';
import { matchFx } from './match-strokes.js';

const N = (key, label, dflt, min, max, step, unit) => ({ key, label, type: 'number', default: dflt, min, max, step, ...(unit ? { unit } : {}) });

/** A kind that runs lib/edit op `id` over [t0, t1] with the given schema (keys the op reads) and fixed extras. */
function opKind(id, label, group, color, schema, { fixed = {}, ease = false, retired = false, tip, strength = null, drive = null, moves = false, whole = false, blend = strength?.key } = {}) {
  if (!getOp(id)) throw new Error(`fx-kinds: no edit op ${id}`);
  return {
    label, group, color, schema, ease, tip, ...(retired ? { retired } : {}), ...(strength ? { strength } : {}), ...(drive ? { drive } : {}), ...(moves ? { moves } : {}), ...(whole ? { whole } : {}), ...(drive ? { flows: true } : {}),
    apply: (cur, t0, t1, p, ctx = {}) => {
      const run = (q) => runOp(id, cur, { t0, t1 }, { ...fixed, ...Object.fromEntries(schema.map((s) => [s.key, q[s.key]])) }).script;
      const key = Object.keys(ctx.driven ?? {}).find((k) => k !== strength?.key), at = ctx.driven?.[key];   // (its strength comes as ctx.strengthAt)
      if (at && key !== blend) return levelsOf(cur, t0, t1, at, (v) => run({ ...p, [key]: v }));
      const r = run(p);
      if (r.length === cur.length && r.every((q, k) => q === cur[k] || (q.at === cur[k].at && q.pos === cur[k].pos))) return cur;
      if (at) return p[key] ? scaledBy(cur, r, t0, t1, (t) => at(t) / p[key]) : r;
      return strength && ctx.strengthAt ? scaledBy(cur, r, t0, t1, ctx.strengthAt) : r;
    },
  };
}
/** paw-bdcy2, a strength that follows the scene (lib/fx-follow.js) for an edit op: the op ran at the full value; each point inside
 *  [t0, t1] goes m(t) of the way from the trace to the result (m = ctx.strengthAt there, 1 = the value he set, 0 = the trace).
 *  The ops that take it keep every point (Amplitude, Depth shift, Humanize), so cur and r line up one for one; any other
 *  length plays at the full value. Times are held strictly rising and the positions to 0..100. */
function scaledBy(cur, r, t0, t1, strengthAt) {
  if (r.length !== cur.length) return r;
  const out = cur.map((c, k) => {
    if (c.at < t0 || c.at > t1) return r[k];
    const m = strengthAt(c.at);
    return { at: Math.round(c.at + m * (r[k].at - c.at)), pos: clamp(Math.round(c.pos + m * (r[k].pos - c.pos)), 0, 100) };
  });
  for (let k = 1; k < out.length; k++) if (out[k].at <= out[k - 1].at) out[k] = { ...out[k], at: out[k - 1].at + 1 };
  return out;
}

const LEVELS = 5;
/** paw-bmlb6.1: an op whose number follows something and does not scale its result (Smooth's window, the top speed): run at LEVELS values
 *  across what at(t) takes over the span; each time reads between the two results its value lies between. -> Script */
function levelsOf(cur, t0, t1, at, run) {
  const ts = new Set(cur.slice(lowerBound(cur, t0), lowerBound(cur, t1 + 1)).map((q) => q.at)), vs = [...ts].map(at), lo = Math.min(...vs), hi = Math.max(...vs);
  if (!vs.length) return cur;
  if (!(hi - lo > 1e-6)) return run(lo);
  const S = Array.from({ length: LEVELS }, (_, k) => run(lo + ((hi - lo) * k) / (LEVELS - 1)));
  for (const s of S) for (const q of s.slice(lowerBound(s, t0), lowerBound(s, t1 + 1))) ts.add(q.at);
  const T = [...ts].sort((a, b) => a - b), V = T.map((t) => { const x = ((at(t) - lo) / (hi - lo)) * (LEVELS - 1), k = clamp(Math.floor(x), 0, LEVELS - 2), a = posAt(S[k], t); return a + clamp(x - k, 0, 1) * (posAt(S[k + 1], t) - a); });
  const keep = new Uint8Array(T.length);
  keep[0] = keep[T.length - 1] = 1;
  rdp(T, V, keep, 0.5);
  return [...cur.slice(0, lowerBound(cur, t0)), ...T.flatMap((t, k) => (keep[k] ? [{ at: t, pos: clamp(Math.round(V[k]), 0, 100) }] : [])), ...cur.slice(lowerBound(cur, t1 + 1))];
}

/** Tremolo: a fast shake of `depth` pos at `rate` per second (held to the device's, tremoloTop) laid over the line itself, however few or
 *  many points it is stored in: a hold of two points shakes, a track with a point every frame too. The strokes' own turns and the ends of
 *  their holds are kept (a shake sample closer than a quarter period to one yields), the points between give way to the shake. Each shake is
 *  held to what the cap leaves on top of the line's own travel: a fast stroke shakes less, it is never flattened into a buzz. -> Script. */
export function tremoloFx(cur, t0, t1, p, ctx = {}) {
  const minGap = Math.max(1, ctx.minGapMs ?? 1), cap = (ctx.maxSpeed > 0 ? ctx.maxSpeed : Infinity) / 1000, H = (t) => 500 / clamp(paramsAt(p, ctx, t).rate, 1, tremoloTop(ctx.minGapMs)), d = p.depth / 2;
  const a = Math.max(t0, cur[0].at), b = Math.min(t1, cur[cur.length - 1].at), at = (t) => posAt(cur, t);
  if (!(b > a) || !(d > 0)) return cur;
  const turn = new Set(turnsIn(cur, a, b).map((x) => x.at)), pts = [{ at: a, y: at(a), d: 0 }];
  for (let i = lowerBound(cur, a + 1); i < lowerBound(cur, b); i++) {
    const q = cur[i], h = Math.min(H(q.at) / 2, q.at - cur[0].at, cur[cur.length - 1].at - q.at);
    if (turn.has(q.at) || Math.abs(q.pos - (at(q.at - h) + at(q.at + h)) / 2) > 2) pts.push({ at: q.at, y: q.pos, d: 0 });   // a corner
  }
  pts.push({ at: b, y: at(b), d: 0 });
  const own = pts.map((q) => q.at);
  let half = H(a);
  for (let k = 1, t = a + half, j = 0; t < b - half / 2; k++, t = ctx.driven?.rate ? t + (half = H(t)) : a + k * half) {   // paw-bmlb6.1: each shake its own length
    while (j < own.length && own[j] < t) j++;
    if (Math.min((own[j] ?? Infinity) - t, t - own[j - 1]) < Math.max(half / 2, minGap)) continue;
    pts.push({ at: Math.round(t), y: at(Math.round(t)), d: (k % 2 ? 1 : -1) * d * (ctx.strengthAt ? ctx.strengthAt(t) : 1) });   // paw-5q927: this shake's size
  }
  if (pts.length === own.length) return cur;
  pts.sort((x, y) => x.at - y.at);
  const room = (x, y) => (x && y ? Math.max(0, cap * (y.at - x.at) - Math.abs(y.y - x.y) - 1) / (x.d && y.d ? 2 : 1) : Infinity);
  const out = pts.map((q, i) => ({ at: q.at, pos: clamp(Math.round(q.y + Math.sign(q.d) * Math.min(Math.abs(q.d), room(pts[i - 1], q), room(q, pts[i + 1]))), 0, 100) }));
  return [...cur.slice(0, lowerBound(cur, a)), ...out, ...cur.slice(lowerBound(cur, b + 1))];
}

/** paw-txcdg, Wriggle (a tongue or a mouth working along the stroke; the owner's rimming / licking scripts): on each base
 *  stroke going `dir` ('up' = out, 'down', 'both') from turn to turn inside the span, from `from` of the way in, every 1 / rate
 *  s it slips back from the crest it reached toward where the stroke started and catches up. The crests stay on the trace (the
 *  turns, the range and the stroke's own timing stay); the slip grows from `slip` to `slipEnd` over the stroke, never back
 *  over more than half of the way come (its first slips are small: the turn is not touched twice). The rate is held to the device's (tremoloTop) and stretched a little so whole slips fit the stroke; `count` slips
 *  (0: as many as fit) one after the other, the stroke going on as it was after the last; a set count still gets one in half its time. A slip turns the stroke back for half its time and
 *  never longer than a fifth of the stroke's own (HELD): on a fast stroke it is a short small one, so the stroke still arrives in rhythm
 *  and is not held at its start and rushed after; the stroke goes on that long before the first. Each is held to what the device's cap
 *  leaves for it and for catching up (scaled to fit, never flattened into a buzz); no room for one: the stroke stays as it is. -> Script */
const HELD = 0.2;
export function wriggleFx(cur, t0, t1, p, ctx = {}) {
  const minGap = Math.max(1, ctx.minGapMs ?? 20), cap = ctx.maxSpeed ?? 450;
  // the script's own ends bound its first and last strokes (turnsIn leaves them out)
  const T = cur.length > 1 ? [cur[0], ...turnsIn(cur, t0 - 4000, t1 + 4000), cur[cur.length - 1]] : [], out = [];
  let from = 0;
  for (let j = 1; j < T.length; j++) {
    const A = T[j - 1], B = T[j], sg = Math.sign(B.pos - A.pos);
    if (A.at < t0 || B.at > t1 || !sg || (p.dir === 'up' && sg < 0) || (p.dir === 'down' && sg > 0)) continue;
    let ia = lowerBound(cur, A.at);   // the stroke leaves the turn where its hold ends
    while (ia + 1 < cur.length && cur[ia + 1].pos === A.pos && cur[ia + 1].at < B.at) ia++;
    const ta = cur[ia].at, tb = B.at, D = tb - ta, q = paramsAt(p, ctx, (ta + tb) / 2), per = 1000 / Math.min(q.rate, tremoloTop(minGap)), back = Math.min(per / 2, HELD * D);
    if (back < minGap) continue;
    const s = Math.round(ta + Math.max(clamp(q.from, 0, 0.9) * D, back)), fit = Math.max(Math.floor((tb - s) / per + 0.2), p.count > 0 && tb - s >= per / 2 ? 1 : 0), n = p.count > 0 ? Math.min(p.count, fit) : fit;
    if (n < 1) continue;
    const P = n === fit || tb - s - n * per < per / 2 ? (tb - s) / n : per, end = Math.round(s + n * P), at = (t) => posAt(cur, t), piece = [{ at: s, pos: Math.round(at(s)) }];
    let slips = 0;
    for (let k = 0; k < n; k++) {   // back from the crest before (tp), then on to the next crest (tc)
      const tp = Math.round(s + k * P), ts = Math.round(tp + Math.min(P / 2, HELD * D)), tc = Math.round(s + (k + 1) * P), u = (ts - ta) / D;
      const want = (p.slip + (p.slipEnd - p.slip) * u) * (ctx.strengthAt ? ctx.strengthAt(ts) : 1), room = Math.min((cap * (ts - tp)) / 1000, (cap * (tc - ts)) / 1000 - Math.abs(at(tc) - at(tp))) - 1;
      const size = Math.min(want, Math.abs(at(tp) - A.pos) / 2, room);
      if (size >= 1) { slips++; piece.push({ at: ts, pos: clamp(Math.round(at(tp) - sg * size), 0, 100) }); }
      if (tc < tb) piece.push({ at: tc, pos: clamp(Math.round(at(tc)), 0, 100) });
    }
    if (!slips) continue;   // nothing fits (a small stroke, or the cap is all the stroke's own): its points stay
    out.push(...cur.slice(from, ia + 1), ...piece);
    from = lowerBound(cur, end < tb ? end + 1 : tb);
  }
  return out.length ? [...out, ...cur.slice(from)] : cur;
}

/** Shudder: the stroke shakes as it arrives at a turn and as it leaves it. On each side of every turn of the chosen end (`at`: deep, top,
 *  both) a window of half `lasts`, never over half of that half-stroke's time (a quarter with both ends chosen), covers `reach` of the travel
 *  in equal steps at `rate` per second; each step first slips back by `size`. The turn itself, its hold and the turns beside it stay; the rest
 *  of each half-stroke keeps its shape, squeezed into the time left. Both sides or neither: no room for a step, or the squeezed rest faster
 *  than the cap, and the turn stays as it is. Only strokes whole inside the span. -> Script */
export function shudderFx(cur, t0, t1, p, ctx = {}) {
  const minGap = Math.max(1, ctx.minGapMs ?? 20), cap = (ctx.maxSpeed ?? 450) / 1000, both = p.at === 'both', want = p.at === 'top' ? 'top' : 'bottom';
  const T = cur.length > 1 ? [{ ...cur[0], end: true }, ...turnsIn(cur, t0 - 4000, t1 + 4000).filter((x) => x.at > cur[0].at && x.at < cur[cur.length - 1].at), { ...cur[cur.length - 1], end: true }] : [];
  for (const [i, x] of T.entries()) { x.i = lowerBound(cur, x.at); let j = x.i; while (cur[j + 1] && cur[j + 1].at < (T[i + 1]?.at ?? 0) && Math.abs(cur[j + 1].pos - x.pos) <= 1) j++; x.j = j; x.leave = cur[j].at; }
  /** The window beside turn k toward its neighbor (d -1 | 1): {w, steps: [{at, pos}]} from its edge to the turn, or null: no room. */
  const side = (k, d, q, size) => {
    const B = T[k], a = d < 0 ? T[k - 1].leave : B.leave, b = d < 0 ? B.at : T[k + 1].at, D = b - a, S = T[k + d].pos - B.pos, r = Math.min(q.reach, both ? 0.4 : 0.6);
    const w = Math.min(q.lasts / 2, D * (both ? 0.25 : 0.5)), n = Math.max(1, Math.round((w * q.rate) / 1000)), h = w / n / 2, sz = Math.min(size, cap * h - Math.abs(S * r) / n - 1);
    let top = 0;   // the half-stroke's fastest part, and what it becomes squeezed (one window or both)
    for (let i = lowerBound(cur, a); cur[i + 1]?.at <= b; i++) top = Math.max(top, Math.abs(cur[i + 1].pos - cur[i].pos) / (cur[i + 1].at - cur[i].at));
    const m = both ? 2 : 1, f = Math.max((1 - r) / (1 - w / D), (1 - m * r) / (1 - (m * w) / D));
    if (h < minGap || !(sz >= 1) || (f > 1 && top * f > cap)) return null;
    const from = d < 0 ? B.at : B.leave, steps = [];
    for (let s = 0; s < n; s++) steps.push({ at: from + d * (w - 2 * s * h), pos: B.pos + S * r * (1 - s / n) }, { at: from + d * (w - (2 * s + 1) * h), pos: B.pos + S * r * (1 - s / n) + Math.sign(S) * sz });
    return { w, r, steps };
  };
  const W = T.map((B, k) => {
    if (B.end || (!both && B.kind !== want) || T[k - 1].leave < t0 || T[k + 1].at > t1) return null;
    const q = paramsAt(p, ctx, B.at), size = q.size * (ctx.strengthAt ? ctx.strengthAt(B.at) : 1), a = side(k, -1, q, size), c = a && side(k, 1, q, size);
    return c && { a, c };
  });
  if (!W.some(Boolean)) return cur;
  const out = cur.slice(0, T[0].i), put = (at, pos) => out.push({ at: Math.round(at), pos: clamp(Math.round(pos), 0, 100) });
  for (let k = 0; k < T.length; k++) {
    const A = T[k], B = T[k + 1], x = W[k]?.c, y = W[k + 1]?.a;   // the windows after A and before B
    out.push(...cur.slice(A.i, A.j + 1));
    if (!B) { out.push(...cur.slice(A.j + 1)); break; }
    if (!x && !y) { out.push(...cur.slice(A.j + 1, B.i)); continue; }
    const a = A.leave, b = B.at, a1 = a + (x?.w ?? 0), b1 = b - (y?.w ?? 0), p1 = A.pos + (B.pos - A.pos) * (x?.r ?? 0), p2 = B.pos - (B.pos - A.pos) * (y?.r ?? 0);
    for (const q of (x?.steps ?? []).toReversed()) put(q.at, q.pos);
    for (const q of cur.slice(A.j + 1, B.i)) {   // the rest: the half-stroke's own shape between the windows
      const at = a1 + ((q.at - a) / (b - a)) * (b1 - a1);
      if (at - a1 >= minGap && b1 - at >= minGap) put(at, p1 + ((q.pos - A.pos) / (B.pos - A.pos)) * (p2 - p1));
    }
    for (const q of y?.steps ?? []) put(q.at, q.pos);
  }
  return out;
}

/** Grind: the big motion rests and small even strokes play at one end: from the first to the last turn of that end inside the span (none:
 *  over all of it, eased in from the line and back out) `rate` strokes a second between `at` and `at` + `size` (- `size` with `at` in the
 *  upper half), each one's size varied by the share `uneven` and held to the cap. -> Script */
export function grindFx(cur, t0, t1, p, ctx = {}) {
  const a = Math.max(t0, cur[0].at), b = Math.min(t1, cur[cur.length - 1].at), cap = (ctx.maxSpeed ?? 450) / 1000, top = p.at >= 50, T = turnsIn(cur, a, b).filter((x) => x.kind === (top ? 'top' : 'bottom'));
  const lead = (t) => Math.max(100, (1.5 * Math.abs(posAt(cur, t) - p.at)) / cap), L = T[T.length - 1];
  let s = T[0]?.at ?? a, e = L?.at ?? b;
  if (L) { let j = lowerBound(cur, L.at); while (cur[j + 1]?.at <= b && Math.abs(cur[j + 1].pos - L.pos) <= 1) j++; e = cur[j].at; }   // its hold too
  const alone = !L || e - s < 1000 / p.rate, own = alone ? [a, b] : [];
  if (alone) { s = a + lead(a); e = b - lead(b); }
  const per = [], Q = [];
  for (let t = s; ;) { const q = paramsAt(p, ctx, t), d = 1000 / q.rate; if (t + d / 2 > e || (t === s && t + d > e + 1)) break; per.push(d); Q.push(q); t += d; }
  if (!per.length) return cur;
  const k = (e - s) / per.reduce((x, y) => x + y, 0), out = [], put = (at, pos) => out.push({ at: Math.round(at), pos: clamp(Math.round(pos), 0, 100) });
  if (alone) put(a, posAt(cur, a));
  let t = s;
  per.forEach((d, i) => {
    const D = d * k, q = Q[i], z = q.size * (ctx.strengthAt ? ctx.strengthAt(t + D / 2) : 1) * (1 + 1.7 * q.uneven * (2 * drawOf(1, i) - 1));
    put(t, q.at); put(t + D / 2, q.at + (top ? -1 : 1) * Math.min(z, (cap * D) / 2 - 1 - Math.abs((Q[i + 1] ?? q).at - q.at)));
    t += D;
  });
  put(e, Q[Q.length - 1].at);
  if (alone) put(b, posAt(cur, b));
  const first = alone ? a : s, last = alone ? b : e;
  return [...cur.slice(0, lowerBound(cur, first)), ...out, ...cur.slice(lowerBound(cur, last + 1))];
}

/** Nudge (a hand touch kept parametric, paw-1292.1): the turn nearest `at` inside the span moved by dms / dpos; the points
 *  between it and its neighbor turns follow linearly. Anchored to the time, not to a point: after a re-track it moves
 *  whichever turn is now nearest (none inside the span: nothing). -> Script. */
export function nudgeFx(cur, t0, t1, p) {
  const i0 = lowerBound(cur, t0), i1 = lowerBound(cur, t1 + 1);
  if (i1 - i0 < 1 || (!p.dms && !p.dpos)) return cur;
  let best = -1;
  for (let i = Math.max(1, i0); i < Math.min(i1, cur.length - 1); i++) {
    const s0 = Math.sign(cur[i].pos - cur[i - 1].pos), s1 = Math.sign(cur[i + 1].pos - cur[i].pos);
    if (s0 && s1 && s0 !== s1 && (best < 0 || Math.abs(cur[i].at - p.at) < Math.abs(cur[best].at - p.at))) best = i;
  }
  if (best < 0) return cur;
  const lo = cur[best - 1].at + 1, hi = cur[best + 1].at - 1, at = clamp(Math.round(cur[best].at + p.dms), lo, hi);
  const out = cur.slice();
  out[best] = { at, pos: clamp(Math.round(cur[best].pos + p.dpos), 0, 100) };
  return out;
}

/** paw-68kqx: Tremolo's top rate on a device whose points must be minGapMs apart: two shake samples per minGap or more, so
 *  the shortest gap never thins the shake away (0.5 steps, as its handle). -> per second. */
export const tremoloTop = (minGapMs) => (minGapMs > 0 ? clamp(Math.floor(1000 / minGapMs) / 2, 1, 30) : 30);
/** paw-68kqx: the params a NEW effect of `kind` is stamped with (a saved one keeps the schema default it played with: Tremolo
 *  depth 12, Humanize subtle). ctx {minGapMs}: the ceiling's (lib/finish.js CEILING). -> params.
 *  Tremolo: depth 20 at one shake a second under the device's top rate (generic 5/s, Capstan 8/s). At the top rate the shake
 *  points sit right at minGap and the limiter thinned them: a new Tremolo on the generic profile read "The device's limits take
 *  most of this back" at once (0.87 of a 25 deep shake over 20-80 strokes at 600 ms; this one 0.33, the note shows above 2/3). */
export function freshParams(kind, ctx = {}) {
  if (kind === 'tremolo') return { depth: 20, rate: Math.max(1, Math.min(8, tremoloTop(ctx.minGapMs) - 1)) };
  if (kind === 'humanize') return { preset: 'natural' };
  if (kind === 'wriggle') return { rate: Math.min(7, tremoloTop(ctx.minGapMs)) };
  return {};
}
/** Params `keys` of a `kind` effect back to default (a handle's double-click): a new effect's value (freshParams: under the
 *  device's top rate), else none (the schema default). -> {key: value | undefined} */
export const resetParams = (kind, keys, ctx = {}) => { const f = freshParams(kind, ctx); return Object.fromEntries(keys.map((k) => [k, f[k]])); };

export const MORE_KINDS = {
  smooth: opKind('smooth', 'Smooth', 'shape', '#5fb3a8', [N('window', 'Smooths over', 200, 20, 2000, 10, 'ms')], { ease: true, drive: { window: 'Smooths over' }, fixed: { method: 'moving', refit: 'simplify', tolerance: 1 }, tip: 'Iron out the wobble inside each stroke' }),
  // paw-ew28f: params.down / up (the shape) and at (the stroke it was taken from) are no numbers to type: timeline/match.js writes them
  match: { label: 'Match strokes', group: 'shape', color: '#2fc4a0', schema: [{ key: 'timing', label: 'Small turns timed by', type: 'choice', default: 'own', choices: ['own', 'shape'] }], apply: matchFx, tip: 'Every stroke takes the shape of one of them' },
  speedLimit: opKind('capSpeed', 'Speed limit', 'shape', '#f5a733', [N('maxSpeed', 'Top speed', 400, 50, 1000, 5, 'pos/s')], { drive: { maxSpeed: 'Top speed' }, tip: 'Cap stroke speed; times stay, depth gives way' }),
  amplitude: opKind('scale', 'Amplitude', 'depth', '#4da6ff', [N('factor', 'Size of the strokes', 1.3, 0, 3, 0.01, 'x'), { key: 'pivot', label: 'Around', type: 'choice', default: 'mid', choices: ['mid', 'top', 'bottom', 'mean'] }], { ease: true, strength: { key: 'factor' }, drive: { factor: 'Size' }, tip: 'Scale the strokes up or down' }),
  offset: opKind('offset', 'Depth shift', 'depth', '#6e84f0', [N('amount', 'Moves the strokes by', -10, -60, 60, 1, 'pos')], { ease: true, strength: { key: 'amount' }, drive: { amount: 'Shift' }, tip: 'Move every stroke deeper or shallower' }),
  extremes: opKind('extremes', 'Punchier turns', 'depth', '#a98bff', [N('amount', 'Turns pushed out by', 6, -30, 30, 1, 'pos'), { key: 'which', label: 'Which turns', type: 'choice', default: 'both', choices: ['both', 'tops', 'bottoms'] }], { ease: true, retired: true, tip: 'Tops and bottoms pushed further out' }),
  tremolo: { label: 'Tremolo', group: 'rhythm', color: '#e0607e', strength: { key: 'depth' }, drive: { depth: 'Shake size', rate: 'Shakes per second' }, schema: [N('rate', 'Shakes per second', 8, 1, 30, 0.5, '/s'), N('depth', 'Shake size', 12, 0, 40, 1, 'pos')], apply: tremoloFx, tip: 'A fast shake laid over the strokes' },
  // paw-txcdg: defaults off the owner's scripts: rimming (5 / s on the up strokes), licking (4 / s, up) and fellatio (down,
  // 5 / s), a slip of 5 growing to 12
  wriggle: { label: 'Wriggle', group: 'rhythm', color: '#ff8a5c', strength: { key: 'slip' }, drive: { slip: 'Slip size', rate: 'Slips per second', from: 'Starts into the stroke' }, schema: [N('rate', 'Slips per second', 7, 1, 30, 0.5, '/s'), N('slip', 'Slips back by (start)', 3, 0, 40, 1, 'pos'),
    N('slipEnd', 'Slips back by (end)', 12, 0, 40, 1, 'pos'), N('from', 'Starts into the stroke', 0, 0, 0.9, 0.01, 'share'),
    { key: 'count', label: 'Slips in a stroke (0: as many as fit)', type: 'int', default: 0, min: 0, max: 12, step: 1 },
    { key: 'dir', label: 'On the strokes going', type: 'choice', default: 'up', choices: ['up', 'down', 'both'] }], apply: wriggleFx, tip: 'The stroke slips back and catches up' },
  // paw-bmlb6.1: measured on 65 scripts (Dec 23): slips of 7.5, 10 a second, within a quarter of the travel, 400 ms with the turn in the middle
  shudder: { label: 'Shudder', group: 'rhythm', color: '#e8a13c', strength: { key: 'size' }, drive: { size: 'Slip size', rate: 'Slips per second', lasts: 'How long', reach: 'Reach' }, schema: [N('size', 'Slips back by', 8, 1, 30, 1, 'pos'), N('rate', 'Slips per second', 10, 2, 20, 0.5, '/s'),
    N('lasts', 'Shakes for', 400, 100, 1500, 10, 'ms'), N('reach', 'Reach into the stroke', 0.25, 0.1, 0.6, 0.01, 'share'),
    { key: 'at', label: 'At which end', type: 'choice', default: 'deep', choices: ['deep', 'top', 'both'] }], apply: shudderFx, tip: 'Shakes as the stroke arrives and as it leaves' },
  // small strokes at the deep end: 117 runs, 17 scripters: 20 (7-30), 4 a second
  grind: { label: 'Grind', group: 'rhythm', color: '#c98bff', strength: { key: 'size' }, drive: { size: 'Stroke size', rate: 'Strokes per second', at: 'Where', uneven: 'Uneven' }, schema: [N('at', 'Grinds at', 0, 0, 100, 1, 'pos'), N('size', 'Stroke size', 20, 2, 40, 1, 'pos'),
    N('rate', 'Strokes per second', 4, 1, 12, 0.5, '/s'), N('uneven', 'Uneven', 0.1, 0, 0.5, 0.01, 'share')], apply: grindFx, tip: 'Small strokes at one end while the big ones rest' },
  double: opKind('doubleTime', 'Double strokes', 'rhythm', '#d9e82e', [{ key: 'factor', label: 'Strokes per stroke', type: 'int', default: 2, min: 2, max: 4, step: 1 }], { whole: true, tip: 'Split every stroke into two or more' }),
  halve: opKind('halfTime', 'Halve strokes', 'rhythm', '#8ce05a', [{ key: 'factor', label: 'Strokes merged', type: 'int', default: 2, min: 2, max: 4, step: 1 }], { whole: true, tip: 'Merge every two strokes into one' }),
  timeShift: opKind('shift', 'Time offset', 'rhythm', '#1fc3fa', [N('dt', 'Moves the strokes by', 40, -1000, 1000, 1, 'ms')], { blend: 'dt', drive: { dt: 'Moved by' }, fixed: { collide: 'clamp' }, tip: 'Move the strokes earlier or later, as for lip sync' }),
  humanize: opKind('humanize', 'Humanize', 'rhythm', '#cc5cbc', [N('amount', 'How loose', 1, 0, 3, 0.1, 'x'), N('seed', 'Variation', 1, 1, 999, 1), { key: 'preset', label: 'Feel', type: 'choice', default: 'subtle', choices: ['subtle', 'natural', 'loose'] }], { fixed: { keepEnds: true }, strength: { key: 'amount' }, drive: { amount: 'Looseness' }, moves: true, tip: 'Random timing and depth, the same every run' }),
  midpoints: opKind('subdivide', 'Round the motion', 'points', '#3cebc0', [{ key: 'steps', label: 'Points between turns', type: 'int', default: 3, min: 1, max: 9, step: 1 }], { fixed: { shape: 'sine' }, retired: true, tip: 'Points between the turns on a sine curve' }),
  turnsOnly: opKind('keepExtremes', 'Turns only', 'points', '#a0a3a8', [N('minProminence', 'Ignore turns smaller than', 0, 0, 40, 1, 'pos')], { fixed: { keepEnds: true }, retired: true, tip: 'Every point between the turns removed' }),
  nudge: { label: 'Nudge', group: 'hand', color: '#ff5cb3', schema: [N('at', 'Stroke at', 0, 0, 1e9, 1, 'ms'), N('dms', 'Moved by', 0, -500, 500, 1, 'ms'), N('dpos', 'Moved by', 0, -100, 100, 1, 'pos')], apply: nudgeFx, noEnv: true, tip: 'Move one turn by hand, kept through re-tracks' },
};

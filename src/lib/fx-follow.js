// fx-follow.js -- paw-5q927, Strength follows (owner 2026-12-17: "a flat modifier is boring, one driven by the scene is fun",
// then "All three at once"). A kind that names its strength param (`strength: {key, hit?}` on its FX_KINDS entry: Bumping /
// Flick / Slap the rebound, Throbbing / Winking the dip, Wriggle the slip, Tremolo the shake) may have that strength follow
// the scene: p.strengthFrom = 'thrust' | 'part:<group name>' | 'mask:<part>'; absent or anything else: Flat, as it always
// played. The source over the modifier's span maps each moment between its 10th and 90th percentile onto a multiplier from
// p.strengthLo (the weakest, FOLLOW_LO) to p.strengthHi (the strongest, FOLLOW_HI) on the strength he set.
//   thrust  the script under the modifier: each stroke's travel x its speed over the last ARRIVE_MS into its deep turn; t
//           reads the stroke it falls in (from its top to the next top)
//   part    ctx.partMotion(name, t0, t1) -> {t, v} (the app: the part's speed, from the run playing at each t)
//   sam     'sam:<run>:<group>[:area|:length]' (owner Dec 18): a SAM run's part, ctx.samStretch(run, group, signal, t0, t1) ->
//           {t, v} from its stored masks (lib/mask-signal.js, no job); with the run gone: the part's mask, as `mask`
//   mask    e.strengthMask {t0, t1, part, t, v} (the sidecar's `grow` job over the span: how much the part grows or
//           stretches against its moving median); an answer for another span or part counts for nothing
// A series is read around t: a hit kind (the bumps: `hit` names the turns they land on) its peak within JOLT_MS (the jolt),
// mapped from its values at those turns; the rest its mean within SMOOTH_MS, mapped from every sample in the span.
// Windows from test/fx-follow.test.mjs: a 120 ms bump train sits inside JOLT_MS; SMOOTH_MS is about half a stroke at 1 / s.
// Nothing under it (no part tracked there, no mask answer yet, a source that does not change over the span): Flat, and
// followOf says why. Pure.
// paw-bmlb6.1, drive: any number a kind lists (its FX_KINDS `drive`; lib/fx.js drivable) follows a source the same way, each its own:
// e.drive = {[param key]: {src, lo, hi, seed?}}, the set value x m(t), m = lo where the source is weakest .. hi where it is
// strongest (lo over hi: the other way around). p.strengthFrom / Lo / Hi read as the drive of the kind's strength key; an entry there wins.
// Four sources need no tracking (strokesUnder: a stroke runs from one out turn to the next):
//   size      the stroke's travel, speed  its speed: over the span's strokes as above, but strokes of nearly one size (under
//             EVEN of it apart) stay near the middle of lo..hi, so tracking noise is never blown up into big and small
//   progress  0 at the span's start, 1 at its end; random  a number per stroke from `seed` (no strokes: one per second)
import { posAt } from './core/script.js';
import { clamp } from './gen/util.js';
import { turnsIn, strokeTurnsIn } from './edit/strokes.js';
import { samSource, groupPart } from './mask-signal.js';
import { strokesUnder, drawOf } from './fx-keys.js';

export const FOLLOW_LO = 0.25, FOLLOW_HI = 1.75, FOLLOW_MAX = 3;
export const ARRIVE_MS = 100, JOLT_MS = 150, SMOOTH_MS = 300, EVEN = 0.25;
/** The sources that need no tracking and no mask, in picker order. */
export const PLAIN_SOURCES = Object.freeze(['thrust', 'size', 'speed', 'progress', 'random']);

/** p.strengthFrom read (sourceOf). */
export const followSource = (p) => sourceOf(p?.strengthFrom);
/** A source's string read: {src: 'thrust' | 'size' | 'speed' | 'progress' | 'random'} | {src: 'part' | 'mask', name} | {src: 'sam',
 *  name (its part), run, group, signal} | null (none, or not a source: Flat). */
export function sourceOf(from) {
  const s = typeof from === 'string' ? from : '';
  if (PLAIN_SOURCES.includes(s)) return { src: s };
  const q = s.startsWith('sam:') ? samSource(s.slice(4)) : null;
  if (q) return { src: 'sam', name: groupPart(q.group), ...q };
  const m = /^(part|mask):([a-z0-9_]+)$/.exec(s);
  return m ? { src: m[1], name: m[2] } : null;
}
/** The weakest and strongest multipliers: {lo, hi}, 0 <= lo <= hi <= FOLLOW_MAX. */
export function followRange(p) {
  const n = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d), lo = clamp(n(p?.strengthLo, FOLLOW_LO), 0, FOLLOW_MAX);
  return { lo, hi: clamp(n(p?.strengthHi, FOLLOW_HI), lo, FOLLOW_MAX) };
}
/** Everything modifier e's numbers follow: {[param key]: {src (the string), lo, hi, seed?, old?: true (p.strengthFrom)}}, the keys its kind
 *  (its FX_KINDS entry) lists only, sources that read only; {} (all flat). */
export function drivesOf(e, kind) {
  const out = {}, p = e?.params, key = kind?.strength?.key, D = e?.drive && typeof e.drive === 'object' ? e.drive : null;
  if (key && followSource(p)) out[key] = { src: p.strengthFrom, ...followRange(p), old: true };
  if (D && kind?.drive) for (const k of Object.keys(kind.drive)) {
    const d = D[k];
    if (!d || !sourceOf(d.src)) continue;
    const n = (v, x) => clamp(typeof v === 'number' && Number.isFinite(v) ? v : x, 0, FOLLOW_MAX);
    out[k] = { src: d.src, lo: n(d.lo, FOLLOW_LO), hi: n(d.hi, FOLLOW_HI), ...(Number.isFinite(d.seed) ? { seed: Math.round(d.seed) } : {}) };
  }
  return out;
}

/** p as it stands at t: its driven numbers (ctx.driven {key: t -> value}, lib/fx.js drivenCtx) read there. p itself: none is. */
export const paramsAt = (p, ctx, t) => (ctx?.driven ? { ...p, ...Object.fromEntries(Object.entries(ctx.driven).map(([k, at]) => [k, at(t)])) } : p);
/** A value per stroke (at) for a kind that acts on every point: read at the turns (an out turn is the stroke's that ends on it), straight
 *  between them, so it never steps. */
export function overTurns(at, cur, t0, t1) {
  const V = strokeTurnsIn(cur, t0, t1, 3000).map((x) => ({ at: x.at, pos: at(x.at - (x.kind === 'top' ? 1 : 0)) }));
  return V.length ? (t) => posAt(V, t) : at;
}

/** The strokes of cur around [t0, t1]: [{t0 (its top), t1 (the next top), at (its deep turn), v (travel x arrival speed)}]. */
export function thrustStrokes(cur, t0, t1) {
  const T = turnsIn(cur, t0 - 4000, t1 + 4000), out = [];
  for (let j = 1; j < T.length; j++) {
    const a = T[j - 1], b = T[j];
    if (a.kind !== 'top' || b.kind !== 'bottom') continue;
    const dt = Math.min(ARRIVE_MS, b.at - a.at), travel = a.pos - b.pos;
    if (!(dt > 0) || !(travel > 0)) continue;
    const speed = (1000 * (posAt(cur, b.at - dt) - b.pos)) / dt;
    out.push({ t0: a.at, t1: T[j + 1]?.at ?? b.at + (b.at - a.at), at: b.at, v: travel * Math.max(0, speed) });
  }
  return out;
}

/** Series {t, v} (NaN / null gaps) read at t: its peak (peak) or mean within half ms; NaN when nothing there. */
export function readAt(s, t, half, peak) {
  let acc = peak ? -Infinity : 0, n = 0, lo = 0, hi = s.t.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (s.t[m] < t - half) lo = m + 1; else hi = m; }
  for (let i = lo; i < s.t.length && s.t[i] <= t + half; i++) {
    const v = s.v[i];
    if (!Number.isFinite(v)) continue;   // a gap (NaN; a saved answer's null)
    if (peak) acc = Math.max(acc, v); else acc += v;
    n++;
  }
  return n ? (peak ? acc : acc / n) : NaN;
}

const quantile = (xs, q) => { const s = [...xs].sort((a, b) => a - b), k = (s.length - 1) * q, i = Math.floor(k); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i); };
/** Values -> (v) => multiplier: q10..q90 onto lo..hi (clamped); null when they do not change (fewer than 2, or q90 <= q10). */
export function mapper(values, { lo, hi }) {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < 2) return null;
  const a = quantile(xs, 0.1), b = quantile(xs, 0.9);
  if (!(b > a)) return null;
  return (v) => lo + (hi - lo) * clamp((v - a) / (b - a), 0, 1);
}

/** The mask answer of e for its own span and part, or null (e.driveMasks {[part]: answer}: where two numbers follow two parts). */
export const maskAnswer = (e, name) => [e?.strengthMask, e?.driveMasks?.[name]]
  .find((m) => m && m.t0 === e.t0 && m.t1 === e.t1 && m.part === name && m.t?.length && m.t.length === m.v?.length) ?? null;

/** size, speed, progress, random over [t0, t1] of cur -> {at(t)} | {why: 'still'} (no strokes there). late: t is an out turn, and the
 *  stroke meant is the one that arrives on it. */
function plainAt(e, src, { lo, hi, seed = 1 }, key, cur, t0, t1, late) {
  const to = (x) => lo + (hi - lo) * clamp(x, 0, 1);
  if (src === 'progress') return { at: (t) => to((t - e.t0) / Math.max(1, e.t1 - e.t0)) };
  const { strokes: S } = strokesUnder(cur, t0, t1), of = (t) => { if (late) t--; let a = 0, b = S.length - 1; while (a < b) { const m = (a + b) >> 1; if (S[m].t1 > t) b = m; else a = m + 1; } return S[a]; };
  if (src === 'random') { const memo = new Map(), draw = (k) => { if (!memo.has(k)) memo.set(k, to(drawOf(`${seed}|${key}`, k))); return memo.get(k); }; return { at: (t) => draw(S.length ? of(t).k : Math.floor((t - e.t0) / 1000)) }; }
  const v = S.filter((s) => s.t1 > t0 && s.t0 < t1).map((s) => (src === 'size' ? s.travel : s.speed));
  if (!v.length) return { why: 'still' };
  const a = quantile(v, 0.1), b = quantile(v, 0.9), w = Math.max(b - a, EVEN * b, 1e-6), c = (a + b) / 2;
  return { at: (t) => { const s = of(t); return to(((src === 'size' ? s.travel : s.speed) - c) / w + 0.5); } };
}

/**
 * What modifier e's strength follows over [t0, t1] of cur (the script under it), or another number of it (key: drivesOf's). kind: its
 * FX_KINDS entry, p: fxParams(e). -> null (Flat: nothing picked for it) | {src, name?, at?: (t) => multiplier, why?: 'untracked'
 * (no part tracked there) | 'nomask' (no answer for this span yet) | 'still' (the source does not change over the span)}.
 * Only with `at` does it change anything.
 */
export function followOf(e, p, kind, cur, t0, t1, ctx = {}, key = kind?.strength?.key) {
  const R = drivesOf({ ...e, params: p }, kind)[key], f = R && sourceOf(R.src);
  if (!f) return null;
  const hit = kind.strength?.hit;
  if (f.src !== 'thrust' && PLAIN_SOURCES.includes(f.src)) return { ...f, ...plainAt(e, f.src, R, key, cur, t0, t1, hit === 'top') };
  if (f.src === 'thrust') {
    const S = thrustStrokes(cur, t0, t1), m = mapper(S.filter((s) => s.at >= t0 && s.at <= t1).map((s) => s.v), R);
    if (!m) return { ...f, why: 'still' };
    return { ...f, at: (t) => { let k = S.findIndex((s) => t < s.t1); if (k < 0) k = S.length - 1; return m(S[k].v); } };
  }
  // a SAM run's part (ctx.samStretch: its stored masks, no job); its run gone or not loaded: the part's mask job (Auto)
  const s = f.src === 'part' ? ctx.partMotion?.(f.name, t0, t1) : (f.src === 'sam' && ctx.samStretch?.(f.run, f.group, f.signal, t0, t1)) || maskAnswer(e, f.name);
  if (!s?.t?.length) return { ...f, why: f.src === 'part' ? 'untracked' : 'nomask' };
  const half = hit ? JOLT_MS : SMOOTH_MS, read = (t) => readAt(s, t, half, !!hit);
  // the values it maps from: a hit kind's at its hits (the turns it bumps on), the rest's at every sample in the span
  const at = hit ? turnsIn(cur, t0, t1).filter((x) => x.kind === hit).map((x) => x.at) : Array.from(s.t).filter((t) => t >= t0 && t <= t1), vals = at.map(read);
  const m = mapper(vals, R);
  if (!m) return { ...f, why: vals.some((v) => v === v) ? 'still' : f.src === 'part' ? 'untracked' : 'nomask' };
  return { ...f, at: (t) => { const v = read(t); return v === v ? m(v) : 1; } };
}

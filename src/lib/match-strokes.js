// match-strokes.js -- the Match strokes modifier (paw-ew28f): the strokes under it take the shape of one of them. Pure
// (test/match-strokes.test.mjs). Owner, 2026-12-26, a live-action Flow run whose raw motion bounces at every bottom while the points show it on
// some: "could there be a way to make each stroke match the shape? big little, without locking a speed, or time or anything else".
//   The shape: what lies between two big turns, the way in (down) and the way out (up) apart, as [[u, v]]: u the share of the time from one
//   turn to the next, v the share of the travel. A bounce is two of these points: up to v .06 and back to .01.
//   A stroke: its big turns keep their times and depths; what lies between them becomes the shape, over its own time and travel. So a long
//   stroke gets a long bounce and a small one a small one, and nothing of the speed is fixed.
//   Its own motion: where the tracked signal (ctx.rawMotion) bounces near that place as well, the bounce goes to where it is there.
import { lowerBound } from './core/script.js';
import { turnsIn } from './edit/strokes.js';
import { clamp } from './gen/util.js';

/** BIG: a turn is a stroke's own when the line comes back by this share of the travel here (a bounce comes back by less). REST: the line has
 *  arrived at a turn within this share of the half-stroke. NEAR / WIDE: how far from the shape's place (share of the time), and how much
 *  longer or shorter, a bounce of the motion may be. SEEN: the least it comes back by (share of its travel). */
export const MATCH = Object.freeze({ BIG: 0.35, REST: 0.15, NEAR: 0.15, WIDE: 3, SEEN: 0.008 });
const PAD = 4000;

/** The big turns of script around [t0, t1], in turn top / bottom: [{at (the line arrives there), pos (the furthest it goes), kind, end? (the
 *  script starts or stops there: nothing arrives)}]. */
export function bigTurns(script, t0, t1) {
  const a = t0 - PAD, b = t1 + PAD, seg = script.slice(Math.max(0, lowerBound(script, t0) - 1), lowerBound(script, t1 + 1) + 1);
  if (seg.length < 2) return [];
  const pos = seg.map((q) => q.pos).sort((x, y) => x - y), travel = pos[Math.floor(0.95 * (pos.length - 1))] - pos[Math.floor(0.05 * (pos.length - 1))];
  const min = Math.max(8, MATCH.BIG * travel), T = turnsIn(script, a, b, min);
  const edge = (q, x) => (x && q.at >= a && q.at <= b && Math.abs(q.pos - x.pos) >= min && (q.pos > x.pos) === (x.kind === 'bottom') ? [{ at: q.at, pos: q.pos, kind: x.kind === 'top' ? 'bottom' : 'top', end: true }] : []);
  T.unshift(...edge(script[0], T[0])); T.push(...edge(script[script.length - 1], T.at(-1)));
  return T.map((x, k) => {
    if (x.end) return x;
    const from = T[k - 1]?.at ?? a, to = T[k + 1]?.at ?? b, s = x.kind === 'top' ? 1 : -1, d = MATCH.REST * Math.min(...[T[k - 1], T[k + 1]].filter(Boolean).map((y) => Math.abs(y.pos - x.pos)), 100);
    // the first point that is there and from which the line goes back or rests: a bounce after it is not another arrival
    for (let i = lowerBound(script, from + 1); i < script.length && script[i].at < Math.min(to, x.at); i++) {
      const q = script[i], n = script[i + 1];
      if (s * (x.pos - q.pos) <= d && n && s * (n.pos - q.pos) <= 0) return { at: q.at, pos: x.pos, kind: x.kind };
    }
    return x;
  });
}
const inside = (script, a, b) => script.slice(lowerBound(script, a.at + 1), lowerBound(script, b.at));
const shape = (script, a, b) => inside(script, a, b).map((q) => [+((q.at - a.at) / (b.at - a.at)).toFixed(4), +((q.pos - a.pos) / (b.pos - a.pos)).toFixed(4)]);

/** The stroke of script at ms t: the bottom it is nearest to with the way in and out of it -> {down, up (its shape), at (that bottom), t0, t1 (the
 *  tops beside it)} | null: no whole stroke there. */
export function strokeShape(script, t) {
  const T = bigTurns(script, t - PAD, t + PAD);
  let best = null;
  T.forEach((x, k) => { if (x.kind === 'bottom' && T[k - 1] && T[k + 1] && (!best || Math.abs(x.at - t) < Math.abs(best.x.at - t))) best = { x, k }; });
  if (!best) return null;
  const { x, k } = best, A = T[k - 1], B = T[k + 1];
  if (t < A.at - 1 || t > B.at + 1) return null;
  return { down: shape(script, A, x), up: shape(script, x, B), at: x.at, t0: A.at, t1: B.at };
}

/** Where line L ([[u, v]], u rising) turns back on its way 0 -> 1: [[u of the reach, u of the return, how far back]]. */
function backs(L) {
  const out = [];
  let hi = [0, 0], lo = null;
  for (const q of [...L, [1, 1]]) {
    if (lo ? q[1] <= lo[1] : q[1] < hi[1]) lo = q;
    else if (lo) { if (q[1] > hi[1] || q[1] - lo[1] > 0) { out.push([hi[0], lo[0], hi[1] - lo[1]]); lo = null; } }
    if (!lo && q[1] >= hi[1]) hi = q;
  }
  return out.filter((x) => x[0] > 0 && x[1] > x[0]);
}
/** The shape's times moved to where the motion raw ({t, v}) turns back between a and b, for each place both do. -> (u) => u. */
function ownTime(want, raw, a, b) {
  if (!raw?.t?.length || !want.length) return null;
  const from = (t) => { let lo = 0, hi = raw.t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (raw.t[m] < t) lo = m + 1; else hi = m; } return lo; };
  const i = from(a.at), j = from(b.at), D = b.at - a.at, p = raw.v[i], span = raw.v[j] - p, L = [];
  if (!(Math.abs(span) > 1e-3)) return null;   // (also a gap: NaN)
  for (let k = i + 1; k < j; k++) if (raw.v[k] === raw.v[k]) L.push([(raw.t[k] - a.at) / D, (raw.v[k] - p) / span]);
  const seen = backs(L).filter((x) => x[2] >= MATCH.SEEN), K = [[0, 0]];
  for (const [u1, u2] of want) {
    const near = seen.filter((x) => Math.abs(x[0] - u1) <= MATCH.NEAR && x[1] - x[0] >= (u2 - u1) / MATCH.WIDE && x[1] - x[0] <= (u2 - u1) * MATCH.WIDE && x[0] > K.at(-1)[1]);
    const best = near.sort((x, y) => y[2] - x[2])[0];
    if (best) K.push([u1, best[0]], [u2, best[1]]);
  }
  if (K.length < 2 || K.at(-1)[1] >= 1) return null;
  K.push([1, 1]);
  return (u) => { let k = 1; while (k < K.length - 1 && u > K[k][0]) k++; const [x, y] = [K[k - 1], K[k]]; return x[1] + ((u - x[0]) * (y[1] - x[1])) / (y[0] - x[0]); };
}

/** The modifier (fx-kinds.js `match`): p {down, up (the shape; none yet: the stroke in the middle of the span), timing 'own' (a bounce where the
 *  stroke's own motion has it) | 'shape'}. */
export function matchFx(cur, t0, t1, p, ctx = {}) {
  if (cur.length < 3) return cur;
  if (!Array.isArray(p.up) || !Array.isArray(p.down)) { const s = strokeShape(cur, (t0 + t1) / 2); if (!s) return cur; p = { ...p, ...s }; }
  const minGap = Math.max(1, ctx.minGapMs ?? 20), T = bigTurns(cur, t0, t1), raw = p.timing === 'shape' ? null : ctx.rawMotion?.(t0, t1) ?? null, out = [];
  let done = 0;   // cur's points up to here are in out
  T.slice(1).forEach((b, k) => {
    const a = T[k];
    if (a.at < t0 || b.at > t1 || a.kind === b.kind || (a.end && k === 0)) return;
    const S = b.kind === 'top' ? p.up : p.down, D = b.at - a.at, i = lowerBound(cur, a.at), j = lowerBound(cur, b.at);
    const time = ownTime(backs(S), raw, a, b) ?? ((u) => u), mid = [];
    for (const [u, v] of S) {
      const at = Math.round(a.at + time(u) * D), pos = clamp(Math.round(a.pos + v * (b.pos - a.pos)), 0, 100);
      if (at - (mid.at(-1)?.at ?? a.at) >= minGap && b.at - at >= minGap) mid.push({ at, pos });
    }
    out.push(...cur.slice(done, i), { ...cur[i], at: a.at, pos: a.pos }, ...mid);
    done = j;
    if (cur[j]?.at === b.at && cur[j].pos !== b.pos) { out.push({ ...cur[j], pos: b.pos }); done = j + 1; }
  });
  if (!done) return cur;
  out.push(...cur.slice(done));
  const res = out.filter((q, k) => !k || q.at > out[k - 1].at);
  return res.length === cur.length && res.every((q, k) => q.at === cur[k].at && q.pos === cur[k].pos) ? cur : res;
}

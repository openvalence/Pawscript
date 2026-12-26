// Turning-point utilities shared by many tools.

/** Turning points with prominence >= minProminence (pos units), as [{i, kind:'top'|'bottom'}] in index order.
 *  A zig-zag filter: a reversal counts once the signal has retraced by minProminence from the running extreme.
 *  On a plateau the first index wins. endpoints (default true) includes the first/last action (as the opposite kind
 *  of their neighboring turn); false excludes them. Fewer than two actions or a flat script -> []. */
export function turns(script, minProminence = 0, { endpoints = true } = {}) {
  const n = script.length;
  if (n < 2) return [];
  const P = Math.max(0, minProminence), p = (i) => script[i].pos;
  const out = [];
  let hi = 0, lo = 0, dir = 0, cand = 0;
  for (let i = 1; i < n; i++) {
    const v = p(i);
    if (dir === 0) {
      if (v > p(hi)) hi = i;
      if (v < p(lo)) lo = i;
      const d = p(hi) - p(lo);
      if (d > 0 && d >= P) {
        if (hi > lo) { out.push({ i: lo, kind: 'bottom' }); dir = 1; cand = hi; }
        else { out.push({ i: hi, kind: 'top' }); dir = -1; cand = lo; }
      }
    } else if (dir === 1) {
      if (v > p(cand)) cand = i;
      else if (p(cand) - v > 0 && p(cand) - v >= P) { out.push({ i: cand, kind: 'top' }); dir = -1; cand = i; }
    } else if (v < p(cand)) cand = i;
    else if (v - p(cand) > 0 && v - p(cand) >= P) { out.push({ i: cand, kind: 'bottom' }); dir = 1; cand = i; }
  }
  if (dir === 0) return [];
  out.push({ i: cand, kind: dir === 1 ? 'top' : 'bottom' });
  if (!endpoints) return out.filter((t) => t.i !== 0 && t.i !== n - 1);
  {
    const opp = (k) => (k === 'top' ? 'bottom' : 'top');
    if (out[0].i !== 0) out.unshift({ i: 0, kind: opp(out[0].kind) });
    const l = out[out.length - 1];
    if (l.i !== n - 1) out.push({ i: n - 1, kind: opp(l.kind) });
  }
  return out;
}

/** Strokes between consecutive turning points: {i0, i1, dir (+1 up / -1 down), amplitude, durationMs, speed (pos/s)}. */
export function strokes(script, minProminence = 0) {
  const T = turns(script, minProminence), out = [];
  for (let k = 0; k + 1 < T.length; k++) {
    const i0 = T[k].i, i1 = T[k + 1].i, a = script[i0], b = script[i1];
    const amplitude = Math.abs(b.pos - a.pos), durationMs = b.at - a.at;
    out.push({ i0, i1, dir: b.pos > a.pos ? 1 : -1, amplitude, durationMs, speed: (amplitude * 1000) / durationMs });
  }
  return out;
}

/** paw-vtztd, Remove this stroke: the stroke under the pointer at time t, or null when t is on no stroke.
 *  Turns at Detail's prominence over t +- 4 s (turnsIn's default), so a wiggle on the way is part of its stroke, not one of its
 *  own. A turn's plateau is the points within that prominence of it; its legs run from the turn before's plateau to its own and
 *  on to the next's. t must be on the turn or its legs: never on a hold (a plateau over 2x its legs and over 1 s), never on an end the
 *  zig-zag did not find as a turn, and a leg more than 3x the other (a ramp, a gap between shots) counts only its last 3x.
 *  -> {t0, t1 (the plateau ends kept either side), at, pos, kind (the turn), p0, p1 (its own plateau), ats (every point strictly
 *  between t0 and t1)}.
 *  Without those points the line goes straight t0 -> t1: a hold where the stroke was. */
export function strokeAt(script, t) {
  if (script.length < 3 || !Number.isFinite(t)) return null;
  const P = minPromOf(script, t - STROKE_WIN_MS, t + STROKE_WIN_MS), T = turns(script, P), at = (i) => script[i].at;
  // an end turns() only labeled (the opposite kind of its neighbor, wherever it sits) is no turn: it must stand P away
  if (T.length > 1 && Math.abs(script[T[0].i].pos - script[T[1].i].pos) < P) T.shift();
  if (T.length > 1 && Math.abs(script[T.at(-1).i].pos - script[T.at(-2).i].pos) < P) T.pop();
  const flat = (m, step) => {
    const lim = T[m + step] ? T[m + step].i : step < 0 ? -1 : script.length, p0 = script[T[m].i].pos;
    let k = T[m].i;
    while (k + step !== lim && Math.abs(script[k + step].pos - p0) <= P) k += step;
    return k;
  };
  let best = null, bestD = Infinity;
  for (let k = 1; k + 1 < T.length; k++) {
    const a = flat(k, -1), b = flat(k, 1), b0 = flat(k - 1, 1), a1 = flat(k + 1, -1);
    const legIn = at(a) - at(b0), legOut = at(a1) - at(b);
    const dwell = at(b) - at(a);   // a pause at the turn is part of its stroke; a hold is over 2x its legs and over 1 s
    if (!(legIn > 0 && legOut > 0) || (dwell > 2 * (legIn + legOut) && dwell > HOLD_MS)) continue;
    if (t < at(a) - Math.min(legIn, 3 * legOut) || t > at(b) + Math.min(legOut, 3 * legIn)) continue;
    const d = t < at(a) ? at(a) - t : t > at(b) ? t - at(b) : 0;
    if (d < bestD) { bestD = d; best = { k, b0, a1, a, b }; }
  }
  if (!best) return null;
  const { k, b0, a1, a, b } = best, q = script[T[k].i];
  return { t0: at(b0), t1: at(a1), at: q.at, pos: q.pos, kind: T[k].kind, p0: at(a), p1: at(b), ats: script.slice(b0 + 1, a1).map((p) => p.at) };
}
const STROKE_WIN_MS = 4000, HOLD_MS = 1000;

/** The points with at in [t0, t1] and one either side (a turn at the window's edge needs its neighbors), or null. */
function windowOf(script, t0, t1) {
  const a = script.findIndex((p) => p.at >= t0), b = script.findLastIndex((p) => p.at <= t1);
  return a < 0 || b < a ? null : script.slice(Math.max(0, a - 1), Math.min(script.length - 1, b + 1) + 1);
}
/** turnsIn's default threshold: 10 % of the points' p5..p95, at least 4. */
function promOf(seg) {
  const ps = seg.map((p) => p.pos).sort((x, y) => x - y);
  return Math.max(4, 0.1 * (ps[Math.floor(0.95 * (ps.length - 1))] - ps[Math.floor(0.05 * (ps.length - 1))]));
}
/** turnsIn's threshold over [t0, t1] alone (4 with no points), to find turns over a wider window by the span's own travel. */
const minPromOf = (script, t0, t1) => { const seg = windowOf(script, t0, t1); return seg ? promOf(seg) : 4; };

/** Turning points ({at, pos, kind 'top'|'bottom'}) of a Script with at in [t0, t1]; a hold counts once (its arrival).
 *  paw-uiu: a reversal counts once the script has turned back by `minProm` pos (default 10 % of the span's p5..p95, at
 *  least 4; turns above), so a dense, wobbly script gives its strokes' turns, not every wiggle. */
export function turnsIn(script, t0, t1, minProm = null) {
  const seg = windowOf(script, t0, t1);
  if (!seg) return [];
  return turns(seg, minProm ?? promOf(seg), { endpoints: false }).map((x) => ({ at: seg[x.i].at, pos: seg[x.i].pos, kind: x.kind })).filter((x) => x.at >= t0 && x.at <= t1);
}

/** The knot cycles' turns (paw-x11iy) over [t0 - context, t1 + context]: turnsIn by [t0, t1]'s own travel, then inside
 *  [t0, t1] each stretch between two of those turns searched again by its own travel (the same rule over the stretch), so
 *  small strokes after big ones in one span keep their turns while a wiggle on a long push stays none (its stretch is the
 *  push: the push's travel). The context keeps the first search's turns only (they time the first and last cycle: a noisy
 *  hold next door must not). A window around each turn can't do both: +-1.5 s makes the push's wiggles turns (it travels
 *  ~27 in 3 s, under the 4 floor's 40), +-3 s drops small strokes within 3 s of big ones. */
export function strokeTurnsIn(script, t0, t1, context = 0) {
  const seg = windowOf(script, t0 - context, t1 + context), P = minPromOf(script, t0, t1);
  if (!seg) return [];
  const T = turns(seg, P), out = [], at = (x) => ({ at: seg[x.i].at, pos: seg[x.i].pos, kind: x.kind });
  for (let k = 0; k < T.length; k++) {
    out.push(at(T[k]));
    const a = T[k].i, sub = k + 1 < T.length ? seg.slice(a, T[k + 1].i + 1) : [];
    // a stretch runs from one turn to the next (its two extremes), so its own turns alternate with them
    if (sub.length > 2 && promOf(sub) < P) out.push(...turns(sub, promOf(sub), { endpoints: false }).map((x) => at({ i: x.i + a, kind: x.kind })).filter((x) => x.at >= t0 && x.at <= t1));
  }
  // the window's ends are no turns (turns' endpoints)
  return out.filter((x) => x.at > seg[0].at && x.at < seg[seg.length - 1].at && x.at >= t0 - context && x.at <= t1 + context);
}

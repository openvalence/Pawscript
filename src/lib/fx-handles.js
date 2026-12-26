// fx-handles.js -- every modifier's parameters as handles drawn ON the stroke (paw-1292.6, Phosphor's rule: the glyph tells
// the drag axis: hpill = up / down, vpill = left / right, dot = anywhere, diamond = a marker on its frame, tri = a value on
// a track). Pure: the stroke window (timeline/ModHandles.svelte) draws them and turns a drag into the patch set() returns.
//   handlesOf(e, p, {base, frameMs}) -> [{id, glyph, t, pos | u (0..1 in the strength strip) | track (px about t), label,
//     set(to, grab) -> patch, click?() -> patch (a click, not a drag: Wriggle's direction)}]
// `to` = where the pointer puts the handle: {t, pos, u, px}; grab = {t, pos, u, px, p (params at the grab)}. A patch is
// params, plus $t0 / $t1 for the span's edges (a spurt moves both), $env (the amount curve's dots), $amount (the master amount) and
// $drive ({key, d}: what a number follows); patchFx puts it on a modifier. Values are rounded to their schema's step and held to
// its range by the caller (fxParams clamps on read anyway). base = the stroke under the modifier (where the handles sit).
import { baseTurns, fxSchema, FX_KINDS, isPointFx, throbPulses, throbEven, editPulse, PULSED, orgasmLo, pathDots, moveDot, removeDot, fxParams, envDots, amountOf, withAmount, drawEnv, driveOf, withDrive } from './fx.js';
import { addDot, ENV_MAX, dotsOf, monotone } from './fx-keys.js';
import { clamp, median } from './gen/util.js';
import { FOLLOW_MAX } from './fx-follow.js';
import { turnsIn } from './edit/strokes.js';

const r1 = (v) => Math.round(v), r2 = (v) => Math.round(v * 100) / 100;
/** The strokes' band inside [t0, t1]: {lo (median bottom), hi (median top), mid}; 20..80 when there are no strokes. */
export function bandIn(base, t0, t1) {
  const T = baseTurns(base || [], t0, t1), lo = T.filter((x) => x.kind === 'bottom').map((x) => x.pos), hi = T.filter((x) => x.kind === 'top').map((x) => x.pos);
  const b = { lo: lo.length ? median(lo) : 20, hi: hi.length ? median(hi) : 80 };
  return { ...b, mid: (b.lo + b.hi) / 2 };
}
// paw-7p1h: drawn with pos held to 0..100; a drag moves the value from where it really is (pos), not from where it is drawn
const pill = (id, t, pos, label, set, extra) => {
  const at = clamp(pos, 0, 100);
  return { id, glyph: 'hpill', t, pos: at, label, set: at === pos ? set : (to, g) => set(g ? { ...to, pos: pos + to.pos - g.pos } : to, g), ...extra };
};
const vpill = (id, t, pos, label, set, extra) => ({ id, glyph: 'vpill', t, pos, label, set, ...extra });

/** An amount curve's dot i moved to (u, v 0..1) / one more there / dot i gone: the path's rules (lib/fx-keys.js) on 0..1 levels. */
const x100 = (D) => D.map(([u, v]) => [u, v * 100]), x001 = (D) => D.map(([u, v]) => [u, v / 100]);
export const moveEnvDot = (D, i, u, v) => x001(moveDot(x100(D), i, u, clamp(v, 0, 1) * 100));
export function addEnvDot(D, u, v) {   // his dots stay the ones they are and D itself comes back when none is added, as with addDot: a press tells the new dot by it
  const H = x100(D), N = addDot(H, u, clamp(v, 0, 1) * 100, ENV_MAX);
  return N === H ? D : N.map((d) => D[H.indexOf(d)] ?? [d[0], d[1] / 100]);
}

/** The span's own edges, and in the strip at the top of the span its amount: the master (a pill in the middle at the curve's highest level) and
 *  the dots of its curve over the span. */
function common(e, p, { t0: a, t1: z } = e) {
  const out = [], span = e.t1 - e.t0;
  if (e.virtual || isPointFx(e) || span <= 0) return out;
  out.push(vpill('t0', e.t0, 50, null, (to) => ({ $t0: r1(Math.min(to.t, e.t1 - 1)) })), vpill('t1', e.t1, 50, null, (to) => ({ $t1: r1(Math.max(to.t, e.t0 + 1)) })));
  const amount = amountOf(e, p), D = envDots(e, p);
  if (amount == null || !D) return out;
  out.push({ id: 'master', glyph: 'hpill', t: (a + z) / 2, u: amount, label: `${r1(amount * 100)} %`, always: true, set: (to) => ({ $amount: r2(clamp(to.u, 0, 1)) }), reset: { $amount: 1 }, num: { ...SHARE, value: amount, put: (v) => ({ $amount: v }) } });
  D.forEach(([u, v], i) => out.push({ id: `env${i}`, glyph: 'dot', small: true, t: e.t0 + u * span, u: v, label: `${r1(v * 100)} %`, set: (to) => ({ $env: moveEnvDot(D, i, (to.t - e.t0) / span, to.u) }),
    reset: { $env: moveEnvDot(D, i, u, 1) }, num: { ...SHARE, value: v, put: (x) => ({ $env: moveEnvDot(D, i, u, x) }) },
    ...(D.length > 2 ? { dbl: () => ({ $env: removeDot(D, i) }) } : {}) }));
  return out;
}

/** What a typed value of a handle that writes no single param may be: {min, max, step, unit}, with its `value` now and put(v) -> patch. */
const SHARE = { min: 0, max: 1, step: 0.01, unit: 'share' }, TIMES = { min: 0, max: FOLLOW_MAX, step: 0.05, unit: 'x' };
/** The kinds whose handles say a size or a pace wherever they sit: they sit in ctx.win, the part of the span in view, so none is scrolled away. */
const ANYWHERE = new Set(['amplitude', 'offset', 'extremes', 'tremolo', 'speedLimit', 'double', 'halve', 'humanize', 'timeShift', 'wriggle', 'shudder', 'grind', 'bumping', 'flick', 'slap', 'smooth']);

const KIND = {
  shape(e, p, b) {   // Depth range / Reshape: the band's two ends at the start, two at the end (null = as tracked: drawn there)
    const L = e.t0 + 0.08 * (e.t1 - e.t0), R = e.t1 - 0.08 * (e.t1 - e.t0), lo = p.lo ?? b.lo, hi = p.hi ?? b.hi;
    return [
      pill('hi', L, hi, `out ${r1(hi)}${p.hi == null ? ' (as tracked)' : ''}`, (to) => ({ hi: r1(clamp(to.pos, 0, 100)) }), { asis: p.hi == null }),
      pill('lo', L, lo, `deep ${r1(lo)}${p.lo == null ? ' (as tracked)' : ''}`, (to) => ({ lo: r1(clamp(to.pos, 0, 100)) }), { asis: p.lo == null }),
      pill('hiEnd', R, p.hiEnd ?? hi, `out ${r1(p.hiEnd ?? hi)} at the end`, (to) => ({ hiEnd: r1(clamp(to.pos, 0, 100)), ...(p.hi == null ? { hi: r1(hi) } : {}) }), { asis: p.hiEnd == null }),
      pill('loEnd', R, p.loEnd ?? lo, `deep ${r1(p.loEnd ?? lo)} at the end`, (to) => ({ loEnd: r1(clamp(to.pos, 0, 100)), ...(p.lo == null ? { lo: r1(lo) } : {}) }), { asis: p.loEnd == null }),
    ];
  },
  amplitude(e, p, b) {
    const t = (e.t0 + e.t1) / 2, half = Math.max(5, (b.hi - b.lo) / 2);
    return [pill('factor', t, b.mid + half * p.factor, `size ×${p.factor.toFixed(2)}`, (to) => ({ factor: r2(clamp((to.pos - b.mid) / half, 0, 3)) }), { zero: 1, floor: 0.3 })];
  },
  offset: (e, p, b) => [pill('amount', (e.t0 + e.t1) / 2, b.mid + p.amount, `${p.amount > 0 ? 'shallower' : 'deeper'} by ${Math.abs(r1(p.amount))}`, (to) => ({ amount: r1(clamp(to.pos - b.mid, -60, 60)) }))],
  extremes: (e, p, b) => [pill('amount', (e.t0 + e.t1) / 2, b.hi + p.amount, `turns ${p.amount >= 0 ? '+' : ''}${r1(p.amount)}`, (to) => ({ amount: r1(clamp(to.pos - b.hi, -30, 30)) }))],
  tremolo(e, p, b, ctx) {   // size: a pill above the band's middle; rate: a pill four shakes after a fixed tick, at most ctx.rateMax (paw-68kqx: the device's, fx-kinds.js tremoloTop)
    const a = e.t0 + 0.55 * (e.t1 - e.t0), per = 1000 / p.rate;
    return [
      pill('depth', e.t0 + 0.3 * (e.t1 - e.t0), b.mid + p.depth, `shake ${r1(p.depth)}`, (to) => ({ depth: r1(clamp(to.pos - b.mid, 0, 40)) })),
      vpill('rate', a + 4 * per, 6, `4 shakes · ${p.rate} / s`, (to) => ({ rate: Math.round(clamp(4000 / Math.max(1, to.t - a), 1, ctx.rateMax ?? 30) * 2) / 2 }), { from: a }),
    ];
  },
  // the top speed as a slope: how long the strokes' own travel takes at it, after a fixed tick
  speedLimit(e, p, b) {
    const a = e.t0 + 0.4 * (e.t1 - e.t0), D = Math.max(20, b.hi - b.lo);
    return [vpill('maxSpeed', a + (1000 * D) / p.maxSpeed, clamp(b.hi + 8, 0, 100), `${r1(p.maxSpeed)} / s at most`, (to) => ({ maxSpeed: Math.round(clamp((1000 * D) / Math.max(1, to.t - a), 50, 1000) / 5) * 5 }), { from: a })];
  },
  // how many strokes one becomes / become one: a pill one new stroke after the first turn
  double(e, p, b, { base }) { const [a, per] = firstStroke(base, e); return [vpill('factor', a + per / p.factor, clamp(b.hi + 8, 0, 100), `${p.factor} strokes from each`, (to) => ({ factor: r1(clamp(per / Math.max(1, to.t - a), 2, 4)) }), { from: a })]; },
  halve(e, p, b, { base }) { const [a, per] = firstStroke(base, e); return [vpill('factor', a + per * p.factor, clamp(b.hi + 8, 0, 100), `${p.factor} strokes into one`, (to) => ({ factor: r1(clamp((to.t - a) / per, 2, 4)) }), { from: a })]; },
  humanize: (e, p, b) => [pill('amount', (e.t0 + e.t1) / 2, b.mid + 12 * p.amount, `loose ×${p.amount.toFixed(1)}`, (to) => ({ amount: Math.round(clamp((to.pos - b.mid) / 12, 0, 3) * 10) / 10 }))],
  timeShift: (e, p, b) => { const m = (e.t0 + e.t1) / 2; return [vpill('dt', m + p.dt, clamp(b.hi + 8, 0, 100), `${p.dt >= 0 ? 'later' : 'earlier'} by ${Math.abs(r1(p.dt))} ms`, (to) => ({ dt: r1(clamp(to.t - m, -1000, 1000)) }), { from: m })]; },
  orgasm: (e, p) => [pill('hi', e.t0 + 0.1 * (e.t1 - e.t0), p.hi, `ceiling ${r1(p.hi)}`, (to) => ({ hi: Math.max(r1(clamp(to.pos, 0, 100)), p.lo) })), pill('lo', e.t0 + 0.2 * (e.t1 - e.t0), p.lo, `deep ${r1(p.lo)}`, (to) => orgasmLo(p, r1(clamp(to.pos, 0, 100))))],
  spurt(e, p, b, { base, frameMs = 1000 / 30 }) {   // a diamond on its frame: left / right = the frame, up / down = its strength (paw-nhxuq: it kicks out, so up = stronger)
    const at = posAtSafe(base, e.t0), snap = (t) => Math.round(Math.round(t / frameMs) * frameMs);
    return [{ id: 'at', glyph: 'diamond', t: e.t0, pos: clamp(at + 12, 0, 100), label: `frame ${Math.round(e.t0 / frameMs)} · ${r1((p.vel ?? 1) * 100)} %`, short: `${r1((p.vel ?? 1) * 100)} %`,
      set: (to, g) => { const t = snap(to.t); return { $t0: t, $t1: t, vel: r2(clamp((g.p.vel ?? 1) + (to.pos - g.pos) / 40, 0, 2)) }; } },
      // its length: a pill under the trace after the last kick; left / right = the kicks, the half-swing kept (the reference's
      // cumshots keep ~50 ms halves and differ by how many kicks). p = what plays: inside an Orgasm its shape (ModHandles
      // writes the patch to the Orgasm then: all its spurts)
      vpill('len', e.t0 + 2 * Math.round(p.count) * p.swing, clamp(at - 12, 0, 100), `${Math.round(p.count)} kick${Math.round(p.count) === 1 ? '' : 's'} · ${r1(2 * Math.round(p.count) * p.swing)} ms`,
        (to, g) => ({ count: Math.round(clamp((to.t - e.t0) / (2 * g.p.swing), 1, 12)) }))];
  },
  // paw-059jm: playing the mask's pulses, each pulse a diamond on its frame (drag: move it, double-click: delete it; his
  // edits, p.edits) and the depth as a pill; the even beat: its params as pills (generic), his own pulses on top. A pulse's id
  // stays through a drag past its neighbor: the mask's twitch it is, else the index of his edit (editPulse keeps it in place).
  throbbing(e, p, b, { base, frameMs = 1000 / 30, win }) {
    const P = throbPulses(e, p), at = { ...e, ...win };
    if (!P) return generic(at, p);
    const snap = (t) => Math.round(Math.round(t / frameMs) * frameMs), pos = clamp(b.hi + 10, 0, 100), E = p.edits || [];
    return [
      ...(throbEven(e, p) ? generic(at, p) : [pill('amount', e.t0 + 0.08 * (e.t1 - e.t0), clamp(b.mid - p.amount, 0, 100), `each pulse dips up to ${r1(p.amount)}`, (to) => ({ amount: r1(clamp(b.mid - to.pos, 0, 40)) }))]),
      ...P.map((q) => ({ id: q.from != null ? `pulse@${q.from}` : `pulse+${E.indexOf(q.edit)}`, glyph: 'diamond', t: q.at, pos, pulse: q,
        label: `${(q.at / 1000).toFixed(2)} s · ${r1(q.amp * 100)} %${q.from == null ? ' · yours' : q.edit ? ' · moved' : ''}`,
        set: (to) => ({ edits: editPulse(p.edits, q, snap(to.t)) }), dbl: () => ({ edits: editPulse(p.edits, q, null) }) })),
    ];
  },
  // paw-r0vv9: on the first bump in the span (its deep turn; none: the band's bottom a third in): where it stops short, the
  // rebound on it, and the bounces' spacing as a pill at the train's end (hit, count and decay: the popover's curve)
  // paw-txcdg: Flick the same off the first top (mirrored), Slap's bounces before its deep turn (they end on it)
  bumping(e, p, b, { base }) {
    const top = e.kind === 'flick', sg = top ? -1 : 1, early = e.kind === 'slap' ? -1 : 1;
    const d = baseTurns(base || [], e.t0, e.t1).find((x) => x.kind === (top ? 'top' : 'bottom')) ?? { at: e.t0 + (e.t1 - e.t0) / 3, pos: top ? b.hi : b.lo };
    const s = d.pos + sg * p.short, n = Math.max(1, p.count), at = (k) => d.at + early * k * p.spacing;
    return [
      pill('short', at(early > 0 ? -2 : 2 * n + 1), s, `stops ${r1(p.short)} short`, (to) => ({ short: r1(clamp(sg * (to.pos - d.pos), 0, 40)) })),
      pill('bounce', at(early > 0 ? 1 : 2 * n - 1), s + sg * p.bounce, `rebound ${r1(p.bounce)}`, (to) => ({ bounce: r1(clamp(sg * (to.pos - s), 0, 30)) })),
      vpill('spacing', at(2 * n), clamp(s - sg * 8, 0, 100), `${n} bounce${n === 1 ? '' : 's'} · ${r1(p.spacing)} ms`, (to) => ({ spacing: r1(clamp((early * (to.t - d.at)) / (2 * n), 20, 200)) }), { from: d.at }),
    ];
  },
  // paw-txcdg: on the first stroke Wriggle plays on: the slip at its start and end (pills off the trace), where it starts and
  // the rate (left / right), the stroke direction (a click switches it: up, down, both)
  wriggle(e, p, b, { base, rateMax }) {
    const sgOf = (x, y) => Math.sign(y.pos - x.pos), T = turnsIn(base || [], e.t0, e.t1), want = (g) => p.dir === 'both' || (p.dir === 'up') === (g > 0);
    const k = T.findIndex((x, i) => i > 0 && sgOf(T[i - 1], x) && want(sgOf(T[i - 1], x)));
    const [A, B] = k > 0 ? [T[k - 1], T[k]] : [{ at: e.t0, pos: b.lo }, { at: e.t0 + (e.t1 - e.t0) / 3, pos: b.hi }];
    const sg = sgOf(A, B) || 1, D = B.at - A.at, lvl = (u) => A.pos + (B.pos - A.pos) * u, rate = Math.min(p.rate, rateMax ?? 30), per = 1000 / rate, a = A.at + p.from * D, next = { up: 'down', down: 'both', both: 'up' };
    return [
      pill('slip', A.at + 0.3 * D, lvl(0.3) - sg * p.slip, `slip ${r1(p.slip)}`, (to) => ({ slip: r1(clamp(sg * (lvl(0.3) - to.pos), 0, 40)) })),
      pill('slipEnd', A.at + 0.85 * D, lvl(0.85) - sg * p.slipEnd, `end slip ${r1(p.slipEnd)}`, (to) => ({ slipEnd: r1(clamp(sg * (lvl(0.85) - to.pos), 0, 40)) })),
      vpill('from', a, clamp(lvl(p.from) + sg * 10, 0, 100), p.from > 0 ? `from ${r1(p.from * 100)} %` : 'from the turn', (to) => ({ from: r2(clamp((to.t - A.at) / D, 0, 0.9)) })),
      vpill('rate', a + 2 * per, clamp(b.hi + 8, 0, 100), `${rate} slips a second`, (to) => ({ rate: Math.round(clamp(2000 / Math.max(1, to.t - a), 1, rateMax ?? 30) * 2) / 2 }), { from: a }),
      { id: 'dir', glyph: 'dot', t: A.at + D / 2, pos: clamp(b.lo - 10, 3, 100), label: `on ${p.dir === 'both' ? 'every stroke' : `${p.dir} strokes`} · click: ${next[p.dir]}`, set: () => ({}), click: () => ({ dir: next[p.dir] }) },
    ];
  },
  // on the first shuddering turn: how far each slip goes (off the turn), how far into the stroke, how long and how fast (left / right)
  shudder(e, p, b, { base, rateMax }) {
    const top = p.at === 'top', B = turnsIn(base || [], e.t0, e.t1).find((x) => p.at === 'both' || x.kind === (top ? 'top' : 'bottom')) ?? { at: (e.t0 + e.t1) / 2, pos: top ? b.hi : b.lo, kind: top ? 'top' : 'bottom' };
    const sg = B.kind === 'top' ? -1 : 1, span = Math.max(1, b.hi - b.lo), per = 1000 / p.rate, next = { deep: 'top', top: 'both', both: 'deep' };
    return [
      pill('size', B.at - p.lasts / 4, clamp(B.pos + sg * p.size, 0, 100), `slips ${r1(p.size)}`, (to) => ({ size: r1(clamp(sg * (to.pos - B.pos), 1, 30)) })),
      pill('reach', B.at + p.lasts / 2, clamp(B.pos + sg * p.reach * span, 0, 100), `${r1(p.reach * 100)} % of the stroke`, (to) => ({ reach: r2(clamp((sg * (to.pos - B.pos)) / span, 0.1, 0.6)) })),
      vpill('lasts', B.at - p.lasts / 2, clamp(B.pos + sg * p.reach * span, 0, 100), `${r1(p.lasts)} ms`, (to) => ({ lasts: r1(clamp(2 * (B.at - to.t), 100, 1500)) }), { from: B.at }),
      vpill('rate', B.at + 2 * per, clamp(B.pos - sg * 8, 3, 97), `${p.rate} slips a second`, (to) => ({ rate: Math.round(clamp(2000 / Math.max(1, to.t - B.at), 2, Math.min(20, rateMax ?? 20)) * 2) / 2 }), { from: B.at }),
      { id: 'at', glyph: 'dot', t: B.at, pos: clamp(B.pos - sg * 14, 3, 97), label: `${p.at === 'both' ? 'at both ends' : p.at === 'top' ? 'at the top' : 'at the deep end'} · click: ${next[p.at] === 'both' ? 'both ends' : next[p.at] === 'top' ? 'the top' : 'the deep end'}`, set: () => ({}), click: () => ({ at: next[p.at] }) },
    ];
  },
  // where it grinds and how far (two levels), and its pace as four strokes after a fixed tick
  grind(e, p) {
    const D = e.t1 - e.t0, sg = p.at >= 50 ? -1 : 1, a = e.t0 + 0.55 * D;
    return [
      pill('at', e.t0 + 0.15 * D, p.at, `grinds at ${r1(p.at)}`, (to) => ({ at: r1(clamp(to.pos, 0, 100)) })),
      pill('size', e.t0 + 0.3 * D, clamp(p.at + sg * p.size, 0, 100), `strokes of ${r1(p.size)}`, (to) => ({ size: r1(clamp(sg * (to.pos - p.at), 2, 40)) })),
      vpill('rate', a + 4000 / p.rate, clamp(p.at + sg * (p.size + 12), 0, 100), `4 strokes · ${p.rate} / s`, (to) => ({ rate: Math.round(clamp(4000 / Math.max(1, to.t - a), 1, 12) * 2) / 2 }), { from: a }),
    ];
  },
  knotting(e, p, b, { base }) {
    if (p.mode !== 'single' && p.mode !== 'unknot') return [pill('hi', e.t0 + 0.1 * (e.t1 - e.t0), p.hi, `out ${r1(p.hi)}`, (to) => ({ hi: r1(clamp(to.pos, 0, 100)) })), pill('lo', e.t0 + 0.1 * (e.t1 - e.t0), p.lo, `deep ${r1(p.lo)}`, (to) => ({ lo: r1(clamp(to.pos, 0, 100)) }))];
    const span = e.t1 - e.t0, at = (u) => e.t0 + u * span;
    // popAt is the pop's time: a push (or pull) longer than the time before it is cut to it, so its number never reads larger than what plays
    const popAt = vpill('popAt', at(p.popAt), 92, `pops at ${(p.popAt * span / 1000).toFixed(2)} s`, (to) => { const a = r2(clamp((to.t - e.t0) / span, 0.05, 1)); return { popAt: a, ...(p[p.mode === 'unknot' ? 'pull' : 'push'] > a ? { [p.mode === 'unknot' ? 'pull' : 'push']: a } : {}) }; });
    if (p.mode === 'unknot') {   // the Untie: nothing of `press` plays; its catch, tie, where the pop lands and where it ends
      return [
        popAt,
        pill('knotIn', at(0.3), p.knotIn, `catch ${r1(p.knotIn)}`, (to) => ({ knotIn: r1(clamp(to.pos, 0, 100)) })),
        pill('knotOut', at(0.15), p.knotOut, `tie ${r1(p.knotOut)}`, (to) => ({ knotOut: r1(clamp(to.pos, 0, 100)) })),
        pill('popTo', at(Math.min(0.97, p.popAt + 0.08)), p.popTo, `lands at ${r1(p.popTo)}`, (to) => ({ popTo: r1(clamp(to.pos, 0, 100)) })),
        pill('to', at(0.94), p.to ?? posAtSafe(base, e.t1), p.to == null ? 'ends as tracked' : `ends at ${r1(p.to)}`, (to) => ({ to: r1(clamp(to.pos, 0, 100)) }), { asis: p.to == null }),
      ];
    }
    return [
      popAt,
      pill('knotIn', at(0.3), p.knotIn, `catch ${r1(p.knotIn)}`, (to) => ({ knotIn: r1(clamp(to.pos, 0, 100)) })),
      pill('press', at(0.45), p.press, `knot depth ${r1(p.press)}`, (to) => ({ press: r1(clamp(to.pos, 0, 100)) })),
      pill('knotOut', at(0.75), p.knotOut, `tie ${r1(p.knotOut)}`, (to) => ({ knotOut: r1(clamp(to.pos, 0, 100)) })),
    ];
  },
  nudge(e, p, b, { base }) {   // paw-7p1h: the moved turn where it is now (at + dms; at is a time, not an offset): drag it anywhere
    const t = p.at + p.dms, pos = clamp(posAtSafe(base, t), 0, 100), by = (v, a, z, u = '') => (v ? `${v > 0 ? a : z} by ${Math.abs(r1(v))}${u}` : null);
    return [{ id: 'turn', glyph: 'dot', t, pos, label: [by(p.dpos, 'shallower', 'deeper'), by(p.dms, 'later', 'earlier', ' ms')].filter(Boolean).join(' · ') || null,
      set: (to, g = { t, pos, p }) => ({ dms: r1(clamp(g.p.dms + to.t - g.t, -500, 500)), dpos: r1(clamp(g.p.dpos + to.pos - g.pos, -100, 100)) }) }];
  },
  join(e, p) {   // fades: pills on the strip's floor either side of the cut; meet: a triangle on a short track at the plot's bottom
    return [
      { id: 'fadeL', glyph: 'vpill', t: e.at - p.fadeL - (p.fadeL ? 0 : 1), u: 0, label: p.fadeL ? `Fade before ${(p.fadeL / 1000).toFixed(1)} s` : 'Fade before: off', set: (to) => ({ fadeL: r1(clamp(e.at - to.t, 0, 60000) / 10) * 10 }) },
      { id: 'fadeR', glyph: 'vpill', t: e.at + p.fadeR, u: 0, label: `Fade after ${(p.fadeR / 1000).toFixed(1)} s`, set: (to) => ({ fadeR: r1(clamp(to.t - e.at, 0, 60000) / 10) * 10 }) },
      { id: 'meet', glyph: 'tri', t: e.at, track: (p.meet - 0.5) * TRACK_PX, label: p.meet < 0.05 ? 'Depth: the shot after takes the one before\'s' : p.meet > 0.95 ? 'Depth: the shot before takes the one after\'s' : `Depth meets ${r1(p.meet * 100)} % of the way to the next shot`,
        set: (to) => ({ meet: r2(clamp(to.px / TRACK_PX + 0.5, 0, 1)) }) },
    ];
  },
};
KIND.flick = KIND.slap = KIND.bumping;
/** Push in / Pull out (paw-bmlb6): its path as dots, those of what it plays now until the first drag stores them (lib/fx.js pathDots; ctx.acting:
 *  the modifier as it acts, commands-fx.js trackedOf, whose motion under it they are read off). A dot goes anywhere between its neighbors; one
 *  that is as tracked stays so until it is moved in depth. Double-click removes it (2 stay); tracked(): back on the trace. A click on the line adds one: addDot (the lane's). */
KIND.insertion = KIND.pullout = (e, p, b, { base, acting = e }) => {
  const D = pushDots(e, p, base, acting), span = e.t1 - e.t0;
  return D.map(([u, pos], i) => {
    const t = e.t0 + u * span, at = pos ?? posAtSafe(base, t), end = i === 0 ? 'from' : i === D.length - 1 ? 'ends' : null;
    return { id: `dot${i}`, glyph: 'dot', t, pos: at, asis: pos == null, label: pos == null ? `${end ?? 'here'} as tracked` : end === 'ends' ? `ends at ${r1(pos)}` : `${end ? 'from ' : ''}${r1(pos)}`,
      set: (to, g = { t, pos: at }) => pathPatch(moveDot(D, i, (to.t - e.t0) / span, pos == null && Math.abs(to.pos - g.pos) < AS_TRACKED ? null : to.pos)),
      num: { min: 0, max: 100, step: 1, value: at, put: (v) => pathPatch(moveDot(D, i, u, v)) },
      ...(pos == null ? {} : { tracked: () => pathPatch(moveDot(D, i, u, null)) }), ...(D.length > 2 ? { dbl: () => pathPatch(removeDot(D, i)) } : {}) };
  });
};
/** The dots push e plays now (its stored path, else off its motion as it acts), [] with none. */
export const pushDots = (e, p, base, acting = e) => pathDots({ ...acting, t0: e.t0, t1: e.t1 }, base, acting === e ? p : { ...fxParams(acting), ...e.params, ...p }) ?? [];
/** A smoother path: the same move with one dot fewer, placed where it follows it best (its ends stay, a tracked one tracked); at(u): the trace. The
 *  same path when only two are left. */
export function smoothPath(D, at) {
  if (D.length < 3) return D;
  const f = monotone(D.map((d) => d[0]), D.map((d) => d[1] ?? at(d[0]))), a = D[0][0], z = D[D.length - 1][0], n = 60;
  const out = dotsOf(Array.from({ length: n + 1 }, (_, k) => { const u = a + ((z - a) * k) / n; return [u, f(u)]; }), D.length - 1, 0);
  if (D[0][1] === null) out[0][1] = null;
  if (D[D.length - 1][1] === null) out[out.length - 1][1] = null;
  return out;
}
/** A dot that is as tracked takes a depth of its own from this many pos up or down. */
const AS_TRACKED = 3;
/** The patch that stores a path: the older timing and levels go (lib/fx.js withPath). */
export const pathPatch = (path) => ({ path, push: undefined, popAt: undefined, from: undefined, to: undefined });
/** The join's meet track: this wide (px), centered on the cut. */
export const TRACK_PX = 160;
const posAtSafe = (s, t) => { if (!s?.length) return 50; let lo = 0, hi = s.length - 1; if (t <= s[0].at) return s[0].pos; if (t >= s[hi].at) return s[hi].pos; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m].at <= t) lo = m; else hi = m; } const a = s[lo], b = s[hi]; return a.pos + ((b.pos - a.pos) * (t - a.at)) / (b.at - a.at); };

const MS_ROWS = [66, 34, 80, 20];
/** Any other kind: its 'pos' params as pills across the span, its 'ms' params as left / right pills from the start. */
function generic(e, p) {
  const sch = fxSchema(e.kind).filter((s) => (s.unit === 'pos' || s.unit === 'ms') && p[s.key] != null && !['envFrom', 'envIn', 'envPeak', 'envOut', 'envTo', 'follow'].includes(s.key));
  let m = 0;   // curve-editors#7: each ms pill on a row of its own, tethered to the start: none sits on the span's edge handle (pos 50)
  return sch.map((s, i) => {
    const t = e.t0 + ((i + 1) / (sch.length + 1)) * (e.t1 - e.t0);
    return s.unit === 'pos'
      ? pill(s.key, t, p[s.key], `${s.label.toLowerCase()} ${r1(p[s.key])}`, (to) => ({ [s.key]: r1(clamp(to.pos, s.min ?? 0, s.max ?? 100)) }))
      : vpill(s.key, e.t0 + p[s.key], MS_ROWS[m++ % MS_ROWS.length], `${s.label.toLowerCase()} ${r1(p[s.key])} ms`, (to) => ({ [s.key]: r1(clamp(to.t - e.t0, s.min ?? 0, s.max ?? 1e9)) }), { from: e.t0 });
  });
}

/** [the first turn in e's span, how long one stroke takes there (ms)]. */
function firstStroke(base, e) {
  const T = baseTurns(base || [], e.t0, e.t1), n = T.length - 1;
  return n > 0 ? [T[0].at, Math.max(40, (2 * (T[n].at - T[0].at)) / n)] : [e.t0, 1000];
}

/** paw-5q927: a strength that follows something (lib/fx.js driveOf R): its pill h gives way to two, where the source is weakest and where it is
 *  strongest (multipliers on the value he set: where the pill would sit at that value), each dragged up / down. The pill's own
 *  drag tells which way the value grows (a dip grows down). why: the hover's reason it plays flat, if it does. */
function followPills(h, key, p, why, R) {
  const V = p[key], at = (dp) => h.set({ t: h.t, pos: h.pos + dp, u: 0, px: 0 })?.[key] - V || 0;
  // k: pos per unit of the value (1 for a depth in pos; Amplitude's size moves half a band per unit), read off the pill's own drag (the side
  // that is not held at its limit)
  const up = at(5), dn = -at(-5), d = Math.abs(up) >= Math.abs(dn) ? up : dn;
  // zero: the value that does nothing (Amplitude's size 1; a depth or an offset 0): the multiplier scales its distance from it. floor: the
  // least distance the pills spread by, so a value near zero still gives them room
  const dir = Math.sign(d) || 1, k = d ? Math.min(5 / Math.abs(d), 100) : 1, Z = h.pos - dir * V * k, zero = h.zero ?? 0, fl = h.floor ?? 1;
  const dev0 = V - zero, dev = Math.abs(dev0) >= fl ? dev0 : dev0 < 0 ? -fl : fl, where = (x) => Z + dir * k * (zero + dev * x);
  const m = (to) => r2(clamp((dir * (to.pos - Z) / k - zero) / dev, 0, FOLLOW_MAX)), tail = `${h.label ? ` of ${h.label}` : ''}${why ? ` · ${why}` : ''}`, { old: _, ...D } = R;   // eslint-disable-line no-unused-vars
  return [
    pill('strengthHi', h.t, where(R.hi), `strongest ×${R.hi.toFixed(2)}${tail}`, (to) => ({ $drive: { key, d: { ...D, hi: m(to) } } }), { reset: { $drive: { key, d: { src: D.src, lo: D.lo } } }, num: { ...TIMES, value: R.hi, put: (v) => ({ $drive: { key, d: { ...D, hi: v } } }) } }),
    pill('strengthLo', h.t, where(R.lo), `weakest ×${R.lo.toFixed(2)}${tail}`, (to) => ({ $drive: { key, d: { ...D, lo: m(to) } } }), { reset: { $drive: { key, d: { src: D.src, hi: D.hi } } }, num: { ...TIMES, value: R.lo, put: (v) => ({ $drive: { key, d: { ...D, lo: v } } }) } }),
  ];
}

/** Every handle of modifier e (params p = fxParams(e) or a join's params). ctx: {base, frameMs, followWhy (paw-5q927), win ({t0, t1}: the part of
 *  the span in view)}. */
export function handlesOf(e, p, ctx = {}) {
  const b = bandIn(ctx.base, e.t0, e.t1), f = KIND[e.kind] ?? (PULSED.has(e.kind) ? KIND.throbbing : null);   // paw-dq7nt: winking's are throbbing's
  const at = ctx.win && ANYWHERE.has(e.kind) ? { ...e, ...ctx.win } : e;
  const own = f ? f(at, p, b, ctx) : isPointFx(e) ? [] : generic(at, p), key = FX_KINDS[e.kind]?.strength?.key, R = key && driveOf({ ...e, params: p })[key];
  return [...common(e, p, ctx.win ?? e), ...(R ? own.flatMap((h) => (h.id === key ? followPills(h, key, p, ctx.followWhy, R) : [h])) : own)];
}
/** Modifier e with a handle's patch on it, its span aside: params (undefined takes one away), its amount curve, its amount, what a number follows. */
export function patchFx(e, patch) {
  const { params: P } = splitPatch(patch);
  let out = e;
  if (Object.keys(P).length) { const params = { ...e.params, ...P }; for (const k of Object.keys(params)) if (params[k] === undefined) delete params[k]; out = { ...e, params }; }
  if (patch.$env !== undefined) out = drawEnv(out, patch.$env);
  if (patch.$amount != null) out = withAmount(out, patch.$amount);
  return patch.$drive ? withDrive(out, patch.$drive.key, patch.$drive.d) : out;
}
/** A patch onto modifier e: {$t0, $t1} to its span, its other $ keys left to patchFx, the rest to its params. -> {span: {t0?, t1?} | null, params}. */
export function splitPatch(patch) {
  const { $t0, $t1, $env: _e, $amount: _a, $drive: _d, ...params } = patch, span = $t0 != null || $t1 != null ? { ...($t0 != null ? { t0: $t0 } : {}), ...($t1 != null ? { t1: $t1 } : {}) } : null;
  return { span, params };
}

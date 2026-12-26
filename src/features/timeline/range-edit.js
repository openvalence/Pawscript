// range-edit.js -- the pure half of Autorange's band on the stroke lane (RangeOverlay.svelte): its handles (edges, end bars,
// keys), the hit test, one-axis drags, snapping, a band dragged by its edge or body, and the
// Autorange policy as CurveEditor models (kit CurveEditor: lines + handles, viewBox CW x CH).
// No DOM, no Svelte.
import { inward } from './lane-stack.js';
import { keyId, moveKeys, moveLevel, moveSide, addKey, MIN_GAP } from '../../lib/autorange-env.js';
import { DEVICE, POLICY, KNOT_DENSITY, ladderAt, ladderOf, buildUpOf } from '../../lib/autorange.js';
import { kindOf } from './kinds.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const K4 = ['lo', 'hi', 'lo1', 'hi1'];

/** A band {lo, hi, lo1, hi1} moved by dv (pos): part 'hi' / 'lo' moves that edge at both ends (never past the other
 *  edge), 'body' shifts all four inside 0..100. slope (Alt): only the scene-end values move (hi1 / lo1, the body
 *  both) -- the band tilts. -> new band (rounded). */
export function dragBand(b, part, dv, { slope = false } = {}) {
  const r = { ...b };
  if (slope) {
    if (part === 'hi') r.hi1 = clamp(b.hi1 + dv, b.lo1, 100);
    else if (part === 'lo') r.lo1 = clamp(b.lo1 + dv, 0, b.hi1);
    else if (part === 'body') { const d = clamp(dv, -b.lo1, 100 - b.hi1); r.lo1 = b.lo1 + d; r.hi1 = b.hi1 + d; }
  } else if (part === 'body') {
    const d = clamp(dv, -Math.min(b.lo, b.lo1, b.hi, b.hi1), 100 - Math.max(b.lo, b.lo1, b.hi, b.hi1));
    for (const k of K4) r[k] = b[k] + d;
  } else if (part === 'hi') {
    const d = clamp(dv, Math.max(b.lo - b.hi, b.lo1 - b.hi1), 100 - Math.max(b.hi, b.hi1));
    r.hi = b.hi + d; r.hi1 = b.hi1 + d;
  } else if (part === 'lo') {
    const d = clamp(dv, -Math.min(b.lo, b.lo1), Math.min(b.hi - b.lo, b.hi1 - b.lo1));
    r.lo = b.lo + d; r.lo1 = b.lo1 + d;
  }
  for (const k of K4) r[k] = Math.round(r[k]);
  return r;
}

/** The band's edges at x share u (0..1) of the scene: [lo, hi]. */
export const bandAt = (b, u) => [b.lo + (b.lo1 - b.lo) * u, b.hi + (b.hi1 - b.hi) * u];

/** The policy with one handle's value: 'ladders.<family>.<lo0|hi0|lo1|hi1|at>' writes into that family's ladder. */
export function policyWith(P, key, v) {
  const [head, fam, k] = key.split('.');
  if (head !== 'ladders' || !k) return { ...P, [key]: v };
  return { ...P, ladders: { ...(P.ladders || {}), [fam]: { ...(P.ladders?.[fam] || {}), [k]: v } } };
}

// ---- the policy curve: x = progress through an act run (then the orgasm), y = pos (100 = out, top) ----
export const CW = 300, CH = 150;   // the start, full and orgasm bands' names stand under the plot (RangePolicy)
export const FAMILIES = ['penetration', 'oral', 'foreplay'];
const PAD = 12, RUN = 0.8;   // the run takes the left 80 %, the orgasm band the right end
const xOf = (u) => PAD + u * (CW - 2 * PAD), uOf = (x) => (x - PAD) / (CW - 2 * PAD);
const xRun = (u) => xOf(u * RUN), uRun = (x) => uOf(x) / RUN;
const yOf = (pos) => PAD + (1 - pos / 100) * (CH - 2 * PAD), posOf = (y) => 100 * (1 - (y - PAD) / (CH - 2 * PAD));
const signed = (v) => (v > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`);

/** -> {lines, handles} for CurveEditor: one band (out / deep edge) per act family over a run in its color (the
 *  active family solid with its handles, the others faint), the width / offset applied; the orgasm band at the right;
 *  guides for the knot reserve, the tie level and (machine) the floor. Handles (active family): start band (out,
 *  deep), full band, when full depth arrives; then knot reserve, tie, orgasm deep end / ceiling, offset, floor. */
export function policyModel(policy, fam = 'penetration') {
  const P = { ...POLICY, ...policy }, machine = P.device === 'machine', dev = DEVICE[machine ? 'machine' : 'stroker'];
  const F = machine ? clamp(P.floor, 0, 90) : 0, sq = (v) => F + (v * (100 - F)) / 100, unsq = (p) => ((p - F) * 100) / (100 - F);
  const width = clamp(P.width ?? 1, 0.5, 1.2);
  const reachOf = (f) => { const bu = buildUpOf(f, P); return bu > 0 ? Math.min(1, bu * dev.reach) : 0; };
  // the band a family's run gets at u, in ladder space, width and offset applied like rangePlan does
  const bandOf = (f, u, off = P.offset || 0) => {
    const r = reachOf(f), b = ladderAt(ladderOf(f, P), r > 0 ? Math.min(1, u / r) : 1);
    const lo = b.hi - (b.hi - b.lo) * width;
    return { lo: clamp(lo + off, 0, 100), hi: clamp(b.hi + off, 0, 100) };
  };
  const edge = (f, k) => Array.from({ length: 33 }, (_, j) => { const u = j / 32; return [xRun(u), yOf(sq(bandOf(f, u)[k]))]; });
  const fams = [...FAMILIES.filter((f) => f !== fam), fam];   // the active one drawn last (on top)
  const L = ladderOf(fam, P), L0 = L[0], L1 = L[L.length - 1], reach = reachOf(fam);
  const tie = P.tie ?? P.knotReserve, oLo = P.orgasmLo ?? 0, oHi = P.orgasmHi ?? 45, oX = [xOf(0.86), CW - PAD];
  const ladderKey = (k) => `ladders.${fam}.${k}`, name = kindOf(fam).label;
  const lad = (k, label, u, v, text) => ({ key: ladderKey(k), label, shape: 'hpill', axis: 'y', x: xRun(u), y: yOf(sq(v)), value: Math.round(v), min: 0, max: 100, step: 1,
    text, toValue: (_, y) => clamp(unsq(posOf(y)), 0, 100), color: kindOf(fam).css });
  const mid = (o) => { const b = bandOf(fam, 0.5, o); return (b.lo + b.hi) / 2; };
  return {
    lines: [
      { pts: [[PAD, yOf(sq(P.knotReserve))], [xRun(1), yOf(sq(P.knotReserve))]], kind: 'guide' },
      { pts: [[xRun(0.3), yOf(sq(tie))], [xRun(0.5), yOf(sq(tie))]], kind: 'guide' },
      ...(machine ? [{ pts: [[PAD, yOf(F)], [CW - PAD, yOf(F)]], kind: 'guide' }] : []),
      ...fams.flatMap((f) => ['hi', 'lo'].map((k) => ({ pts: edge(f, k), kind: f === fam ? 'curve' : 'ghost', color: kindOf(f).css }))),
      ...[oLo, oHi].map((v) => ({ pts: [[oX[0], yOf(sq(v))], [oX[1], yOf(sq(v))]], color: kindOf('orgasm').css })),
    ],
    handles: [
      lad('hi0', `${name} start band, out end: where the first scene of a run begins`, 0.04, L0[2], `${Math.round(L0[1])}–${Math.round(L0[2])}`),
      lad('lo0', `${name} start band, deep end (tip only = high)`, 0.04, L0[1], ''),
      lad('hi1', `${name} full band, out end: the band once the run reaches full depth`, 1, L1[2], `${Math.round(L1[1])}–${Math.round(L1[2])}`),
      lad('lo1', `${name} full band, deep end`, 1, L1[1], ''),
      { key: ladderKey('at'), label: `${name} build-up to full depth (far left: none)`, shape: 'vpill', axis: 'x',
        x: xRun(reach), y: yOf(sq(L1[2])) + 18, value: buildUpOf(fam, P), min: 0, max: 1, step: 0.05, color: kindOf(fam).css,
        text: reach > 0 ? `full at ${Math.round(reach * 100)} %` : 'no build-up', toValue: (x) => clamp(uRun(x) / dev.reach, 0, 1) },
      { key: 'knotReserve', label: `Knot reserve: the bottom kept for knot pops (over ${Math.round(KNOT_DENSITY.high * 100)} % knotting)`,
        shape: 'hpill', axis: 'y', x: xRun(0.7), y: yOf(sq(P.knotReserve)), value: P.knotReserve, min: 0, max: 40, step: 1,
        text: P.knotReserve > 0 ? `knot ≤${Math.round(P.knotReserve)}` : 'no knot reserve', toValue: (_, y) => clamp(unsq(posOf(y)), 0, 40) },
      { key: 'tie', label: 'Tie level after a single knot', shape: 'hpill', axis: 'y',
        x: xRun(0.4), y: yOf(sq(tie)), value: tie, min: 0, max: 60, step: 1, text: `tie ≤${Math.round(tie)}`, toValue: (_, y) => clamp(unsq(posOf(y)), 0, 60) },
      { key: 'orgasmHi', label: 'Orgasm band, ceiling: the shallowest an orgasm goes', shape: 'hpill', axis: 'y', x: xOf(0.93), y: yOf(sq(oHi)), value: oHi, min: 5, max: 100, step: 1,
        color: kindOf('orgasm').css, text: `${Math.round(oLo)}–${Math.round(oHi)}`, toValue: (_, y) => clamp(unsq(posOf(y)), oLo + 5, 100) },
      { key: 'orgasmLo', label: 'Orgasm band, deep end', shape: 'hpill', axis: 'y', x: xOf(0.93), y: yOf(sq(oLo)), value: oLo, min: 0, max: 95, step: 1,
        color: kindOf('orgasm').css, text: '', toValue: (_, y) => clamp(unsq(posOf(y)), 0, oHi - 5) },
      { key: 'offset', label: 'Depth offset: every act band up or down', shape: 'dot', axis: 'y',
        x: xRun(0.5), y: yOf(sq(mid(P.offset || 0))), value: P.offset || 0, min: -40, max: 40, step: 1,
        text: P.offset ? `offset ${signed(P.offset)}` : '', toValue: (_, y) => clamp(Math.round(unsq(posOf(y)) - mid(0)), -40, 40) },
      ...(machine ? [{ key: 'floor', label: 'Floor: the machine never goes deeper', shape: 'hpill', axis: 'y', x: xRun(0.15), y: yOf(F),
        value: P.floor, min: 0, max: 60, step: 1, text: `floor ${Math.round(F)}`, toValue: (_, y) => clamp(posOf(y), 0, 60) }] : []),
    ],
  };
}

// ---- the policy's plain numbers: one slider row each (RangePolicy) ----
const pct = (v) => `${Math.round(v * 100)} %`;
export const KNOBS = [
  { key: 'strength', name: 'Strength', min: 0, max: 1, step: 0.05, label: 'Pass strength toward the bands (0: the points as they are)', text: pct },
  { key: 'keep', name: 'Keep depth', min: 0, max: 1, step: 0.05, label: 'Keep the tracked depth where it fills most of the band', text: pct },
  { key: 'width', name: 'Band width', min: 0.5, max: 1.2, step: 0.05, label: 'Band width, scaled from the deep end', text: (v) => `×${v.toFixed(2)}` },
  { key: 'ease', name: 'Ease', min: 0, max: 2, step: 0.25, label: 'Ease between runs, in strokes (0: a cut)', text: (v) => (v ? `${+v.toFixed(2)} str` : 'none') },
  { key: 'teaseShare', name: 'Tease reach', min: 0.1, max: 0.4, step: 0.05, label: 'Tease reach, share of the band from the top', text: pct },
  { key: 'teasePeriod', name: 'Tease pace', min: 1500, max: 5000, step: 250, label: 'Tease pace: one tease stroke every … (the dead-gap fill)', text: (v) => `${(v / 1000).toFixed(1)} s` },
];

// ---- the band envelope on the canvas (lib/autorange-env.js): outlines and handles ----
export const PADY = 8, EDGE_PX = 5;
/** pos -> y in a lane of height h (top = 100 = out). */
export const yOfPos = (h, pos) => PADY + (1 - pos / 100) * (h - 2 * PADY);
/** paw-9h1: the stand-in under (x, y): a plan row the lane draws as a dashed / dotted outline instead of an envelope piece (a gap
 *  fill, a shot as it is, a tracked scene with too few strokes), hit inside its drawn quad. A click on it selects it like a piece
 *  (RangeLane up). -> the row | null */
export function standInAt(plan, env, view, w, h, x, y) {
  const t = view.start + (x / w) * view.span;
  for (const r of plan || []) {
    if (t < r.t0 || t > r.t1 || (r.source === 'tracked' && (r.stats?.turns ?? 0) >= 2) || (env?.pieces || []).some((q) => t >= q.t0 && t <= q.t1)) continue;
    const u = r.t1 > r.t0 ? (t - r.t0) / (r.t1 - r.t0) : 0, hi = r.hi + (r.hi1 - r.hi) * u, lo = r.lo + (r.lo1 - r.lo) * u;
    if (y >= yOfPos(h, hi) - EDGE_PX && y <= yOfPos(h, lo) + EDGE_PX) return r;
  }
  return null;
}
// ---- paw-z1b9 / paw-y9knm: the band on the stroke lane (RangeOverlay.svelte): one axis per handle, an exact hit ----
export const HIT_PX = 6, BAR_PX = 6;
/** The band's handles in the layer's px, per piece in view (none on an off piece); g = {view, X, Y, T}:
 *   edge  {edge: 'hi' | 'lo', x0, x1, yAt(x)}  the piece's top / deep edge line
 *   end   {side: 't0' | 't1', t, x, y0, y1}    a bar at each end, from the top edge to the deep edge there (BAR_PX past both),
 *                                               set a few px inside the piece (the next piece's start bar is at the same time)
 *   key   {key, x, y}                           a key on an edge
 *  Ids stay put through their own drag (an edge's piece keeps its times, an end bar is named by the piece's other end). */
export function bandHandles(env, g) {
  const out = [], ve = g.view.start + g.view.span;
  for (const p of env.pieces) {
    if (p.off || p.t1 < g.view.start || p.t0 > ve) continue;
    const x0 = g.X(p.t0), x1 = g.X(p.t1), yOf = (t, k) => { const b = env.edgeAt(t, p); return b ? g.Y(b[k]) : null; };
    for (const [edge, k] of [['hi', 1], ['lo', 0]]) out.push({ id: `${p.t0}-${p.t1}${edge}`, part: 'edge', edge, piece: p, x0, x1, yAt: (x) => yOf(clamp(g.T(x), p.t0, p.t1), k) });
    for (const [side, t, x] of [['t0', p.t0, x0 + inward(x0, x1, 0)], ['t1', p.t1, x1 + inward(x0, x1, 1)]]) {
      const b = env.edgeAt(t, p) ?? [0, 100];
      out.push({ id: side === 't0' ? `e0@${p.t1}` : `e1@${p.t0}`, part: 'end', side, piece: p, t, x, mid: (x0 + x1) / 2, y0: g.Y(b[1]) - BAR_PX, y1: g.Y(b[0]) + BAR_PX });
    }
    const ks = env.keysIn(p);
    for (const edge of ['hi', 'lo']) for (const key of ks[edge]) { const y = yOf(key.t, edge === 'hi' ? 1 : 0); if (y != null) out.push({ id: `k${keyId(key)}`, part: 'key', key, piece: p, x: g.X(key.t), y }); }
  }
  return out;
}
const RANK = { key: 0, end: 1, edge: 2 };
/** Px from (x, y) to an edge line: the closest of its points within tol px to either side (a steep edge is hit beside it too). */
function edgeDist(q, x, y, tol) {
  let d = Infinity;
  for (let dx = -tol; dx <= tol; dx++) { const xx = x + dx; if (xx < q.x0 || xx > q.x1) continue; const yy = q.yAt(xx); if (yy != null) d = Math.min(d, Math.hypot(dx, yy - y)); }
  return d;
}
/** The band handle under (x, y): within tol px of its glyph / bar / line, a key before an end bar before an edge (within one kind
 *  the closer; a narrow piece's two bars meet in its middle, so its left half takes the start bar, the right half the end bar);
 *  never the nearest of all. Null where a stroke point is (pointAt(x, y)): the point wins, so the band never takes a drag meant
 *  for a point. */
export function rangeHitAt(handles, x, y, pointAt = () => false, tol = HIT_PX) {
  if (pointAt(x, y)) return null;
  let best = null, bd = Infinity;
  for (const q of handles) {
    const d = q.part === 'key' ? Math.hypot(q.x - x, q.y - y)
      : q.part === 'end' ? (y >= q.y0 - tol && y <= q.y1 + tol ? Math.abs(q.x - x) : Infinity)
      : edgeDist(q, x, y, tol);
    if (d > tol) continue;
    const mate = q.part === 'end' && best?.part === 'end' && best.piece === q.piece;
    if (!best || RANK[q.part] < RANK[best.part] || (mate ? (x >= q.mid) === (q.side === 't1') : q.part === best.part && d < bd)) { best = q; bd = d; }
  }
  return best;
}
/** The axis a handle moves on: 'x' (an end bar; a key with Alt: in time), else 'y'. A drag starts once the pointer has gone
 *  3 px along it, so a wobble across it (a double-click's drift) writes nothing. */
export const axisOf = (h, alt = false) => (h.part === 'end' || (h.part === 'key' && alt) ? 'x' : 'y');
/** The level range a key on edge at t in p has: the other edge MIN_GAP away, the floor or the top. */
function roomAt(env, p, edge, t) {
  const b = env.edgeAt(t, p) ?? [0, 100];
  return edge === 'hi' ? [b[0] + MIN_GAP, 100] : [env.floorAt?.(t) ?? 0, b[1] - MIN_GAP];
}
const levelAt = (env, p, k) => (env.edgeAt(k.t, p) ?? [0, 100])[k.edge === 'hi' ? 1 : 0];
/** ov after dragging handle h (from bandHandles over env, both as at the press) by dt ms and dv pos; one axis each, 1:1:
 *   edge  up / down: between two keys (around the press time at) those two, as far as both have room; else the whole edge
 *   end   sideways: that end in time (snapT; alt: the neighbor stays, a gap the pass eases across)
 *   key   up / down, kept in its room (the other edge MIN_GAP away, the floor, the top); alt: in time only (snapT)
 *  ov itself when nothing moves (no hand piece, merge or keys written). -> {ov, id (a key's id after the move)} */
export function dragHandle(ov, env, h, { dt = 0, dv = 0, at = 0, alt = false, snapT = Math.round } = {}) {
  const p = h.piece;
  if (h.part === 'end') return { ov: moveSide(ov, env, p, h.side, snapT(p[h.side] + dt), { detach: alt }) };
  if (h.part === 'key') {
    const id = keyId(h.key), l0 = levelAt(env, p, h.key), [lo, hi] = roomAt(env, p, h.key.edge, h.key.t);
    const r = alt ? moveKeys(ov, env, [id], snapT(h.key.t + dt) - h.key.t, 0) : moveKeys(ov, env, [id], 0, Math.round(clamp(l0 + dv, lo, hi) - l0));
    return { ov: r.ov, id: r.ids[0] };
  }
  const seg = segmentKeys(env, p, h.edge, at);
  if (!seg) return { ov: moveLevel(ov, env, p, h.edge, Math.round(dv)) };
  const room = seg.map((k) => roomAt(env, p, k.edge, k.t).map((v) => v - levelAt(env, p, k)));
  return { ov: moveKeys(ov, env, seg.map(keyId), 0, Math.round(clamp(dv, Math.max(...room.map((r) => r[0])), Math.min(...room.map((r) => r[1]))))).ov };
}
/** The fade envelope a right-click at t is about: the nearest within tol ms (0 inside it). */
export function fadeNear(fades, t, tol) {
  let best = null, bd = Infinity;
  for (const f of fades) { const d = t < f.t0 ? f.t0 - t : t > f.t1 ? t - f.t1 : 0; if (d <= tol && d < bd) { best = f; bd = d; } }
  return best;
}
/** The start shares the fade menu offers: 0, 25, 50, 75 %, and share itself when it is none of those (an older edit). */
export const shareOptions = (share) => [...new Set([0, 0.25, 0.5, 0.75, Math.round(share * 100) / 100])].sort((a, b) => a - b);
/** What a dragged piece end snaps to: the rows' targets (interact.js rowSnap) and the other pieces' ends, less its own. */
export const endTargets = (env, p, extra = []) => [...extra, ...env.pieces.flatMap((q) => [q.t0, q.t1 + 1].map((t) => ({ t, label: 'autorange' })))].filter(({ t }) => t !== p.t0 && t !== p.t1 && t !== p.t1 + 1);
/** A key on edge at t inside p (kept off its ends) that leaves the edge where it is now: its delta is the edge with p's keys
 *  minus the band without them. -> {ov, id} */
export function keyHere(ov, env, p, edge, t) {
  t = clamp(Math.round(t), p.t0 + 1, p.t1 - 1);
  const k = edge === 'hi' ? 1 : 0, a = env.edgeAt(t, p), b = env.bandAt(t);
  return addKey(ov, edge, t, a && b ? a[k] - b[k] : 0);
}

/** The two keys of edge around t inside p (the segment a drag on the edge moves), or null when t is not between two. */
export function segmentKeys(env, p, edge, t) {
  const ks = env.keysIn(p)[edge];
  for (let j = 0; j + 1 < ks.length; j++) if (t > ks[j].t && t < ks[j + 1].t) return [ks[j], ks[j + 1]];
  return null;
}

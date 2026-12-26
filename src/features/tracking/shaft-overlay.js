// shaft-overlay.js -- the shaft on the video, drawn in place at its full length (paw-azd, paw-wc45; lib/shaft.js shaftOverlay, its
// geometry rigid over the scene: lib/shaft-fix.js). Three kinds of mark only, each one saying what it is:
//   the shape: the visible part (base to entry) a thin solid outline, the part inside (entry to tip) a ghost (dashed over a faint fill);
//     parallel sides flaring into the balls at the base, a rounded tip, and the shaft type's profile (cards.js SHAFT_FORM: taper, knot,
//     flared tip, medial ring) with a short cross tick at the knot's shaft end; 0 / 50 / 100 at the base, the middle and the full length
//     of the shot's rail (lib/shaft.js railAt: position 0 hilted, 100 fully out; a flipped shot reads 0 at the far end, as the bar does)
//   tracking: one bar across the shaft at the entry, labeled "tracked 47" (+ "held" / "unsure"); the label is what a click hits; a tongue
//     on the shaft (s.tongue, lib/shaft.js tongueAt) puts the bar at its contact instead, "tongue 62" (+ "lifted", dashed)
//   the script: one filled diamond in the script lane's color beside the shaft where the entry would sit, labeled "script 6"
// past TOL apart, a plain line in the warning color joins the two. The entry bar slides sideways by the sway (the receiver off the axis,
// in shaft widths). With the pointer near the shaft: a length ring on the tip (the ghost's: the full length, along the axis only), an angle
// grip on a stalk GRIP px past the tip (the axis about the base, never the length; past the base when the tip side leaves the video),
// the base and a side (the width), the type's predicted tip as a faint tick, and while an angle snaps its guide line. Canvas only; the
// caller draws it after every other layer and cuts nothing out of them (paw-6cx3a). With the shaft's SAM mask on show (o.inMask) the
// mask is the visible part: its outline is not drawn, only what the mask can't show (the ghost, the bar, the ticks, the script).
// paw-8sy52: an X-ray shot (s.xray) shows the part INSIDE: there the entry .. tip part is the solid one (the mask) and the ghost is
// the part outside (base .. entry), never a ghost past the mask.

import { plate } from './plate.js';
import { railPos } from '../../lib/shaft.js';

const fin = Number.isFinite;
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** TOL: script vs tracked (positions) past which the gap line shows; FLARE: the base's widening into the balls joint (x the width) over
 *  FLARE_AT of the length; SWAY_MAX: the entry bar's furthest slide (shaft half widths); HANDLE: the pointer's reach to a handle (px). */
export const PREVIEW = Object.freeze({ TOL: 10, FLARE: 1.25, FLARE_AT: 0.06, SWAY_MAX: 1, HANDLE: 16, BOUND: 1.6, GRIP: 34 });
/** A hand-set full length's only limits (frame heights): it outranks every prior and measurement. */
export const HAND = Object.freeze({ MIN: 0.02, MAX: 4 });

/** The tracking label: 'tracked 62' (+ ' · held' / ' · unsure', + ' · knot in' / ' · knot at'). tracked: a script position (0 hilted ..
 *  100 out); default the shaft's share outside. */
export function gaugeText(s, tracked = 100 * (1 - s.in)) {
  const out = [`tracked ${fin(tracked) ? Math.round(tracked) : '--'}`];
  if (s.state === 'held') out.push('held'); else if (s.state === 'low') out.push('unsure');
  if (s.knot === 1) out.push('knot in'); else if (s.knot === 0.5) out.push('knot at');
  return out.join(' · ');
}
/** vNEXT: the tongue's contact label in place of the entry's: 'tongue 62' (+ ' · lifted' off the shaft). */
export const tongueText = (p, contact = true) => `tongue ${fin(p) ? Math.round(p) : '--'}${contact ? '' : ' · lifted'}`;
/** The script label: 'script 6'. */
export const scriptText = (p) => `script ${Math.round(p)}`;

/** The full length (frame heights) -> {L, from}: the owner's hand-set length (hand) wins outright, held only within HAND; else the
 *  skeleton's rest length, else the rail's full length, else the longest seen in the scene; a prior (the entity's own ratio or its shaft
 *  type's, cards.js shaftPrior) fills in when none is known and bounds them within PREVIEW.BOUND of itself; never under the visible length. */
export function fullLength({ rest = NaN, rail = NaN, seen = NaN, vis = 0, prior = NaN, hand = NaN } = {}) {
  if (hand > 0) return { L: Math.max(vis || 0, Math.min(HAND.MAX, Math.max(HAND.MIN, hand))), from: 'hand' };
  let [L, from] = rest > 0 ? [rest, 'skeleton'] : rail > 0 ? [rail, 'rail'] : seen > 0 ? [seen, 'scene'] : [NaN, ''];
  if (prior > 0) {
    if (!(L > 0)) [L, from] = [prior, 'prior'];
    else if (L > prior * PREVIEW.BOUND || L < prior / PREVIEW.BOUND) [L, from] = [Math.min(prior * PREVIEW.BOUND, Math.max(prior / PREVIEW.BOUND, L)), from + ' (bounded by the prior)'];
  }
  if (!(L > 0)) [L, from] = [vis || 0, 'visible'];
  return { L: Math.max(L, vis || 0), from };
}

/** The shaft's points (normalized) for shaft s ({base, entry, u?: square units}), full length L (frame heights, under the visible length:
 *  the visible length), scale {D, O} | null (null: base .. tip, pos 0 at the base) -> {base, entry, tip, u, D, O}. */
export function previewGeom(s, L, scale = null, aspect = 16 / 9) {
  const dx = (s.entry[0] - s.base[0]) * aspect, dy = s.entry[1] - s.base[1], v = Math.hypot(dx, dy);
  const u = s.u || (v > 0 ? [dx / v, dy / v] : [1, 0]), F = Math.max(L || 0, v);
  const tip = [s.base[0] + (F * u[0]) / aspect, s.base[1] + F * u[1]];
  return { base: s.base, entry: s.entry, tip, u, D: scale?.D || s.base, O: scale?.O || tip };
}
/** Scale {D, O} measured on a shaft at `from` ({base, u: square units}) moved with it to `to`: the same distances from the base. */
export function carryScale(from, to, scale, aspect = 16 / 9) {
  const move = (q) => { const d = (q[0] - from.base[0]) * aspect * from.u[0] + (q[1] - from.base[1]) * from.u[1]; return [to.base[0] + (d * to.u[0]) / aspect, to.base[1] + d * to.u[1]]; };
  return { D: move(scale.D), O: move(scale.O) };
}
/** Script position p (0..100) on scale g ({D, O}); flip: the shot reads 0 at O. -> [x, y] in g's space. */
export function scaleAt(g, p, flip = false) {
  const f = flip ? 1 - p / 100 : p / 100;
  return [g.D[0] + f * (g.O[0] - g.D[0]), g.D[1] + f * (g.O[1] - g.D[1])];
}
/** The scale's three marks: [{p, at}] at 0, 50 and 100. */
export function scaleTicks(g, flip = false) { return [0, 50, 100].map((p) => ({ p, at: scaleAt(g, p, flip) })); }
/** Point q (normalized) on scale g as a script position (lib/shaft.js railPos, clamped 0..100, then the flip) | NaN. */
export function posOnScale(g, q, aspect = 16 / 9, flip = false) {
  const p = railPos({ D: g.D, O: g.O, entry: q }, aspect);
  return flip ? 100 - p : p;
}

/** The half width at share f of the full length (1 = the shaft's own) for profile form (cards.js SHAFT_FORM entry | null) and knot
 *  [from, to] (shares) | null: the base's flare into the balls, the taper, the knot's swell, an equine flare or a humanoid glans. */
export function profileAt(f, form = null, knot = null) {
  let w = 1;
  if (f < PREVIEW.FLARE_AT) w *= 1 + (PREVIEW.FLARE - 1) * (1 - f / PREVIEW.FLARE_AT);
  if (form?.taper > 0) w *= 1 + (form.taper - 1) * Math.min(1, Math.max(0, f));
  const kn = knot || form?.knot;
  if (kn && f > kn[0] && f < kn[1]) { const m = (kn[0] + kn[1]) / 2, r = (kn[1] - kn[0]) / 2; w *= 1 + ((form?.swell || 1.4) - 1) * Math.sqrt(Math.max(0, 1 - ((f - m) / r) ** 2)); }
  if (form?.flare > 0 && f > 1 - form.flareAt) w *= 1 + (form.flare - 1) * ((f - (1 - form.flareAt)) / form.flareAt);
  if (form?.glans > 0 && f > 0.86) w *= 1 + (form.glans - 1) * Math.sin(Math.min(1, (f - 0.86) / 0.1) * Math.PI / 2);
  return w;
}

/** The drawn shape of shaft s in env px: {B, N, T (base, entry, tip), u, n (unit axis and normal), L (px, base to tip), dIn (px, base to
 *  entry), h (half width px), k (stroke scale), hw (d -> half width px at d), at (d, side, extra) -> point, outline (closed polygon round
 *  the whole shape, PREVIEW margin out: the pointer's 'near' reach, handleAt)}. opts as drawShaft's. */
export function shaftShape(E, s, { aspect = 16 / 9, full = 0, scale = null, knot = null, form = null } = {}) {
  const g = previewGeom(s, full, scale, aspect), P = (q) => E.map(q[0], q[1]);
  const B = P(g.base), N = P(g.entry), T = P(g.tip), [wx, wy] = E.map(s.base[0], s.base[1] + (s.w || 0));
  let ux = T[0] - B[0], uy = T[1] - B[1], L = Math.hypot(ux, uy);
  if (L < 1e-6) { const q = P([g.base[0] + (0.05 * g.u[0]) / aspect, g.base[1] + 0.05 * g.u[1]]); ux = q[0] - B[0]; uy = q[1] - B[1]; L = 0; }
  const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
  const k = E.h > 0 ? Math.max(0.75, Math.min(1.6, E.h / 720)) : 1, nx = -uy, ny = ux, h = Math.max(4 * k, Math.hypot(wx - B[0], wy - B[1]) / 2);
  const kn = knot && fin(knot[0]) && fin(knot[1]) ? knot : null;
  const hw = (d) => h * profileAt(L > 0 ? d / L : 0, form, kn);
  const at = (d, side, extra = 0) => { const w = side * (hw(d) + extra); return [B[0] + ux * d + nx * w, B[1] + uy * d + ny * w]; };
  const dIn = Math.max(0, Math.min(L, (N[0] - B[0]) * ux + (N[1] - B[1]) * uy));
  const edge = (side, m) => { const n = Math.max(2, Math.ceil(L / 6)), out = []; for (let i = 0; i <= n; i++) out.push(at((L * i) / n, side, m)); return out; };
  const capPts = (m) => { const r = hw(L) + m, a = Math.atan2(uy, ux), out = []; for (let i = 1; i < 8; i++) { const t = a + Math.PI / 2 - (i * Math.PI) / 8; out.push([T[0] + Math.cos(t) * r, T[1] + Math.sin(t) * r]); } return out; };
  // end-on (s.endOn): only a ring at the root is drawn, so only it is the outline
  const outline = s.endOn ? Array.from({ length: 12 }, (_, i) => [B[0] + Math.cos((i * Math.PI) / 6) * END_R * k, B[1] + Math.sin((i * Math.PI) / 6) * END_R * k])
    : [...edge(1, 4 * k), ...capPts(4 * k), ...edge(-1, 4 * k).reverse()];
  return { g, B, N, T, u: [ux, uy], n: [nx, ny], L, dIn, h, k, hw, at, outline, knot: kn || form?.knot || null };
}

/** End-on: the marker's radius (px at the 720 px scale). */
export const END_R = 6;
/** end-on: what the size reading says, one word and the number: 'size 104' (percent of its usual size), 'held' when nothing is read. */
export const sizeText = (p) => (fin(p) ? `size ${Math.round(p)}` : 'held');
/** The end-on marker (drawShaft with s.endOn): a ring at the root, labeled with sizeText(o.size) in drawShaft's label style; no
 *  handles (there is no side-view shape to correct). -> drawShaft's shape with handles null. */
function drawEndOn(ctx, E, S, { ink, color, back, size = NaN, avoid = [] }) {
  const { B, k } = S, r = END_R * k, text = sizeText(size);
  ctx.save(); ctx.setLineDash(fin(size) ? [] : [3 * k, 2 * k]); ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(B[0], B[1], r, 0, 2 * Math.PI); ctx.strokeStyle = back; ctx.lineWidth = 3.25 * k; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = 1.75 * k; ctx.stroke();
  ctx.font = `600 ${Math.round(11 * k)}px system-ui, sans-serif`;
  const tw = Math.ceil(ctx.measureText(text).width + 10 * k), th = Math.round(17 * k);
  let q = { x: Math.round(B[0] + r + 4 * k), y: Math.round(B[1] - th / 2), w: tw, h: th };
  for (const a of avoid) if (hit(q, a)) q = { ...q, y: a.y + (q.y < a.y ? -th - 2 : a.h + 2) };
  if (E.w > 0) q.x = Math.max(0, Math.min(E.w - tw, q.x));
  if (E.h > 0) q.y = Math.max(0, Math.min(E.h - th, q.y));
  ctx.setLineDash([]); ctx.fillStyle = back; ctx.fillRect(q.x, q.y, q.w, q.h);
  ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(q.x + 0.5, q.y + 0.5, q.w - 1, q.h - 1);
  ctx.fillStyle = ink; ctx.textBaseline = 'middle'; ctx.fillText(text, q.x + 5 * k, q.y + q.h / 2 + 0.5);
  ctx.restore();
  return { ...q, handles: null, outline: S.outline };
}

/** The part (channel name) each SAM mask of frame overlay ov outlines: an added part's (ov.mask_part), else a SAM run's own object
 *  (ov.mask_of into run.modGroups) | null. */
export const maskNames = (ov, run) => (ov?.masks || []).map((_, q) => ov.mask_part?.[q] ?? run?.modGroups?.[ov.mask_of?.[q] ?? 0] ?? null);
/** Shaft `name` has a mask among names: the same part (a penis painted as two: c1_penis2 is c1_penis's). */
export const inMaskOf = (name, names = []) => { const b = (n) => String(n).replace(/\d+$/, ''); return !!name && names.some((n) => n && b(n) === b(name)); };
/** The handle of drawShaft's result r under (x, y) (env px): 'tip' (length) | 'angle' | 'base' | 'side', the nearest within its reach (a
 *  short shaft's handles crowd: distance decides), else 'near' within reach of the outline, else null. */
export function handleAt(r, x, y, k = 1) {
  if (!r?.handles) return null;
  const reach = PREVIEW.HANDLE * k;
  let best = null, bd = Infinity;
  for (const h of ['tip', 'angle', 'base', 'side']) {
    const q = r.handles[h], d = q ? Math.hypot(q[0] - x, q[1] - y) : Infinity;
    if (d <= reach * (h === 'tip' || h === 'angle' ? 1.3 : 1) && d < bd) { best = h; bd = d; }
  }
  if (best) return best;
  const o = r.outline || [];
  for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2)); if (Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y) <= 3 * reach) return 'near'; }
  return null;
}
/** A dragged angle (radians, square units, screen y down) snapped to the nearest 45 degrees. */
export const snapAngle = (a) => Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * A handle drag's correction (lib/shaft-fix.js fields) from the press to pointer p, pure: 'tip' the full length only (the pointer projected
 * on the axis), 'angle' the axis only (turned about the base by the pointer's angle there, exactly), 'base', 'side' (the width). d: {kind, p0 (the press,
 * env px), h0 (the handle's place at the press, env px: the grab offset is kept), E (env: unmap), sh (the shaft at the press: base, u
 * (square units), w), f0 (the correction in force at the press: fixAt), rel (the anchor's relative size there), aspect}; mods {fine,
 * snap}. -> {patch, snap (the snapped angle | null)}. Each move is computed from the press, never from the last move: no drift.
 */
export function dragPatch(d, p, { fine = false, snap = false } = {}) {
  const A = d.aspect || 16 / 9, f0 = d.f0 || {}, sh = d.sh, sc = d.rel > 0 ? d.rel : 1, g = fine ? 0.25 : 1;
  const [nx, ny] = d.E.unmap(d.h0[0] + (p.x - d.p0.x) * g, d.h0[1] + (p.y - d.p0.y) * g);
  const v = [(nx - sh.base[0]) * A, ny - sh.base[1]], a0 = Math.atan2(sh.u[1], sh.u[0]);
  if (d.kind === 'tip') return { patch: { L: Math.max(0, v[0] * sh.u[0] + v[1] * sh.u[1]) / sc }, snap: null };
  if (d.kind === 'angle') {
    const [hx, hy] = d.E.unmap(d.h0[0], d.h0[1]), ah = Math.atan2(hy - sh.base[1], (hx - sh.base[0]) * A);   // the grip's own angle (past the base: a0 + pi)
    let a = a0 + wrapA(Math.atan2(v[1], v[0]) - ah);
    if (snap) { a = snapAngle(a); return { patch: { a, da: undefined }, snap: a }; }
    if (fin(f0.a)) return { patch: { a }, snap: null };   // snapped before: stays absolute
    return { patch: { da: (fin(f0.da) ? f0.da : 0) + wrapA(a - a0), a: undefined }, snap: null };
  }
  if (d.kind === 'base') return { patch: { bx: (fin(f0.bx) ? f0.bx : 0) + (nx - sh.base[0]) / sc, by: (fin(f0.by) ? f0.by : 0) + (ny - sh.base[1]) / sc }, snap: null };
  return { patch: { w: Math.max(0.004, (2 * Math.abs(-sh.u[1] * v[0] + sh.u[0] * v[1])) / sc) }, snap: null };
}
/**
 * The shaft as a drag shows it, pure and cheap (no derive): sh (the shaft at the press), f0 (the correction then), patch (dragPatch's),
 * rel, aspect, scale ({D, O} at the press | null), full (frame heights, at the press) -> {sh, full, scale}: the base moved, the axis turned,
 * the width, the measured entry kept at its visible length along the new axis; the full length the patch's L (x rel), else the press's;
 * the scale the patch's length (pos 0 at the base, 100 at L) or the press's carried with the base and the axis.
 */
export function liveShaft(sh, f0 = {}, patch = {}, { rel = 1, aspect = 16 / 9, scale = null, full = 0 } = {}) {
  const A = aspect, a0 = Math.atan2(sh.u[1], sh.u[0]);
  const a = fin(patch.a) ? patch.a : fin(f0.a) ? a0 : a0 + ((fin(patch.da) ? patch.da : fin(f0.da) ? f0.da : 0) - (fin(f0.da) ? f0.da : 0));
  const u = [Math.cos(a), Math.sin(a)];
  const base = [sh.base[0] + ((fin(patch.bx) ? patch.bx : fin(f0.bx) ? f0.bx : 0) - (fin(f0.bx) ? f0.bx : 0)) * rel, sh.base[1] + ((fin(patch.by) ? patch.by : fin(f0.by) ? f0.by : 0) - (fin(f0.by) ? f0.by : 0)) * rel];
  const along = (q) => (q[0] - sh.base[0]) * A * sh.u[0] + (q[1] - sh.base[1]) * sh.u[1], put = (d) => [base[0] + (d * u[0]) / A, base[1] + d * u[1]];
  const vis = Math.max(0, along(sh.entry)), L = fin(patch.L) ? fullLength({ hand: patch.L * rel, vis }).L : full;
  const sc2 = fin(patch.L) ? { D: base, O: put(L) } : scale ? carryScale(sh, { base, u }, scale, A) : null;
  return { sh: { ...sh, base, u, entry: put(vis), w: fin(patch.w) ? patch.w * rel : sh.w }, full: L, scale: sc2 };
}

/**
 * Draw shaft s ({base, entry, u?, w, in, conf, knot, state, name}, normalized) with E.map (E.w / E.h: the canvas, when known). color /
 * ink / back / warn: paints (the shape; the tracking mark and labels' text; casing and plates; the gap line); aspect, full (the full
 * length, frame heights), scale ({D, O} | null), flip, knot ([from, to] shares | null), form (cards.js SHAFT_FORM entry | null: the
 * profile); script: {p, color} | null; sway: the receiver off the axis in shaft widths (NaN: none); hover: 'tip' | 'base' | 'side' |
 * 'near' | null (the pointer near the shaft: the handles show); snap: an angle (radians, square units) the dragged axis snapped to |
 * null; prior: the predicted full length (frame heights) | NaN. avoid: rects the labels keep off. inMask: the shaft's SAM mask is on
 * show, so the visible part's outline and fill are left out. s.endOn: drawEndOn (size: the size
 * reading, lib/depth-seat.js sizeAt).
 * -> {x, y, w, h (the tracking label: what a click hits), handles: {tip, base, side} (px) | null (end-on), outline}.
 */
export function drawShaft(ctx, E, s, o = {}) {
  const { color, ink, back = plate(0.85), warn = '#F5B94D', aspect = 16 / 9, flip = false, script = null, sway = NaN, hover = null, snap = null, prior = NaN, avoid = [], inMask = false } = o;
  const S = shaftShape(E, s, o), { g, B, T, L, dIn, h, k, hw, at } = S, [ux, uy] = S.u, [nx, ny] = S.n;
  if (s.endOn) return drawEndOn(ctx, E, S, { ...o, back });
  const sure = s.state ? s.state === 'seen' : s.conf >= 0.5, A = sure ? 1 : 0.7;
  const trace = (ps, move = true) => ps.forEach(([x, y], i) => (i || !move ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  const edge = (d0, d1, side) => { const n = Math.max(2, Math.ceil(Math.abs(d1 - d0) / 5)), out = []; for (let i = 0; i <= n; i++) out.push(at(d0 + ((d1 - d0) * i) / n, side)); return out; };
  const cased = (w, dash, paint = color) => { ctx.setLineDash(dash.map((x) => x * k)); ctx.strokeStyle = back; ctx.lineWidth = (w + 1.5) * k; ctx.stroke(); ctx.strokeStyle = paint; ctx.lineWidth = w * k; ctx.stroke(); };
  const cap = () => { const a = Math.atan2(uy, ux); ctx.arc(T[0], T[1], hw(L), a + Math.PI / 2, a - Math.PI / 2, true); };
  const seg = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); };
  const font = (px, w = 600) => { ctx.font = `${w} ${Math.round(px * k)}px system-ui, sans-serif`; };
  const labels = [];
  // paw-b52d: the picture's rect on the canvas: the rail, its scale and the plates never leave it (a base read at the wrong end
  // drew 50 and 100 below the frame)
  const v0 = E.map(0, 0), v1 = E.map(1, 1), V = { x0: Math.max(0, Math.min(v0[0], v1[0])), y0: Math.max(0, Math.min(v0[1], v1[1])), x1: Math.max(v0[0], v1[0]), y1: Math.max(v0[1], v1[1]) };
  if (E.w > 0) V.x1 = Math.min(E.w, V.x1);
  if (E.h > 0) V.y1 = Math.min(E.h, V.y1);
  const label = (text, x, y, side, fg, edgeCol) => {   // a plate beside (x, y) on the side of the normal
    font(11);
    const tw = Math.ceil(ctx.measureText(text).width + 10 * k), th = Math.round(17 * k);
    let r = { x: Math.round(x + (side * nx >= 0 ? 0 : -tw) + side * nx * 2 * k), y: Math.round(y - th / 2 + side * ny * (th / 2 + 2 * k)), w: tw, h: th };
    for (const q of [...labels, ...avoid]) if (hit(r, q)) r = { ...r, y: q.y + (r.y < q.y ? -th - 2 : q.h + 2) };
    if (V.x1 > V.x0) r.x = Math.max(V.x0, Math.min(V.x1 - tw, r.x));
    if (V.y1 > V.y0) r.y = Math.max(V.y0, Math.min(V.y1 - th, r.y));
    ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.fillStyle = back; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = edgeCol; ctx.lineWidth = 1; ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.fillText(text, r.x + 5 * k, r.y + r.h / 2 + 0.5);
    labels.push(r);
    return r;
  };
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = A;
  if (V.x1 > V.x0 && V.y1 > V.y0) { ctx.beginPath(); ctx.moveTo(V.x0, V.y0); ctx.lineTo(V.x1, V.y0); ctx.lineTo(V.x1, V.y1); ctx.lineTo(V.x0, V.y1); ctx.closePath(); ctx.clip(); }
  const xr = !!s.xray, hid = (d) => (xr ? d <= dIn : d > dIn);   // paw-8sy52: is the place d along the shaft out of sight
  const ghost = () => { ctx.fillStyle = back; ctx.globalAlpha = A * 0.25; ctx.fill(); ctx.fillStyle = color; ctx.globalAlpha = A * 0.14; ctx.fill(); ctx.globalAlpha = A; cased(1.25, [5, 4]); };
  if (xr) {   // X-ray: the part outside a ghost (base .. entry), the part inside (the mask) a thin solid outline with its rounded tip
    if (dIn > 0.5) { ctx.beginPath(); trace([at(0, -1), ...edge(0, dIn, 1), ...edge(dIn, 0, -1)]); ctx.closePath(); ghost(); }
    if (!inMask && L - dIn > 0.5) {
      ctx.beginPath(); trace(edge(dIn, L, 1)); cap(); trace(edge(L, dIn, -1), false); ctx.closePath();
      ctx.fillStyle = color; ctx.globalAlpha = A * 0.08; ctx.fill(); ctx.globalAlpha = A; cased(1.5, []);
    }
  }
  // the inside: a ghost to the full length, a rounded tip
  if (!xr && L - dIn > 0.5) {
    ctx.beginPath(); trace(edge(dIn, L, 1)); cap(); trace(edge(L, dIn, -1), false); ctx.closePath();
    ghost();
  }
  // the visible part: a thin solid outline flaring into the balls at the base (inMask: the mask shows it)
  if (!xr && !inMask) {
    ctx.beginPath(); trace([at(0, -1), ...edge(0, dIn, 1), ...edge(dIn, 0, -1)]); ctx.closePath();
    ctx.fillStyle = color; ctx.globalAlpha = A * 0.08; ctx.fill(); ctx.globalAlpha = A;
    ctx.beginPath(); trace([at(0, -1)]); trace(edge(0, dIn, 1), false);
    if (L - dIn <= 0.5) { cap(); trace(edge(dIn, 0, -1), false); } else trace(edge(dIn, 0, -1));
    cased(1.5, []);
  }
  // the profile's landmarks: the knot's shaft end, an equine medial ring (inMask: the inside ones only)
  const along = (q) => (q[0] - B[0]) * ux + (q[1] - B[1]) * uy;
  for (const f of [S.knot?.[1], o.form?.ring].filter((x) => x > 0 && x < 1 && !(inMask && !hid(x * L)))) { seg(at(f * L, 1, 1 * k), at(f * L, -1, 1 * k)); cased(1, hid(f * L) ? [3, 3] : []); }
  // 0 / 50 / 100 on the rail, small, on the far side from the tracking label
  font(9, 500);
  ctx.textBaseline = 'middle';
  for (const tk of scaleTicks(g, flip)) {
    const d = along(E.map(tk.at[0], tk.at[1]));
    if (d < -1 || d > L + 1) continue;
    seg(at(d, -1, 1 * k), at(d, -1, 5 * k)); cased(1, []);
    const q = at(d, -1, 8 * k), tw = ctx.measureText(String(tk.p)).width;
    ctx.globalAlpha = A * 0.85; ctx.fillStyle = back; ctx.fillText(String(tk.p), q[0] - (nx > 0 ? tw : 0) - 0.5, q[1] + 0.5); ctx.fillStyle = ink; ctx.fillText(String(tk.p), q[0] - (nx > 0 ? tw : 0), q[1]); ctx.globalAlpha = A;
  }
  // the script: one filled diamond in its lane color where the entry would sit, a plain gap line to the entry past TOL
  // vNEXT: a tongue on the shaft is the tracked mark (its contact's place), the entry is not drawn
  const tg = s.tongue?.at ? s.tongue : null, pm = posOnScale(g, tg ? tg.at : g.entry, aspect, flip), sl = !tg && fin(sway) ? Math.max(-PREVIEW.SWAY_MAX, Math.min(PREVIEW.SWAY_MAX, sway)) * h : 0;
  const dM = tg ? Math.max(0, Math.min(L, along(E.map(tg.at[0], tg.at[1])))) : dIn;
  let dS = NaN;
  if (script && fin(script.p)) {
    dS = Math.max(0, Math.min(L, along(E.map(...scaleAt(g, script.p, flip)))));
    if (fin(pm) && Math.abs(script.p - pm) > PREVIEW.TOL) { seg(at(dM, -1, 3 * k), at(dS, -1, 3 * k)); cased(2, [], warn); }
    ctx.setLineDash([]);
    { const c = at(dS, -1, 8 * k), q = 5 * k, P = [[c[0] + ux * q, c[1] + uy * q], [c[0] + nx * q, c[1] + ny * q], [c[0] - ux * q, c[1] - uy * q], [c[0] - nx * q, c[1] - ny * q]];
      ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      ctx.strokeStyle = back; ctx.lineWidth = 2 * k; ctx.stroke(); ctx.fillStyle = script.color; ctx.fill(); }
  }
  // tracking: one bar across at the entry (slid sideways by the sway)
  const c0 = [B[0] + ux * dM + nx * sl, B[1] + uy * dM + ny * sl], r0 = hw(dM) + 4 * k;
  seg([c0[0] + nx * r0, c0[1] + ny * r0], [c0[0] - nx * r0, c0[1] - ny * r0]); cased(2.25, (tg ? tg.contact : sure) ? [] : [3, 2], ink);
  // the handles, with the pointer near
  const gd = hw(L) + PREVIEW.GRIP * k, gTip = [T[0] + ux * gd, T[1] + uy * gd], gBase = [B[0] - ux * PREVIEW.GRIP * k, B[1] - uy * PREVIEW.GRIP * k];
  const inside = (q) => !(E.w > 0 && (q[0] < 0 || q[0] > E.w)) && !(E.h > 0 && (q[1] < 0 || q[1] > E.h)), past = !inside(gTip) && inside(gBase);
  const handles = { tip: at(L, 0), angle: past ? gBase : gTip, base: [B[0], B[1]], side: at(Math.max(dIn, L) * 0.5, 1), anglePast: past };
  if (hover) {
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    if (prior > 0) {   // the type's predicted tip
      const [px, py] = E.map(g.base[0] + (prior * g.u[0]) / aspect, g.base[1] + prior * g.u[1]), d = along([px, py]);
      seg(at(d, 1, 2 * k), at(d, -1, 2 * k)); ctx.globalAlpha = 0.6; cased(1, [2, 2]); ctx.globalAlpha = 1;
    }
    const knob = (q, on, r = 6) => { ctx.beginPath(); ctx.arc(q[0], q[1], r * k, 0, 2 * Math.PI); ctx.fillStyle = back; ctx.globalAlpha = 0.8; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = on ? ink : color; ctx.lineWidth = (on ? 2 : 1.25) * k; ctx.stroke(); ctx.beginPath(); ctx.arc(q[0], q[1], 1.5 * k, 0, 2 * Math.PI); ctx.fillStyle = on ? ink : color; ctx.fill(); };
    knob(handles.tip, hover === 'tip', 7); knob(handles.base, hover === 'base'); knob(handles.side, hover === 'side', 4.5);
    {   // the angle grip: a stalk on the axis to a small arc across it with a solid dot (a turn, not a ring)
      const on = hover === 'angle', q = handles.angle, sg = past ? -1 : 1, s0 = past ? [B[0], B[1]] : [T[0] + ux * hw(L), T[1] + uy * hw(L)], ra = 8 * k, a = Math.atan2(uy, ux) + (past ? Math.PI : 0);
      seg(s0, q); ctx.globalAlpha = 0.9; cased(1, [2, 2], on ? ink : color); ctx.globalAlpha = 1; ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(q[0] - sg * ux * ra * 0.4, q[1] - sg * uy * ra * 0.4, ra, a - 1.1, a + 1.1); cased(on ? 2.5 : 2, [], on ? ink : color);
      ctx.beginPath(); ctx.arc(q[0], q[1], 3 * k, 0, 2 * Math.PI); ctx.fillStyle = back; ctx.fill(); ctx.strokeStyle = on ? ink : color; ctx.lineWidth = 1.5 * k; ctx.stroke();
    }
    if (fin(snap)) {   // the snapped angle's guide through the base
      const q = E.map(g.base[0] + (0.05 * Math.cos(snap)) / aspect, g.base[1] + 0.05 * Math.sin(snap)), ql = Math.hypot(q[0] - B[0], q[1] - B[1]) || 1;
      const du = [(q[0] - B[0]) / ql, (q[1] - B[1]) / ql], ln = 1.3 * Math.max(L, 40 * k), p0 = [B[0] - du[0] * 0.25 * ln, B[1] - du[1] * 0.25 * ln], p1 = [B[0] + du[0] * ln, B[1] + du[1] * ln];
      seg(p0, p1); cased(1, [6, 4], ink);
      font(10); const deg = `${Math.round(((-snap * 180) / Math.PI + 360) % 180)}°`; ctx.fillStyle = back; ctx.fillRect(p1[0] + 4, p1[1] - 8 * k, ctx.measureText(deg).width + 6, 16 * k); ctx.fillStyle = ink; ctx.fillText(deg, p1[0] + 7, p1[1]);
    }
  }
  // the words: "tracked NN" at the entry bar (the click target), "script NN" at the diamond
  const rT = label(tg ? tongueText(pm, tg.contact) : gaugeText(s, pm), c0[0] + nx * (r0 + 4 * k), c0[1] + ny * (r0 + 4 * k), 1, ink, color);
  if (fin(dS)) { const q = at(dS, -1, 16 * k); label(scriptText(script.p), q[0], q[1], -1, ink, script.color); }
  ctx.restore();
  return { ...rT, handles, outline: S.outline };
}

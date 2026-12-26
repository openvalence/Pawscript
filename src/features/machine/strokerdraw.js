// strokerdraw.js -- the Stroker's solved section placed for the picture, and its flat drawing (canvas 2D): the flat cutaway and
// the strip beside the Machine draw with this, the 3D view (stroker3d.js) takes the same points and colors. The rod is a plain
// gray turned part, its loose skin (skin.js) a second, lighter layer; the sleeve a translucent cut tube whose material lines (every LINE mm at rest) lean and spread with it.
import { SkinLayer, hasSkin } from './skin.js';

export const LINE = 7;
export const ROD = Object.freeze([0.6, 0.61, 0.63]), PLATE = Object.freeze([0.36, 0.37, 0.4]), SKIN = Object.freeze([0.76, 0.77, 0.79]);
/** Sleeve tints (setting stroker.sleeveTint), rgb 0..1. */
export const TINTS = Object.freeze({ clear: [0.8, 0.87, 0.95], frosted: [0.95, 0.95, 0.97], pink: [0.98, 0.7, 0.76], blue: [0.55, 0.74, 0.98], smoke: [0.5, 0.5, 0.56] });
const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
/** The wall's color at a contact pressure (kPa): the tint, then orange, then red (square root: a light touch shows; full at 40 kPa). */
export function pressColor(tint, hot, kPa) {
  const f = Math.sqrt(Math.min(1, Math.max(0, kPa) / 40));
  return f < 0.7 ? mix(tint, hot, f / 0.7) : mix(hot, [0.9, 0.16, 0.12], (f - 0.7) / 0.3);
}

/**
 * The section's nodes at a drive: pts (r, z) per node (column major, m per column), z from the base. gain > 1 (setting stroker.gain)
 * draws the wall's drag along the rod larger than it is, kept off the rod (rOf(z): its radius); the numbers never use it.
 */
export function placeSection(sec, drive, { gain = 1, rOf = null } = {}, out = null) {
  const { X, rest, nc, m } = sec, pts = out?.length === X.length ? out : new Float32Array(X.length);
  for (let i = 0; i < nc; i++) for (let j = 0; j < m; j++) {
    const k = 2 * (i * m + j); let r = X[k], z = X[k + 1] + drive;
    if (gain !== 1 && rest) { z += (gain - 1) * (X[k + 1] - rest[k + 1]) * (1 - (0.6 * j) / (m - 1)); if (rOf) r = Math.max(r, j ? pts[k - 2] + 0.4 : rOf(z)); }
    pts[k] = r; pts[k + 1] = z;
  }
  return pts;
}

/** What the drawings need of a size and a sleeve: L, rp (the radius per mm from the tip), end (the end piece's length), and with loose
 *  skin: skin (skin.js) and core (the radius under it; else rp itself). pen: rodProfile's. */
export function geoOf(pen, body, sleeve) {
  const rp = pen.profile.map((p) => p[1]), skin = hasSkin(body) ? new SkinLayer(body, pen) : null;
  return { L: pen.length_mm, rp, end: body.glansMm + 5, body, sleeve, skin, core: skin ? rp.map((r, s) => (s < pen.length_mm ? r - skin.under(s) : r)) : rp };
}
/** The skin at amplitudes A (a section's; null: at rest): {n, z (mm from the base), inn, out (radii), mat (where that skin is at rest, mm from the tip)} from its front edge to the base; null without skin. */
export function placeSkin(geo, A = null) {
  const { skin, core, L } = geo; if (!skin) return null;
  const a = A?.length === skin.r ? A : new Float32Array(skin.r), z = [], inn = [], out = [], mat = [];
  for (let s = 0; s <= L; s++) { const e = skin.at(s, a).e + skin.under(s); if (e < 0.03 && !z.length) continue; z.push(L - s); inn.push(core[s]); out.push(core[s] + Math.max(0, e)); mat.push(s + skin.w); }
  return { n: z.length, z, inn, out, mat };
}

const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
/**
 * The flat drawing. to(z, r) -> [x, y] px (r signed: both walls), k: px per mm. o: {geo (geoOf), plate (mm it is pressed in), skin (placeSkin), pts, sec, tint,
 * hot (rgb), line (rgb), sleeve, seat, showCase, caseAt (x -> outer radius), marks}.
 */
export function drawFlat(g, to, k, o) {
  const { geo, plate = 0, pts, sec, tint, hot, line } = o, { L, core: rp } = geo, n = Math.min(rp.length, L + 1 + Math.ceil(plate));
  const path = (P, close = true) => { g.beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  // the base plate, then the rod: a cylinder's shading across, a graduation every 10 mm
  const pr = rp[Math.min(n - 1, L)] + 22;
  path([to(-plate - 9, -pr), to(-plate, -pr), to(-plate, pr), to(-plate - 9, pr)]); g.fillStyle = css(PLATE); g.fill();
  const up = [], dn = []; for (let s = n - 1; s >= 0; s--) { up.push(to(L - s, rp[s])); dn.push(to(L - s, -rp[s])); }
  path([...up, ...dn.reverse()]);
  const R = Math.max(...rp), a = to(0, -R), b = to(0, R), sh = g.createLinearGradient(...a, ...b);
  for (const [f, v] of [[0, 0.5], [0.3, 0.95], [0.42, 1.08], [0.7, 0.8], [1, 0.42]]) sh.addColorStop(f, css(ROD.map((x) => Math.min(1, x * v))));
  g.fillStyle = sh; g.fill();
  if (geo.end) { path([to(L, 0), ...Array.from({ length: Math.round(geo.end) + 1 }, (_, s) => to(L - s, rp[s])), ...Array.from({ length: Math.round(geo.end) + 1 }, (_, q) => { const s = Math.round(geo.end) - q; return to(L - s, -rp[s]); })]); g.fillStyle = 'rgba(20,22,28,0.28)'; g.fill(); }   // the end piece, a part of its own
  if (k > 0.8) { g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1; for (let z = 10; z < L - 4; z += 10) { const r = rp[Math.round(L - z)]; path([to(z, -r), to(z, r)], false); g.stroke(); } }
  const sk = o.skin;
  if (sk) for (const sg of [-1, 1]) {   // the skin: a lighter band, a faint line across it every LINE mm of its own
    path([...sk.z.map((z, i) => to(z, sg * sk.out[i])), ...sk.z.map((z, i) => to(z, sg * sk.inn[i])).reverse()]); g.fillStyle = css(SKIN); g.fill();
    path(sk.z.map((z, i) => to(z, sg * sk.inn[i])), false); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.stroke(); g.beginPath();
    for (let i = 1; i < sk.n; i++) if (Math.floor(sk.mat[i] / LINE) !== Math.floor(sk.mat[i - 1] / LINE)) { g.moveTo(...to(sk.z[i], sg * sk.inn[i])); g.lineTo(...to(sk.z[i], sg * sk.out[i])); }
    g.stroke();
  }
  if (!sec || !pts) return;
  const { nc, m, P, rest } = sec, at = (i, j, sg) => { const q = 2 * (i * m + j); return to(pts[q + 1], sg * pts[q]); };
  if (o.showCase && o.caseAt) {   // the hard case: a clear shell behind the wall
    const Lc = o.sleeve.caseMm, f = o.seat - (o.sleeve.frontMm || 0);
    for (const sg of [-1, 1]) { const A = [], B = []; for (let x = 0; x <= Lc; x += Lc / 40) { const r = o.caseAt(x); A.push(to(f + x, sg * r)); B.push(to(f + x, sg * (r - 2.5))); } path([...A, ...B.reverse()]); g.fillStyle = css(line, 0.28); g.fill(); }
  }
  for (const sg of [-1, 1]) {
    // the wall: cells colored by the pressure on its inner face, fading outward
    for (let i = 0; i < nc - 1; i++) for (let j = 0; j < m - 1; j++) {
      const p = ((P[i] + P[i + 1]) / 2) * (1 - (0.75 * (j + 0.35)) / (m - 1)), c = css(pressColor(tint, hot, p));
      path([at(i, j, sg), at(i, j + 1, sg), at(i + 1, j + 1, sg), at(i + 1, j, sg)]); g.fillStyle = c; g.fill(); g.strokeStyle = c; g.lineWidth = 1; g.stroke();
    }
    // the material lines: straight across the wall at rest
    if (rest) { g.strokeStyle = 'rgba(10,12,20,0.42)'; g.lineWidth = Math.max(1, Math.min(1.6, k * 0.5)); let last = -1e9; for (let i = 0; i < nc; i++) { const x = rest[2 * i * m + 1]; if (x - last < LINE || rest[2 * i * m] < 0.5) continue; last = x; path(Array.from({ length: m }, (_, j) => at(i, j, sg)), false); g.stroke(); } }
    // its outline, brighter along the channel
    const inn = Array.from({ length: nc }, (_, i) => at(i, 0, sg)), out = Array.from({ length: nc }, (_, i) => at(i, m - 1, sg));
    g.lineJoin = 'round'; path([...out], false); g.strokeStyle = css(line, 0.75); g.lineWidth = 1.2; g.stroke(); path(inn, false); g.strokeStyle = css(mix(tint, [1, 1, 1], 0.5), 0.95); g.lineWidth = 1.4; g.stroke();
  }
}

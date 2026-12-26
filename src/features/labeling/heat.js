// heat.js -- the painter's layer strip (what the system sees on the picture on screen): the pure side. The sidecar's seed_heat answers
// with the learned head's heat per part and the tagger's CAM per tag it used, each a small patch grid {w, h, map: 0..255}, ONE request
// per picture for every layer; LAYERS turns it (and the painted groups) into one tinted picture per layer, the legend's chips too.
// test/painter-heat.test.mjs.

import { colorPixels } from '../tracking/cards.js';
import { BAYER4 } from '../../ui/kit/dither-fx.js';
import { traceRings } from '../../lib/graph/nodes/contour.js';
export const HEAT_MS = 300;          // after the picture settles on screen: then ask (fast presses of next never queue a job each)
export const HEAT_STROKE_MS = 900;   // after a stroke settles: ask again, only when what the model reads changed (the ignore regions)
export const HEAT_FLOOR = 0.15;      // heat under this is not drawn (the whole frame would be a haze)
export const BODY_FLOOR = 0.5;       // coverage: a cell is body where the head's heat over all its parts reaches this
export const MINI_W = 160;           // px: a strip cell's render width (fixed: painting stays smooth)

/** The legend's chips: the head's parts by score, then the tags by probability. -> [{id: 'p:torso' | 't:abs', kind, name, value}]. */
export function heatChips(heat) {
  const parts = Object.entries(heat?.parts || {}).map(([name, l]) => ({ id: 'p:' + name, kind: 'part', name, value: l.score ?? 0 }));
  const tags = Object.entries(heat?.tags || {}).map(([name, l]) => ({ id: 't:' + name, kind: 'tag', name, value: l.p ?? 0 }));
  return [...parts.sort((a, b) => b.value - a.value), ...tags.sort((a, b) => b.value - a.value)];
}

/** The layers drawn: the soloed chip's alone; else every part of the head (none: every tag). -> [{name, kind, w, h, map}]. */
export function heatLayers(heat, solo = '') {
  const of = (kind, src) => Object.entries(src || {}).map(([name, l]) => ({ name, kind, ...l }));
  const all = [...of('part', heat?.parts), ...of('tag', heat?.tags)];
  if (solo) return all.filter((l) => (l.kind === 'part' ? 'p:' : 't:') + l.name === solo);
  const parts = all.filter((l) => l.kind === 'part');
  return parts.length ? parts : all;
}

// ---- how a layer is drawn: dither density carries the value, color carries the identity (owner ruling: no translucent wash) ----
// A cell is filled (flat, fully opaque, its identity's color) when its value's share beats the cell's Bayer rank; an unfilled cell shows the
// untouched picture. Each identity has its own phase of the Bayer matrix, so two overlapping identities interleave as two colors of dots; a
// cell shows exactly one identity (the larger margin), never a blend. The grid is the layer's own small resolution (one cell per pixel,
// the cell size in css px of the painted regions' dither setting), scaled up unsmoothed.
const RANK = BAYER4.map((b) => (b + 0.5) / 16);
const PHASES = [[0, 0], [2, 2], [1, 3], [3, 1], [2, 0], [0, 2], [3, 3], [1, 1]];
export const SOLO_BOOST = 1.6;       // a soloed identity reads denser: weak heat stays visible
/** A value 0..1 -> the share of filled cells (nothing under HEAT_FLOOR; boost: solo). */
export const densityOf = (v, boost = 1) => (v < HEAT_FLOOR ? 0 : Math.min(1, v * boost));
/** The Bayer rank 0..1 of cell (i, j) for identity k (its phase). */
export const rankAt = (i, j, k = 0) => { const [px, py] = PHASES[k % PHASES.length]; return RANK[((j + py) & 3) * 4 + ((i + px) & 3)]; };
/** A fixed palette of fully saturated hues for tags (the chips show the same). */
export const TAG_HUES = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#ffe119'];
/** Stable hues for tag names: the name's hash picks one; a taken hue moves on to the next free one (names in sorted order, so the same set
 *  always gets the same colors). -> {name: '#rrggbb'}. */
export function tagColors(names) {
  const out = {}, used = new Set();
  for (const n of [...new Set(names)].sort()) {
    let h = 0; for (const c of n) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
    let k = h % TAG_HUES.length; for (let t = 0; t < TAG_HUES.length && used.has(k) && used.size < TAG_HUES.length; t++) k = (k + 1) % TAG_HUES.length;
    used.add(k); out[n] = TAG_HUES[k];
  }
  return out;
}
const sample = (l, u, v) => {   // bilinear, 0..1 (u, v 0..1 over the picture)
  const x = Math.max(0, Math.min(l.w - 1, u * l.w - 0.5)), y = Math.max(0, Math.min(l.h - 1, v * l.h - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(l.w - 1, x0 + 1), y1 = Math.min(l.h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  const m = l.map, a = m[y0 * l.w + x0], b = m[y0 * l.w + x1], c = m[y1 * l.w + x0], d = m[y1 * l.w + x1];
  return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) / 255;
};
/** The identity (layer) strongest at (u, v) 0..1 and its value: {name, kind, value} | null (the pointer's readout). */
export function heatAt(layers, u, v) {
  let best = null;
  for (const l of layers || []) { if (!(l.w > 0 && l.map?.length === l.w * l.h)) continue; const x = sample(l, u, v); if (x >= HEAT_FLOOR && (!best || x > best.value)) best = { name: l.name, kind: l.kind, value: x }; }
  return best;
}
/** The layers as a dithered RGBA grid gw x gh: per cell the identity whose density beats its own Bayer phase by the most; flat opaque color
 *  (rgbOf(layer) -> [r, g, b]), clear elsewhere. -> {w, h, data} | null. */
export function ditherHeat(layers, rgbOf, grid, boost = 1) {
  const L = (layers || []).filter((l) => l.w > 0 && l.h > 0 && l.map?.length === l.w * l.h);
  if (!L.length) return null;
  const gw = grid?.w || L[0].w, gh = grid?.h || L[0].h, data = new Uint8ClampedArray(gw * gh * 4), rgb = L.map(rgbOf);
  const order = [...L].sort((a, b) => (a.name < b.name ? -1 : 1)).map((l) => l.name);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    let best = -1, bm = 0;
    for (let k = 0; k < L.length; k++) {
      const c = densityOf(sample(L[k], (i + 0.5) / gw, (j + 0.5) / gh), boost);
      if (!c) continue;
      const m = c - rankAt(i, j, order.indexOf(L[k].name));
      if (m > bm) { bm = m; best = k; }
    }
    if (best < 0) continue;
    const o = (j * gw + i) * 4; data[o] = rgb[best][0]; data[o + 1] = rgb[best][1]; data[o + 2] = rgb[best][2]; data[o + 3] = 255;
  }
  return { w: gw, h: gh, data };
}
/** Any RGBA picture (alpha = its value) dithered onto a grid: a cell is filled, opaque, when its source alpha share beats the Bayer rank. */
export function ditherRGBA(px, grid) {
  if (!px) return null;
  const gw = grid?.w || px.w, gh = grid?.h || px.h, data = new Uint8ClampedArray(gw * gh * 4);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const s = (Math.min(px.h - 1, Math.floor(((j + 0.5) * px.h) / gh)) * px.w + Math.min(px.w - 1, Math.floor(((i + 0.5) * px.w) / gw))) * 4;
    if (px.data[s + 3] / 255 <= rankAt(i, j, 0)) continue;
    const o = (j * gw + i) * 4; data[o] = px.data[s]; data[o + 1] = px.data[s + 1]; data[o + 2] = px.data[s + 2]; data[o + 3] = 255;
  }
  return { w: gw, h: gh, data };
}

/** A raster mode of viewPixels (nodes/map.js maps, values 0..1): over the picture tinted with the value as opacity (overlay),
 *  dithered (density = the value, then ditherRGBA), the contour cells at 0.5 only, the map alone in black and white, the picture
 *  only where the map is on (over), a perceptual gradient alone (heat), nothing (none: the occluded and Check marks only). */
export const MASK_FILL = 96;          // dither: a full cell's density inside (the contour is solid), so the picture shows through
export const OVERLAY_MAX = 0.7;       // overlay: the opacity of a 1 unless the view sets its own

/** The picture window's view (settings 'labeling.maskView'), layers that combine: base (the picture, or the map alone as 'mask' or
 *  'heat'), dim (the picture only where the map is on), fill ('overlay' at `opacity`, 'dither', 'none'), edge (a two-tone traced
 *  line), ants (an animated dashed line), invert (the picture's colors inverted inside the region). */
export const VIEW_DEFAULT = Object.freeze({ base: 'picture', dim: false, fill: 'overlay', opacity: 0.45, edge: true, ants: false, invert: false });
const BASES = ['picture', 'mask', 'heat'], FILLS = ['overlay', 'dither', 'none'];
/** A stored view made safe. */
export function normView(v) {
  const o = v && typeof v === 'object' ? v : {}, d = VIEW_DEFAULT, flag = (k) => (typeof o[k] === 'boolean' ? o[k] : d[k]);
  return { base: BASES.includes(o.base) ? o.base : d.base, dim: flag('dim'), fill: FILLS.includes(o.fill) ? o.fill : d.fill,
    opacity: Number.isFinite(o.opacity) ? Math.min(1, Math.max(0.05, o.opacity)) : d.opacity, edge: flag('edge'), ants: flag('ants'), invert: flag('invert') };
}
/** The view a single mode of the old dropdown meant (the stored setting is rewritten once on load); overlay becomes the refined
 *  default (a lighter fill and the two-tone edge). */
export const viewOfMode = (m) => normView({ dither: { fill: 'dither', edge: false }, overlay: {}, outline: { fill: 'none', edge: true },
  mask: { base: 'mask', fill: 'none', edge: false }, over: { dim: true, fill: 'none', edge: false }, heat: { base: 'heat', fill: 'none', edge: false } }[m] || null);
/** The view's raster layers, bottom first: base, dim, fill. */
export const viewLayers = (view) => [view.base === 'picture' ? '' : view.base, view.dim ? 'over' : '', view.fill === 'none' ? '' : view.fill].filter(Boolean);
/** A map's rasters in a view, bottom first (the dither already on `grid`); occluded stripes on the fill, Check marks on top. */
export function viewRasters(m, view, rgb, { occluded = null, check = null, section = null, grid = null } = {}) {
  const modes = viewLayers(view);
  if (!modes.length && check) modes.push('none');
  return modes.map((mode, i) => {
    const px = viewPixels(m, mode, rgb, mode === view.fill ? occluded : null, i === modes.length - 1 ? check : null, section, view.opacity);
    return mode === 'dither' ? ditherRGBA(px, grid) : px;
  }).filter(Boolean);
}
/** RGBA rasters stacked bottom first (alpha over) at the largest one's size, each sampled nearest. -> {w, h, data} | null. */
export function stackRGBA(list) {
  const L = (list || []).filter((p) => p?.w > 0 && p.h > 0);
  if (!L.length) return null;
  if (L.length === 1) return L[0];
  const top = L.reduce((a, p) => (p.w * p.h > a.w * a.h ? p : a)), { w, h } = top, data = new Float32Array(w * h * 4);
  for (const p of L) for (let y = 0; y < h; y++) {
    const sy = Math.min(p.h - 1, Math.floor(((y + 0.5) * p.h) / h));
    for (let x = 0; x < w; x++) {
      const s = (sy * p.w + Math.min(p.w - 1, Math.floor(((x + 0.5) * p.w) / w))) * 4, a = p.data[s + 3] / 255, o = (y * w + x) * 4;
      if (!a) continue;
      for (let c = 0; c < 3; c++) data[o + c] = p.data[s + c] * a + data[o + c] * (1 - a);
      data[o + 3] = 255 * a + data[o + 3] * (1 - a);
    }
  }
  for (let o = 0; o < data.length; o += 4) if (data[o + 3]) { const k = 255 / data[o + 3]; for (let c = 0; c < 3; c++) data[o + c] *= k; }
  return { w, h, data: Uint8ClampedArray.from(data) };
}
/** Invert: white where the map is on, drawn with mix-blend-mode difference over the picture (255 - each channel, no tint). */
export function invertCells(m) {
  if (!(m?.w > 0 && m.h > 0)) return null;
  const data = new Uint8ClampedArray(m.w * m.h * 4);
  for (let i = 0; i < m.w * m.h; i++) if (m.v[i] >= 0.5) data.fill(255, i * 4, i * 4 + 4);
  return { w: m.w, h: m.h, data };
}
// a perceptual ramp (dark violet, blue, teal, green, yellow), linear between stops
const RAMP = [[48, 18, 59], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
export function rampAt(v) {
  const x = Math.min(1, Math.max(0, v)) * (RAMP.length - 1), k = Math.min(RAMP.length - 2, Math.floor(x)), f = x - k;
  return RAMP[k].map((c, i) => Math.round(c + (RAMP[k + 1][i] - c) * f));
}
/** The cells on the map's contour at 0.5: on, with an off 4-neighbor or on the border. -> Uint8Array w x h. */
export function contourOf(m) {
  const { w, h, v } = m, out = new Uint8Array(w * h), on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && v[y * w + x] >= 0.5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y) && (!on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1))) out[y * w + x] = 1;
  return out;
}
/** A map's traced contour as an SVG path in its own cell units (lib/graph/nodes/contour.js traceRings): the Outline view draws this
 *  crisp line, the real edge of the cells on, not a thresholded raster. '' when nothing is on. */
export const contourPath = (m) => (m?.w > 0 ? traceRings(m).map((r) => 'M' + r.map((p) => p.join(' ')).join('L') + 'Z').join('') : '');
export const OCCLUDED_RGB = [255, 255, 255];   // what the chain believes is hidden: white diagonal stripes (overlay and dither)
/** A map as RGBA in a raster mode (above), rgb the part's color; occluded (a map, optional): its cells off the map drawn as
 *  OCCLUDED_RGB stripes in the overlay and dither modes. -> {w, h, data} | null. 'dither' wants ditherRGBA after. */
// the Check overlay's looks: missed hatched, overgrown dotted, spill solid
export const CHECK_RGB = Object.freeze({ missed: [255, 196, 0], overgrown: [255, 64, 64], spill: [224, 64, 255] });
// section ({map, rgb}, optional): an owner's nested inner section, in its own color inside the owner in the modes that show the picture
export function viewPixels(m, mode, rgb, occluded = null, check = null, section = null, opacity = OVERLAY_MAX) {
  if (!(m?.w > 0 && m.h > 0)) return null;
  const { w, h, v } = m, data = new Uint8ClampedArray(w * h * 4), edge = mode === 'dither' || mode === 'outline' ? contourOf(m) : null;
  const put = (i, r, g, b, a) => { const o = i * 4; data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a; };
  for (let i = 0; i < w * h; i++) {
    const x = Math.min(1, Math.max(0, v[i]));
    if (mode === 'none') continue;
    if (mode === 'overlay') put(i, rgb[0], rgb[1], rgb[2], Math.round(255 * opacity * x));
    else if (mode === 'outline') { if (edge[i]) put(i, rgb[0], rgb[1], rgb[2], 255); }
    else if (mode === 'mask') { const g = Math.round(255 * x); put(i, g, g, g, 255); }
    else if (mode === 'over') put(i, 0, 0, 0, Math.round(255 * (1 - x)));
    else if (mode === 'heat') { const c = rampAt(x); put(i, c[0], c[1], c[2], 255); }
    else if (edge[i] || x > 0) put(i, rgb[0], rgb[1], rgb[2], edge[i] ? 255 : Math.round(MASK_FILL * x));
  }
  const S = ['dither', 'overlay', 'outline', 'over'].includes(mode) && section?.map?.w === w && section.map.h === h ? section.map : null;
  if (S) {
    const se = mode === 'dither' || mode === 'outline' ? contourOf(S) : null, c = section.rgb;
    for (let i = 0; i < w * h; i++) if (S.v[i] >= 0.5 && (mode !== 'outline' || se[i])) put(i, c[0], c[1], c[2], mode === 'overlay' ? Math.round(255 * opacity) : mode === 'over' ? 112 : se[i] ? 255 : MASK_FILL);
  }
  const oc = (mode === 'overlay' || mode === 'dither') && occluded?.v?.length === w * h ? occluded.v : null;
  if (oc) for (let i = 0; i < w * h; i++) if (oc[i] >= 0.5 && v[i] < 0.5 && (((i % w) + Math.floor(i / w)) & 3) < 2) put(i, ...OCCLUDED_RGB, 220);
  if (check) {
    const at = (k) => (check[k]?.w === w && check[k]?.h === h ? check[k].v : null), M = at('missed'), O = at('overgrown'), S = at('spill');
    for (let i = 0; i < w * h; i++) {
      const x = i % w, y = (i - x) / w;
      if (S && S[i] >= 0.5) put(i, ...CHECK_RGB.spill, 200);
      else if (O && O[i] >= 0.5 && !(x & 1) && !(y & 1)) put(i, ...CHECK_RGB.overgrown, 255);
      else if (M && M[i] >= 0.5 && ((x + y) & 3) < 2) put(i, ...CHECK_RGB.missed, 230);
    }
  }
  return { w, h, data };
}

/** Coverage (v3: every character painted head to toe): the painted groups flattened to their part colors; a cell of the body the head's
 *  heat finds (any part >= BODY_FLOOR) with no paint on it in holeRgb. painted: [{a (0..1), w, h, rgb}] at one size. No head heat: the
 *  painted regions only (`body` false: nothing gives a body extent). absent: the parts every card marks absent (never a hole). -> {w, h, data, body} | null. */
export function coveragePixels(painted, heat, holeRgb, absent = new Set()) {
  const P = (painted || []).filter((p) => p.a?.length === p.w * p.h), parts = Object.entries(heat?.parts || {}).filter(([n, l]) => !absent.has(n.replace(/_[lr]$/, '')) && l.map?.length === l.w * l.h).map(([, l]) => l);
  const g = P[0] || parts[0];
  if (!g) return null;
  const { w, h } = g, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    let rgb = null;
    for (const p of P) if (p.w === w && p.h === h && p.a[i] >= 0.5) rgb = p.rgb;
    if (!rgb && parts.some((l) => l.map[Math.min(l.h - 1, Math.floor(((y + 0.5) * l.h) / h)) * l.w + Math.min(l.w - 1, Math.floor(((x + 0.5) * l.w) / w))] >= 255 * BODY_FLOOR)) rgb = holeRgb;
    if (rgb) { data[i * 4] = rgb[0]; data[i * 4 + 1] = rgb[1]; data[i * 4 + 2] = rgb[2]; data[i * 4 + 3] = 255; }
  }
  return { w, h, data, body: parts.length > 0 };
}
/** Coverage's values: painted cells half dense (their part colors), the body the head finds with no paint on it solid in the hole color. */
function coverDensity(px, hole) {
  if (!px) return px;
  for (let i = 0; i < px.w * px.h; i++) { const o = i * 4; if (px.data[o + 3] && !(px.data[o] === hole[0] && px.data[o + 1] === hole[1] && px.data[o + 2] === hole[2])) px.data[o + 3] = 128; }
  return px;
}
/** The layer's cell grid at the fit zoom: the picture shown `fit` x its size, one cell per `cell` css px (the painted regions' dither cell), at
 *  least 16 across. -> {w, h}. */
export const gridFor = (vw, vh, fit, cell) => { const w = Math.max(16, Math.min(640, Math.round((vw * fit) / Math.max(1, cell)))); return { w, h: Math.max(1, Math.round((w * vh) / vw)) }; };
/** The same for a strip cell MINI_W px wide: the cell scales with the mini, never under 2 px. */
export const miniGridFor = (vw, vh, fit, cell, miniW = MINI_W) => { const c = Math.max(2, (cell * miniW) / Math.max(1, vw * fit)), w = Math.max(8, Math.round(miniW / c)); return { w, h: Math.max(1, Math.round((w * vh) / vw)) }; };
/** The strip's layers, in order: {id, label (one word), model (needs the models' answer), pixels(x) -> {w, h, data} | null} where x =
 *  {heat, solo, painted, rgbOf, holeRgb, absent, small (the picture's pixels, small), palettes ([{rgb, slots}]: cards.js colorPixels), bg (its background ranges)}. Adding a layer is one entry. skeleton: reserved for the skeleton fit (masks / points in,
 *  bones and joints out; branch wt-skeleton): no pixels yet, so it is not shown. */
export const LAYERS = [
  { id: 'heat', label: 'Heat', model: true, pixels: (x) => { const solo = x.solo?.startsWith('p:') ? x.solo : ''; return ditherHeat(heatLayers({ parts: x.heat?.parts }, solo), x.rgbOf, x.grid, solo ? SOLO_BOOST : 1); } },
  { id: 'tags', label: 'Tags', model: true, pixels: (x) => { const solo = x.solo?.startsWith('t:') ? x.solo : ''; return ditherHeat(heatLayers({ tags: x.heat?.tags }, solo), x.rgbOf, x.grid, solo ? SOLO_BOOST : 1); } },
  { id: 'cover', label: 'Coverage', model: false, pixels: (x) => ditherRGBA(coverDensity(coveragePixels(x.painted, x.heat, x.holeRgb, x.absent), x.holeRgb), x.grid) },
  { id: 'color', label: 'Color', model: false, pixels: (x) => ditherRGBA(colorPixels(x.small, x.palettes, x.bg), x.grid) },
  { id: 'skeleton', label: 'Skeleton', model: false, pixels: null },
];
/** The layers the strip shows (the ones that can draw). */
export const shownLayers = (list = LAYERS) => list.filter((l) => typeof l.pixels === 'function');
/** The legend's chips for the layer shown on the picture: the parts for Heat, the tags for Tags, none otherwise. */
export const layerChips = (id, heat) => heatChips(heat).filter((c) => (id === 'heat' ? c.kind === 'part' : id === 'tags' ? c.kind === 'tag' : false));

/** What a heat answer depends on besides the picture: the ignore regions and the head (its fingerprint). Asked again only when it changes. */
export const heatKey = (key, ignore, head) => `${key}|${(ignore || []).map((m) => (m.rle || []).join(',')).join('/')}|${head || ''}`;

/** One fragment for the status slot. */
export function heatText(h, busy, note) {
  if (busy) return 'reading the models';
  if (note) return note;
  if (!h) return '';
  return `heat ${h.ms} ms${Object.keys(h.parts || {}).length ? '' : ' · tagger only: no head trained'}`;
}

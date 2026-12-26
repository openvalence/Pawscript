// The mask chain's test set: a few pictures (by their dataset key, never a path) a chain is checked on together, with the overlap
// of each one's result and its painted groups against a reference taken by Snapshot. Pure (test/painter-mask-tests.test.mjs);
// masktests.svelte.js runs it in the painter. Stored in settings 'labeling.maskTests': {keys: [key], refs: {part: {key: iou}},
// xrefs: {part: {scratch id: {islands, area}}}} (scratch pictures have no painted groups: their mask itself is the reference).

export const MAX_TESTS = 24;
export const DROP_EPS = 0.02;   // an overlap this much under its reference is marked dropped

/** A stored test set made safe. */
export function normTests(s) {
  const o = s && typeof s === 'object' ? s : {};
  const keys = [...new Set((Array.isArray(o.keys) ? o.keys : []).filter((k) => typeof k === 'string' && k))].slice(0, MAX_TESTS);
  const refs = {};
  for (const [part, m] of Object.entries(o.refs && typeof o.refs === 'object' ? o.refs : {})) {
    const r = Object.fromEntries(Object.entries(m || {}).filter(([k, v]) => keys.includes(k) && Number.isFinite(v)));
    if (Object.keys(r).length) refs[part] = r;
  }
  const xrefs = {};
  for (const [part, m] of Object.entries(o.xrefs && typeof o.xrefs === 'object' ? o.xrefs : {})) {
    const r = Object.fromEntries(Object.entries(m || {}).filter(([, v]) => Number.isFinite(v?.islands) && Number.isFinite(v?.area)).map(([k, v]) => [k, { islands: v.islands, area: v.area }]));
    if (Object.keys(r).length) xrefs[part] = r;
  }
  return { keys, refs, xrefs };
}
/** The part's scratch references set to `vals` ({id: {islands, area}}). */
export function snapshotScratch(s, part, vals) {
  const t = normTests(s);
  return normTests({ ...t, xrefs: { ...t.xrefs, [part]: vals || {} } });
}
/** A mask's island count and covered share, the scratch reference's measure. */
export function maskMeasure(mask, islands) {
  let on = 0;
  for (let i = 0; i < mask.v.length; i++) if (mask.v[i] >= 0.5) on++;
  return { islands, area: mask.v.length ? on / mask.v.length : 0 };
}
/** The picture in or out of the set. -> {tests, reason} ('' = done; a full set refuses an addition). */
export function toggleTest(s, key) {
  const t = normTests(s);
  if (t.keys.includes(key)) return { tests: normTests({ ...t, keys: t.keys.filter((k) => k !== key) }), reason: '' };
  if (t.keys.length >= MAX_TESTS) return { tests: t, reason: `the test set holds ${MAX_TESTS} pictures` };
  return { tests: { ...t, keys: [...t.keys, key] }, reason: '' };
}
/** The part's reference overlaps set to `ious` ({key: iou | null}; null: no painted group there, no reference). */
export function snapshotRefs(s, part, ious) {
  const t = normTests(s), r = Object.fromEntries(Object.entries(ious || {}).filter(([k, v]) => t.keys.includes(k) && Number.isFinite(v)));
  return normTests({ ...t, refs: { ...t.refs, [part]: r } });
}
/** 'was 0.71, now 0.55' when the overlap dropped under its reference, else ''. */
export const dropNote = (now, ref, eps = DROP_EPS) => (Number.isFinite(now) && Number.isFinite(ref) && now < ref - eps ? `was ${ref.toFixed(2)}, now ${now.toFixed(2)}` : '');

/** Intersection over union of a map (on at 0.5) and the union of painted masks of the part ([{part, w, h, a}] at the map's size);
 *  null when nothing of the part is painted (no figure for an unlabeled picture). */
export function iouOf(mask, painted, part) {
  const mine = (painted || []).filter((g) => g.part === part && g.w === mask?.w && g.h === mask?.h && g.a?.length === mask.v.length);
  if (!mask || !mine.length) return null;
  let i = 0, u = 0;
  for (let k = 0; k < mask.v.length; k++) {
    const a = mask.v[k] >= 0.5, b = mine.some((g) => g.a[k] >= 0.5);
    if (a && b) i++;
    if (a || b) u++;
  }
  return u ? i / u : 0;
}

export const RANDOM_N = 10;
/** n pictures drawn at random without replacement, none in `exclude`; unlabeled ones only when there are enough of them, else all of
 *  them and the rest from the labeled. images: [{key}]; rand: () => [0, 1). -> {keys, unlabeled (how many of them are)}. */
export function drawRandom(images, { exclude = new Set(), labeled = new Set(), n = RANDOM_N, rand = Math.random } = {}) {
  const pool = (images || []).map((im) => im.key).filter((k) => !exclude.has(k));
  const un = pool.filter((k) => !labeled.has(k)), lab = pool.filter((k) => labeled.has(k));
  const pick = (list, m) => { const a = [...list]; for (let i = 0; i < Math.min(m, a.length); i++) { const j = i + Math.floor(rand() * (a.length - i)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, Math.min(m, a.length)); };
  const first = pick(un, n), keys = first.length >= n ? first : [...first, ...pick(lab, n - first.length)];
  return { keys, unlabeled: first.length };
}

// ---- the compare row: a few pictures large, side by side, in the picture window (MaskCompare.svelte) ----
// Stored in settings 'labeling.maskCompare': {ids: [dataset key | scratch id]}; the layout in 'labeling.maskLayout'.
export const COMPARE_N = 5, COMPARE_MAX = 6;
export const LAYOUTS = ['single', 'sheet', 'compare'];
export const normLayout = (v) => (LAYOUTS.includes(v) ? v : 'single');
/** A stored compare row made safe. */
export function normCompare(s) {
  const ids = Array.isArray(s?.ids) ? s.ids : [];
  return { ids: [...new Set(ids.filter((k) => typeof k === 'string' && k))].slice(0, COMPARE_MAX) };
}
/** A picture in or out of the row. -> {ids, reason} ('' = done; a full row refuses an addition). */
export function toggleCompare(ids, id) {
  if (ids.includes(id)) return { ids: ids.filter((k) => k !== id), reason: '' };
  if (ids.length >= COMPARE_MAX) return { ids, reason: `the row holds ${COMPARE_MAX} pictures` };
  return { ids: [...ids, id], reason: '' };
}
/** A fresh row of n at random: the pool (the test set and scratch pictures) first; the folder tops it up (drawRandom's rule). */
export function randomRow({ pool = [], images = [], labeled = new Set(), n = COMPARE_N, rand = Math.random } = {}) {
  const a = [...new Set(pool)];
  for (let i = 0; i < a.length; i++) { const j = i + Math.floor(rand() * (a.length - i)); [a[i], a[j]] = [a[j], a[i]]; }
  const first = a.slice(0, n);
  return first.length >= n ? first : [...first, ...drawRandom(images, { exclude: new Set(a), labeled, n: n - first.length, rand }).keys];
}
/** A tile's caption: 'waiting', 'no result', or its islands and overlaps. */
export const tileCaption = (t, word = (p) => p) => (!t ? 'waiting' : t.failed ? 'no result' : `${t.islands} island${t.islands === 1 ? '' : 's'}${Number.isFinite(t.iou) ? ` · ${t.iou.toFixed(2)}` : ''}${Number.isFinite(t.innerIou) ? ` · ${word(t.inner.id)} ${t.innerIou.toFixed(2)}` : ''}`);

// The row's linked view (owner ruling 2026-11-24): each cell frames its own region of interest, where the shown part is in its
// picture; zoom and pan are shared in ROI terms. view: {fit: 'roi' | 'picture', z (1 = the ROI framed with ROI_MARGIN), ox, oy (the
// cell center's offset from the ROI center, in ROI widths and heights)}. A ROI: {x0, y0, x1, y1} in 0..1 picture coordinates.
export const LINKED = Object.freeze({ fit: 'roi', z: 1, ox: 0, oy: 0 });
export const ROI_MARGIN = 0.15, Z_MIN = 0.05, Z_MAX = 32;
export const WHOLE = Object.freeze({ x0: 0, y0: 0, x1: 1, y1: 1 });
const clampZ = (z) => Math.min(Z_MAX, Math.max(Z_MIN, z));

/** The regions of a grid {w, h} where on(i): their boxes (0..1) and cell counts, largest first (4-connected). */
export function regionsOf(w, h, on) {
  const seen = new Uint8Array(w * h), out = [], stack = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !on(s)) continue;
    let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    seen[s] = 1; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !seen[j] && on(j)) { seen[j] = 1; stack.push(j); }
    }
    out.push({ x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h, n });
  }
  return out.sort((a, b) => b.n - a.n);
}
/** A picture's regions of the part, largest first, from the first source that has any: its painted groups of the part
 *  ([{part, w, h, a}]), the chain's result mask ({w, h, v}), the part's heat ({w, h, map}: at half its peak). -> {source, regions}. */
export function roiRegions({ painted = [], mask = null, heat = null } = {}, part = '') {
  const mine = (painted || []).filter((g) => g.part === part && g.w && g.h && g.a?.length === g.w * g.h);
  if (mine.length) {
    const { w, h } = mine[0], same = mine.filter((g) => g.w === w && g.h === h), r = regionsOf(w, h, (i) => same.some((g) => g.a[i] >= 0.5));
    if (r.length) return { source: 'painted', regions: r };
  }
  if (mask?.w && mask.v?.length === mask.w * mask.h) { const r = regionsOf(mask.w, mask.h, (i) => mask.v[i] >= 0.5); if (r.length) return { source: 'result', regions: r }; }
  const m = heat?.map;
  if (heat?.w && m?.length === heat.w * heat.h) {
    let peak = 0;
    for (let i = 0; i < m.length; i++) if (m[i] > peak) peak = m[i];
    if (peak > 0) return { source: 'heat', regions: regionsOf(heat.w, heat.h, (i) => m[i] >= peak / 2) };
  }
  return { source: '', regions: [] };
}
/** The ROI a cell frames: none in 'picture' fit or without regions -> the whole picture; else region `at` (wraps) of the list. */
export const roiAt = (regions, at, fit = 'roi') => (fit !== 'roi' || !regions?.length ? WHOLE : regions[((at % regions.length) + regions.length) % regions.length]);

/** A cell's matrix (CSS px per picture px, as video/view.js viewMatrix) for picture vw x vh in a cell cw x ch framing roi. */
export function cellMatrix(view, roi, cw, ch, vw, vh) {
  const whole = roi === WHOLE || (roi.x0 <= 0 && roi.y0 <= 0 && roi.x1 >= 1 && roi.y1 >= 1), k = whole ? 1 : 1 + 2 * ROI_MARGIN;
  const rw = Math.max(1e-6, (roi.x1 - roi.x0) * vw), rh = Math.max(1e-6, (roi.y1 - roi.y0) * vh);
  const s = (cw > 0 && ch > 0 ? Math.min(cw / (rw * k), ch / (rh * k)) : 1) * view.z;
  const px = ((roi.x0 + roi.x1) / 2) * vw + view.ox * rw, py = ((roi.y0 + roi.y1) / 2) * vh + view.oy * rh;
  return { a: s, b: 0, c: 0, d: s, e: cw / 2 - px * s, f: ch / 2 - py * s, s, rw, rh };
}
/** Zoomed by `factor` keeping the cell point (px, py) over the same picture point (of the cell it happens in). */
export function zoomLinked(view, roi, cw, ch, vw, vh, px, py, factor) {
  const m = cellMatrix(view, roi, cw, ch, vw, vh), z = clampZ(view.z * factor), s = (m.s / view.z) * z;
  const ux = ((px - m.e) / m.s - ((roi.x0 + roi.x1) / 2) * vw) / m.rw, uy = ((py - m.f) / m.s - ((roi.y0 + roi.y1) / 2) * vh) / m.rh;
  return { ...view, z, ox: ux - (px - cw / 2) / (s * m.rw), oy: uy - (py - ch / 2) / (s * m.rh) };
}
/** Panned by (dx, dy) CSS px of the cell the drag is in; every cell moves by the same ROI share. */
export function panLinked(view, roi, cw, ch, vw, vh, dx, dy) {
  const m = cellMatrix(view, roi, cw, ch, vw, vh);
  return { ...view, ox: view.ox - dx / (m.s * m.rw), oy: view.oy - dy / (m.s * m.rh) };
}
/** The wheel's zoom factor (dy in px): Shift fine, Ctrl snaps z to the next power of two. */
export function wheelFactor(z, dy, { shift = false, ctrl = false } = {}) {
  if (ctrl) return clampZ(2 ** (Math.round(Math.log2(z)) + (dy < 0 ? 1 : -1))) / z;
  return Math.pow(1.0018, -dy * (shift ? 0.2 : 1));
}
/** A cell's regions during an edit (`hold`): the last ones stay unless painted (never moved by an edit); else the new ones. */
export const heldRegions = (prev, next, hold) => (hold && prev && prev.source !== 'painted' ? prev : next);

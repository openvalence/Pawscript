// curve.js -- the pure half of CurveEditor.svelte: handle picking, relative drag with a gain, value snapping and label
// placement beside handles, clear of the drawn lines. The editing idiom (handle shape = drag axis, labels beside their
// handle, half-gain drag with Shift fine, one write per release, numeric twins on request) follows the owner's own
// Phosphor pattern card (OpenValence/Phosphor plugins/factory/advanced-penetration, same owner); the code is new.

export const HIT = 24;            // px: pointer radius that picks a handle
export const GAIN = 0.5;          // handle travel per pointer travel
export const FINE = GAIN / 10;    // Shift

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A value held to [min, max] and its step grid. */
export function snapTo(v, { min = -Infinity, max = Infinity, step = 0 } = {}) {
  if (!Number.isFinite(v)) return v;
  const base = Number.isFinite(min) ? min : 0;
  const s = step > 0 ? +(base + Math.round((v - base) / step) * step).toFixed(6) : v;
  return clamp(s, min, max);
}

/** Index of the handle nearest the pointer within HIT px (positions in px), else -1. */
export function nearestHandle(pts, x, y, hit = HIT) {
  let best = -1, bd = hit;
  pts.forEach((p, i) => { if (!p) return; const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = i; } });
  return best;
}

/** A polyline with no gap over `step` px, so a point test cannot slip between samples. */
export function densify(poly, step = 3) {
  const out = [];
  poly.forEach((p, i) => {
    const q = poly[i + 1];
    out.push(p);
    if (!q) return;
    const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step);
    for (let j = 1; j < n; j++) out.push([p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n]);
  });
  return out;
}

/** How many points lie in a box, whatever its size, at one cost: a table of sums over 2 px cells. -> (r) => count. */
function counter(pts, W, H) {
  const c = Math.ceil(W / 2) + 1, n = Math.ceil(H / 2) + 1, sum = new Int32Array((c + 1) * (n + 1)), cell = (v, m) => clamp(Math.floor(v / 2), 0, m - 1);
  for (const [x, y] of pts) if (x >= 0 && y >= 0 && x <= W && y <= H) sum[(cell(y, n) + 1) * (c + 1) + cell(x, c) + 1]++;
  for (let j = 1; j <= n; j++) for (let i = 1; i <= c; i++) sum[j * (c + 1) + i] += sum[(j - 1) * (c + 1) + i] + sum[j * (c + 1) + i - 1] - sum[(j - 1) * (c + 1) + i - 1];
  return (r) => { const x0 = cell(r.x - 1, c), x1 = cell(r.x + r.w + 1, c) + 1, y0 = cell(r.y - 1, n) * (c + 1), y1 = (cell(r.y + r.h + 1, n) + 1) * (c + 1); return sum[y1 + x1] - sum[y0 + x1] - sum[y1 + x0] + sum[y0 + x0]; };
}

const SIDES = [[1, -1], [1, 1], [-1, -1], [-1, 1], [1, 0], [-1, 0], [0, -1], [0, 1]];
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const clearOf = (pts, r, pad) => pts.every(([x, y]) => x < r.x - pad || x > r.x + r.w + pad || y < r.y - pad || y > r.y + r.h + pad);

/**
 * Label boxes beside their handles, px. items [{x, y, w, h}] (handle center, label size), lines: polylines in px,
 * W x H the box. Each label tries eight sides at gap G, then farther out; it takes the first inside the box, clear of
 * the lines, the handles and the labels already placed; none clear: the first inside clear of the placed labels (bg), else
 * the first inside (bg, hit: it covers another label; the caller leaves it out). seek: the labels with a clear spot right beside
 * their handle go first, each of the rest to the closest spot off every handle and label that covers the least of the lines (bg: some)
 * and is not nearer another handle than its own. during: a drag going on, {held: [{dx, dy, w} | null] (where each label stood from its
 * handle, and its width then), last: the dragged one's index}: each label goes with its handle, stops at the box's edge, and is placed
 * anew only when it would cover a handle or a label there; the others first, so the dragged one gives way.
 * -> [{x, y, bg?, hit?}] (label top-left).
 */
export function placeLabels(items, lines, W, H, G = 8, seek = false, during = null) {
  const pts = lines.flatMap((l) => densify(l)), marks = items.map((it) => [it.x, it.y]), placed = [], out = [];
  const inside = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H, alone = (r) => !placed.some((q) => overlap(q, r));
  const around = function* (it, fars) {
    for (const far of fars) for (const [ux, uy] of SIDES) {
      const gx = G + far * it.w * 0.5, gy = G + far * it.h;
      const r = { x: it.x + (ux > 0 ? gx : ux < 0 ? -gx - it.w : -it.w / 2), y: it.y + (uy > 0 ? gy : uy < 0 ? -gy - it.h : -it.h / 2), w: it.w, h: it.h };
      if (inside(r)) yield r;
    }
  };
  const put = (i, r, more) => { placed.push(r); out[i] = { x: r.x, y: r.y, ...more }; };
  const clear = (i, fars) => { for (const r of around(items[i], fars)) if (clearOf(pts, r, 1) && clearOf(marks, r, 7) && alone(r)) { put(i, r); return true; } return false; };
  const from = (r, [x, y]) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h));
  /** The line from a handle to its label (CurveEditor draws it), as points. */
  const wire = (r, [x, y]) => densify([[x, y], [clamp(x, r.x, r.x + r.w), clamp(y, r.y, r.y + r.h)]]).slice(1);
  /** The cheapest spot anywhere: a px away costs 1, a point of a line under it 12, standing nearer another handle or its line crossing a label 40. */
  const cheapest = (i, pad = 7) => {   // pad: how far off the handles, px
    const it = items[i], under = counter(pts, W, H);
    let best = null, least = Infinity, on = 0;
    for (let x = 2; x + it.w <= W - 2; x += 4) for (let y = 2; y + it.h <= H - 2; y += 2) {
      const r = { x, y, w: it.w, h: it.h }, d = from(r, marks[i]);
      if (d >= least) continue;
      const n = under(r);
      if (d + 12 * n >= least || !clearOf(marks, r, pad) || !alone(r)) continue;
      const cost = d + 12 * n + (marks.some((m, k) => k !== i && from(r, m) < d) ? 40 : 0) + (placed.some((q) => !clearOf(wire(r, marks[i]), q, 0)) ? 40 : 0);
      if (cost < least) { best = r; least = cost; on = n; }
    }
    if (best) { put(i, best, on ? { bg: true } : {}); pts.push(...wire(best, marks[i])); }
    return !!best;
  };
  /** Where it stood, going with its handle (a longer number grows away from it). */
  const stay = (i) => {
    const it = items[i], o = during.held[i];
    if (!o) return false;
    const r = { x: clamp(it.x + (o.dx + o.w <= 0 ? o.dx + o.w - it.w : o.dx), 0, Math.max(0, W - it.w)), y: clamp(it.y + o.dy, 0, Math.max(0, H - it.h)), w: it.w, h: it.h };
    if (!clearOf(marks, r, 7) || !alone(r)) return false;
    put(i, r, clearOf(pts, r, 1) ? {} : { bg: true });
    return true;
  };
  const near = [];
  if (during) for (const i of [...items.keys()].sort((a, b) => (a === during.last) - (b === during.last))) near[i] = stay(i);
  else if (seek) items.forEach((_, i) => { near[i] = clear(i, [0]); });
  items.forEach((it, i) => {
    if (near[i] || (seek ? cheapest(i) || cheapest(i, 2) : clear(i, [0, 1, 2]))) return;
    const all = [...around(it, [0, 1, 2])], free = all.find(alone);
    if (free) { put(i, free, { bg: true }); return; }
    const r = all[0] ?? { x: clamp(it.x + G, 0, Math.max(0, W - it.w)), y: clamp(it.y - G - it.h, 0, Math.max(0, H - it.h)) };
    out[i] = { x: r.x, y: r.y, bg: true, hit: true };   // over another label: not placed (its handle's tip names it)
  });
  if (during && out.some((r, i) => r.hit && during.held[i])) return placeLabels(items, lines, W, H, G, seek);   // one that was there lost its room between the others: all of them anew
  return out;
}

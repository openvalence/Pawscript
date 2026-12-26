// Contours of a map's islands (on at 0.5) as shapes: traced along the pixel borders, worked on as closed curves, filled back at the
// map's resolution. Pure; the edge nodes of map.js use it (test/graph-map.test.mjs).

/**
 * The rings around the on cells, along the pixel borders (corner coordinates, x right, y down): one per island outline and one per
 * hole, each closed (last point not repeated), collinear points dropped. Outlines run clockwise on screen, holes the other way.
 * Diagonal neighbors belong to one outline (8-connected, as components()). -> [[[x, y], ...]].
 */
export function traceRings(m) {
  const { w, h, v } = m, on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && v[y * w + x] >= 0.5;
  const out = new Map(), key = (x, y) => y * (w + 1) + x;   // corner -> outgoing edges [{x1, y1, dx, dy}]
  const add = (x0, y0, x1, y1) => { const k = key(x0, y0); if (!out.has(k)) out.set(k, []); out.get(k).push({ x0, y0, x1, y1, dx: x1 - x0, dy: y1 - y0, used: false }); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!on(x, y)) continue;
    if (!on(x, y - 1)) add(x, y, x + 1, y);
    if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!on(x - 1, y)) add(x, y + 1, x, y);
  }
  const rings = [];
  for (const list of out.values()) for (const e0 of list) {
    if (e0.used) continue;
    const pts = [];
    let e = e0;
    while (e && !e.used) {
      e.used = true;
      pts.push([e.x0, e.y0]);
      const next = (out.get(key(e.x1, e.y1)) || []).filter((n) => !n.used);
      if (next.length <= 1) { e = next[0]; continue; }
      // a pinch (two cells touching at a corner): turn left first, so diagonal cells stay one outline
      const left = next.find((n) => n.dx === e.dy && n.dy === -e.dx);
      e = left || next.find((n) => n.dx === e.dx && n.dy === e.dy) || next[0];
    }
    rings.push(dropCollinear(pts));
  }
  return rings.filter((r) => r.length >= 3);
}
function dropCollinear(pts) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) out.push(b);
  }
  return out;
}
/** Signed area (positive for a clockwise ring on screen: an outline). */
export function ringArea(r) {
  let s = 0;
  for (let i = 0; i < r.length; i++) { const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length]; s += x0 * y1 - x1 * y0; }
  return s / 2;
}
/** Rings filled even-odd at w x h (a cell is on when its center is inside). -> {w, h, v, cell}. */
export function fillRings(rings, w, h, cell = 1) {
  const v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5, xs = [];
    for (const r of rings) for (let i = 0; i < r.length; i++) {
      const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
      if ((ay <= yc) !== (by <= yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(w - 1, Math.floor(xs[k + 1] - 0.5)); x++) v[y * w + x] = 1 - v[y * w + x];
  }
  return { w, h, v, cell };
}
/** A ring resampled at about `step` px along its length (closed). */
export function resampleRing(r, step = 1) {
  const out = [];
  for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}
/**
 * A closed curve smoothed by a Gaussian of `radius` px along it (points about 1 px apart); keepArea: scaled about its centroid to
 * its own area again (a blur shrinks a convex outline); corners 0..1: how much of a sharp corner is kept (the original point mixed
 * back where the curve turns sharply over the radius).
 */
export function smoothRing(r, { radius = 2, keepArea = true, corners = 0 } = {}) {
  const p = resampleRing(r, 1), n = p.length;
  if (n < 4 || radius <= 0) return p;
  const s = Math.max(0.5, radius), R = Math.min(Math.floor(n / 2) - 1, Math.ceil(3 * s)), wts = [];
  let tw = 0;
  for (let k = -R; k <= R; k++) { const wk = Math.exp(-(k * k) / (2 * s * s)); wts.push(wk); tw += wk; }
  const q = p.map((_, i) => {
    let x = 0, y = 0;
    for (let k = -R; k <= R; k++) { const [px, py] = p[(i + k + n) % n], wk = wts[k + R]; x += px * wk; y += py * wk; }
    return [x / tw, y / tw];
  });
  if (corners > 0) {
    const span = Math.max(1, Math.round(s));
    for (let i = 0; i < n; i++) {
      const [ax, ay] = p[(i - span + n) % n], [bx, by] = p[i], [cx, cy] = p[(i + span) % n];
      const u = [ax - bx, ay - by], w2 = [cx - bx, cy - by], cos = (u[0] * w2[0] + u[1] * w2[1]) / (Math.hypot(...u) * Math.hypot(...w2) || 1);
      const sharp = Math.max(0, Math.min(1, cos + 1)), k = corners * sharp;   // straight 0, a right angle or sharper 1
      q[i] = [q[i][0] * (1 - k) + bx * k, q[i][1] * (1 - k) + by * k];
    }
  }
  if (keepArea) {
    const a0 = Math.abs(ringArea(p)), a1 = Math.abs(ringArea(q));
    if (a1 > 0) {
      let cx = 0, cy = 0;
      for (const [x, y] of q) { cx += x; cy += y; }
      cx /= n; cy /= n;
      const f = Math.sqrt(a0 / a1);
      return q.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]);
    }
  }
  return q;
}
/** Douglas-Peucker on a closed ring at `tol` px. */
export function simplifyRing(r, tol = 1) {
  if (r.length <= 4 || tol <= 0) return r;
  let k = 0, dm = -1;
  for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > dm) { dm = d; k = i; } }
  const a = rdp(r.slice(0, k + 1), tol), b = rdp([...r.slice(k), r[0]], tol);
  const out = [...a.slice(0, -1), ...b.slice(0, -1)];
  return out.length >= 3 ? out : r;
}
function rdp(pts, tol) {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
  let k = 0, dm = -1;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > dm) { dm = d; k = i; } }
  if (dm <= tol) return [pts[0], pts[pts.length - 1]];
  return [...rdp(pts.slice(0, k + 1), tol).slice(0, -1), ...rdp(pts.slice(k), tol)];
}
/** The convex hull of points (monotone chain), clockwise on screen. */
export function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

// paw-qnfx: the magnet you can see. The hover preview lights the edges the snap would take, the snap follows the stroke as it goes
// (each update re-solves only near the stroke head, the settled outline never moves, pen up keeps what was shown), and the default
// pull is visible on a clean edge within the brush's reach. Synthetic pictures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newMask, cloneMask, stroke, SOFT } from '../src/features/tracking/groups.js';
import { edgeMap, edgePreview, snapMask, snapSession, snapStep, snapParams, STRENGTH_DEFAULT } from '../src/features/tracking/snap.js';

const MW = 160, MH = 120;
const picture = (color, w = MW, h = MH) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = color(x + 0.5, y + 0.5), i = 4 * (y * w + x); data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; }
  return edgeMap({ w, h, data });
};
const RED = [200, 80, 70], BLUE = [60, 70, 200];
const disc = (cx, cy, r) => (x, y) => (Math.hypot(x - cx, y - cy) < r ? RED : BLUE);
const cov = (m, x, y) => { const fx = x - 0.5, fy = y - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, g = (X, Y) => m.a[Math.min(m.h - 1, Math.max(0, Y)) * m.w + Math.min(m.w - 1, Math.max(0, X))]; return (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v; };
const radius = (m, cx, cy, th) => { let r = 0; for (let t = 0; t < 70; t += 0.05) if (cov(m, cx + Math.cos(th) * t, cy + Math.sin(th) * t) >= 0.5) r = t; return r; };
const radii = (m, cx, cy) => Array.from({ length: 72 }, (_, k) => radius(m, cx, cy, (k / 72) * 2 * Math.PI));
const minMax = (rs) => `${Math.min(...rs).toFixed(2)}..${Math.max(...rs).toFixed(2)}`;
/** A rough blob: the brush (radius r) round a loop at about R - r (a slow wobble), and the middle filled. */
const roughBlob = (cx, cy, R, r, w = MW, h = MH) => {
  const before = newMask({ w, h }), m = cloneMask(before), pts = [];
  for (let k = 0; k <= 48; k++) { const th = (k / 48) * 2 * Math.PI, q = R - r + 0.8 * Math.sin(3 * th); pts.push([cx + q * Math.cos(th), cy + q * Math.sin(th)]); }
  for (let k = 1; k < pts.length; k++) stroke(m, pts[k - 1], pts[k], r);
  stroke(m, [cx, cy], [cx, cy], R - r + 1);
  return { before, m, pts };
};

test('hover preview: the lit edges inside the ring lie on the silhouette (within 1 px), nothing lit over flat color', () => {
  const R = 30, cx = 80, cy = 60, em = picture(disc(cx, cy, R)), edgeMin = snapParams(STRENGTH_DEFAULT).edgeMin;
  const on = edgePreview(em, cx + R, cy, 12, edgeMin);   // the ring over the disc's right edge
  assert.ok(on.length / 4 >= 15, `${on.length / 4} segments over a 24 px stretch of edge`);
  for (let k = 0; k < on.length; k += 2) {
    const d = Math.abs(Math.hypot(on[k] - cx, on[k + 1] - cy) - R);
    assert.ok(d <= 1, `segment end (${on[k].toFixed(1)}, ${on[k + 1].toFixed(1)}) is ${d.toFixed(2)} px off the silhouette`);
  }
  assert.equal(edgePreview(em, cx, cy, 12, edgeMin).length, 0, 'inside the disc: flat');
  assert.equal(edgePreview(em, 15, 15, 12, edgeMin).length, 0, 'outside it: flat');
  assert.equal(edgePreview(picture(disc(cx, cy, R)), cx + R, cy, 12, 1e4).length, 0, 'an edge under the threshold is not lit');
});

// ---- the live snap
const HEAD = (r, Z) => r * (1 + SOFT) + Z + 3 + 1;   // brush reach + zone + fade + 1 px: what one update may touch past the newest sample
test('live snap: each update leaves everything away from the stroke head exactly as it was; pen up keeps what was shown', () => {
  const edgeAt = (y) => 80 + Math.sin(y / 9), em = picture((x, y) => (x < edgeAt(y) ? RED : BLUE)), r = 6;
  const reach = snapParams(STRENGTH_DEFAULT).reachFrac * r, W = HEAD(r, reach + 3 + 2);
  const raw = newMask({ w: MW, h: MH }), st = snapSession(null, MW, MH), opts = { radius: r };
  const path = Array.from({ length: 40 }, (_, k) => [80 - 1.5 * r, 15 + 2.2 * k]);   // down the edge, the paint's edge half a radius short of it
  let prev = null;
  for (let k = 0; k < path.length; k++) {
    stroke(raw, path[Math.max(0, k - 1)], path[k], r);
    snapStep(st, raw, em, opts);
    if (prev) {
      const [hx, hy] = path[k], back = Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
      let moved = 0;
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (Math.hypot(x + 0.5 - hx, y + 0.5 - hy) > W + back && st.out[y * MW + x] !== prev[y * MW + x]) moved++;
      assert.equal(moved, 0, `update ${k}: ${moved} px changed farther than ${(W + back).toFixed(1)} px from the head`);
    }
    prev = st.out.slice();
  }
  const shown = st.out.slice(), up = snapStep(st, raw, em, opts);
  assert.deepEqual(Array.from(up.mask.a), Array.from(shown), 'pen up with nothing new: exactly what was shown');
  const whole = snapMask(raw, null, em, opts).mask.a, end = (a, y) => { let x = MW - 1; while (x > 0 && a[y * MW + x] < 0.5) x--; return x + 1 - 0.5 + (a[y * MW + x] - 0.5); };
  for (let y = 25; y < 95; y++) {   // and it took the edge along the whole stroke, as the one-shot snap does
    assert.ok(Math.abs(end(st.out, y) - edgeAt(y + 0.5)) <= 1.5, `row ${y}: the live outline ends at ${end(st.out, y).toFixed(2)}, the edge at ${edgeAt(y + 0.5).toFixed(2)}`);
    assert.ok(Math.abs(end(st.out, y) - end(whole, y)) <= 1, `row ${y}: live ${end(st.out, y).toFixed(2)}, one-shot ${end(whole, y).toFixed(2)}`);
  }
});

test('live snap with skipped updates: pen up solves the rest, the part settled before stays as the last update showed it', () => {
  const em = picture(disc(80, 60, 30)), r = 6, reach = snapParams(STRENGTH_DEFAULT).reachFrac * r, W = HEAD(r, reach + 3 + 2);
  const raw = newMask({ w: MW, h: MH }), st = snapSession(null, MW, MH), opts = { radius: r };
  const path = Array.from({ length: 36 }, (_, k) => { const th = (k / 36) * 1.6 * Math.PI; return [80 + 28 * Math.cos(th), 60 + 28 * Math.sin(th)]; });
  for (let k = 0; k < 28; k++) { stroke(raw, path[Math.max(0, k - 1)], path[k], r); snapStep(st, raw, em, opts); }
  const live = st.out.slice();
  for (let k = 28; k < path.length; k++) stroke(raw, path[k - 1], path[k], r);   // the last samples: their live updates were skipped
  snapStep(st, raw, em, opts);
  let off = 0;
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const near = path.slice(27).some(([px, py]) => Math.hypot(x + 0.5 - px, y + 0.5 - py) <= W + 2);
    if (!near && st.out[y * MW + x] !== live[y * MW + x]) off++;
  }
  assert.equal(off, 0, `${off} px of the settled outline moved at pen up`);
});

test('the one-shot snap (snapMask) is one update of a fresh session', () => {
  const em = picture(disc(80, 60, 20)), { before, m } = roughBlob(80, 60, 23, 6);
  const a = snapMask(m, before, em, { radius: 6 }).mask.a, st = snapSession(before, MW, MH);
  snapStep(st, m, em, { radius: 6 });
  assert.deepEqual(Array.from(a), Array.from(st.out));
});

// paw-opw0: the cost as work done (the window solved, the outline points solved), not wall time: the same on a busy CPU
test('per-update cost on a 1024-wide mask: a live update re-solves only the stroke head', () => {
  const W = 1024, H = 576, R = 160, cx = 512, cy = 288, r = 0.04 * H, em = picture(disc(cx, cy, R), W, H);
  const raw = newMask({ w: W, h: H }), st = snapSession(null, W, H), opts = { radius: r }, ups = [];
  const path = Array.from({ length: 60 }, (_, k) => { const th = (k / 60) * Math.PI; return [cx + (R - 0.3 * r) * Math.cos(th), cy + (R - 0.3 * r) * Math.sin(th)]; });
  for (let k = 0; k < path.length; k++) {
    stroke(raw, path[Math.max(0, k - 1)], path[k], r);
    ups.push(snapStep(st, raw, em, opts));
  }
  const px = (u) => u.box[2] * u.box[3], warm = ups.slice(5), med = (f) => warm.map(f).sort((a, b) => a - b)[warm.length >> 1], max = (f) => Math.max(...warm.map(f));
  const whole = snapMask(raw, null, em, opts);
  console.log(`# live update on 1024 x 576, brush ${r.toFixed(1)} px: median ${med(px)} px / ${med((u) => u.near)} outline points (max ${max(px)} / ${max((u) => u.near)}); the whole stroke at once ${px(whole)} px / ${whole.near} points`);
  assert.ok(med(px) < px(whole) / 3 && max(px) < px(whole) / 2, `a head update solves a ${med(px)} px window (at most ${max(px)}), the whole stroke ${px(whole)} px`);
  assert.ok(med((u) => u.near) < whole.near / 3, `a head update solves ${med((u) => u.near)} outline points, the whole stroke ${whole.near}`);
});

// ---- the defaults
test('default strength: a rough blob drawn half a radius outside a clean disc snaps onto its edge within 1.5 px', () => {
  const R = 20, r = 8, em = picture(disc(80, 60, R)), { before, m } = roughBlob(80, 60, R + 0.5 * r, r);
  const raw = radii(m, 80, 60);
  assert.ok(Math.min(...raw) >= R + 0.5 * r - 1.5, `painted ${minMax(raw)}`);
  const rs = radii(snapMask(m, before, em, { radius: r }).mask, 80, 60);
  assert.ok(Math.min(...rs) >= R - 1.5 && Math.max(...rs) <= R + 1.5, `snapped ${minMax(rs)} vs the disc's ${R}`);
});

test('default strength: drawn half a radius inside it, it grows onto the edge too', () => {
  const R = 20, r = 8, em = picture(disc(80, 60, R)), { before, m } = roughBlob(80, 60, R - 0.5 * r, r);
  const rs = radii(snapMask(m, before, em, { radius: r }).mask, 80, 60);
  assert.ok(Math.min(...rs) >= R - 1.5 && Math.max(...rs) <= R + 1.5, `snapped ${minMax(rs)} vs the disc's ${R}`);
});

test('strength 0 moves the outline by under 1 px', () => {
  const R = 20, r = 8, em = picture(disc(80, 60, R)), { before, m } = roughBlob(80, 60, R + 0.5 * r, r);
  const a = radii(m, 80, 60), b = radii(snapMask(m, before, em, { radius: r, strength: 0 }).mask, 80, 60);
  const d = Math.max(...a.map((v, k) => Math.abs(v - b[k])));
  assert.ok(d < 1, `moved up to ${d.toFixed(2)} px`);
});

test('the snap never enters a neighboring group, even with the edge inside it', () => {
  const R = 20, r = 8, em = picture(disc(80, 60, R)), { before, m } = roughBlob(80, 60, R - 0.5 * r, r), other = newMask({ w: MW, h: MH });
  for (let y = 0; y < MH; y++) for (let x = 97; x < MW; x++) other.a[y * MW + x] = 1;   // covers the disc's right edge (x 100)
  const out = snapMask(m, before, em, { radius: r, others: [other] }).mask;
  for (let i = 0; i < out.a.length; i++) if (other.a[i] >= 0.5) assert.ok(out.a[i] <= m.a[i] + 1e-6, `px ${i % MW}, ${(i / MW) | 0}`);
  assert.ok(radius(out, 80, 60, Math.PI) >= R - 1.5, 'and still snaps elsewhere');
});

test('default strength does not leap across a nearer soft edge to a farther strong one', () => {
  // red, a soft silhouette (a 4 px ramp to green, centered at 22), then a hard green / black edge (a background object) at 25.5
  const r = 10, GREEN = [60, 170, 80], DARK = [10, 10, 12], mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
  const em = picture((x, y) => { const d = Math.hypot(x - 80, y - 60); return d < 20 ? RED : d < 24 ? mix(RED, GREEN, (d - 20) / 4) : d < 25.5 ? GREEN : DARK; });
  const { before, m } = roughBlob(80, 60, 19, r);
  const rs = radii(snapMask(m, before, em, { radius: r }).mask, 80, 60);
  assert.ok(Math.min(...rs) >= 19.5 && Math.max(...rs) <= 23.5, `snapped ${minMax(rs)}: the soft edge's middle is at 22, the strong one at 25.5`);
});

test('a part against a known background color snaps to that boundary even where the gradient is too soft to count', () => {
  // red fading to gray over 10 px (r 20..30): no step strong enough for the default threshold; gray is a known background color
  const GRAY = [150, 120, 110], mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t), r = 8;
  const color = (x, y) => { const d = Math.hypot(x - 80, y - 60); return d < 20 ? RED : d < 30 ? mix(RED, GRAY, (d - 20) / 10) : GRAY; };
  const data = new Uint8ClampedArray(MW * MH * 4);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) data.set([...color(x + 0.5, y + 0.5), 255], 4 * (y * MW + x));
  const isBg = (R, G, B) => Math.hypot(R - GRAY[0], G - GRAY[1], B - GRAY[2]) < 25;   // within 25 of gray: from r of about 26.7
  const { before, m } = roughBlob(80, 60, 23, r), plain = edgeMap({ w: MW, h: MH, data }), known = edgeMap({ w: MW, h: MH, data }, null, isBg);
  const a = radii(m, 80, 60), p = radii(snapMask(m, before, plain, { radius: r }).mask, 80, 60), k = radii(snapMask(m, before, known, { radius: r }).mask, 80, 60);
  assert.ok(Math.max(...p.map((v, i) => Math.abs(v - a[i]))) < 1, `no background model: stays as painted (${minMax(p)} vs ${minMax(a)})`);
  assert.ok(Math.min(...k) >= 26.7 - 1.5 && Math.max(...k) <= 26.7 + 1.5, `known background: on its boundary at about 26.7 (${minMax(k)})`);
});

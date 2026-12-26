// The dither identity (src/ui/kit/dither-fx.js, paw-rcjp): one threshold rule, cells only flip, the reduced-motion frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { level, bayer, pairCells, splashCells, busyTreatment, ARC_BELOW, STILL_T, ditherRect, CELL } from '../src/ui/kit/dither-fx.js';

test('the rule: lit above T, dim within the band under it, off below; nothing in between', () => {
  assert.equal(level(0.5, 0.4), 2);
  assert.equal(level(0.4, 0.4), 0);
  assert.equal(level(0.3, 0.4, 0.16), 1);
  assert.equal(level(0.2, 0.4, 0.16), 0);
  // a fixed coverage against a moving threshold: every cell is only ever one of the three levels
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) for (let w = 0; w <= 1; w += 0.05) assert.ok([0, 1, 2].includes(level(0.45, 0.3 * w + 0.7 * bayer(i, j), 0.16)));
});

test('busy: one body split between A and B; mesh only thins B on the upper Bayer ranks; the size picks the treatment', () => {
  for (const t of [0, 2800, 7000]) {
    const h = pairCells(48, 1.5, t, 'hues'), m = pairCells(48, 1.5, t, 'mesh');
    assert.ok(h.cells.some((c) => c === 1) && h.cells.some((c) => c === 2));
    h.cells.forEach((c, q) => {
      assert.ok(c <= 2);
      if (c === 1) assert.equal(m.cells[q], 1);
      if (c === 2) assert.equal(m.cells[q], bayer(q % h.n, (q / h.n) | 0) >= 0.5 ? 0 : 2);
      if (c === 0) assert.equal(m.cells[q], 0);
    });
  }
  assert.equal(busyTreatment(20), 'hues');
  assert.equal(busyTreatment(48), 'mesh');
  assert.equal(ARC_BELOW, 20);   // under it Spinner keeps the plain arc
});

test('busy at 48 px: the body fills the box, its density edge reaches zero before the box edge', () => {
  let fill = 0, frames = 0;
  for (let t = 0; t < 10240; t += 320, frames++) {
    const { n, cells } = pairCells(48, 1, t, 'hues');
    let on = 0, inside = 0;
    cells.forEach((c, q) => {
      const r = Math.hypot((q % n) + 0.5 - n / 2, ((q / n) | 0) + 0.5 - n / 2) / (n / 2);
      if (r >= 0.92) assert.equal(c, 0);
      else { inside++; if (c) on++; }
    });
    fill += on / inside;
  }
  assert.ok(fill / frames > 0.35, `fill ${(fill / frames).toFixed(2)}`);
});

test('reduced motion: the busy frame and the splash threshold hold still whatever the time; motion flips cells', () => {
  assert.deepEqual(pairCells(20, 1, 0, 'hues', true).cells, pairCells(20, 1, 9000, 'hues', true).cells);
  assert.deepEqual(pairCells(20, 1, 0, 'hues', true).cells, pairCells(20, 1, STILL_T, 'hues').cells);
  assert.notDeepEqual(pairCells(48, 1, 0).cells, pairCells(48, 1, 2800).cells);
  const a = splashCells(640, 360, 1, 0, 0.6, 32, true).cells, b = splashCells(640, 360, 1, 4000, 0.6, 32, true).cells;
  assert.deepEqual(a, b);
  const m = splashCells(640, 360, 1, 4000, 0.6, 32).cells;
  assert.notDeepEqual(a, m);
  assert.ok(m.every((c) => c <= 8));
  // the load grows the field
  const lit = (p) => splashCells(640, 360, 1, 0, p, 32, true).cells.filter(Boolean).length;
  assert.ok(lit(0) < lit(0.5) && lit(0.5) < lit(1));
});

// ---- fills (paw-sefm1)
/** A 2D context that keeps the device pixels a fill covers (each at most once). */
function ctx(W, H, m = { a: 1, d: 1, e: 0, f: 0 }) {
  const px = new Uint8Array(W * H);
  return { px, canvas: { width: W, height: H }, getTransform: () => m, save() {}, restore() {}, setTransform() {}, beginPath() {}, fill() {},
    rect(x, y, w, h) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { assert.ok(i >= 0 && i < W && j >= 0 && j < H && !px[j * W + i], `${i},${j}`); px[j * W + i] = 1; } } };
}
const lit = (g) => g.px.reduce((a, b) => a + b, 0);
const atDpr = (dpr, f) => { globalThis.devicePixelRatio = dpr; try { f(); } finally { delete globalThis.devicePixelRatio; } };

test('a fill: the value is the share of cells lit, more only adds cells, 0 is empty and 1 solid', () => {
  let last = null;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    const g = ctx(32, 32);
    assert.equal(ditherRect(g, 0, 0, 32, 32, v, '#fff'), true);
    assert.equal(lit(g), v * 32 * 32);
    if (last) last.px.forEach((on, q) => { if (on) assert.ok(g.px[q]); });
    last = g;
  }
});

test('a fill lands on whole device pixels at 150 %, stays inside its rectangle, and neighbors share one grid', () => atDpr(1.5, () => {
  const m = { a: 1.5, d: 1.5, e: 0, f: 0 }, cd = Math.round(CELL * 1.5), whole = ctx(96, 24, m), two = ctx(96, 24, m);
  ditherRect(whole, 3, 2, 50, 10, 0.5, '#fff');
  ditherRect(two, 3, 2, 21, 10, 0.5, '#fff'); ditherRect(two, 24, 2, 29, 10, 0.5, '#fff');
  assert.deepEqual(two.px, whole.px);
  whole.px.forEach((on, q) => { const i = q % 96, j = (q / 96) | 0; if (on) assert.ok(i >= 5 && i < 80 && j >= 3 && j < 18); });
  for (let j = 3; j < 18; j++) for (let i = 6; i + cd <= 78; i += cd) assert.equal(whole.px[j * 96 + i], whole.px[j * 96 + i + cd - 1]);   // a cell is one color
}));

test('a fill with its own grid origin keeps its picture as it pans; a coverage function gets css px from the corner', () => {
  const a = ctx(64, 16), b = ctx(64, 16), cov = (x) => x / 40;
  ditherRect(a, 4, 0, 40, 16, cov, '#fff', 4, 0); ditherRect(b, 9, 0, 40, 16, cov, '#fff', 9, 0);
  for (let j = 0; j < 16; j++) for (let i = 0; i < 40; i++) assert.equal(a.px[j * 64 + 4 + i], b.px[j * 64 + 9 + i]);
});

test('Dither fills off: nothing is drawn and the caller is told, so it draws its flat fill', () => {
  globalThis.document = { documentElement: { dataset: { dither: 'off' } } };
  try { const g = ctx(16, 16); assert.equal(ditherRect(g, 0, 0, 16, 16, 1, '#fff'), false); assert.equal(lit(g), 0); }
  finally { delete globalThis.document; }
});

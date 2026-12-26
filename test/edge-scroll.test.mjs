// paw-cp8k: a drag held near / past a row's edge pans the view (lib/edge-scroll.js): the speed ramp and the clamp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edgeSpeed, edgePan, followDrag, EDGE_PX, EDGE_MAX_VIEWS } from '../src/lib/edge-scroll.js';

test('edgeSpeed: nothing in the middle, grows into the band, full speed one band past the edge', () => {
  const w = 1000, full = EDGE_MAX_VIEWS * w;
  assert.equal(edgeSpeed(500, w), 0);
  assert.equal(edgeSpeed(EDGE_PX, w), 0);
  assert.equal(edgeSpeed(w - EDGE_PX, w), 0);
  assert.ok(edgeSpeed(w - EDGE_PX + 1, w) > 0 && edgeSpeed(EDGE_PX - 1, w) < 0, 'the sign is the direction');
  assert.equal(edgeSpeed(w, w), full / 2, 'at the edge: half');
  assert.equal(edgeSpeed(0, w), -full / 2);
  assert.equal(edgeSpeed(w + EDGE_PX, w), full, 'one band past: full');
  assert.equal(edgeSpeed(w + 5000, w), full, 'capped');
  assert.equal(edgeSpeed(-5000, w), -full);
  assert.ok(edgeSpeed(w - 10, w) > edgeSpeed(w - 30, w), 'further in is faster');
  assert.equal(edgeSpeed(20, 100), edgeSpeed(20, 100, 25), 'a narrow row: a quarter each side');
  assert.equal(edgeSpeed(10, 0), 0);
  assert.equal(edgeSpeed(NaN, 1000), 0);
});

test('edgePan: screen px to ms, clamped to [0, dur], never pulled back, nothing when all is in view', () => {
  const v = { start: 8000, span: 10000 };
  assert.deepEqual(edgePan(v, 100, 1000, 60000), { start: 9000, span: 10000 });
  assert.deepEqual(edgePan(v, -100, 1000, 60000), { start: 7000, span: 10000 });
  assert.deepEqual(edgePan(v, -5000, 1000, 60000), { start: 0, span: 10000 }, 'down to 0, not negative');
  assert.deepEqual(edgePan(v, 50000, 1000, 60000), { start: 50000, span: 10000 }, 'up to dur - span');
  const at0 = { start: 0, span: 10000 };
  assert.equal(edgePan(at0, -10, 1000, 60000), at0, 'at 0: unchanged (the same object: the loop idles)');
  const past = { start: -2000, span: 10000 };
  assert.equal(edgePan(past, -10, 1000, 60000), past, 'already past 0 (a manual pan): not pushed further');
  assert.deepEqual(edgePan(past, 10, 1000, 60000), { start: -1900, span: 10000 }, 'but back toward the video it moves');
  const all = { start: 0, span: 60000 };
  assert.equal(edgePan(all, 100, 1000, 60000), all, 'the whole video in view: no scroll');
  assert.equal(edgePan(v, 0, 1000, 60000), v);
});

test('paw-g1zq: followDrag runs a mark\'s drag again at the pointer while the view pans, ends with the release, and puts the view back on a cancel', () => {
  const on = new Map(), keep = {};
  const put = (k, v) => { keep[k] = globalThis[k]; globalThis[k] = v; };
  put('addEventListener', (t, f) => { if (!on.has(t)) on.set(t, new Set()); on.get(t).add(f); });
  put('removeEventListener', (t, f) => { on.get(t)?.delete(f); });
  let frame = null, now = 0;
  put('requestAnimationFrame', (f) => { frame = f; return 1; });
  put('cancelAnimationFrame', () => { frame = null; });
  const fire = (type, x, id = 7) => { for (const f of [...(on.get(type) || [])]) f({ type, clientX: x, pointerId: id }); };
  const run = (n) => { for (let k = 0; k < n && frame; k++) { const f = frame; frame = null; f((now += 16)); } };
  try {
    for (const how of ['pointerup', 'pointercancel', 'Escape']) {   // Escape: the caller's stop(true) (ShaftStrip markCancel)
      const app = { view: { start: 10000, span: 10000 }, durationMs: 60000, setView(v) { this.view = v; } }, view0 = app.view;
      const el = { getBoundingClientRect: () => ({ left: 0, width: 1000 }) }, seen = [], ends = [];
      const stop = followDrag({ app, el, e: { clientX: 500, pointerId: 7 }, mv: (ev) => seen.push(app.view.start + (ev.clientX / 1000) * app.view.span), done: (ev) => ends.push(ev.type) });
      fire('pointermove', 900, 8);
      assert.equal(seen.length, 0, 'another pointer is not this drag');
      fire('pointermove', 999);
      const one = seen.at(-1);
      run(20);
      assert.ok(app.view.start > 10000 && seen.at(-1) > one + 500, 'the dragged time goes on while the pointer rests at the edge');
      if (how === 'Escape') { stop(true); fire('pointerup', 999); } else fire(how, 999);
      assert.deepEqual(ends, how === 'Escape' ? [] : [how]);
      const n = seen.length, v = app.view;
      run(5); fire('pointermove', 999);
      assert.equal(seen.length, n, 'over');
      assert.equal(app.view, how === 'pointerup' ? v : view0);
      assert.equal([...on.values()].reduce((a, q) => a + q.size, 0), 0, 'no listener left');
    }
  } finally { for (const [k, v] of Object.entries(keep)) globalThis[k] = v; }
});

// The Stroker mode's 3D view (paw-ttky, paw-rdyrm; src/features/machine/stroker3d.js, strokerdraw.js): the screen-space handles projected
// from the model (each drags along its own on-screen direction, from any camera angle), hit testing, the wedge that stays open toward
// the camera, the solved section placed for the picture (its drag shown larger, never into the rod), and gl3d's keepScene.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/features/machine/stroker3d.js';
import * as D from '../src/features/machine/strokerdraw.js';
import { viewOf } from '../src/features/machine/camera.js';
import { project, keepScene } from '../src/features/machine/gl3d.js';

const W = 800, H = 500, L = 140;
const cams = [V.strokerCam('side', L), V.strokerCam('quarter', L), V.strokerCam('top', L), { az: 230, el: -35, zoom: 1.6, pan: [10, 60, 5], shift: 0 }];
const model = { L, glansMm: 30, R: 19, rig: { downMm: 0, upMm: 125 }, outer: 40 };

test('stroker3d: a handle dragged along its projected direction moves its value by the same mm, at any angle', () => {
  for (const c of cams) {
    const v = viewOf(c, 900, W, H), hs = V.handles3d(model, v, W, H);
    assert.equal(hs.length, 6, `all six handles in front of the camera (az ${c.az})`);
    for (const h of hs) {
      // the screen point 7 mm further along the handle's own direction, in px, gives back 7 mm (to within the projection's
      // curvature over 7 mm)
      const dir = { tip: [0, 1, 0], glans: [0, -1, 0], pad: [0, -1, 0], down: [0, 1, 0], up: [0, 1, 0], girth: V.sideOf(v.up) }[h.key];
      const q = project(v.vp, h.at.map((x, i) => x + 7 * dir[i]), W, H);
      if (Math.hypot(h.a[0], h.a[1]) < 0.05) continue;   // edge-on (looking along it): no drag
      const mm = V.dragMm(h.a, q[0] - h.x, q[1] - h.y);
      assert.ok(Math.abs(mm - 7) < 0.5, `${h.key} at az ${c.az} el ${c.el}: ${mm.toFixed(2)} mm`);
    }
  }
  // edge-on: nothing
  assert.equal(V.dragMm([0.01, 0.01], 40, 40), 0);
});

test('stroker3d: the girth handle is on the side facing up the screen; the rail markers under the model; hit testing', () => {
  const v = viewOf(V.strokerCam('side', L), 900, W, H), hs = V.handles3d(model, v, W, H), by = Object.fromEntries(hs.map((h) => [h.key, h]));
  const axis = project(v.vp, [0, L * 0.42, 0], W, H);
  assert.ok(by.girth.y < axis[1] - 5, 'girth above the axis on screen');
  assert.ok(by.down.y > axis[1] + 20 && by.up.y > axis[1] + 20, 'markers below');
  assert.ok(by.up.x > by.down.x + 50, 'pos 100 further along the shaft than pos 0 (side view: base left)');
  assert.ok(by.tip.x > by.girth.x, 'the tip at the far end');
  assert.equal(V.hitHandle(hs, by.tip.x + 3, by.tip.y - 2)?.key, 'tip');
  assert.equal(V.hitHandle(hs, by.tip.x + 40, by.tip.y + 40), null);
  // past the hilt: the down marker lies before the body
  const past = V.handles3d({ ...model, rig: { downMm: -30, upMm: 60 } }, v, W, H).find((h) => h.key === 'down');
  assert.ok(past.x < project(v.vp, [0, 0, 0], W, H)[0], 'a marker past the hilt sits on the body side');
});

// paw-avu6: the Machine's and the Stroker's 3D scene: retried while the GPU comes up, rebuilt on a restored context
// without destroy() on the lost one (its loseContext() would lose the restored context again), torn down once
test('gl3d keepScene: retries a failing make, rebuilds on webglcontextrestored, gives up after the tries', async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f) => { for (let i = 0; i < 500 && !f(); i++) await wait(10); };   // (timers run late under load)
  const canvas = new EventTarget(), got = [];
  let fails = 2, made = 0, destroyed = 0;
  const make = () => { if (fails-- > 0) throw new Error('not yet'); made++; return { id: made, destroy: () => destroyed++ }; };
  const stop = keepScene(canvas, make, (s, e) => got.push(s ? s.id : 'gave up: ' + e.message), { waitMs: 5 });
  await until(() => got.length);
  assert.deepEqual(got, [1], 'two failures, then a scene');
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.deepEqual(got, [1, 2], 'a restored context: a new scene');
  assert.equal(destroyed, 0, 'the lost scene is not destroyed (no loseContext on the restored context)');
  stop();
  assert.equal(destroyed, 1, 'teardown destroys the live scene');
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(made, 2, 'no rebuild after teardown');
  const out = [];
  keepScene(new EventTarget(), () => { throw new Error('no WebGL'); }, (s, e) => out.push(s || e.message), { tries: 3, waitMs: 2 });
  await until(() => out.length);
  await wait(20);
  assert.deepEqual(out, ['no WebGL'], 'gives up once, after the tries');
});

test('stroker3d: upright, the axis runs up the screen: the girth handle and the rail go sideways, pos 100 above pos 0', () => {
  for (const k of ['front', 'quarter', 'side']) {
    const c = V.strokerCam(k, L, 'up'), v = V.orientView(viewOf(c, 900, W, H), 'up'), hs = V.handles3d(model, v, W, H), by = Object.fromEntries(hs.map((h) => [h.key, h]));
    const base = project(v.vp, [0, 0, 0], W, H), tip = project(v.vp, [0, L, 0], W, H);
    assert.ok(tip[1] < base[1] - 50, `${k}: the tip above the base on screen`);
    assert.ok(by.up.y < by.down.y - 30, `${k}: pos 100 (out) above pos 0 (deep)`);
    assert.ok(Math.abs(by.down.x - base[0]) > 25, `${k}: the rail beside the model`);
    const axisX = project(v.vp, [0, L * 0.42, 0], W, H)[0];
    assert.ok(Math.abs(by.girth.x - axisX) > 8, `${k}: the girth handle to the side`);
  }
  // fitting: the model fills the canvas in both orientations
  const pts = [[0, -100, 0], [0, 100, 0], [50, 0, 0], [-50, 0, 0]];
  for (const o of ['up', 'side']) { const d = V.fitView(V.strokerCam('quarter', L, o), pts, W, H, o); assert.ok(d > 100 && d < 3000, `${o}: ${d.toFixed(0)}`); }
});

test('stroker3d: the wedge is open toward the camera from any side; looking along the axis it stays where it was', () => {
  for (let az = 0; az < 360; az += 30) { const a = (az * Math.PI) / 180, a0 = V.cutAngle([300 * Math.cos(a), 80, 300 * Math.sin(a)]), into = ((a - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), kept = (250 * Math.PI) / 180; assert.ok(into > kept + 0.5 && into < 2 * Math.PI - 0.5, `eye at ${az}`); }
  assert.equal(V.cutAngle([3, 400, 1], 1.25), 1.25);
});

test('strokerdraw: the section goes where the drive is; the shown drag grows with the gain, in both directions, and never into the rod; hotter is redder', () => {
  const nc = 8, m = 4, rest = new Float32Array(nc * m * 2), X = new Float32Array(nc * m * 2), lean = (sg) => { for (let i = 0; i < nc; i++) for (let j = 0; j < m; j++) { const k = 2 * (i * m + j); rest[k] = 19 + 4 * j; rest[k + 1] = i * 5; X[k] = rest[k]; X[k + 1] = rest[k + 1] + sg * (3 - j); } return { X, rest, nc, m }; };
  const slope = (P) => P[2 * (4 * m) + 1] - P[2 * (4 * m + 3) + 1];
  for (const sg of [1, -1]) { const s = lean(sg), a = D.placeSection(s, 40), b = D.placeSection(s, 40, { gain: 2, rOf: () => 19 }); assert.equal(a[2 * 4 * m + 1], 40 + 20 + 3 * sg); assert.ok(slope(b) * sg > 1.8 * slope(a) * sg && slope(a) * sg > 0); for (let k = 0; k < b.length; k += 2) assert.ok(b[k] >= 19); }
  let prev = 2; for (const p of [0, 1, 4, 10, 20, 40]) { const c = D.pressColor(D.TINTS.clear, [1, 0.6, 0.2], p); assert.ok(c[2] <= prev); prev = c[2]; }
  assert.deepEqual(D.pressColor(D.TINTS.clear, [1, 0.6, 0.2], 0), [...D.TINTS.clear]);
});

// The shaft as a rigid object over a scene and the owner's corrections (src/lib/shaft-fix.js). Synthetic geometry only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { steadyGeom, fixAt, fixGeom, relAt, swayAt } from '../src/lib/shaft-fix.js';
import { deriveClean } from '../src/lib/rederive.js';

const N = 60, T = Array.from({ length: N }, (_, i) => i * 33);
// a vertical toy (axis -90 deg) whose visible stub shrinks toward full depth; the per-frame width breathes, the angle is noisy
function geom({ noise = 0 } = {}) {
  const L = Float64Array.from(T, (_, i) => 0.3 * (0.5 + 0.5 * Math.cos(i / 4)) + 0.01);
  return { t: T, bx: new Float64Array(N).fill(0.5), by: new Float64Array(N).fill(0.8), L,
    ang: Float64Array.from(T, (_, i) => -Math.PI / 2 + (i % 7 === 3 ? 0.6 : 0) + noise * Math.sin(i * 1.7)),
    w: Float64Array.from(T, (_, i) => 0.05 * (1 + 0.3 * Math.sin(i * 2.3))), src: new Uint8Array(N).fill(2), sc: new Float64Array(N).fill(1) };
}

test('one width for the scene: the breathing per-frame width becomes its median, scaled only by the anchor', () => {
  const S = steadyGeom(geom());
  assert.ok(Math.max(...S.w) - Math.min(...S.w) < 1e-12, 'constant without an anchor');
  const rel = Float64Array.from(T, (_, i) => (i < 30 ? 1 : 1.5)), Z = steadyGeom(geom(), { rel, size: 0.1 });
  assert.ok(Math.abs(Z.w[40] / Z.w[10] - 1.5) < 1e-9, 'a zoom scales it with the balls');
});

test('the axis: outliers dropped, short stubs hold the last good direction', () => {
  const S = steadyGeom(geom({ noise: 0.02 }));
  for (let i = 0; i < N; i++) assert.ok(Math.abs(S.ang[i] + Math.PI / 2) < 0.05, `frame ${i}: ${S.ang[i]}`);
});

test('corrections: one key holds for the whole shot, several interpolate; absolute axis wins over the offset; lengths in anchor units', () => {
  assert.deepEqual(fixAt([{ t: 500, w: 0.04 }], 0), { w: 0.04 });
  const f = fixAt([{ t: 0, L: 0.3, da: 0 }, { t: 1000, L: 0.5, da: 0.2 }], 500);
  assert.ok(Math.abs(f.L - 0.4) < 1e-12 && Math.abs(f.da - 0.1) < 1e-12);
  const rel = Float64Array.from(T, (_, i) => (i < 30 ? 1 : 2)), G = steadyGeom(geom(), { rel, size: 0.1 });
  const F = fixGeom(G, [{ t: 0, a: -1.4, da: 0.3, bx: 0.01, w: 0.06, L: 0.4 }]);
  assert.ok(F.ang.every((a) => Math.abs(a + 1.4) < 1e-12), 'the snapped axis, absolute');
  assert.ok(Math.abs(F.Lfull[10] - 0.4) < 1e-12 && Math.abs(F.Lfull[40] - 0.8) < 1e-12, 'the full length follows the zoom');
  assert.ok(Math.abs(F.bx[40] - (0.5 + 0.02)) < 1e-12 && Math.abs(F.w[40] - 0.12) < 1e-12);
  assert.equal(relAt(F, 40 * 33), 2);
  assert.equal(fixGeom(G, []), G);
});

test('the corrections survive the derive record (deriveClean); bad fields are dropped', () => {
  const d = deriveClean({ shaft: { fix: [{ t: 99.6, a: -1.5708, L: 0.33, w: -1 }, { t: 'x', L: 1 }] } });
  assert.deepEqual(d.shaft.fix, [{ t: 100, a: -1.5708, L: 0.33 }]);
});

test('sway: the receiver off the axis in shaft widths, + on the axis\' left normal', () => {
  const pts = (dx) => [[0.5 + dx, 0.5, 1, 0, 0, 7], [0.5 + dx, 0.52, 1, 0, 0, 7], [0.49 + dx, 0.51, 1, 0, 0, 7], [0.51 + dx, 0.51, 1, 0, 0, 7]];
  const run = (dx) => ({ scenes: [{ start_ms: 0, end_ms: 99, groups: { sem_c1_anus: { id: 7 }, sem_c2_penis: { id: 1 } } }], frames: { t: [0], ov: [{ pts: pts(dx) }] } });
  const g = { base: [0.5, 0.8], u: [0, -1], w: 0.05 };
  assert.ok(Math.abs(swayAt(run(0), 0, 'c2_penis', g, 0, 1).v) < 1e-9);
  const r = swayAt(run(0.05), 0, 'c2_penis', g, 0, 1);
  assert.ok(Math.abs(r.v - 1) < 1e-9 && r.conf > 0, `${r.v}`);   // the toy points up: n = [1, 0], picture right
  assert.equal(swayAt(run(0), 0, 'c1_penis', g, 0, 1), null, 'its own parts never count');
});

test('sway stored as channels: over the scene against the corrected axis, 0.5 on the axis, in the run\'s channel shape', async () => {
  const { swayChannels, SWAY_RANGE } = await import('../src/lib/shaft-fix.js');
  const n = 30, t = Array.from({ length: n }, (_, i) => i * 33), off = (i) => 0.05 * Math.sin(i / 3);
  const run = { scenes: [{ start_ms: 0, end_ms: 2000, groups: { sem_c1_anus: { id: 7 } } }],
    frames: { t, ov: t.map((_, i) => ({ pts: [[0.5 + off(i), 0.5, 1, 0, 0, 7], [0.5 + off(i), 0.52, 1, 0, 0, 7], [0.49 + off(i), 0.51, 1, 0, 0, 7], [0.51 + off(i), 0.51, 1, 0, 0, 7]] })) } };
  const G = { t, bx: new Float64Array(n).fill(0.5), by: new Float64Array(n).fill(0.8), ang: new Float64Array(n).fill(-Math.PI / 2), w: new Float64Array(n).fill(0.05) };
  const ch = swayChannels(run, 'c2_penis', () => G, 1), v = ch.sem_c2_penis_sway, c = ch.sem_c2_penis_sway_conf;
  assert.ok(v && c && v.t.length === n && Array.isArray(Array.from(v.v)));
  for (let i = 0; i < n; i++) assert.ok(Math.abs(v.v[i] - (0.5 + (off(i) / 0.05) / (2 * SWAY_RANGE))) < 1e-6, `frame ${i}`);
  assert.deepEqual(swayChannels(run, 'c1_penis', () => G, 1), {}, 'no partner group: nothing');
});

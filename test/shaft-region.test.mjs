// paw-ktat: the shaft gauge stays on the penis. The owner's handjob shot: the penis painted as two groups (the tip above the hand, the
// base below it), the balls right under it, and a hand fix (derive.shaft.fix) the shot kept from an earlier run (a half turn and a
// quarter frame down) drew the gauge over the thigh with its scale off the bottom of the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shaftOverlay, REGION } from '../src/lib/shaft.js';
import { channelOf } from '../src/lib/runs.js';
import { carryScale, previewGeom, posOnScale } from '../src/features/tracking/shaft-overlay.js';

const A = 16 / 9, N = 60, T = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / 30));
const X = 0.55, TIP = 0.40, BASE = 0.65, BALLS = 0.72, W = 0.03;
const ch = (f) => channelOf(T.map((t) => [t, f(t)]));
/** The run: penis groups 1 (tip piece, y 0.40..0.52) and 3 (base piece, 0.58..0.65), balls 2; the sidecar's stored base at the TIP. */
function makeRun() {
  const pts = T.map(() => {
    const out = [], add = (x, y, id) => out.push([x, y, 1, -1, 0, id]);
    for (let y = TIP; y <= 0.52 + 1e-9; y += 0.02) for (const dx of [-0.008, 0.008]) add(X + dx, +y.toFixed(3), 1);
    for (let y = 0.58; y <= BASE + 1e-9; y += 0.0175) for (const dx of [-0.008, 0.008]) add(X + dx, +y.toFixed(3), 3);
    for (const dx of [-0.02, 0, 0.02]) add(X + dx, BALLS, 2);
    return out;
  });
  const P = 'sem_c2_penis_';
  return { id: 'run12', range: { start: 0, end: 2000 }, flips: [],
    channels: { [P + 'len']: ch(() => 0.5), [P + 'in']: ch(() => 0.5), [P + 'in_conf']: ch(() => 0.99), [P + 'w']: ch(() => W),
      [P + 'bx']: ch(() => X), [P + 'by']: ch(() => TIP), [P + 'ex']: ch(() => X), [P + 'ey']: ch(() => 0.52) },
    scenes: [{ start_ms: 0, end_ms: 2000, sign: -1, groups: { sem_c2_penis: { id: 1 }, sem_c2_penis2: { id: 3 }, sem_c2_balls: { id: 2 }, sem_c1_hand_l: { id: 4 } },
      shaft: { c2_penis: { source: 'sam', from: 'mask', full: 'relative', l_full_w: 8 } } }],
    frames: { t: T, v: T.map(() => 0), ov: pts.map((p) => ({ pts: p })) } };
}
const STALE = { fix: [{ t: 0, da: 3.08, bx: -0.083, by: 0.259, L: 0.153 }] };   // the shape of the owner's inherited fix

for (const [what, calib] of [['a stale hand fix (a half turn, a quarter frame down)', STALE], ['the stored base at the tip, no fix', null]]) {
  test(`the gauge on the penis region with ${what}: base at the balls end, inside the region, its length the region's`, () => {
    const run = makeRun(), ext = BASE - TIP, m = REGION.MARGIN * ext + W / 2;
    for (const t of [100, 900, 1700]) {
      const sh = shaftOverlay(run, t, calib, { aspect: A });
      assert.ok(sh, 'drawn');
      const L = sh.region ? sh.region.L : Math.hypot((sh.entry[0] - sh.base[0]) * A, sh.entry[1] - sh.base[1]);
      const tip = [sh.base[0] + (L * sh.u[0]) / A, sh.base[1] + L * sh.u[1]];
      assert.ok(Math.abs(sh.base[1] - BASE) < 0.02 && Math.abs(sh.base[0] - X) < 0.02, `base ${sh.base.map((v) => v.toFixed(3))}: the end by the balls`);
      for (const p of [sh.base, sh.entry, tip]) assert.ok(p[0] >= X - 0.008 - m / A && p[0] <= X + 0.008 + m / A && p[1] >= TIP - m && p[1] <= BASE + m, `${p.map((v) => v.toFixed(3))} inside the region + margin`);
      assert.ok(Math.abs(L - ext) < 0.15 * ext, `length ${L.toFixed(3)} ~ the region's ${ext.toFixed(3)}`);
    }
  });
}

test('a gauge already on the penis with its base at the balls is left as drawn', () => {
  const run = makeRun();   // one penis group over both pieces, the stored base at the balls end
  for (const f of run.frames.ov) for (const q of f.pts) if (q[5] === 3) q[5] = 1;
  delete run.scenes[0].groups.sem_c2_penis2;
  for (const [k, v] of Object.entries({ by: BASE, ey: TIP + 0.05 })) run.channels[`sem_c2_penis_${k}`] = ch(() => v);
  const sh = shaftOverlay(run, 900, null, { aspect: A });
  assert.equal(sh.region, undefined);
  assert.ok(Math.abs(sh.base[1] - BASE) < 0.02);
});

test('the entry past the last tracked points is left as measured: points die as they go in, the shaft is not cut back to them', () => {
  const run = makeRun();   // the base piece alone still has its points; SAM sees the shaft to y 0.44
  for (const f of run.frames.ov) f.pts = f.pts.filter((q) => q[5] !== 1);
  delete run.scenes[0].groups.sem_c2_penis; run.scenes[0].groups.sem_c2_penis = { id: 3 }; delete run.scenes[0].groups.sem_c2_penis2;
  for (const [k, v] of Object.entries({ by: BASE, ey: 0.44 })) run.channels[`sem_c2_penis_${k}`] = ch(() => v);
  const sh = shaftOverlay(run, 900, null, { aspect: A });
  assert.equal(sh.region, undefined, sh.region?.why);
  assert.ok(Math.abs(sh.entry[1] - 0.44) < 0.02, `entry ${sh.entry[1].toFixed(3)}`);
});

test('a gauge moved onto the penis takes its scale with it: the label reads the same depth as before the move, never 100 at every depth', () => {
  const run = makeRun(), sh = shaftOverlay(run, 900, null, { aspect: A });
  assert.ok(sh.region, 'moved');
  const B = sh.region.base, u = sh.region.u, L = 0.3, at = (d) => [B[0] + (d * u[0]) / A, B[1] + d * u[1]], vis = Math.hypot((sh.entry[0] - sh.base[0]) * A, sh.entry[1] - sh.base[1]);
  const scale = carryScale(sh.region, sh, { D: at(0), O: at(L) }, A), g = previewGeom(sh, L, scale, A);
  assert.ok(Math.abs(posOnScale(g, g.entry, A) - (100 * vis) / L) < 1, `reads ${posOnScale(g, g.entry, A).toFixed(1)}, measured ${((100 * vis) / L).toFixed(1)}`);
});

test('the penis painted but hidden: a short dropout takes the nearest frame that shows it, a long one draws no gauge', () => {
  const run = makeRun(), hide = (a, b) => { for (let i = a; i < b; i++) for (const q of run.frames.ov[i].pts) if (q[5] !== 2) q[2] = 0; };
  hide(5, 50);   // 167..1633 ms: frame 27 (900 ms) has no frame showing the penis within GEO.HOLD_MS
  hide(53, 55);  // 1767..1800 ms: two frames
  assert.equal(shaftOverlay(run, 900, STALE, { aspect: A }), null, 'no gauge rather than one placed blind');
  const sh = shaftOverlay(run, T[54], STALE, { aspect: A });
  assert.ok(sh && Math.abs(sh.base[1] - BASE) < 0.02, 'a short dropout: the region of the frame next to it');
});

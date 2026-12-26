// paw-5jdn: the video gauge (lib/shaft.js shaftOverlay) reads the reading the shot's band, diamond and Shaft source use
// (lib/shaft-source.js shaftScene's choice), not SAM's whatever it says. The synthetic shot of shaft-geom.test.mjs: an oblique
// shaft thrusting into a fixed entry (1 s strokes); its points go hidden as they go in, SAM's stored length is `sam(t)`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shaftOverlay, railContext, railAt, railPos } from '../src/lib/shaft.js';
import { shaftScene } from '../src/lib/shaft-source.js';
import { gaugeText } from '../src/features/tracking/shaft-overlay.js';
import { channelOf } from '../src/lib/runs.js';

const A = 16 / 9, N = 120, T = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / 30));
const ANG = (-40 * Math.PI) / 180, U = [Math.cos(ANG), Math.sin(ANG)], NRM = [-U[1], U[0]], LF = 0.3, W = 0.06, E = [0.62 * A, 0.38];
const vis = (t) => 0.6 + 0.3 * Math.cos((2 * Math.PI * t) / 1000);
const baseSq = (t) => [E[0] - vis(t) * LF * U[0], E[1] - vis(t) * LF * U[1]];
const ch = (f) => channelOf(T.map((t, i) => { const v = f(t, i); return [t, v === v && v != null ? v : null]; }));
/** sam(t, i): the visible share SAM stored; members: do the frames carry the penis points? */
function makeRun(sam, { members = true } = {}) {
  const pts = T.map((t) => {
    const b = baseSq(t), out = [], add = (p, v, id) => out.push([+(p[0] / A).toFixed(4), +p[1].toFixed(4), v ? 1 : 0, -1, 0, id]);
    for (const f of [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95]) for (const a of [-0.3, 0.3]) add([b[0] + f * LF * U[0] + a * W * NRM[0], b[1] + f * LF * U[1] + a * W * NRM[1]], f < vis(t), 1);
    for (const d of [-0.01, 0.01]) add([b[0] - 0.02 * U[0] + d, b[1] - 0.02 * U[1]], true, 2);
    return out;
  });
  const P = 'sem_c2_penis_', ent = (t, i) => { const b = baseSq(t), L = sam(t, i) * LF; return [(b[0] + L * U[0]) / A, b[1] + L * U[1]]; };
  return { id: 'run1', range: { start: 0, end: 4000 }, flips: [],
    channels: { [P + 'len']: ch(sam), [P + 'in']: ch((t, i) => 1 - sam(t, i)), [P + 'in_conf']: ch(() => 0.99), [P + 'knot']: ch(() => NaN), [P + 'w']: ch(() => W),
      [P + 'bx']: ch((t) => baseSq(t)[0] / A), [P + 'by']: ch((t) => baseSq(t)[1]), [P + 'ex']: ch((t, i) => ent(t, i)[0]), [P + 'ey']: ch((t, i) => ent(t, i)[1]) },
    scenes: [{ start_ms: 0, end_ms: 4000, sign: 1, groups: { sem_c2_penis: { id: 1 }, sem_c2_sheath: { id: 2 } }, shaft: { c2_penis: { source: 'sam', full: 'seen', l_full_w: 5, members: 20 } } }],
    ...(members ? { frames: { t: T, v: T.map(() => 0), ov: pts.map((p) => ({ pts: p })) } } : {}) };
}
const flat = (t, i) => 0.7 + (0.05 * i) / N;   // SAM sure of itself (in_conf 0.99) on a length that does not follow the strokes

test('paw-5jdn: SAM confident but flat, the points follow the strokes: the gauge reads the points, as the diamond does', () => {
  const run = makeRun(flat), s = shaftScene(run, 0, { aspect: A });
  assert.equal(s.reading, 'points', 'the band and the Shaft source read the points here');
  const ctx = railContext(run, 0, null, { aspect: A, reading: 'points' }), got = [];
  for (const i of [5, 15, 30, 45, 52, 75, 100]) {
    const o = shaftOverlay(run, T[i], null, { aspect: A }), want = 1 - railPos(railAt(ctx, T[i], A), A) / 100;
    assert.equal(o.reading, 'points');
    assert.ok(Math.abs(o.in - want) < 1e-9, `frame ${i}: the gauge ${o.in.toFixed(3)} vs the diamond ${want.toFixed(3)}`);
    assert.equal(o.state, 'seen');
    got.push(o.in);
  }
  assert.ok(Math.max(...got) - Math.min(...got) > 0.5, `the gauge moves with the strokes (${got.map((x) => x.toFixed(2))})`);
  assert.match(gaugeText(shaftOverlay(run, T[15], null, { aspect: A })), /^tracked \d+$/);
});

test('paw-5jdn: SAM follows the strokes and there are no points: the gauge reads SAM as before', () => {
  const run = makeRun((t) => vis(t), { members: false }), o = shaftOverlay(run, T[15], null, { aspect: A });
  assert.equal(o.reading, 'sam');
  assert.equal(o.state, 'seen');
  assert.ok(Math.abs(o.in - (1 - (vis(T[15]) - 0.3) / 0.6)) < 0.02, `in ${o.in}`);
});

test('paw-5jdn: no reading follows the strokes: the gauge is unsure, as the diamond is, however sure SAM says it is', () => {
  const o = shaftOverlay(makeRun(flat, { members: false }), T[15], null, { aspect: A });
  assert.equal(o.reading, null);
  assert.equal(o.state, 'low');
  assert.match(gaugeText(o), / · unsure$/);
});

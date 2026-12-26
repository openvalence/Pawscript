// paw-8sy52: an X-ray shot (shotView 'internal') shows the part of the shaft INSIDE. The owner: "xray shaft tracking is broken,
// visible = inside". The app sends the X-ray shots with Track (`xray` spans); the sidecar reads that scene's mask as the inside part
// and writes it as every other shot's (len = the share outside, the geometry the shaft seen from outside, record xray); the gauge
// draws the mask as the part inside, the ghost the part outside, never a ghost past the mask. Synthetic runs only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackRequest } from '../src/lib/protocol.js';
import { insertedAt, shaftOverlay, shaftDepth, WHY, WHY_TEXT } from '../src/lib/shaft.js';
import { drawShaft, shaftShape } from '../src/features/tracking/shaft-overlay.js';
import { channelOf } from '../src/lib/runs.js';

const A = 16 / 9, FPS = 30, N = 360, FULL = 0.3;   // 12 s; the full length (frame heights)
const T = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / FPS));
const depth = (ms) => 0.5 * (1 - Math.cos((2 * Math.PI * ms) / 1000));   // truth: the share inside (all out .. hilted: the scale is its own)
const pairs = (f) => T.map((t) => [t, f(t)]);

/** A run as the sidecar writes an X-ray scene (xray) or, the control, the same depth on a plain shot: the entry where the shaft
 *  goes into the body (x 0.5) either way, the base the part outside back along it. */
function run(xray) {
  const ch = {
    sem_c1_penis_in: channelOf(pairs(depth)), sem_c1_penis_in_conf: channelOf(pairs(() => 0.95)), sem_c1_penis_len: channelOf(pairs((t) => 1 - depth(t))),
    sem_c1_penis_bx: channelOf(pairs((t) => 0.5 - ((1 - depth(t)) * FULL) / A)), sem_c1_penis_by: channelOf(pairs(() => 0.5)),
    sem_c1_penis_ex: channelOf(pairs(() => 0.5)), sem_c1_penis_ey: channelOf(pairs(() => 0.5)), sem_c1_penis_w: channelOf(pairs(() => 0.04)),
    sem_c1_penis_why: channelOf(pairs(() => WHY.SEEN)),
  };
  return { id: xray ? 'xr' : 'plain', channels: ch, range: { start: 0, end: 12000 },
    scenes: [{ start_ms: 0, end_ms: 12000, sign: 1, shaft: { c1_penis: { source: 'sam', from: 'mask', full: 'relative', conf_share: 1, ...(xray ? { xray: true } : {}) } } }] };
}

test('Track sends the X-ray shots as `xray` spans; none: no field', () => {
  const base = { video: 'v.mp4', tracker: 'sam2_mask', start_ms: 0, end_ms: 9000, roi: null, params: {} };
  assert.deepEqual(trackRequest({ ...base, xray: [[1000, 4000]] }).xray, [[1000, 4000]]);
  assert.ok(!('xray' in trackRequest({ ...base, xray: [] })) && !('xray' in trackRequest(base)));
});

test('an X-ray scene reads the depth the sidecar wrote (inside = the visible part), and says so on the gauge; a plain one is unchanged', () => {
  for (const xr of [true, false]) {
    const r = run(xr), d = shaftDepth(r, 0, T);
    for (const t of [T[0], T[8], T[15], T[52]]) {
      assert.ok(Math.abs(insertedAt(r, t).in - depth(t)) < 0.02, `${xr} in at ${t}: ${insertedAt(r, t).in} vs ${depth(t)}`);
      assert.ok(Math.abs(d.depth[T.indexOf(t)] - (1 - depth(t))) < 0.02);
    }
    const o = shaftOverlay(r, 500, null, { aspect: A });
    assert.equal(!!o.xray, xr);
    assert.ok(Math.abs(o.entry[0] - 0.5) < 0.01 && o.entry[1] === 0.5, 'the entry: where it goes into the body');
  }
  assert.match(WHY_TEXT[WHY.OUT], /all the way out/);
});

// a canvas stub that keeps each stroked path's points and its dash
function stub() {
  const paths = [];
  let pts = [];
  const ctx = {
    globalAlpha: 1, strokeStyle: '', fillStyle: '', lineWidth: 1, font: '', textBaseline: '', lineCap: '', lineJoin: '', _dash: '',
    save() {}, restore() {}, beginPath() { pts = []; }, moveTo(x, y) { pts.push([x, y]); }, lineTo(x, y) { pts.push([x, y]); }, arc() {}, closePath() {}, fill() {}, clip() {},
    fillRect() {}, strokeRect() {}, fillText() {}, ellipse() {}, setLineDash(d) { this._dash = d.join(','); }, measureText: (s) => ({ width: 6 * s.length }),
    stroke() { paths.push({ dash: this._dash, pts: pts.slice() }); },
  };
  return { ctx, paths };
}

test('the gauge in X-ray: the mask (entry .. tip) is the solid part, the ghost is the part outside (base .. entry), nothing past the tip', () => {
  const E = { map: (x, y) => [x * 1280, y * 720], w: 1280, h: 720 };
  const s = { name: 'c1_penis', base: [0.5 - (0.6 * FULL) / A, 0.5], entry: [0.5, 0.5], u: [1, 0], w: 0.04, in: 0.4, conf: 0.9, knot: null, state: 'seen' };
  for (const xray of [true, false]) {
    const { ctx, paths } = stub(), o = { color: 'c', ink: 'i', back: 'b', aspect: A, full: FULL };
    drawShaft(ctx, E, { ...s, ...(xray ? { xray } : {}) }, o);
    const S = shaftShape(E, s, o), along = (p) => (p[0] - S.B[0]) * S.u[0] + (p[1] - S.B[1]) * S.u[1];
    const outline = (dash) => paths.filter((p) => p.dash === dash && p.pts.length > 6).flatMap((p) => p.pts.map(along));
    const ghost = outline('5,4'), solid = outline('');
    assert.ok(ghost.length && solid.length, `${xray}: both parts drawn`);
    const [g0, g1] = [Math.min(...ghost), Math.max(...ghost)], [s0, s1] = [Math.min(...solid), Math.max(...solid)];
    if (xray) assert.ok(g1 <= S.dIn + 1 && s0 >= S.dIn - 1 && s1 <= S.L + 1, `X-ray: ghost ${g0}..${g1}, solid ${s0}..${s1}, entry ${S.dIn}, tip ${S.L}`);
    else assert.ok(g0 >= S.dIn - 1 && s1 <= S.dIn + 1, `plain: ghost ${g0}..${g1}, solid ${s0}..${s1}`);
    const { ctx: c2, paths: p2 } = stub();
    drawShaft(c2, E, { ...s, ...(xray ? { xray } : {}) }, { ...o, inMask: true });   // the mask on show: it is the solid part
    assert.ok(!p2.some((p) => p.dash === '' && p.pts.length > 6), `${xray}: with the mask on show its outline is not drawn`);
  }
});

test('the X-ray shots Track sends: his X-ray, Describe\'s unless he turned it off, per shot in range', async () => {
  const { xraySpans } = await import('../src/features/timeline/read.js');
  const { normShots, setShotTag } = await import('../src/features/timeline/shotlist.js');
  const seen = { describe: { summary: { acts: [], positions: [], views: ['x-ray_view'] }, tags: [] } };
  let shots = normShots([{ start_ms: 0, end_ms: 3000 }, { start_ms: 3000, end_ms: 6000, ...seen }, { start_ms: 6000, end_ms: 9000, ...seen }, { start_ms: 9000, end_ms: 12000 }]);
  shots = setShotTag(setShotTag(shots, 0, 'internal', true), 2, 'internal', false);   // his X-ray on shot 1; Describe's off on shot 3
  const TL = { shots, marks: [], detail: { spans: [] }, signal: { spans: [] }, fx: [], dur: 12000 };
  assert.deepEqual(xraySpans(TL, 0, 12000), [[0, 3000], [3000, 6000]]);
  assert.deepEqual(xraySpans(TL, 4000, 12000), [[3000, 6000]]);
  assert.deepEqual(xraySpans(TL, 6000, 12000), []);
});

// Tracking activity on the video (features/tracking/activity.js, ActivityOverlay.svelte, paw-pktnm): when it draws, its timing,
// the Bayer threshold, and what each tracker's data draws (paw-fhxci: nothing moves on its own).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { A, activeJob, strength, fading, dot, maskFill, fieldCells, pinNames, samNames, keepFields, liveData, ditherCells, drawActivity } from '../src/features/tracking/activity.js';
import { SCHEMA } from '../src/app/settings.svelte.js';
import { level, bayer } from '../src/ui/kit/dither-fx.js';

const tr = (busy, extra = {}) => ({ busy, taskJob: true, path: 'v.mp4', ...extra });

test('draws only for a Track (or the group re-find) with a task, on the video on show, with the setting on', () => {
  assert.equal(activeJob(true, tr('track'), 'v.mp4'), true);
  assert.equal(activeJob(true, tr('groups'), 'v.mp4'), true);
  assert.equal(activeJob(false, tr('track'), 'v.mp4'), false, 'setting off');
  assert.equal(activeJob(true, tr(''), 'v.mp4'), false, 'no job');
  assert.equal(activeJob(true, tr('describe'), 'v.mp4'), false, 'not a tracker job');
  assert.equal(activeJob(true, tr('track', { taskJob: false }), 'v.mp4'), false, 'a background job (no status-bar task)');
  assert.equal(activeJob(true, tr('track'), 'other.mp4'), false, 'another video');
  assert.equal(activeJob(true, tr('track'), null), false);
  assert.equal(SCHEMA['tracking.activity'].default, true);
});

test('strength: 0 before any job, fades in over FADE_IN, out over FADE_OUT; reduced motion: no fades', () => {
  assert.equal(strength(1000, false, 0, null), 0);
  assert.equal(strength(1000, true, 1000, null), 0);
  assert.equal(strength(1000 + A.FADE_IN / 2, true, 1000, null), 0.5);
  assert.equal(strength(5000, true, 1000, null), 1);
  assert.equal(strength(5000, false, 1000, 5000), 1);
  assert.ok(Math.abs(strength(5000 + A.FADE_OUT / 2, false, 1000, 5000) - 0.5) < 1e-9);
  assert.equal(strength(5000 + A.FADE_OUT, false, 1000, 5000), 0);
  assert.equal(strength(9999, false, 1000, null), 0, 'ended with no end time: nothing');
  // a job stopped while it was still fading in dissolves from where it was
  assert.ok(Math.abs(strength(1100, false, 1000, 1100) - 0.5) < 1e-9);
  assert.equal(strength(1001, true, 1000, null, true), 1);
  assert.equal(strength(5001, false, 1000, 5000, true), 0);
  // the frame clock runs only while it fades
  assert.equal(fading(1100, true, 1000, null), true);
  assert.equal(fading(1000 + A.FADE_IN, true, 1000, null), false, 'faded in: data repaints it, no clock');
  assert.equal(fading(5100, false, 1000, 5000), true);
  assert.equal(fading(5000 + A.FADE_OUT, false, 1000, 5000), false);
  assert.equal(fading(1100, true, 1000, null, true), false, 'reduced motion: no fades');
});

test('the threshold: every cell lit, dim or off, keeps its color; more coverage lights more cells; k = 0 lights none', () => {
  const n = 8, cov = (a) => { const d = new Uint8ClampedArray(4 * n * n); for (let q = 0; q < n * n; q++) d.set([10, 20, 30, a], 4 * q); return d; };
  const lit = (d) => { let c = 0; for (let q = 0; q < n * n; q++) c += d[4 * q + 3] === A.LIT; return c; };
  for (const a of [0, 40, 128, 230, 255]) {
    const d = ditherCells(cov(a), n, n);
    for (let q = 0; q < n * n; q++) {
      assert.ok([0, A.DIM_A, A.LIT].includes(d[4 * q + 3]));
      assert.deepEqual([...d.slice(4 * q, 4 * q + 3)], [10, 20, 30]);
    }
  }
  assert.equal(lit(ditherCells(cov(0), n, n)), 0);
  assert.ok(lit(ditherCells(cov(60), n, n)) < lit(ditherCells(cov(200), n, n)));
  assert.equal(lit(ditherCells(cov(255), n, n, 0)), 0);
  assert.equal(lit(ditherCells(cov(255), n, n)), n * n, 'full coverage is solid');
  // the kit's rule on the kit's Bayer grid, nothing else: the same coverage, the same cells
  assert.equal(ditherCells(cov(128), n, n)[4 * 9 + 3], level(128 / 255, bayer(1, 1), A.DIM) === 2 ? A.LIT : level(128 / 255, bayer(1, 1), A.DIM) ? A.DIM_A : 0);
  assert.deepEqual(ditherCells(cov(128), n, n), ditherCells(cov(128), n, n));
});

const sq = (x, y, r = 0.05) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];

test('points: dense where seen, a sparse ring where occluded (never hidden), bigger the faster, colored by pinned / motion group, a trail of where it was', () => {
  assert.ok(dot(0).a > dot(0, false).a && dot(0, false).hollow && !dot(0).hollow, 'occluded: sparse and hollow');
  assert.ok(dot(A.FAST).r > dot(A.FAST / 2).r && dot(A.FAST / 2).r > dot(0).r);
  assert.equal(dot(10 * A.FAST).r, A.DOT_FAST);
  const pts = (x) => [[x, 0.5, 1, 1], [0.2, 0.2, 0, 2], [0.3, 0.3, 1], [x, 0.7, 1, 1, 0, 4]];
  const live = { groups: [{ name: 'c1_penis', poly: sq(0.5, 0.7), t_ms: 0 }], frames: { t: [0, 40, 80, 120], ov: [{ pts: pts(0.5) }, { pts: pts(0.5) }, { pts: pts(0.52) }, { pts: pts(0.6) }] } };
  const D = liveData(live, 120, 40, { aspect: 1 });
  assert.equal(D.points.length, 4, 'the occluded point is drawn');
  assert.equal(D.points[0].ink, 'var(--series-sky)', 'motion group 1');
  assert.ok(D.points[1].hollow && D.points[1].a === A.HIDDEN);
  assert.ok(D.points[0].r > D.points[2].r, 'the moving point is bigger than the still one');
  assert.deepEqual(D.points[2], { x: 0.3, y: 0.3, ink: 'var(--tx-hi)', ...dot(0), trail: [[0.3, 0.3], [0.3, 0.3], [0.3, 0.3]] });
  assert.deepEqual(D.points[0].trail, [[0.52, 0.5], [0.5, 0.5], [0.5, 0.5]], 'the frames before, newest first');
  assert.notEqual(D.points[3].ink, D.points[0].ink, 'a pinned point takes its group\'s color');
  assert.deepEqual(pinNames([{ name: 'c1_penis' }, { name: 'balls' }, { name: 'body', pinned: false }, { name: 'c2_hand_l' }]).slice(0, 5), ['penis', 'balls', 'hips', 'c1_penis', 'c2_hand_l']);
  assert.deepEqual(liveData(live, 120, 40, { still: true }).points[0].trail, [], 'reduced motion: no trails');
  // a jump (re-seed) is no motion and ends the trail
  const jump = { frames: { t: [0, 40, 80], ov: [{ pts: [[0.1, 0.5, 1]] }, { pts: [[0.1, 0.5, 1]] }, { pts: [[0.9, 0.5, 1]] }] } };
  const J = liveData(jump, 80).points[0];
  assert.equal(J.r, dot(0).r); assert.deepEqual(J.trail, []);
});

test('SAM masks: filled as dense as SAM is sure, named by their object, the rim only when no score came', () => {
  assert.ok(maskFill(0.95) > maskFill(0.4) && maskFill(0.4) > 0);
  assert.equal(maskFill(undefined), 0);
  const groups = [{ name: 'c1_penis', poly: sq(0.5, 0.5), t_ms: 0 }, { name: 'off', pinned: false, poly: sq(0.1, 0.1), t_ms: 0 }, { name: 'c2_anus', poly: sq(0.5, 0.8), t_ms: 0 }];
  assert.deepEqual(samNames(groups), ['c1_penis', 'c2_anus']);
  const live = { groups, frames: { t: [0], ov: [{ masks: [sq(0.5, 0.5), sq(0.5, 0.8), sq(0.52, 0.5, 0.01)], mask_of: [0, 1, 0], conf: [0.98, 0.3] }] } };
  const M = liveData(live, 0).masks;
  assert.deepEqual(M.map((m) => m.a), [maskFill(0.98), maskFill(0.3), maskFill(0.98)]);
  assert.equal(M[0].ink, M[2].ink); assert.notEqual(M[0].ink, M[1].ink);
  assert.equal(liveData({ frames: { t: [0], ov: [{ masks: [sq(0.5, 0.5)] }] } }, 0).masks[0].a, 0, 'an older sidecar: the rim');
});

test('the flow field: a cell as dense as its motion is fast, colored by its direction along the axis (else down / up), from the newest frame that has one', () => {
  const fm = 1000 / 30, full = Math.round(A.FAST * fm);   // thousandths of a frame height per frame at FAST
  const f = { w: 3, h: 1, v: [0, 0, 0, full, 0, -full / 2] };
  const C = fieldCells(f, fm);
  assert.equal(C.V[0], 0, 'still: off');
  const mid = (A.FAST / 2 - A.FLOW_MIN) / (A.FAST - A.FLOW_MIN);
  assert.ok(Math.abs(C.V[1] - 1) < 0.05 && Math.abs(C.V[2] - mid) < 0.05);
  assert.equal(fieldCells({ w: 1, h: 1, v: [0, Math.floor(A.FLOW_MIN * fm)] }, fm).V[0], 0, 'flow noise on a still picture: off');
  assert.deepEqual([C.dir[1], C.dir[2]], [1, -1], 'down / up');
  // an axis pointing up (out at the bottom, in at the top): moving up is toward in
  assert.deepEqual([...fieldCells(f, fm, { x0: 0.5, y0: 0.9, x1: 0.5, y1: 0.1 }).dir].slice(1), [-1, 1]);
  assert.equal(fieldCells({ w: 2, h: 2, v: [1, 2] }, fm), null, 'a malformed grid draws nothing');
  const fr = { t: [0, 33, 67, 100], ov: [{ field: f }, {}, {}, {}] };
  assert.deepEqual(liveData({ frames: fr }, 100, fm).field.V, C.V, 'the field of up to FIELD_BACK frames back');
  assert.equal(liveData({ frames: { t: [0, 33, 67, 100, 133], ov: [{ field: f }, {}, {}, {}, {}] } }, 133, fm).field, null);
  // only the newest keep theirs; the job's end drops them all
  const q = [], ovs = Array.from({ length: 5 }, () => ({ field: f }));
  keepFields(q, ovs.map((overlay) => ({ overlay })), 3);
  assert.deepEqual(ovs.map((o) => !!o.field), [false, false, true, true, true]);
  keepFields(q, [], 0);
  assert.ok(ovs.every((o) => !o.field));
});

test('before any frame: the seed groups it was sent, over their own seed frame only, else its box, else nothing', () => {
  const groups = [{ name: 'c1_penis', poly: sq(0.5, 0.5), t_ms: 1000 }, { name: 'c2_anus', poly: sq(0.5, 0.8), t_ms: 1000 }, { name: 'c1_penis', poly: sq(0.3, 0.5), t_ms: 9000 }];
  const D = liveData({ frames: { t: [], ov: [] }, roi: { kind: 'box', x: 0, y: 0, w: 1, h: 1 }, groups }, 1000);
  assert.equal(D.seeds.length, 2); assert.equal(D.box, null, 'the whole frame says nothing');
  assert.equal(liveData({ frames: { t: [], ov: [] }, groups }, 9000).seeds[0].poly, groups[2].poly);
  // the owner: "the frames shown are completely different": a painting is never drawn over another frame than its own
  assert.deepEqual(liveData({ frames: { t: [], ov: [] }, groups }, 2000).seeds, []);
  const box = { kind: 'box', x: 0.2, y: 0.2, w: 0.3, h: 0.3 };
  assert.equal(liveData({ frames: { t: [], ov: [] }, roi: box }, 0).box, box);
  assert.equal(liveData({ frames: { t: [], ov: [] }, roi: { ...box, t_ms: 1000 } }, 2000).box, null, 'nor a box');
  // frames landed: no seeds
  assert.deepEqual(liveData({ frames: { t: [0], ov: [{}] }, groups }, 0).seeds, []);
  const so = sq(0.5, 0.5);
  // what its progress events showed while a pass works (its rows come at the end): on its frame, however far the pass is by now
  const seen = { t: [1000, 1066, 1133], ov: [{ outline: so }, { outline: sq(0.6, 0.5) }, { outline: sq(0.7, 0.5) }] };
  assert.equal(liveData({ frames: { t: [], ov: [] }, seen }, 1000).outline, so, 'the picture is two events behind the pass: still its own outline');
  assert.equal(liveData({ frames: { t: [], ov: [] }, seen }, 1300).outline, null, 'another frame: no outline');
  assert.equal(liveData({ frames: { t: [], ov: [] }, seen: { t: [1000], ov: [{ pts: [[0.5, 0.5, 1]] }] } }, 1000).points.length, 1, 'a points pass: its points');
  assert.deepEqual(liveData(null, 0), { points: [], masks: [], field: null, outline: null, seeds: [], box: null });
});

// a 2d context that records what is drawn (getImageData hands back the coverage as an all-clear grid)
function recorder() {
  const ops = [], img = { data: null };
  const g = new Proxy({}, {
    get: (_, k) => (k === 'getImageData' ? (x, y, w, h) => ((img.data = new Uint8ClampedArray(4 * w * h)), { data: img.data }) : (...a) => { ops.push([k, ...a.map((v) => (v && typeof v === 'object' ? 'obj' : v))]); }),
    set: (_, k, v) => { ops.push(['=' + String(k), v]); return true; },
  });
  return { ops, canvas: { width: 0, height: 0, getContext: () => g } };
}
const env = (timeMs = 120) => ({ w: 320, h: 180, dpr: 1, vw: 1920, vh: 1080, timeMs, map: (x, y) => [x * 320, y * 180] });

test('drawActivity: the same data draws the same cells whenever it is drawn (nothing decorative moves), and draws again only when its data or the frame on show changes', () => {
  const live = { groups: [], frames: { t: [0, 40, 80, 120], ov: [0, 1, 2, 3].map((f) => ({ pts: [[0.4 + 0.02 * f, 0.5, 1, 1], [0.6, 0.5, 0, 2]], masks: [sq(0.5, 0.5)], conf: [0.8], field: { w: 2, h: 1, v: [0, 10, 0, -5] } })) } };
  const S = { live, progress: { done: 4, total: 10 }, frac: 0.4, tick: 3, axis: null, fm: 40 };
  const a = recorder(), b = recorder();
  drawActivity(a.canvas.getContext(), env(), S, { k: 1, canvas: a.canvas, memo: {} });
  drawActivity(b.canvas.getContext(), env(), { ...S }, { k: 1, canvas: b.canvas, memo: {} });
  assert.ok(a.ops.length > 20);
  assert.deepEqual(a.ops, b.ops, 'two draws, two memos, different moments: the very same calls');
  const memo = {}, c = recorder();
  drawActivity(c.canvas.getContext(), env(), S, { k: 1, canvas: c.canvas, memo });
  const n = c.ops.length;
  drawActivity(c.canvas.getContext(), env(), { ...S }, { k: 1, canvas: c.canvas, memo });
  assert.ok(c.ops.length - n < 10 && c.ops.slice(n).some((o) => o[0] === 'drawImage') && !c.ops.slice(n).some((o) => o[0] === 'getImageData' || o[0] === 'arc'), 'nothing changed: the cells are reused');
  drawActivity(c.canvas.getContext(), env(80), S, { k: 1, canvas: c.canvas, memo });
  assert.ok(c.ops.slice(n).some((o) => o[0] === 'arc'), 'another frame on show: drawn again');
  // no data at all: only the progress track (two rects' worth of path), no points, masks or field
  const e = recorder();
  drawActivity(e.canvas.getContext(), env(), { live: { frames: { t: [], ov: [] } }, progress: {}, frac: 0, tick: 0, fm: 40 }, { k: 1, canvas: e.canvas, memo: {} });
  assert.equal(e.ops.filter((o) => o[0] === 'arc' || o[0] === 'stroke').length, 0);
  assert.equal(e.ops.filter((o) => o[0] === 'fill').length, 1, 'the progress track alone');
});

test('drawActivity at strength 0 touches no canvas; the layer sits under the run overlay and runs no clock when idle', () => {
  const trap = new Proxy({}, { get: () => { throw new Error('drawn'); } });
  assert.equal(drawActivity(trap, { w: 100, h: 100, dpr: 1 }, {}, { k: 0, canvas: trap }), false);
  const svelte = readFileSync(new URL('../src/features/tracking/ActivityOverlay.svelte', import.meta.url), 'utf8');
  assert.match(svelte, /order: 15/);
  assert.match(readFileSync(new URL('../src/features/tracking/TrackingOverlay.svelte', import.meta.url), 'utf8'), /id: 'tracking\.runs', order: 20/);
  assert.doesNotMatch(svelte, /requestAnimationFrame/, 'only the kit frame clock, kicked while it fades');
  assert.match(svelte, /fading\(/);
  const src = readFileSync(new URL('../src/features/tracking/activity.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /fbm|PULSE|EDGE|WAVE/, 'no decorative motion');
});

test('live: the frame the picture shows, never the newest over another frame', () => {
  const sq = (x) => [[x, 0.4], [x + 0.1, 0.4], [x + 0.1, 0.5]];
  const live = { frames: { t: [0, 33, 67, 1000], ov: [{ masks: [sq(0.1)] }, { masks: [sq(0.2)] }, { masks: [sq(0.3)] }, { masks: [sq(0.9)] }] } };
  assert.equal(liveData(live, 33).masks[0].poly, live.frames.ov[1].masks[0], 'the frame at the playhead');
  assert.deepEqual(liveData(live, 500).masks, [], 'no frame near the picture: none drawn (not the newest)');
  assert.deepEqual(liveData(live, 200).masks, [], 'four frames past the last one it has (the video plays ahead): none, not the last one held');
});

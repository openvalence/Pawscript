// paw-4507m: a shot that starts with a hold or a slow move (a Tie, a camera move or a turntable that starts at the cut) plays it from
// the cut: the join at the cut never drops its start, and the end of the hold is a point.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strokes, STROKES } from '../src/lib/strokes.js';
import { stitchPoints } from '../src/lib/runs-channel.js';
import { posAt } from '../src/lib/core/script.js';

const T = Array.from({ length: 300 }, (_, i) => i * 33), stroke = (x) => 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / 700);
const line = (r) => (x) => posAt(r.points.map((p) => ({ at: p.at, pos: p.pos })), x);

test('a hold at the start of a piece, then a move: its end is a point, as a hold at the end has its start', () => {
  const v = T.map((x) => (x < 1000 ? 1 : x < 2500 ? 1 - (x - 1000) / 1500 : stroke(x - 2500)));   // out for 1 s, in over 1.5 s, strokes
  for (const shape of ['hold', 'render']) {
    const at = line(strokes(T, v, { ...STROKES, shape }));
    assert.ok(at(100) > 95 && at(900) > 90, `${shape}: held out for the first second (${at(100)}, ${at(900)})`);
    assert.ok(Math.abs(at(1750) - 50) < 10 && at(2500) < 5, `${shape}: then in (${at(1750)}, ${at(2500)})`);
  }
  // no hold: nothing is added
  const plain = T.map((x) => stroke(x + 200));
  assert.equal(strokes(T, plain, {}).points.filter((p) => p.at < 300 && p.why === 'turn').length, 1);
});

const run = (cut) => ({ scenes: [{ start_ms: 0, end_ms: cut }, { start_ms: cut, end_ms: 9900 }], channels: { a: { t: Float64Array.from(T), v: new Float32Array(300) } } });
const stitched = (pts, cut, onCut = [[false, true], [true, false]]) => { const r = stitchPoints({ at: Float64Array.from(pts, (p) => p[0]), pos: Float64Array.from(pts, (p) => p[1]) }, { ...run(cut), onCut }).points; return Array.from(r.at, (x, i) => ({ at: x, pos: r.pos[i] })); };
const L = [[1000, 0], [1350, 100], [1700, 0], [2050, 100], [2400, 0], [2750, 100], [2967, 3]], R = [[6300, 90], [6650, 0], [7000, 90], [7350, 0]];

test('the start of a hold or a slow move right after a cut stays: the script goes there in a half-stroke, not past it', () => {
  // held out from the cut to 4 s, in by 5.5 s
  const s = stitched([...L, [3000, 100], [4000, 100], [5500, 0], [5900, 0], ...R], 3000);
  assert.ok(posAt(s, 3200) > 95, `out soon after the cut: ${posAt(s, 3200)}`);
  assert.equal(posAt(s, 4000), 100);
  assert.equal(posAt(s, 2967), 3, 'the shot before ends as it did');
  // a slow move from half way: it starts where the shot shows it, though it is no turn
  const h = stitched([...L, [3000, 60], [5500, 0], [5900, 0], ...R], 3000);
  assert.ok(Math.abs(posAt(h, 3300) - 53) < 5, `half way after the cut: ${posAt(h, 3300)}`);
  // and before a cut: a slow move that the cut ends part-way
  const e = stitched([[1000, 0], [1350, 100], [1700, 0], [2050, 100], [2400, 0], [2750, 100], [5000, 60], [5033, 0], [5400, 90], [5750, 0], [6100, 90], [6450, 0]], 5033);
  assert.ok(Math.abs(posAt(e, 4900) - 62) < 3, `on its way at the cut: ${posAt(e, 4900)}`);
});

// paw-3odou, the owner: "no slow ramp, because that's not accurate motion"
test('a shot that opens held plays the hold with no mark over it, and the move keeps its depth under the speed cap', () => {
  const v = T.map((x) => (x < 1500 ? 0.2 : x < 1800 ? 0.2 + (0.7 * (x - 1500)) / 300 : 0.45 + 0.45 * Math.cos((2 * Math.PI * (x - 1800)) / 700)));
  const p = strokes(T, v, { ...STROKES }).points, at = line({ points: p });
  assert.ok(Math.abs(at(1300) - at(100)) < 3, `still: ${at(100)} -> ${at(1300)}`);
  assert.ok(at(1850) > 85, `then the whole move: ${at(1850)}`);
  // the same move in 120 ms, faster than the cap (the strokes after it fit under it)
  const q = T.map((x) => (x < 1500 ? 0.2 : x < 1620 ? 0.2 + (0.7 * (x - 1500)) / 120 : 0.45 + 0.45 * Math.cos((2 * Math.PI * (x - 1620)) / 900)));
  const capped = strokes(T, q, { ...STROKES, maxSpeed: 300 }).points;
  assert.ok(!capped.slice(0, 5).some((x) => x.why === 'clamped') && line({ points: capped })(1650) > 85, `a cap takes time out of the hold, never depth off the move: ${JSON.stringify(capped.slice(0, 5))}`);
  // at a cut, with no range over it: the join keeps the start of the hold
  const s = stitched([...L, [3000, 22], [4500, 23], [4800, 90], [5150, 0], [5500, 90], [5850, 0], [6200, 90]], 3000, undefined);
  assert.ok(Math.abs(posAt(s, 3400) - 22) < 3 && Math.abs(posAt(s, 4400) - 23) < 3, `held after the cut: ${posAt(s, 3400)}, ${posAt(s, 4400)}`);
});

test('strokes on both sides of a cut join as before', () => {
  for (const on of [undefined, null]) {
    const s = stitched([...L, [3000, 100], [3350, 0], [3700, 90], [4050, 0], [4400, 90]], 3000, on);
    assert.deepEqual(s.filter((p) => p.at > 2700 && p.at < 3800), [{ at: 2750, pos: 100 }, { at: 3350, pos: 0 }, { at: 3700, pos: 90 }]);
  }
});

// the whole way, in the real store: a tracked Tie from the cut on
test('a Tie tracked from the cut on: held out from the cut, then in, in the points that play', async () => {
  const { fileURLToPath } = await import('node:url'), { createServer } = await import('vite'), { track, howRun } = await import('./how-synth.mjs');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const [M, TR, RN] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/lib/runs.js'].map((p) => server.ssrLoadModule(p)));
    const tr0 = track(Array.from({ length: 22 }, () => ({ kind: 'sine', T: 700 }))), CH = Object.fromEntries(Object.entries(howRun(tr0, { seed: 2 }).channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
    const CUT = 8000, END = Math.round(tr0.t[tr0.N - 1]) + 1, media = { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: END, fps: 30, width: 1920, height: 1080 };
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), media, shots: [{ start_ms: 0, end_ms: CUT }, { start_ms: CUT, end_ms: END }], axes: { stroke: [] }, activeAxis: 'stroke', marks: [], loops: [], ghosts: [],
      fx: [{ id: 'k', kind: 'knotting', t0: CUT, t1: CUT + 3000, params: { mode: 'single', popAt: 0.5 }, src: { run: 'run5', ch: 'sem_c2_penis_in' } }] }, keys: false });
    app.toast = () => {};
    const tr = TR.trackingFor(app);
    tr.openVideo(media.path);
    const mk = (n, id, [start, end], channels, samples) => RN.makeRun({ n, tracker: { id, name: id }, params: {}, range: { start, end }, roi: null, frames: null, runs: [], result: { samples, points: [{ at: start + 100, pos: 0 }, { at: end - 100, pos: 100 }], channels, notes: [],
      scenes: start ? [{ start_ms: start, end_ms: end, sign: 1 }] : [{ start_ms: 0, end_ms: CUT, sign: 1 }, { start_ms: CUT, end_ms: end, sign: 1 }] } });
    const IN = Array.from({ length: 91 }, (_, i) => [CUT + i * 33, Math.min(1, Math.max(0, (i * 33 - 1000) / 1500))]);
    const shot = mk(4, 'tapnext_points', [0, END], CH, CH.who_pair_proj), sam = { ...mk(5, 'sam2_mask', [CUT, CUT + 3000], { sem_c2_penis_in: IN, sem_c2_penis_in_conf: IN.map(([t]) => [t, 0.95]) }, IN), mod: 'k' };
    tr.runs = [shot, sam]; app.doc.ghosts = [tr.ghostOf(shot), tr.ghostOf(sam)];
    for (const i of [0, 1]) { tr.linkScene(i, shot.id, 'fused'); tr.setSmart(i, true); }
    tr.flipPreview = []; tr.dropPreviews();
    const s = app.doc.ghosts.find((g) => g.id === shot.id).script, at = (t) => posAt(s, t);
    assert.ok(at(CUT + 250) > 90 && at(CUT + 900) > 85, `held out: ${at(CUT + 250)}, ${at(CUT + 900)}`);
    assert.ok(Math.abs(at(CUT + 1750) - 50) < 12 && at(CUT + 2600) < 5, `then in: ${at(CUT + 1750)}, ${at(CUT + 2600)}`);
  } finally { await server.close(); }
});

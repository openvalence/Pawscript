// paw-7v261: the "?" on a shot the Flow run may have upside down (features/tracking/way-doubt.js): which shots wear it, and what takes it off.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { doubtsOf, WAY_TIP } from '../src/features/tracking/way-doubt.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const SC = [0, 8000, 16000, 24000].map((a, k) => ({ start_ms: a, end_ms: a + 8000, ...(k === 1 ? { upside_down: 0.7 } : k === 3 ? { upside_down: 0.62 } : {}) }));
const run = (o = {}) => ({ id: 'run1', scenes: SC, flips: [], range: { start: 0, end: 32000 }, ...o });
const at = (r, spans = [{ kind: 'run', id: 'run1', t0: 0, t1: 32000 }], stretches = [], shots = []) => doubtsOf(spans, () => r, () => stretches, shots).map((q) => [q.scene, q.t0, q.t1]);

test('the doubtful shots of the run that plays, and only where it plays', () => {
  assert.deepEqual(at(run()), [[1, 8000, 16000], [3, 24000, 32000]]);
  assert.deepEqual(at(run(), [{ kind: 'run', id: 'run1', t0: 0, t1: 12000 }]), [[1, 8000, 12000]], 'another run plays the rest');
  assert.deepEqual(at(run(), [{ kind: 'baked', t0: 0, t1: 32000 }]), []);
  assert.deepEqual(at(run(), [{ kind: 'run', id: 'run1', t0: 0, t1: 8600 }]), [], 'too short a piece to judge');
  assert.deepEqual(at(run({ scenes: SC.map(({ upside_down: _, ...s }) => s) })), [], 'an older run says nothing');   // eslint-disable-line no-unused-vars
  assert.deepEqual(doubtsOf(null, () => null, () => []), []);
});

test('his word takes it off: F, F twice, a flipped stretch, an anchor', () => {
  assert.deepEqual(at(run({ flips: [1], dirs: [1] })), [[3, 24000, 32000]]);
  assert.deepEqual(at(run({ dirs: [3] })), [[1, 8000, 16000]]);
  assert.deepEqual(at(run(), undefined, [[9000, 11000]]), [[3, 24000, 32000]]);
  assert.deepEqual(at(run(), undefined, [], [{ start_ms: 24000, end_ms: 32000, anchors: [{ ms: 25000, pos: 0 }] }]), [[1, 8000, 16000]]);
});

test('its tip fits', () => assert.ok(WAY_TIP.length <= 60));

let server, M, T, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  C = await server.ssrLoadModule('/src/features/tracking/commands.js');
});
after(() => server?.close());

function open() {
  const shots = SC.map(({ start_ms, end_ms }) => ({ start_ms, end_ms })), notes = [];
  const media = { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: 32000, fps: 30, isVfr: false, width: 640, height: 360 };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [], shots, media }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  app.toast = () => {};
  app.usage = { note: (k, d) => notes.push([k, d]) };
  tr.openVideo(media.path);
  tr.trackers = [{ id: 'flow_field', name: 'Flow field', roi: 'none', params: [] }];
  tr.trackerId = 'flow_field';
  let up = 1;      // a second pass reads every shot the other way up
  tr.job = async (label) => {
    if (label !== 'track') return { canceled: true };
    const ts = Array.from({ length: 320 }, (_, k) => k * 100), pos = (t) => (Math.round(t / 400) % 2 === (up > 0 ? 0 : 1) ? 10 : 90);
    const points = Array.from({ length: 80 }, (_, k) => ({ at: k * 400, pos: pos(k * 400) }));
    return { result: { samples: ts.map((t) => [t, pos(t) / 100]), points, scenes: SC.map((s) => ({ ...s, sign: 1 })), channels: {}, notes: [], events: [], confidence: [] } };
  };
  return { app, tr, notes, again: () => { up = -up; return tr.flowPass(); } };
}
const asks = (tr) => tr.wayDoubts.map((q) => q.scene);

test('store: Checked and F each take one off, in one undo step, and the log says what the chance was', async () => {
  const { app, tr, notes } = open();
  await tr.flowPass();
  assert.deepEqual(asks(tr), [1, 3]);
  assert.deepEqual(tr.hatchItems(20000), [], 'nothing on a shot it is sure of');
  const [flip, ok] = tr.hatchItems(10000), n = app._history.entries.length, was = JSON.stringify(tr.run(tr.wayDoubts[0].run).points);
  assert.deepEqual([flip.label, ok.label], ['Flip this shot', 'Checked: the right way up']);
  ok.run();
  assert.deepEqual(asks(tr), [3]);
  assert.equal(app._history.entries.length, n + 1);
  assert.equal(JSON.stringify(tr.runs[0].points), was, 'Checked moves no point');
  tr.hatchItems(26000)[0].run();
  assert.deepEqual(asks(tr), []);
  assert.deepEqual(tr.runs[0].flips, [3]);
  assert.deepEqual(notes.filter(([k]) => /wayChecked|:flip$/.test(k)).map(([k, d]) => [k, d.scene, d.chance ?? d.doubt]), [['tracking:wayChecked', 1, 0.7], ['tracking:flip', 3, 0.62]]);
  app.undo(); app.undo(); tr.syncShelf();
  assert.deepEqual(asks(tr), [1, 3], 'undo: both are back');
  app.redo(); tr.syncShelf();
  assert.deepEqual(asks(tr), [3]);
});

test('store: a new pass keeps the direction he checked, so it does not ask again', async () => {
  const { tr, again } = open();
  await tr.flowPass();
  const way = (t) => { const p = tr.runs.at(-1).points, i = Array.from(p.at).indexOf(t); return p.pos[i]; }, was = way(10000);
  tr.wayChecked(tr.wayDoubts[0]);
  await again();
  assert.deepEqual(asks(tr), [3], 'only the one he never looked at');
  assert.equal(way(10000), was, 'the checked shot plays the way up he said');
});

test('the next low-confidence command goes through them too', async () => {
  const { app, tr } = open(), cmd = C.default?.find?.((c) => c.id === 'track.nextLowConf') ?? Object.values(C).flat().find((c) => c?.id === 'track.nextLowConf');
  if (!cmd) return assert.fail('the command is gone');
  await tr.flowPass();
  const to = []; app.player.seek = (t) => to.push(t);
  app.player.currentMs = 0;
  cmd.run(app);
  assert.deepEqual(to, [8000]);
});

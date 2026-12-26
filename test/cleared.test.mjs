// paw-hrsk: the low-confidence hatches the owner clears (lib/cleared.js): Checked is a pure list change kept in doc.cleared (undoable,
// saved in the .pawproj), a Checked hatch is hidden and skipped by Go to the next low-confidence stretch. The store part loads through vite's SSR
// transform as test/flow-pass-store.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { isCleared, clearFlag, normCleared } from '../src/lib/cleared.js';
import { hatchesOf, nextHatch, hatchTip } from '../src/features/timeline/low-confidence.js';

const saw = (a, b, per, lo, hi) => { const o = []; for (let t = a, k = 0; t < b; t += per, k++) o.push([t, k % 2 ? hi : lo]); return o; };

test('Checked is a pure list change; the list before is the undo', () => {
  const a = [];
  const b = clearFlag(a, 11700, 24000, 'run6');
  assert.deepEqual(b, [{ kind: 'unsure', t0: 11700, t1: 24000, run: 'run6' }]);
  assert.deepEqual(a, [], 'the old list untouched');
  assert.equal(clearFlag(b, 11800, 23900, 'run6'), b, 'already cleared: the same list');
  assert.equal(isCleared(b, 11700, 24000, 'run9'), false, 'a Checked hatch belongs to its run');
  assert.equal(isCleared(b, 20000, 30000, 'run6'), false, 'another place is not');
  // an older project's entries of another kind are dropped on load
  assert.deepEqual(normCleared([null, { kind: 'still', t0: 0, t1: 9 }, { kind: 'unsure', t0: 0, t1: 9 }, ...b]), b);
  assert.ok(hatchTip({ conf: 0.24 }).length <= 60, 'tooltip at most 60 characters');
});

test('a Checked hatch is hidden and Go to the next low-confidence stretch skips it', () => {
  const s = { t: Float64Array.from({ length: 40 }, (_, i) => i * 500), v: Float32Array.from({ length: 40 }, (_, i) => (i * 500 < 20000 ? 0.05 : 0.9)) };
  const spans = [{ t0: 0, t1: 5000, kind: 'run', id: 'flow' }, { t0: 5000, t1: 6000, kind: 'fill' }, { t0: 6000, t1: 12000, kind: 'run', id: 'flow' }, { t0: 12000, t1: 13000, kind: 'fill' }, { t0: 13000, t1: 20000, kind: 'run', id: 'flow' }];
  const confOf = (id) => (id === 'flow' ? s : null);
  const all = hatchesOf(spans, confOf);
  assert.deepEqual(all.map((h) => [h.t0, h.run]), [[0, 'flow'], [6000, 'flow'], [13000, 'flow']]);
  const cleared = clearFlag([], all[1].t0, all[1].t1, all[1].run);
  const shown = hatchesOf(spans, confOf, cleared);
  assert.deepEqual(shown.map((h) => h.t0), [0, 13000]);
  assert.equal(nextHatch(shown, 1000).t0, 13000, 'skips the checked one');
});

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  P = await server.ssrLoadModule('/src/app/project-logic.js');
});
after(() => server?.close());

const DUR = 30000, SHOTS = [{ start_ms: 0, end_ms: 15000 }, { start_ms: 15000, end_ms: 30000 }];
const FLOW = { id: 'flow_field', name: 'Flow field', roi: 'none', params: [] };
function open() {
  const media = { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: DUR, fps: 30, isVfr: false, width: 640, height: 360 };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [], shots: SHOTS.map((s) => ({ ...s })), media }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  app.toast = () => {};
  tr.openVideo(media.path);
  tr.trackers = [FLOW];
  tr.trackerId = 'flow_field';
  tr.job = async (label, req) => {
    if (label !== 'track') return { canceled: true };
    const ts = []; for (let t = req.start_ms; t < req.end_ms; t += 100) ts.push(t);
    const points = saw(100, DUR, 400, 10, 90).map(([at, pos]) => ({ at, pos }));
    return { result: { samples: ts.map((t) => [t, 0.5]), points, scenes: SHOTS.map((s) => ({ ...s, sign: 1 })), channels: {}, notes: [],
      events: [],
      confidence: ts.map((t) => [t, t < 15000 ? 0.05 : 0.2]) } };
  };
  return { app, tr };
}

test('store: Checked is one undo step and rides in the .pawproj', async () => {
  const { app, tr } = open();
  const run = await tr.flowPass();
  assert.deepEqual(tr.lowConf.map((h) => [h.t0, h.t1, h.run]), [[0, 15000, run.id], [15000, 30000, run.id]]);
  const n0 = app._history.entries.length;
  tr.checkHatch(tr.lowConf[0]);
  assert.deepEqual(tr.lowConf.map((h) => h.t0), [15000], 'Checked: gone');
  assert.equal(nextHatch(tr.lowConf, 0).t0, 15000);
  assert.deepEqual(tr.hatchItems(20000).map((x) => x.label), ['Checked: hide this']);
  assert.deepEqual(tr.hatchItems(5000), [], 'no hatch there now');
  assert.equal(app._history.entries.length, n0 + 1, 'one undo step');
  // saved and opened again: cleared
  const saved = P.projectDoc(app.doc);
  assert.deepEqual(saved.extra.cleared, app.doc.cleared);
  assert.deepEqual(P.appDocFrom(saved).cleared, app.doc.cleared);
  assert.equal('cleared' in (P.appDocFrom(saved).project.extra || {}), false, 'not kept twice in extra');
  assert.deepEqual(P.appDocFrom({ ...saved, extra: { ...saved.extra, cleared: undefined } }).cleared, [], 'an older project: none');
  app.undo();
  assert.deepEqual(tr.lowConf.map((h) => h.t0), [0, 15000], 'undo: the hatch is back');
  app.redo();
  assert.deepEqual(tr.lowConf.map((h) => h.t0), [15000], 'redo: hidden again');
});

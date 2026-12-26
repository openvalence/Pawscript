// paw-3cbm: F flips the scene of the run that PLAYS at the playhead (its run range), whatever run is selected; with nothing
// selected (a reopened project) F still works; where no run plays it says so.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun } from '../src/lib/runs.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const run = (n, t0, t1, points = [{ at: t0, pos: 10 }, { at: t1 - 100, pos: 90 }]) => makeRun({ n, tracker: { id: 'lk_box', name: 'Optical flow' }, params: {}, range: { start: t0, end: t1 }, roi: null, frames: null, runs: [],
  result: { samples: [[t0, 0.2], [t1 - 1, 0.8]], points, scenes: [{ start_ms: t0, end_ms: t1, sign: 1 }] } });

test('F flips the run playing at the playhead, not the selected one; works with nothing selected; says so where no run plays', async () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, shots: [{ start_ms: 0, end_ms: 7000 }], runRanges: [{ id: 'a', run: 'run4', t0: 0, t1: 2467, layer: 0 }, { id: 'b', run: 'run6', t0: 2467, t1: 4500, layer: 0 }] }, keys: false, backend: M.mockBackend() });
  const toasts = []; app.toast = (m) => toasts.push(m);
  const tr = T.trackingFor(app);
  const r4 = run(4, 0, 7000), r6 = run(6, 1500, 4500);
  tr.runs = [r4, r6]; app.doc.ghosts = [tr.ghostOf(r4), tr.ghostOf(r6)];
  tr.select('run6');                                    // the newest run is selected
  await app.player.seek(2233);
  tr.flipAtPlayhead();
  assert.deepEqual([tr.run('run4').flips, tr.run('run6').flips], [[0], []], 'run #4 plays at 2.233 s: its scene flips');
  tr.select('');                                        // a reopened project: nothing selected
  tr.flipAtPlayhead();
  assert.deepEqual(tr.run('run4').flips, [], 'flipped back with nothing selected');
  await app.player.seek(6000);                          // no range there
  const n = toasts.length;
  tr.flipAtPlayhead();
  assert.deepEqual([tr.run('run4').flips, tr.run('run6').flips], [[], []]);
  assert.match(toasts.slice(n).join(' '), /No run plays here/);
  tr.destroy();
});

test('F on a baked shot says the script stays the same, and its Unbake plays the flip', async () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, shots: [{ start_ms: 0, end_ms: 7000 }], runRanges: [{ id: 'a', run: 'run4', t0: 0, t1: 7000, layer: 0 }], fx: [], finish: {}, detail: { spans: [] } } });
  const toasts = []; app.toast = (m, kind, o) => toasts.push([m, o]);
  const tr = T.trackingFor(app), r4 = run(4, 0, 7000), first = () => (tr.liveOf('stroke')?.script ?? app.doc.axes.stroke)[0].pos;
  tr.runs = [r4]; app.doc.ghosts = [tr.ghostOf(r4)];
  await app.player.seek(2000);
  const was = first();
  assert.ok(tr.bake({ all: true }) > 0);
  tr.flipAtPlayhead();
  assert.equal(first(), was, 'the baked points stay');
  const [msg, opts] = toasts.at(-1);
  assert.match(msg, /baked, so the script stays the same/);
  opts.action.run();
  assert.equal(app.doc.axes.stroke.length, 0, 'unbaked');
  assert.equal(first(), 100 - was, 'and the flip plays');
  tr.flipAtPlayhead();
  assert.match(toasts.at(-1)[0], /flip again to undo/, 'a live shot says it flipped');
  tr.destroy();
});

test('F that turns nothing over says why: a flat line, his own points over the run, a held shot, no shot of a run', async () => {
  const mk = (points, o = {}) => {
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, shots: [{ start_ms: 0, end_ms: 7000 }], runRanges: [{ id: 'a', run: 'run4', t0: 0, t1: 7000, layer: 0 }], fx: [], finish: {}, marks: [], detail: { spans: [] }, ...o }, keys: false });
    const toasts = [], tr = T.trackingFor(app), r = run(4, 0, 7000, points.map(([at, pos]) => ({ at, pos })));
    app.toast = (m) => toasts.push(m);
    tr.runs = [r]; app.doc.ghosts = [tr.ghostOf(r)]; app.player.timeMs = 3500;
    return { tr, app, said: () => { tr.flipAtPlayhead(); return toasts.at(-1); } };
  };
  const strokes = Array.from({ length: 14 }, (_, k) => [k * 500, k % 2 ? 90 : 10]);
  assert.match(mk(strokes).said(), /flip again to undo/, 'a line that turned');
  assert.match(mk([[0, 50], [6900, 50]]).said(), /The line is flat here, so nothing changes/);
  const own = strokes.map(([at, pos]) => ({ at, pos }));
  assert.match(mk(strokes, { axes: { stroke: own } }).said(), /The script stays the same|baked, so the script stays the same/);
  assert.match(mk(strokes, { marks: [{ id: 'm', kind: 'base', tag: 'presenting', t0: 0 }] }).said(), /The script stays the same\. Held at the top because this shot is tagged Presenting/);
  const { tr, app } = mk(strokes), said = []; app.toast = (m) => said.push(m);
  tr.flipScene(3, tr.run('run4')); tr.flipScene(0, null);
  assert.deepEqual(said, Array(2).fill('No run plays here: nothing to flip'));
});

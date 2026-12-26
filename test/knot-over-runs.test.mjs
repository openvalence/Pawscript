// paw-v45s: a knotting over shots a run plays (run ranges, no shot links: every project tracked since paw-1ysd) shapes only its
// own span; no push / knot-in bridge is generated over them (the walk: 84 -> 52 points, a hold at 100 and a flat tie to the cut).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const saw = (t0, t1, per, lo, hi) => { const s = []; for (let t = t0, i = 0; t < t1; t += per, i++) s.push({ at: t, pos: i % 2 ? hi : lo }); return s; };
const shots = [{ start_ms: 0, end_ms: 2000 }, { start_ms: 2000, end_ms: 4000 }, { start_ms: 4000, end_ms: 6000 }];
const run = { id: 'run1', name: '#1', script: saw(0, 6000, 100, 30, 70) };
const inS = (s, t0, t1) => s.filter((p) => p.at >= t0 && p.at < t1);

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, S, F;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  S = await server.ssrLoadModule('/src/lib/script-of.js');
  F = await server.ssrLoadModule('/src/lib/finish.js');
});
after(() => server?.close());

function mk(fx) {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1 fake', color: 'red', visible: true, script: run.script, source: { kind: 'tracker' } }], shots, fx, plan: [], loops: [], runRanges: [{ id: 'rr1', run: 'run1', t0: 0, t1: 6000, layer: 0 }] }, keys: false, backend: M.mockBackend() });
  app.toast = () => {};
  return { app, tr: T.trackingFor(app) };
}

for (const mode of ['single', 'none']) {
  test(`a knotting (mode ${mode}) over shots a run range plays: no bridge, the run plays outside the knot's span`, () => {
    const { app, tr } = mk([{ id: 'k', kind: 'knotting', t0: 2500, t1: 3500, params: { mode, ...(mode === 'none' ? { to: 0 } : {}) } }]);
    assert.deepEqual(tr.bridges.map((b) => [b.mode, b.t0, b.t1]), [], 'nothing generated over tracked shots');
    assert.ok(!(S.liveOf(app)?.spans || []).some((s) => s.kind === 'fill'), 'no live fill piece over the runs');
    const sc = S.scriptOf(app);
    assert.deepEqual(inS(sc, 0, 6000), inS(run.script, 0, 6000), 'the composed script is the run');
    const fin = F.finalOf(app);
    assert.deepEqual(inS(fin, 0, 2000), inS(run.script, 0, 2000), 'before the knot: the run, untouched');
    if (mode === 'none') assert.deepEqual(inS(fin, 4000, 6000), inS(run.script, 4000, 6000), 'after the push: the run, untouched');
    else {   // a Tie: tied to the end (no Untie, no action change), across the cut at 4000: the run's own strokes held deep
      const after = inS(fin, 4000, 6000);
      assert.deepEqual(after.map((p) => p.at), inS(run.script, 4000, 6000).map((p) => p.at), 'tied: the strokes keep their times');
      assert.ok(after.every((p) => p.pos <= 15) && Math.max(...after.map((p) => p.pos)) - Math.min(...after.map((p) => p.pos)) >= 10, `tied: small tugs in the tied band, never a line: ${after.map((p) => p.pos)}`);
    }
  });
}

test('an untracked shot: before the first run it gets its push bridge (from rest); between two runs the modifier shapes it, no bridge (not twice)', () => {
  const { app, tr } = mk([{ id: 'k', kind: 'insertion', t0: 0, t1: 2000, params: { to: 0 } }]);
  app.doc.runRanges = [{ id: 'b', run: 'run1', t0: 2000, t1: 6000, layer: 0 }];
  assert.deepEqual(tr.bridges.filter((x) => x.mode === 'insertion').map((x) => [x.t0, x.t1]), [[0, 2000]], 'nothing before it: the bridge');
  app.doc.fx = [{ id: 'k', kind: 'insertion', t0: 2000, t1: 4000, params: { to: 0 } }];
  app.doc.runRanges = [{ id: 'a', run: 'run1', t0: 0, t1: 2000, layer: 0 }, { id: 'b', run: 'run1', t0: 4000, t1: 6000, layer: 0 }];
  assert.deepEqual(tr.bridges.filter((x) => x.mode === 'insertion'), [], 'runs on both sides: no bridge');
  const fin = F.finalOf(app), mid = fin.filter((p) => p.at > 2000 && p.at < 4000);
  assert.ok(mid.length && mid.at(-1).pos === 0, 'the push is the modifier on the script');
});

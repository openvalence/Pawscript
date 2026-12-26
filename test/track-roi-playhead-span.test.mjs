// Bug hunt (tracking-logic f0): Ctrl+T (track.run) with no I-O range and no shots selected, the playhead in shot 3 of an action
// run of shots 2-4, a part painted on shot 3 only. The playhead's run is no owner pick: roi-part.js partRange's "one seed, so one
// take" rule applies and SAM tracks the seed's shot, not the whole run with no cuts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M, T, C, S, SH;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, C, S, SH] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/commands.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const shots = [0, 2000, 4000, 6000, 8000].map((t) => ({ start_ms: t, end_ms: t + 2000 }));
shots[2].groups = [{ name: 'c2_penis', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], t_ms: 4500 }];
const marks = [{ id: 'b1', kind: 'base', tag: 'oral', t0: 2000, t1: 8000 }];

test('Ctrl+T with nothing selected: the part run covers its seed shot', async () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 10000, fps: 30 }, shots, marks, fx: [], ghosts: [], loops: [], plan: [] }, keys: false, commands: C.default });
  app.toast = () => {};
  app.mode = 'track';
  SH.shown.app = app; S.setSel();
  app.player.seek?.(5000);
  if (app.player.timeMs !== 5000) Object.defineProperty(app.player, 'timeMs', { get: () => 5000, configurable: true });
  const tr = T.trackingFor(app);
  tr.openVideo('C:/v/t.mp4');
  tr.listed = true;
  tr.trackers = [{ id: 'sam2_mask', name: 'SAM 2 (mask)', roi: 'box', params: [] }];
  const reqs = [];
  tr.job = async (label, req) => { reqs.push({ label, req }); return { result: null, error: null, canceled: true }; };
  assert.equal(app.doc.range, null);
  const cmd = C.default.find((c) => c.id === 'track.run');
  assert.ok(cmd.when(app), 'track.run enabled');
  await cmd.run(app);
  for (let k = 0; k < 20 && !reqs.length; k++) await new Promise((r) => setTimeout(r, 10));
  const tk = reqs.find((x) => x.label === 'track');
  assert.ok(tk, 'a track job was sent');
  assert.deepEqual([tk.req.start_ms, tk.req.end_ms], [4000, 6000], 'the part run covers the seed shot (shot 3) only');
});

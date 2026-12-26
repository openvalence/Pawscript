// Track as it is pressed, the real tracking store and its real commands: T twice while the last job ends, Ctrl+T after a T that added
// to a run, T pressed before the trackers are listed and another video opened meanwhile.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M, T, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, C] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/commands.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let k = 0; k < 400 && !f(); k++) await tick(); return f(); };
const part = { name: 'c2_penis', who: 'c2', part: 'penis', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], pinned: true, t_ms: 500, source: 'user' };
const TRACKERS = [
  { id: 'tapnext_points', name: 'TAPNext++', roi: 'box', params: [{ key: 'sem_groups', type: 'text', default: '' }, { key: 'box_seed', type: 'choice', default: 'grid' }, { key: 'box_points', type: 'int', default: 64 }] },
  { id: 'sam2_mask', name: 'SAM', roi: 'box', params: [] },
];
/** sidecar(request, ctx) -> a promise; every request is kept in log. */
function mk(sidecar, { groups = [], listed = true } = {}) {
  const log = [], toasts = [];
  const backend = { ...M.mockBackend(), sidecar: (q, ctx) => { log.push(q); return sidecar(q, ctx); }, cancelSidecar: async () => {} };
  const media = { path: 'C:/v/a.mp4', name: 'a.mp4', durationMs: 6000, fps: 30, width: 640, height: 360 };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', fx: [], ghosts: [], loops: [], plan: [], media, shots: [{ start_ms: 0, end_ms: 6000, groups }] }, keys: false, backend });
  app.toast = (m) => toasts.push(m);
  app.mode = 'track';
  const tr = T.trackingFor(app);
  tr.openVideo(media.path);
  if (listed) { tr.trackers = TRACKERS; tr.listed = true; tr.trackerId = 'tapnext_points'; }
  const cmd = (id) => C.default.find((c) => c.id === id).run(app);
  return { app, tr, log, toasts, cmd, tracks: () => log.filter((q) => q.cmd === 'track').length };
}
const canceled = { result: null, error: null, canceled: true };

for (const [id, groups] of [['track.gridFrame', []], ['track.gridFrame', [part]], ['track.run', [part]]]) test(`${id} (${groups.length} painted) pressed twice while the last job ends: one track, not two`, async () => {
  let end;
  const { tr, cmd, tracks } = mk((q) => (q.cmd === 'score' ? new Promise((r) => { end = () => r(canceled); }) : Promise.resolve(canceled)), { groups });
  const job = tr.job('camera', { cmd: 'score' }, { task: false });
  await until(() => tr.busy === 'camera' && end);
  const a = cmd(id), b = cmd(id);
  await tick(); end();
  await Promise.all([job, a, b]); await tr.chain;
  assert.equal(tracks(), 1);
  await cmd(id);
  assert.equal(tracks(), 2, 'and the next press tracks again');
});

test('after a T that found nothing new, Ctrl+T with nothing painted asks for a part: T leaves no whole-frame box behind', async () => {
  const { tr, cmd, tracks, app } = mk(() => Promise.resolve(canceled), { groups: [part] });
  tr.addPlan = () => ({ items: [], n: 0 });
  await cmd('track.gridFrame');
  assert.match(tr.notice, /Nothing new to track/);
  assert.equal(tr.roi, null);
  app.doc.shots = [{ start_ms: 0, end_ms: 6000, groups: [] }];
  await cmd('track.run');
  assert.equal(tracks(), 0);
});

test('T while the trackers load, then another video is opened: nothing is tracked on that one by itself', async () => {
  let list;
  const { app, tr, cmd, tracks } = mk((q) => (q.cmd === 'list' ? new Promise((r) => { list = () => r({ result: { trackers: TRACKERS }, error: null, canceled: false }); }) : Promise.resolve(canceled)), { listed: false });
  const t = cmd('track.gridFrame');
  await until(() => list);
  app.doc.media = { ...app.doc.media, path: 'C:/v/b.mp4', name: 'b.mp4' };
  tr.openVideo('C:/v/b.mp4');
  list(); await t;
  assert.ok(tr.listed);
  assert.equal(tracks(), 0);
});

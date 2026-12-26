// An old project with its scene cuts (and its Autorange policy) in the `timeline` block, no top-level scenes / finish: the
// cuts become its shots and the policy its own, whether or not app.load lays a whole shot first (app/project-logic appDocFrom).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, ST, PL, IO, CR;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const L = (p) => server.ssrLoadModule(p);
  [M, ST, PL, IO, CR] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/state.svelte.js', '/src/app/project-logic.js', '/src/lib/io/index.js', '/src/features/timeline/commands-range.js'].map(L));
});
after(() => server?.close());

const media = { path: 'C:/v/old.mp4', name: 'old.mp4', durationMs: 30000, fps: 30 };
const text = JSON.stringify({ format: 'pawproj', version: 1, media, axes: { stroke: [[0, 10], [500, 90]] },
  timeline: { v: 1, scenes: [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }, { start_ms: 20000, end_ms: 30000 }], rangePolicy: { floor: 17 } } });

function open(withMedia = true) {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke' }, keys: false });
  app.toast = () => {};
  ST.bindApp(app);
  const pd = IO.parse(withMedia ? text : text.replace('"durationMs":30000', '"durationMs":null'), { lenient: true, warnings: [] });
  const d = PL.appDocFrom(pd, { path: 'C:/v/old.pawproj' });
  app.load(d); app.loadBlocks(d.project?.extra || {}, {});
  return app;
}
const spans = (app) => app.doc.shots.map((s) => [s.start_ms, s.end_ms]);
const CUTS = [[0, 10000], [10000, 20000], [20000, 30000]];

test('old timeline block: its scene cuts become the shots (with or without a duration)', () => {
  assert.deepEqual(spans(open(true)), CUTS);
  assert.deepEqual(spans(open(false)), CUTS);
});

test('old timeline block: its rangePolicy is the project policy', () => {
  const app = open(true);
  app.settings.set?.('autorange.policy', { floor: 3 });
  assert.equal(CR.policyOf(app).floor, 17);
});

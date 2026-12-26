// paw-168y (owner: "actions don't own shots ... dragging an action moves it independently"): the actions are marks on the
// time line. Moving a cut (Task 2.4: shotlist.js dragCut, written with setShots: a drag, a nudge) leaves every mark where it was,
// also one that sat on that cut.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { base } from './timeline-fixtures.mjs';
import { pathOfAct } from '../src/features/timeline/paths.js';
import { dragCut } from '../src/features/timeline/shotlist.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
});
after(() => server?.close());

test('a moved cut leaves the action edges on it where they are', () => {
  const S = (a, b) => ({ start_ms: a, end_ms: b });
  const marks = [base('MO1', 0, { path: pathOfAct('MO1') }), base('AN1', 5000, { path: pathOfAct('AN1') })];
  const app = MA.createMockApp({ doc: { shots: [S(0, 5000), S(5000, 12000)], marks }, keys: false });
  app.doc.media = { durationMs: 12000 };
  ST.bindApp(app);
  const before = app.doc.marks;
  const moved = dragCut(app.doc.shots, 1, 6000, 1);
  app.transact('Move cut', () => ST.setShots(app, moved));
  assert.deepEqual(app.doc.shots.map((s) => s.start_ms), [0, 6000], 'the cut moved');
  assert.deepEqual(app.doc.marks.map(({ tag, t0 }) => [tag, t0]), before.map(({ tag, t0 }) => [tag, t0]), 'the actions did not');
});

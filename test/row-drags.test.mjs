// One drag, one snap list (the timeline's grammar, 2026-12-22): a cut (Shots row, cut lines, first / last frames), a loop
// drag through interact.js draftDrag and snap to the same places: cuts, actions, run ends, effects,
// loops, the range, the playhead. Shift: no snapping, still on frames. Esc: the row and the playhead as they were.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { shots, appWith } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, IA, RD, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, IA, RD, ST] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/interact.js', '/src/features/timeline/row-drags.js', '/src/features/timeline/state.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

// 0..20 s over 1000 px: 20 ms a px, so 7 px of snap = 140 ms
const el = { clientWidth: 1000, getBoundingClientRect: () => ({ left: 0 }) }, px = (ms, o = {}) => ({ clientX: ms / 20, ...o });
function make() {
  const app = appWith(M, { shots: shots([5000, 5000, 10000]), fx: [{ id: 'f1', kind: 'patch', t0: 8000, t1: 9000 }, { id: 'f2', kind: 'patch', t0: 12000, t1: 14000 }], loops: [{ id: 'L1', t0: 16000, t1: 17000 }], marks: [] });
  app.setView({ start: 0, span: 20000 });
  app.player.timeMs = 1000;
  return app;
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 34, `${msg}: ${a}, wanted ${b}`);

test('one snap list: every kind of thing on the timeline is in it, and the thing being dragged is left out', () => {
  const app = make(), t = (skip) => IA.rowSnap(app, 1000, {}, skip).targets.map((x) => `${x.label} ${x.t}`);
  for (const x of ['cut 10000', 'effect 8000', 'effect 9000', 'loop 16000', 'playhead 1000']) assert.ok(t().includes(x), x);
  assert.ok(!t((x) => x.o?.id === 'f1').some((x) => /^effect (8|9)000/.test(x)));
  assert.deepEqual(IA.rowSnap(app, 1000, { shiftKey: true }).targets, []);
});

test('a cut: snaps to an effect, is one step, stays selected; Shift is free of it; Esc puts the row and the playhead back', () => {
  const app = make(), c0 = app.doc.shots[2].start_ms;
  let d = RD.cutDrag(app, el, px(c0), c0);
  d.move(px(9080));
  assert.equal(ST.tl.snap?.label, 'effect');
  near(ST.tl.draft.shots[2].start_ms, 9000, 'on the effect end');
  assert.equal(app.doc.shots[2].start_ms, c0, 'a draft only');
  d.cancel();
  assert.deepEqual([ST.tl.draft.shots ?? null, app.doc.shots[2].start_ms, app.player.timeMs], [null, c0, 1000]);
  d = RD.cutDrag(app, el, px(c0), c0);
  d.move(px(9080, { shiftKey: true }));
  near(ST.tl.draft.shots[2].start_ms, 9080, 'Shift');
  assert.equal(d.end(px(9080)), true);
  near(app.doc.shots[2].start_ms, 9000, 'released');
  assert.equal(ST.tl.cut, app.doc.shots[2].start_ms);
  assert.equal(app.history.undoLabel, 'Move cut');
  app.undo();
  assert.equal(app.doc.shots[2].start_ms, c0);
});

test('a click on a cut selects it and takes the playhead there', () => {
  const app = make(), d = RD.cutDrag(app, el, px(5000), 5000);
  assert.equal(d.end(px(5000)), false);
  assert.deepEqual([ST.tl.cut, app.player.timeMs], [5000, 5000]);
});


test('a loop: moved and resized on the same drag; a neighbor is not run over; a click only goes there', () => {
  const app = make(), L = () => app.doc.loops[0];
  let d = RD.loopDrag(app, el, px(16500), L(), 'body');
  d.move(px(14560));   // -1940: its start at 14060, the effect's end is at 14000
  assert.equal(ST.tl.snap?.label, 'effect');
  assert.equal(d.end(px(14560)), true);
  assert.deepEqual([L().t0, L().t1, app.history.undoLabel], [14000, 15000, 'Move loop']);
  app.doc.range = { t0: 0, t1: 3000 };
  d = RD.loopDrag(app, el, px(14500), L(), 'body');
  assert.equal(d.end(px(14500)), false);
  assert.deepEqual([app.player.timeMs, app.doc.range], [14000, { t0: 0, t1: 3000 }]);
});

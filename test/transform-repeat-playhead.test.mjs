// Alt+R (Repeat last transform) and a tool added to the quick transforms: a time that follows the playhead ("tracks the playhead
// until you set it") follows it there too. Both kept the time of the first run, so "Repeat last stroke at playhead" did nothing
// further on; a time typed in stays.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, inspector, opById;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ inspector } = await server.ssrLoadModule('/src/features/inspector/state.svelte.js'));
  ({ opById } = await server.ssrLoadModule('/src/features/inspector/catalog.js'));
});
after(() => server?.close());

function mock() {
  const store = {};
  const app = { doc: { axes: { stroke: [{ at: 0, pos: 0 }] }, activeAxis: 'stroke', selection: { axis: 'stroke', ats: new Set() }, range: null, ghosts: [] },
    player: { timeMs: 1000, frameMs: 1 }, settings: { get: (k, d) => store[k] ?? d, set: (k, v) => { store[k] = v; } }, toast() {},
    edit(_, axis, next) { app.doc.axes = { ...app.doc.axes, [axis]: next }; }, transact(_, fn) { fn(); } };
  inspector.init(app); inspector.setScope('axis');
  return app;
}
const ats = (app) => app.doc.axes.stroke.map((a) => a.at);

test('Alt+R and a quick transform run at the playhead as it is now', () => {
  const app = mock(), op = opById('setPoint');
  inspector.run(op);
  assert.deepEqual(ats(app), [0, 1000]);
  app.player.timeMs = 2000; inspector.repeatLast();
  assert.deepEqual(ats(app), [0, 1000, 2000]);
  app.player.timeMs = 3000; inspector.repeatLast();   // the repeat is itself the last run
  assert.deepEqual(ats(app), [0, 1000, 2000, 3000]);
  inspector.addQuick(op, inspector.paramsFor(op));
  app.player.timeMs = 4000; inspector.runQuick(inspector.quick.at(-1));
  assert.deepEqual(ats(app), [0, 1000, 2000, 3000, 4000]);
});

test('a time typed into the tool stays that time', () => {
  const app = mock(), op = opById('setPoint');
  inspector.setParam(op, 'at', 500); inspector.setParam(op, 'pos', 10);
  inspector.run(op);
  inspector.setParam(op, 'pos', 90);
  assert.equal(inspector.last.params.at, 500);
  app.player.timeMs = 2000; app.doc.axes = { stroke: [{ at: 0, pos: 0 }] };
  inspector.repeatLast();
  assert.deepEqual(app.doc.axes.stroke, [{ at: 0, pos: 0 }, { at: 500, pos: 10 }]);
});

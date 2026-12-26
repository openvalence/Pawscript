// L ... L over a loop already there is refused, as every other loop writer does: loops never overlap, so the next open's
// repair (timeline repairLoaded) never trims or drops one he marked, nor cuts the reloaded undo stack there.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, ST, PL, IO, PH;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const L = (p) => server.ssrLoadModule(p);
  [M, ST, PL, IO, PH] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/state.svelte.js', '/src/app/project-logic.js', '/src/lib/io/index.js', '/src/app/project-history.js'].map(L));
});
after(() => server?.close());

test('L L inside an existing loop is refused; the reopen keeps every loop and the whole undo stack', () => {
  const media = { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 20000, fps: 30 };
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), media, axes: { stroke: [] }, activeAxis: 'stroke', loops: [], fx: [], ghosts: [] }, keys: false });
  const toasts = [];
  app.toast = (m) => toasts.push(m);
  ST.bindApp(app);
  const L = (t) => { app.player.seek(t); app.commands.run('loop.mark'); };
  L(1000); L(4000);   // a loop
  L(2000); L(3000);   // a sub-cycle inside it
  assert.deepEqual(app.doc.loops.map((l) => [l.t0, l.t1]), [[1000, 4000]], 'the overlapping loop is refused');
  assert.equal(toasts.at(-1), 'A loop is already there');
  L(5000); L(6000);   // the next L L starts over: a loop of its own
  assert.equal(app.doc.loops.length, 2);
  const undo = JSON.parse(PH.exportHistory(app._history, app.doc.read()).json);

  const text = IO.serialize(PL.projectDoc(app.doc, { blocks: app.saveBlocks(), blockKeys: [...app.blocks.keys()] }));
  const app2 = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke' }, keys: false });
  app2.toast = () => {};
  ST.bindApp(app2);
  const d = PL.appDocFrom(IO.parse(text), { path: 'C:/v/t.pawproj' });
  app2.load(d); app2.loadBlocks(d.project?.extra || {}, {});
  assert.equal(app2.doc.loops.length, 2, 'every loop he marked survives the reopen');
  assert.equal(PH.importHistory(app2._history, undo, app2.doc.read()), undo.length, 'the whole undo stack comes back');
});

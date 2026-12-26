// A closed document's memory comes back: nothing outside it may hold its app, its runs or the bytes of its file. Every closed
// project stayed (135 MB each at 12 runs, 425 MB at the heaviest), and after six of them the seventh video never loaded.
// The parts that need a page (Dither, ProjectPage, TopBar): dev/tabs-leak.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { synthRuns } from '../dev/perf/synth-runs.mjs';

v8.setFlagsFromString('--expose_gc');
const gc = vm.runInNewContext('gc');
const gone = async (ref) => { for (let i = 0; i < 10 && ref.deref(); i++) { await new Promise((r) => setTimeout(r, 20)); gc(); } return !ref.deref(); };

let server, M, A, W, C, TK, F;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, A, W, C, TK, F] = await Promise.all(['/dev/mock-app.js', '/src/app/app.svelte.js', '/src/features/labeling/workspace.svelte.js', '/src/features/timeline/commands-scenes.js', '/src/features/tracking/tracking.svelte.js', '/src/lib/runs-file.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());
const storage = { getItem: () => null, setItem() {}, removeItem() {} };

test('the labeling workspace does not hold a closed app', async () => {
  const mk = (f) => { const app = A.createApp({ backend: M.mockBackend(), storage }); f?.(app); app.destroy(); return new WeakRef(app); };
  const ref = mk(W.labelingFor);
  mk();   // another one shown (lib/shown holds the last)
  assert.ok(await gone(ref));
});

test('a closed app ends its player: a scrub cache being built held it until the whole video was encoded', () => {
  const app = A.createApp({ backend: M.mockBackend(), storage });
  let ended = 0;
  app.player.end = () => { ended++; };
  app.destroy();
  assert.equal(ended, 1);
});

test('the seed frames last read do not hold the runs they came from', async () => {
  const app = A.createApp({ backend: M.mockBackend(), storage }), tr = TK.trackingFor(app);
  const ref = (() => { tr.runs = synthRuns({ runs: 1, frames: 4, points: 16 }); C.seedsOf(app); return new WeakRef(tr.runs[0]); })();
  assert.equal(C.seedsOf(app), C.seedsOf(app), 'worked out once per runs and shots');
  tr.runs = [];
  assert.ok(await gone(ref));
  app.destroy();
});

test('decoded frames go with the document: they held the bytes of its whole file', async () => {
  const bytes = F.encodeRuns(synthRuns({ runs: 1, frames: 30, points: 64 }));
  let runs = F.decodeRuns(bytes);
  const was = JSON.stringify(runs[0].frames.ov[3].pts), ref = new WeakRef(runs[0].frames.ov[3].pts);
  const app = A.createApp({ backend: M.mockBackend(), storage });
  TK.trackingFor(app); app.destroy();   // another document closes
  assert.ok(await gone(ref), 'let go while its run is still open');
  assert.equal(JSON.stringify(runs[0].frames.ov[3].pts), was, 'and decoded again when read');
  runs = null;
});

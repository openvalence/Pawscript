// Bug hunt (cross-3 f5): a saved linked-shot fill reopened before its input is in (the crop-shot scan, session-only; the
// repeats index) is kept, not dropped: when the input lands it is the same fill, the owner's range edits in its shot stay and
// no "filled from" toast reads as if it were new. Harness as test/link-fill-store.test.mjs (real tracking store, mock app).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const FM = 1000 / 30, F = 20;
const truth = (p) => 50 + 40 * Math.sin((2 * Math.PI * p) / F);
const ms = (f) => Math.round(f * FM);

let server, M, T, R, RS, RU;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, R, RS, RU] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/timeline/repeats.svelte.js', '/src/features/timeline/repeat-scenes.js', '/src/lib/runs.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

async function setup({ crop }) {
  const pic = new Array(420).fill(-1);
  for (let f = 30; f < 130; f++) pic[f] = (f - 30) % F;
  if (crop) for (let f = 300; f < 390; f++) pic[f] = 20 + ((f - 300) % F);   // shot 3: the loop re-framed (its own pictures)
  else for (let f = 300, k = 0; f < 390; f++, k++) pic[f] = (7 + k) % F;      // shot 3: the loop replayed (exact repeats)
  const n = Math.max(...pic) + 1, buckets = Array.from({ length: n }, () => []);
  for (let f = 0; f < 420; f++) if (pic[f] >= 0) buckets[pic[f]].push({ f0: f, f1: f, t_ms: ms(f) });
  const raw = { frames: 420, exact: 4, buckets };
  const scenes = [[0, 150], [150, 300], [300, 420]].map(([a, b]) => ({ start_ms: ms(a), end_ms: ms(b) }));
  const mkApp = (path, backend) => {
    const doc = { ...M.sampleDoc({ minutes: 1 }), axes: { stroke: [] }, shots: scenes, ghosts: [], loops: [], media: { ...M.sampleDoc().media, path, fps: 30, durationMs: ms(420), width: 640, height: 360 } };
    const app = M.createMockApp({ doc, keys: false, backend: { ...(backend || M.mockBackend()), frameRepeats: () => ({ promise: Promise.resolve(raw), cancel() {} }) } });
    app.mode = 'track';
    const toasts = [], toast0 = app.toast.bind(app);
    app.toast = (m, k, o) => { toasts.push(m); return toast0(m, k, o); };
    const tr = T.trackingFor(app); tr.path = path;
    return { app, tr, toasts };
  };
  const { app, tr, toasts } = mkApp(crop ? 'C:/v/loop-crop.mp4' : 'C:/v/loop.mp4');
  R.loadRepeats(app);
  await new Promise((r) => setTimeout(r, 10));
  const ix = R.repeatsOf(app);
  app.doc.loops = RS.autoLoops(ix, FM, FM).map((c, k) => ({ id: 'lp' + k, t0: c.t0, t1: c.t1, auto: { key: c.key, t0: c.t0, t1: c.t1, end: c.end, n: c.n } }));
  const pairs = Array.from({ length: 150 }, (_, f) => [ms(f), pic[f] >= 0 ? truth(pic[f]) + Math.sin(f * 12.9898) : 20]);
  const turns = []; for (let f = 31; f < 129; f++) if (pic[f] === 5 || pic[f] === 15) turns.push({ at: ms(f), pos: pic[f] === 5 ? 90 : 10 });
  const S = RU.makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: ms(150) }, roi: null, frames: null, runs: [],
    result: { samples: pairs, points: turns, scenes: [{ start_ms: 0, end_ms: ms(150), sign: 1 }], channels: { proj: pairs } } });
  S.channel = 'proj';
  tr.runs = [S];
  app.doc.ghosts = [tr.ghostOf(S)];
  let crops = [];
  if (crop) {
    const lA = app.doc.loops.find((l) => l.t0 < ms(150)), lB = app.doc.loops.find((l) => l.t0 >= ms(300));
    crops = [{ a: { ...scenes[0] }, b: { ...scenes[2] }, kind: 'crop', scale: 1.8, tighter: 'b', loops: [{ a: lA.auto.key, b: lB.auto.key, periodA: 20, periodB: 20, shift: 7, ratio: 1, score: 0.95 }] }];
    tr.shotLinks = { links: crops, scanned: true };
  }
  return { app, tr, S, toasts, mkApp, crops };
}
const T0 = ms(300), T1 = ms(420), ID = 'fill-' + ms(300);
const here = (app) => app.doc.runRanges.filter((r) => r.t1 > T0 && r.t0 < T1).map((r) => [r.run, r.t0, r.t1]);

test('crop fill: reopened while the crop-shot scan has not run yet (repeats index ready) is kept, the owner\'s range stays', async () => {
  const { app, tr, S, toasts, crops } = await setup({ crop: true });
  app.doc.runRanges = [];
  tr.syncFills(); tr.syncFills();
  assert.ok(tr.run(ID)?.derived, 'crop fill made');
  tr.useRun(S.id, T0 + 1000, T1);   // the owner's range edit in shot 3
  const mine = [[ID, T0, T0 + 1000], [S.id, T0 + 1000, T1]];
  assert.deepEqual(here(app), mine);
  app.doc.project = { ...(app.doc.project || {}), path: 'C:/v/loop-crop.pawproj' };
  await tr.saveRunsFile('C:/v/loop-crop.pawproj');
  // reopened: ghosts / ranges / links from the .pawproj; the crop scan (session-only, waits 600 ms + idle) not run yet
  toasts.length = 0; tr.runs = []; tr.shotLinks = { links: [] };
  tr.loadRunsFile();
  await tr.runsLoad;
  tr.syncFills();
  const keptGhost = !!tr.ghost(ID);
  tr.shotLinks = { links: crops, scanned: true };   // the scan lands
  tr.syncFills();
  assert.deepEqual({ keptGhost, ranges: here(app), toasts: toasts.filter((m) => /filled from/.test(m)) }, { keptGhost: true, ranges: mine, toasts: [] });
  // the scan found no link for it any more: the fill goes
  tr.shotLinks = { links: [], scanned: true };
  tr.syncFills();
  assert.equal(tr.ghost(ID), null, 'a crop fill whose link went is dropped once the scan is in');
});

test('exact fill: reopened in a fresh window before the repeats index is read keeps the fill and the owner\'s ranges', async () => {
  const { app, tr, S, mkApp } = await setup({ crop: false });
  app.doc.runRanges = [];
  tr.syncFills(); tr.syncFills();
  assert.ok(tr.run(ID)?.derived, 'exact fill made');
  tr.useRun(S.id, T0 + 1000, T1);
  const mine = [[ID, T0, T0 + 1000], [S.id, T0 + 1000, T1]];
  app.doc.project = { ...(app.doc.project || {}), path: 'C:/v/loop.pawproj' };
  await tr.saveRunsFile('C:/v/loop.pawproj');
  const o = mkApp('C:/v/loop2.mp4', app.backend);
  Object.assign(o.app.doc, { project: { path: 'C:/v/loop.pawproj' }, ghosts: app.doc.ghosts, runRanges: app.doc.runRanges, loops: app.doc.loops });
  o.app.blocks.get('links').load(o.app, { v: 1, scenes: tr.links }, {});
  assert.equal(R.repeatsOf(o.app), null, 'no index yet');
  o.tr.loadRunsFile();
  await o.tr.runsLoad;
  o.tr.syncFills();
  const keptGhost = !!o.tr.ghost(ID), ranges0 = here(o.app);
  R.loadRepeats(o.app); await new Promise((r) => setTimeout(r, 10));
  o.tr.syncFills();
  assert.deepEqual({ keptGhost, ranges0, ranges: here(o.app), toasts: o.toasts.filter((m) => /filled from/.test(m)) }, { keptGhost: true, ranges0: mine, ranges: mine, toasts: [] });
});

test('crop fill: another document of the same video opened in the same window waits for its own scan, not the last one\'s', async () => {
  const { app, tr, S, toasts, crops } = await setup({ crop: true });
  app.doc.runRanges = [];
  tr.syncFills(); tr.syncFills();
  tr.useRun(S.id, T0 + 1000, T1);
  const mine = [[ID, T0, T0 + 1000], [S.id, T0 + 1000, T1]];
  app.doc.project = { ...(app.doc.project || {}), path: 'C:/v/loop-crop.pawproj' };
  await tr.saveRunsFile('C:/v/loop-crop.pawproj');
  // the document before had its scan in, with no link for this shot; this one is loaded over it (Revert, a reopen)
  toasts.length = 0; tr.runs = []; tr.shotLinks = { links: [], scanned: true };
  app.blocks.get('tracking').load(app, null, {});
  tr.loadRunsFile();
  await tr.runsLoad;
  tr.syncFills();
  const keptGhost = !!tr.ghost(ID);
  tr.shotLinks = { links: crops, scanned: true };   // this document's scan lands
  tr.syncFills();
  assert.deepEqual({ keptGhost, ranges: here(app), toasts: toasts.filter((m) => /filled from/.test(m)) }, { keptGhost: true, ranges: mine, toasts: [] });
});

// Bug hunt (cross-2 f3): a run discarded while the project's .pawruns is still being read stays discarded when the read lands
// (its run and ghost do not come back), and it is in the file until a written .pawproj no longer names it (paw-abi2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun, newFrames, appendFrames } from '../src/lib/runs.js';
import { decodeRuns } from '../src/lib/runs-file.js';

const PROJ = 'C:/videos/sample.pawproj', RUNS = 'C:/videos/sample.pawruns';

test('a discard during the runs read sticks', async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
    const open = (be, ghosts) => { const doc = { ...M.sampleDoc(), project: { path: PROJ } }; if (ghosts) doc.ghosts = ghosts(doc.ghosts); const app = M.createMockApp({ backend: be, doc, keys: false }), tr = T.trackingFor(app); app.loadBlocks({}); return { app, tr }; };
    const gridRun = (n) => { const frames = newFrames(); appendFrames(frames, Array.from({ length: 30 }, (_, i) => ({ t_ms: i * 33, value: i / 30, overlay: { points: [[0.5, 0.5]], boxes: [], pts: [[0.5, 0.5, 1, 2]] } }))); return makeRun({ n, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 1000 }, roi: { kind: 'box', x: 0, y: 0, w: 1, h: 1 }, frames, runs: [], result: { samples: [[0, 0.1], [33, 0.2]], points: [{ at: 0, pos: 10 }, { at: 500, pos: 90 }], channels: {} } }); };
    const be = M.mockBackend();
    const a = open(be);
    await a.tr.runsLoad;
    const run = gridRun(7), ghost = a.tr.ghostOf(run);
    a.tr.runs = [...a.tr.runs, run];
    a.app.doc.ghosts = [...a.app.doc.ghosts, ghost];
    await a.app.blocksSaved(PROJ);
    assert.deepEqual(decodeRuns(be.files.get(RUNS)).map((x) => x.id), ['run7']);

    // reopen: the .pawproj lists run7's ghost; the .pawruns read is slow
    const orig = be.readBytes.bind(be); let release; const gate = new Promise((r) => { release = r; });
    be.readBytes = async (...args) => { await gate; return orig(...args); };
    const b = open(be, (gs) => [...gs.filter((g) => g.id !== 'run7'), ghost]);
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(b.tr.ghost('run7'), 'its ghost is listed while the file is read');
    b.tr.remove('run7');   // the owner discards it
    assert.equal(b.tr.ghost('run7'), null);
    release();
    await b.tr.runsLoad;
    assert.equal(b.tr.ghost('run7'), null, 'the discarded run\'s ghost stays gone');
    assert.equal(b.tr.run('run7'), null, 'the discarded run stays gone');
    be.readBytes = orig;
    await b.tr.saveRunsFile(PROJ, { keep: true });   // before the .pawproj is written: still in the file (paw-abi2)
    assert.deepEqual(decodeRuns(be.files.get(RUNS)).map((x) => x.id), ['run7']);
    await b.tr.saveRunsFile(PROJ, { keep: new Set() });   // the written .pawproj no longer names it: gone from the file
    assert.equal(be.files.has(RUNS) ? decodeRuns(be.files.get(RUNS)).length : 0, 0);
  } finally { await server.close(); }
});

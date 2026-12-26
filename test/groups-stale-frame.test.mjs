// paw-1hju: a Suggest or SAM grow answer is about the frame it was asked on. When the playhead moved to another frame of the same take
// while the sidecar worked, the answer must not be seeded on the frame on screen (Track would seed those outlines where the parts are not).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

async function tool() {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
    const T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), GJ = await server.ssrLoadModule('/src/features/tracking/groups.js');
    const doc = { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: 30000 }], ghosts: [] };
    doc.media = { ...(doc.media || {}), path: 'C:\\clip.mp4' };
    const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
    const tr = app.tracking = T.trackingFor(app); app.mode = 'track';
    app.player.timeMs = 1000;   // frame A
    const G = GS.groupsFor(app);
    app.toast = () => {};
    G.toggle(true);
    return { server, app, tr, G, GJ };
  } catch (e) { server.close(); throw e; }   // paw-us5qj: a load that throws leaves no server behind; not awaited: with a module that never finishes loading, close() never returns
}

test('Suggest asked on frame A, the playhead moved to frame B of the take meanwhile: nothing is seeded on frame B', async () => {
  const { server, app, tr, G } = await tool();
  try {
    const poly = [[0.3, 0.4], [0.45, 0.4], [0.45, 0.6], [0.3, 0.6]];
    let release = null, asked = null;
    tr.job = (label, req) => new Promise((r) => {
      asked = req.t_ms;
      release = () => r({ result: { t_ms: req.t_ms, frame: 'given', frame_wh: [1920, 1080], groups: [{ name: 'c1_penis', who: 'c1', part: 'penis', side: null, poly, score: 0.95, source: 'tagger', pinned: true }] } });
    });
    const p = G.suggest();
    for (let i = 0; i < 200 && !release; i++) await new Promise((r) => setTimeout(r, 5));
    assert.ok(release, 'the tagger job was sent');
    app.player.timeMs = 1500; G.follow(1500);   // the owner steps ~15 frames on (same take)
    release();
    await p;
    assert.equal(asked, 1000);
    assert.deepEqual(G.all.map((g) => g.t_ms).filter((t) => t !== 1000), [], 'no outline of frame A seeded on frame B');
    assert.equal(G.busy, false);
  } finally { await server.close(); }
});

test('Suggest with the playhead still: the answer lands on that frame', async () => {
  const { server, tr, G } = await tool();
  try {
    const poly = [[0.3, 0.4], [0.45, 0.4], [0.45, 0.6], [0.3, 0.6]];
    tr.job = async (label, req) => ({ result: { t_ms: req.t_ms, frame: 'given', frame_wh: [1920, 1080], groups: [{ name: 'c1_penis', who: 'c1', part: 'penis', side: null, poly, score: 0.95, source: 'tagger', pinned: true }] } });
    await G.suggest();
    assert.deepEqual(G.all.map((g) => [g.name, g.t_ms]), [['c1_penis', 1000]]);
  } finally { await server.close(); }
});

test('grow dab on frame A, the playhead stepped to frame B while SAM loads: the outline is not stored on frame B', async () => {
  const { server, app, tr, G, GJ } = await tool();
  try {
    app.settings.set('tracking.groups.grow', true);
    const { w, h } = G.size;
    const enc = (cx, cy, r) => { const a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r ? 1 : 0; return { mask: GJ.encodeMask({ w, h, a }), score: 0.9, area: 0 }; };
    let release; const reqs = [];
    tr.job = (label, req) => { reqs.push(req); return new Promise((res) => { release = () => res({ result: { mask_wh: [w, h], cached: false, ms: {}, masks: [enc(w * 0.4, h * 0.5, 14), enc(w * 0.5, h * 0.5, 60)] } }); }); };
    assert.ok(G.begin(0.4, 0.5, false)); G.end();
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(reqs.length, 1);
    const asked = reqs[0].t_ms;
    app.player.timeMs = 5000; G.follow(5000);   // follow() keeps the scene while the draft waits; the frame on screen is B
    release();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(G.all.map((g) => g.t_ms).filter((t) => t !== asked), [], 'nothing SAM cut from frame A is seeded on frame B');
    assert.equal(G.draft, null, 'the waiting paint is gone');
  } finally { await server.close(); }
});

test('grow with the playhead still: the outline lands on the frame it was cut from', async () => {
  const { server, tr, G, GJ, app } = await tool();
  try {
    app.settings.set('tracking.groups.grow', true);
    const { w, h } = G.size;
    const enc = (cx, cy, r) => { const a = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r ? 1 : 0; return { mask: GJ.encodeMask({ w, h, a }), score: 0.9, area: 0 }; };
    tr.job = async () => ({ result: { mask_wh: [w, h], cached: false, ms: {}, masks: [enc(w * 0.4, h * 0.5, 14), enc(w * 0.5, h * 0.5, 60)] } });
    assert.ok(G.begin(0.4, 0.5, false)); G.end();
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(G.all.map((g) => g.t_ms), [1000]);
  } finally { await server.close(); }
});

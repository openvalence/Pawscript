// paw-1hju: GroupsOverlay's effects read G.scene (auto-fill: `G.on; G.scene; repeatsOf(app); ...; G.maybeAutoFill()`). Reading the
// tool's shot must not subscribe them to doc.shots: an owner edit that empties a take (a delete, Decline all) would re-run auto-fill and
// refill it over his edit. Client-compiled store, its effects run as the overlay's do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url);
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (!/\.m?js$/.test(file)) return next(url, ctx);
    const src = readFileSync(file, 'utf8');
    const fix = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(').replace(/import\.meta\.env/g, '({ DEV: false, PROD: true, MODE: "test" })');
    if (file.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: fix(compileModule(src, { filename: file, generate: 'client' }).js.code) };
    if (/import\.meta\.(glob|env)/.test(src)) return { format: 'module', shortCircuit: true, source: fix(src) };
    return next(url, ctx);
  },
});
const $ = await import('svelte/internal/client');
const M = await import('../dev/mock-app.js');
const GS = await import('../src/features/tracking/groups.svelte.js');
const T = await import('../src/features/tracking/tracking.svelte.js');
const R = await import('../src/features/timeline/repeats.svelte.js');
const { takeGroups } = await import('../src/features/tracking/groups.js');
const settle = () => new Promise((r) => setTimeout(r, 5));
const grp = (name, t) => { const [who, part] = name.split('_'); return { name, who, part, poly: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3]], t_ms: t, source: 'user' }; };

function setup(path) {
  const doc = { ...M.sampleDoc(), ghosts: [] };
  doc.media = { ...(doc.media || {}), path };
  const app = M.createMockApp({ doc, keys: false, backend: M.mockBackend() });
  app.tracking = T.trackingFor(app); app.mode = 'track'; app.toast = () => {};
  return app;
}

test('a paint on the take: an effect reading the tool\'s shot does not re-run', async () => {
  const app = setup('C:\\clip-scene-read.mp4');
  app.doc.shots = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 2000 }];
  app.player.timeMs = 1500;
  const G = GS.groupsFor(app);
  G.toggle(true);
  let runs = 0;
  const stop = $.effect_root(() => { $.user_effect(() => { G.on; G.scene; runs++; }); });
  try {
    await settle();
    const r0 = runs;
    app.transact('paint', () => { app.doc.shots = app.doc.shots.map((s, i) => (i === 1 ? { ...s, groups: [grp('c1_hips', 1500)] } : s)); });
    await settle();
    assert.equal(G.scene, 1);
    assert.equal(runs, r0, 'the shot did not change: no re-run');
  } finally { stop(); G.toggle(false); }
});

test('the owner deletes the only group of a take a repeat could fill: auto-fill leaves it empty', async () => {
  const app = setup('C:\\clip-autofill.mp4');
  const fm = app.player.frameMs, fa = Math.floor(200 / fm), fb = Math.floor(1500 / fm), ta = Math.round(fa * fm) + 1, tb = Math.round(fb * fm) + 1;
  app.doc.shots = [{ start_ms: 0, end_ms: 1000, groups: [grp('c1_hips', ta), grp('c1_penis', ta)] }, { start_ms: 1000, end_ms: 2000, groups: [grp('c2_tail', tb)] }];
  app.history.reset();
  app.backend.frameRepeats = () => ({ promise: Promise.resolve({ frames: 100, buckets: [[{ f0: fa, f1: fa, t_ms: fa * fm }, { f0: fb, f1: fb, t_ms: fb * fm }]] }), cancel() {} });
  R.loadRepeats(app);
  await settle();
  assert.equal(GS.fillFor(app, 1)?.kind, 'repeat', 'a repeat could fill take 1');
  const tr = app.tracking;
  app.player.timeMs = Math.round(fb * fm);
  const G = GS.groupsFor(app);
  G.toggle(true);
  // GroupsOverlay.svelte's auto-fill effect
  const stop = $.effect_root(() => { $.user_effect(() => { G.on; G.scene; R.repeatsOf(app); tr.runs; GS.autoFill(app); $.untrack(() => G.maybeAutoFill()); }); });
  try {
    await settle();
    assert.equal(G.scene, 1);
    G.remove(0);   // his only group on take 1, deleted to repaint it
    await settle();
    assert.deepEqual(takeGroups(app.doc.timeline, 1), [], 'his delete stands');
    assert.deepEqual(app.history.entries.map((e) => e.label), ['Groups: delete c2_tail']);
  } finally { stop(); G.toggle(false); }
});

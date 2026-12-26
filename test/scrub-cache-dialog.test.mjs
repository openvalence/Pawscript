// The Scrub cache dialog after a proxy was turned off and the cache cleared: Build now built it, and the dialog went on saying there is none
// (owner, 2026-12-26, on Linux; the same on Windows).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';
import { fakeVideo, settle, wait } from './player-harness.mjs';

// client build (the harness compiles for the server): what reads the player is really told
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules') || !url.endsWith('.svelte.js')) return next(url, ctx);
    const file = fileURLToPath(url);
    return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(file, 'utf8'), { filename: file, generate: 'client' }).js.code };
  },
});
const { Player } = await import('../src/features/video/player.svelte.js');
const { watchCache } = await import('./fixtures/cache-watch.svelte.js');

test('the dialog follows the file that plays: a proxy, the original again, its cache cleared and built', async () => {
  const SRC = '/v/clip.mp4', store = new Map(), cached = new Set();
  const backend = {
    stat: async () => ({ exists: true, size: 1, mtime_ms: 1 }), frameTimes: async () => [],
    transcodePreview: (_p, o) => ({ promise: Promise.resolve(`/cache/proxy-${o.height}.mp4`), cancel() {} }),
    scrubCache: (p) => { cached.add(p); return { promise: Promise.resolve(p + '.scrub/scrub.mp4'), cancel() {} }; },
    mediaCacheClear: async () => { cached.clear(); return { bytes: 0, entries: 0, limit: 1 }; }, mediaUrl: (p) => 'asset:' + p };
  const media = { path: SRC, name: 'clip.mp4', fps: 30, durationMs: 9000 };
  const app = { backend, doc: { media }, settings: { get: (k, d = null) => store.get(k) ?? d, set: (k, v) => store.set(k, v) }, task: () => ({ update() {}, end() {} }) };
  const p = new Player(app), { el, on } = fakeVideo(), land = async () => { await settle(); on.loadedmetadata(); await wait(80); on.seeked(); await wait(120); };
  p.attach(el); p.load({ ...media }); await land();
  const w = watchCache(p); await settle();
  assert.deepEqual(w.seen.at(-1), ['clip.mp4', 'ready']);
  const job = p.makeProxy(540); await land(); await job; await wait(20);
  assert.deepEqual(w.seen.at(-1), ['proxy-540.mp4', 'ready']);
  const gone = p.clearCache(); await land(); await gone; await wait(20);
  assert.deepEqual(w.seen.at(-1), ['clip.mp4', null], 'the original plays, without a cache');
  p.buildScrubCache(true); await settle(); await wait(20);
  assert.deepEqual(w.seen.at(-1), ['clip.mp4', 'ready'], 'built, and the dialog says so');
  w.stop(); p.end();
});

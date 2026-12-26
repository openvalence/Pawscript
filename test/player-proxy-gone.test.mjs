// A proxy taken out of the media cache while its video is open (Clear cache, or the limit made room): choosing it made the player
// load a file that is not there ("File not found: …proxy.mp4"). It is made again, and Clear cache leaves the proxy first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

async function setup() {
  const SRC = 'C:/v/clip.mp4', fs = { [SRC]: { exists: true, size: 1, mtime_ms: 1 } }, store = new Map(), log = { made: 0 };
  const file = (h) => `C:/cache/${h}/proxy.mp4`;
  const backend = {
    stat: async (p) => fs[p] || { exists: false },
    transcodePreview: (_p, o) => { if (!fs[file(o.height)]) log.made++; fs[file(o.height)] = { exists: true }; return { promise: Promise.resolve(file(o.height)), cancel() {} }; },
    mediaCacheClear: async () => { log.playing = p.proxyH; delete fs[file(720)]; return { bytes: 0 }; },
  };
  const media = { path: SRC, name: 'clip.mp4', fps: 30, durationMs: 60000, height: 1080 };
  const app = { backend, doc: { media }, settings: { get: (k, d = null) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) }, task: () => ({ update() {}, end() {} }), toast() {} };
  const p = new Player(app), { el, on } = fakeVideo();
  el.load = () => setTimeout(() => { on.loadedmetadata(); }, 5);
  Object.defineProperty(el, 'currentTime', { get() { return this._t; }, set(v) { this._t = v; setTimeout(() => on.seeked(), 1); } });
  p.attach(el); p.load({ ...media }); await wait(20);
  await p.makeProxy(720);
  assert.deepEqual([p.proxyH, log.made], [720, 1]);
  return { p, fs, log, file };
}

test('a proxy evicted while the original plays is made again when chosen', async () => {
  const { p, fs, log, file } = await setup();
  await p.useProxy(0);
  delete fs[file(720)];
  await p.useProxy(720); await settle();
  assert.equal(log.made, 2, 'it was not made again');
  assert.equal(p.proxyH, 720);
  assert.equal(p.media.path, file(720));
});

test('Clear cache while the proxy plays: the original first, and no proxy is offered as there', async () => {
  const { p, log } = await setup();
  await p.clearCache();
  assert.equal(log.playing, 0, 'the file playing was deleted');
  assert.deepEqual([p.proxyH, p.media.path, { ...p.proxies }, p.proxyLost], [0, 'C:/v/clip.mp4', {}, 720]);
});

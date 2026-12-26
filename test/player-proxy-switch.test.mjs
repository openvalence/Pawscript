// paw-8cr0 (bug hunt #49): turning a proxy on or off (useProxy -> load) swaps the same video's file: the loop, the video zoom / pan,
// the playhead and its rest time stay, and the new file starts on the playhead's picture (no flash of the playhead at 0). A new
// video still starts fresh. The real Player, a fake <video> and backend (the cached-proxy flow of test/video-proxy.test.mjs), on an
// owner-style frame table (the proxy starts its video at 0: its pictures sit the source's first frame time earlier).
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFGRID, fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');
const { seekTimeOf } = await import('../src/features/video/frames.js');

test('a proxy switch keeps the loop, the video zoom / pan and the playhead', async () => {
  const SRC = 'C:/v/clip.mp4', fs = { [SRC]: { exists: true, size: 1, mtime_ms: 1 } }, store = new Map();
  const backend = {
    stat: async (p) => fs[p] || { exists: false }, frameTimes: async () => OFFGRID.times,
    transcodePreview: (_p, o) => { const f = `C:/cache/proxy-${o.height}/proxy.mp4`; fs[f] = fs[`C:/cache/proxy-${o.height}/done`] = { exists: true }; return { promise: Promise.resolve(f), cancel() {} }; },
  };
  const media = { path: SRC, name: 'clip.mp4', ...OFFGRID, times: undefined };
  const app = { backend, doc: { media }, settings: { get: (k, d = null) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) }, task: () => ({ update() {}, end() {} }), toast() {} };
  const p = new Player(app), { el, on } = fakeVideo();
  p.attach(el); p.load({ ...media }); await settle(); on.loadedmetadata();
  assert.equal(p.clock.kind, 'table');
  p.seek(5020, { exact: true }); on.seeked(); await wait(150);
  p.setLoop({ t0: 5000, t1: 7000 });
  p.view = { ...p.view, mode: 'zoom', zoom: 2.5, panX: 0.2, panY: -0.1 };
  const before = { loop: p.loop, view: { ...p.view }, timeMs: p.timeMs, restMs: p.restMs, frame: p.frame };
  const cur = () => ({ loop: p.loop, view: { ...p.view }, timeMs: p.timeMs, restMs: p.restMs, frame: p.frame });
  // the new file's metadata, then (useProxy polls for it every 30 ms) its restore seek lands
  const land = async () => { on.loadedmetadata(); await wait(80); on.seeked(); await wait(150); };
  el.sets.length = 0;
  const job = p.makeProxy(720);   // made (cached here), then useProxy(720): load() of the proxy file
  await settle();
  assert.equal(p.proxyH, 720, 'the proxy plays');
  assert.deepEqual(cur(), before, 'right after the switch: nothing moved');
  assert.ok(Math.abs(el.sets[0] * 1000 - (seekTimeOf(p.clock, before.frame) + p.startMs)) < 0.01, 'the proxy starts on the frame on screen');
  assert.ok(Math.abs(p.startMs + OFFGRID.times[0]) < 1e-9, 'the proxy start offset is known at once');
  await land(); await job;
  assert.deepEqual(cur(), before, 'after the restore seek: the rest time is kept');
  // back to the original: the same
  const back = p.useProxy(0);
  await settle(); await land(); await back;
  assert.equal(p.proxyH, 0);
  assert.deepEqual(cur(), before);
  // another video: fresh
  p.load({ path: 'C:/v/other.mp4', name: 'other.mp4', fps: 30, durationMs: 9000 });
  assert.equal(p.loop, null);
  assert.equal(p.view.zoom, 1);
  assert.equal(p.timeMs, 0);
  assert.equal(p.restMs, null);
});

test('two videos with no path (a browser file, a url): the second starts fresh, it is not a proxy switch', async () => {
  const p = new Player({ settings: { get: (_k, d) => d }, backend: {} }), { el, on } = fakeVideo();
  p.attach(el); p.load({ url: 'blob:a', name: 'a.mp4', fps: 30, durationMs: 60000 }); await settle(); on.loadedmetadata();
  p.seek(5000); on.seeked(); await wait(150);
  p.setLoop({ t0: 5000, t1: 7000 });
  p.load({ url: 'blob:b', name: 'b.mp4', fps: 30, durationMs: 9000 });
  assert.equal(p.loop, null);
  assert.equal(p.timeMs, 0);
});

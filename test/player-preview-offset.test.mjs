// paw-8cr0 (bug hunt #44): thumbnails from the hidden <video> (preview.js through Player.getFrame: the hover tip, still(n) without a
// scrub cache) go where the main <video> goes for the same frame: the player's clock (a frame table's real frames) plus its start
// offset (a proxy starts at minus the source's first frame time; a late-start file at its start). The real Player and preview.js;
// the hidden <video> is a fake that records where it is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFGRID, fakeVideo, settle } from './player-harness.mjs';
const hidden = [];
document.createElement = () => {
  const on = {};
  return { readyState: 1, videoWidth: 640, videoHeight: 360, _t: 0, removeAttribute() {}, load() {},
    get currentTime() { return this._t; }, set currentTime(x) { this._t = x; hidden.push(x * 1000); setTimeout(() => on.seeked?.(), 0); },
    addEventListener(t, f) { on[t] = f; }, removeEventListener(t) { delete on[t]; } };
};
globalThis.createImageBitmap = async (v) => ({ t: v.currentTime * 1000 });
const { Player } = await import('../src/features/video/player.svelte.js');
const { seekTimeOf } = await import('../src/features/video/frames.js');

/** Presentation index of the picture a <video> shows at time ms on a file whose frames are at `pts` (ms). */
const pictureAt = (pts, ms) => { let k = 0; while (k + 1 < pts.length && pts[k + 1] <= ms + 1e-6) k++; return k; };

test('still(n) on a proxy of a 66 ms-start frame table, no scrub cache: the hidden <video> shows picture n', async () => {
  const app = { settings: { get: (_k, d) => d }, backend: { frameTimes: async () => OFFGRID.times } };
  const p = new Player(app), { el, on } = fakeVideo();
  p.attach(el);
  p.load({ path: 'C:/cache/proxy-360/proxy.mp4', url: 'http://fake/proxy.mp4', proxyOf: 'C:/v/offgrid.mp4', proxyH: 360, name: 'offgrid.mp4', ...OFFGRID, times: undefined });
  await settle(); on.loadedmetadata();
  assert.equal(p.clock.kind, 'table');
  const proxyPts = OFFGRID.times.map((t) => t - OFFGRID.times[0]);   // media.rs proxy_args: setpts=PTS-STARTPTS
  const got = {}, main = {};
  for (const n of [0, 20, 39, 40, 100, 200]) {
    const b = await p.still(n, 90);
    got[n] = pictureAt(proxyPts, b.t);
    main[n] = pictureAt(proxyPts, seekTimeOf(p.clock, n) + p.startMs);   // the main <video> for seekFrame(n)
  }
  assert.deepEqual(main, { 0: 0, 20: 20, 39: 39, 40: 40, 100: 100, 200: 200 }, 'the main <video> path is right');
  assert.deepEqual(got, main, 'the thumbnail shows the same picture as the main <video>');
  const sent = hidden.length;
  await p.still(100, 90);
  assert.equal(hidden.length, sent, 'the same frame again: from the cache');
});

test('late-start file (media.startMs = 1400): the thumbnail of frame n is sent where the main <video> goes for frame n', async () => {
  hidden.length = 0;
  const p = new Player({ settings: { get: (_k, d) => d }, backend: {} }), { el, on } = fakeVideo();
  p.attach(el);
  p.load({ path: 'C:/v/late.mp4', url: 'http://fake/late.mp4', name: 'late.mp4', fps: 30, isVfr: false, durationMs: 20000, startMs: 1400, width: 640, height: 360 });
  await settle(); on.loadedmetadata();
  for (const n of [0, 300]) {
    await p.still(n, 90);
    assert.ok(Math.abs(hidden.at(-1) - (seekTimeOf(p.clock, n) + p.startMs)) < 1e-6, `frame ${n}: hidden <video> sent to ${hidden.at(-1)} ms`);
  }
});

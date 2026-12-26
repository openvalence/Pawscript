// paw-1hju: tracking/frames.js (the Groups snap and the character cards' eyedropper) reads the frame the player shows: indexed with
// the player's clock (frameAt, TOL_MS: player.timeMs is the frame's start rounded to whole ms) and sought where the player seeks
// that frame (seekTimeOf + startMs: a file starting late, a frame table).
import { test } from 'node:test';
import assert from 'node:assert/strict';

// a fake <video>: records each element time the reader seeks; the "bitmap" is that element time
const seeks = [];
globalThis.document = { createElement: () => {
  const ls = {};
  return {
    readyState: 1, videoWidth: 640, videoHeight: 360,
    set currentTime(v) { this._t = v; seeks.push(v); queueMicrotask(() => (ls.seeked || []).splice(0).forEach((f) => f())); },
    get currentTime() { return this._t; },
    addEventListener(n, f) { (ls[n] ||= []).push(f); }, removeEventListener() {}, removeAttribute() {}, load() {},
  };
} };
globalThis.createImageBitmap = async (v) => ({ elementTime: v.currentTime, width: 1 });

const { createFrames } = await import('../src/features/tracking/frames.js');
const { makeClock } = await import('../src/features/video/frames.js');

test('29.97 fps: player.timeMs of frame 1 (33, rounded down) reads frame 1, not frame 0', async () => {
  const clock = makeClock({ fps: '30000/1001', durationMs: 100000 });
  const f = createFrames({ url: 'x', player: { clock, startMs: 0 }, max: 4, workers: 1 });
  const bmp = await f.get(Math.round(clock.timeOf(1)));   // what player #present stores for frame 1
  assert.equal(clock.frameAt(bmp.elementTime * 1000), 1, `sought to ${(bmp.elementTime * 1000).toFixed(2)} ms`);
});

test('every frame at 29.97 / 30 / 60 / 23.976 fps reads its own picture at its rounded or exact player time', async () => {
  for (const fps of ['30000/1001', 30, 60, '24000/1001']) {
    const clock = makeClock({ fps, durationMs: 1e6 }), f = createFrames({ url: 'y' + fps, player: { clock, startMs: 0 }, max: 1000, workers: 1 });
    const off = [];
    for (let k = 0; k < 300; k++) {
      for (const ms of [clock.timeOf(k), Math.round(clock.timeOf(k))]) {
        const bmp = await f.get(ms), shown = clock.frameAt(bmp.elementTime * 1000);
        if (shown !== k) off.push([k, ms, shown]);
      }
    }
    assert.deepEqual(off.slice(0, 3), [], `${fps} fps: ${off.length} reads of another frame`);
  }
});

test('a file starting late (startMs 500): the reader seeks where the player shows the same app time', async () => {
  const clock = makeClock({ fps: 30, durationMs: 60000 }), timeMs = 2000;
  const f = createFrames({ url: 'z', player: { clock, startMs: 500 }, max: 4, workers: 1 });
  const bmp = await f.get(timeMs);
  const playerEl = (timeMs + 500) / 1000;   // player.svelte.js #issue: currentTime = (ms + startMs) / 1000
  assert.ok(Math.abs(bmp.elementTime - playerEl) * 1000 < clock.frameMs / 2, `reader at ${bmp.elementTime} s, player at ${playerEl} s`);
});

test('a frame table (first frame 66 ms in, uneven frames): frame k is read inside its own interval', async () => {
  const times = [0, 66, 99, 140, 170, 205, 240];
  const clock = makeClock({ times, durationMs: 270 }), f = createFrames({ url: 't', player: { clock, startMs: 0 }, max: 10, workers: 1 });
  for (let k = 0; k < times.length; k++) {
    const bmp = await f.get(Math.round(clock.timeOf(k)));
    assert.equal(clock.frameAt(bmp.elementTime * 1000), k, `frame ${k} read at ${bmp.elementTime * 1000} ms`);
  }
});

test('a player with no clock (the dev pages\' plain clock player): its frameMs as the clock, no TypeError', async () => {
  const f = createFrames({ url: 'noclock', player: { frameMs: 1000 / 30 }, max: 4, workers: 1 });
  const bmp = await f.get(Math.round(1000 / 30));   // frame 1's start, rounded
  assert.ok(Math.abs(bmp.elementTime * 1000 - 50) < 0.01, `sought to ${(bmp.elementTime * 1000).toFixed(2)} ms: the middle of frame 1`);
});

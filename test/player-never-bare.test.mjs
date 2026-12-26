// Linux: the <video> is black from a seek until a while after its new frame is reported, so the canvas over it keeps the picture (paused and
// after a click too), and draws the new one when it comes. Elsewhere the paused <video> shows itself (owner, 2026-12-26).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

async function run(os) {
  globalThis.__PAW_OS__ = os;
  try {
    const p = new Player({ settings: { get: (_k, d) => d }, backend: {} }), { el, on } = fakeVideo(), drawn = [];
    let cb = null;
    el.requestVideoFrameCallback = (f) => { cb = f; return 1; }; el.cancelVideoFrameCallback = () => {};
    const frame = () => { const f = cb; cb = null; f?.(performance.now(), { mediaTime: el.currentTime, presentedFrames: 1, expectedDisplayTime: performance.now() }); };
    p.scrubCanvas = { width: 0, height: 0, getContext: () => ({ drawImage: (e) => drawn.push(Math.round(e.currentTime * 1000)) }) };
    p.attach(el); p.load({ path: '/v/a.mp4', name: 'a.mp4', fps: 30, durationMs: 9000, width: 640, height: 360 }); await settle(); on.loadedmetadata(); await wait(40);
    const out = {};
    p.seekFrame(60); on.seeked(); frame(); await wait(20); out.click = [p.framed, drawn.length];
    el.play(); frame(); out.play = p.framed; el.pause(); await wait(60); out.pause = p.framed;
    const n = drawn.length; p.seekFrame(90); on.seeked(); await wait(200); out.silent = [p.framed, drawn.length > n];   // the engine never reports the frame
    p.end(); return out;
  } finally { delete globalThis.__PAW_OS__; }
}
test('Linux: a picture is up after a click, a pause and a seek that reports no frame', async () => {
  const o = await run('linux');
  assert.equal(o.click[0], true); assert.ok(o.click[1] >= 1);
  assert.deepEqual([o.play, o.pause, o.silent], [true, true, [true, true]]);
});
test('elsewhere the paused <video> shows itself', async () => {
  const o = await run('windows');
  assert.deepEqual([o.click, o.play, o.pause, o.silent[0]], [[false, 0], true, false, false]);
});

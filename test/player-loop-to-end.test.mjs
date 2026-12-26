// A loop or a preroll that reaches the end of the video when the sound outlasts the picture (most files: AAC ends a few frames
// later): no video frame comes after the last one, so the wrap / the stop checked on frames never happened and the video just
// ended. The real Player, a fake <video>.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

async function setup() {
  const p = new Player({ settings: { get: (_k, d) => d }, backend: {} }), { el, on } = fakeVideo();
  let frame = null;
  el.requestVideoFrameCallback = (f) => { frame = f; return 1; }; el.cancelVideoFrameCallback = () => {};
  p.attach(el); p.load({ path: 'C:/v/a.mp4', url: 'http://fake/a.mp4', fps: 30, frameCount: 300, durationMs: 10200 });   // 10 s of picture, 10.2 s of sound
  await settle(); on.loadedmetadata();
  const show = (k) => { el._t = k / 30; frame(0, { mediaTime: k / 30, presentedFrames: k, expectedDisplayTime: performance.now() }); };
  const land = async () => { on.seeked(); await wait(150); await settle(); };
  const end = async () => { el._t = 10.2; el.paused = true; on.pause(); on.ended(); await settle(); };   // what a browser fires at the end
  return { p, el, on, show, land, end };
}

test('a loop that ends with the video goes round', async () => {
  const { p, el, show, land, end } = await setup();
  p.seek(5000); await land();
  p.setLoop({ t0: 5000, t1: 10200 });
  p.play(); await settle();
  for (let k = 295; k < 300; k++) show(k);
  await end(); await land(); await land();   // the snap to the last frame, then the seek
  assert.ok(p.playing, 'it stopped at the end of the video');
  assert.ok(Math.abs(p.timeMs - 5000) < 40, `the playhead is at ${p.timeMs}, not at the loop's start`);
  assert.equal(el.plays, 2);
});

test('a preroll that runs into the end comes back to the playhead', async () => {
  const { p, show, land, end } = await setup();
  p.seek(9500); await land();
  p.playAround(1500, 1500); await land();
  assert.ok(p.playing);
  for (let k = 295; k < 300; k++) show(k);
  await end(); await land(); await land();   // the snap to the last frame, then the seek
  assert.equal(p.playing, false);
  assert.ok(Math.abs(p.timeMs - 9500) < 40, `the playhead is at ${p.timeMs}, not back at 9500`);
});

test('the end with a loop elsewhere, or none, just stops', async () => {
  for (const loop of [null, { t0: 1000, t1: 2000 }]) {
    const { p, el, show, land, end } = await setup();
    p.seek(9000); await land(); p.play(); await settle(); p.setLoop(loop);
    for (let k = 295; k < 300; k++) show(k);
    await end();
    assert.equal(p.playing, false); assert.equal(el.plays, 1);
  }
});

// paw-8cr0 (bug hunt #45): a CFR file whose audio runs 0.2 s past its last video frame (300 frames at 30 fps, format duration
// 10.2 s): the frame count is the video's (its frame table, else the probe's nb_frames), not the container's length. So the last
// frame is the last picture, a step at the end stays on it, and Space there starts over at frame 0. The probe as media.rs
// parse_probe reads it -> project-logic mediaFrom -> the real Player with a fake <video>.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');
const { mediaFrom } = await import('../src/app/project-logic.js');

const probe = { duration_ms: 10200, has_audio: true, video: { fps: 30, fps_rational: { num: 30, den: 1 }, is_vfr: false, width: 640, height: 360, frame_count: 300, duration_ms: 10000 } };
const times = Array.from({ length: 300 }, (_, k) => (k * 1000) / 30);   // on the grid: no table clock, the count still comes from it

for (const [name, frameCount, backend] of [['the probe\'s frame count', 300, {}], ['the frame table', 0, { frameTimes: async () => times }]]) {
  test(`${name}: last is the last picture; a step past it stays, Space there starts over`, async () => {
    const media = { ...mediaFrom('C:/v/tail.mp4', probe), frameCount, url: 'http://fake/tail.mp4' };
    const p = new Player({ settings: { get: (_k, d) => d }, backend }), { el, on } = fakeVideo();
    p.attach(el); p.load(media); await settle(); on.loadedmetadata();
    assert.equal(p.clock.kind, 'cfr');
    assert.equal(p.frameCount, 300);
    assert.equal(p.last, 299);
    p.seekFrame(299); on.seeked(); await wait(150);
    assert.equal(p.frame, 299);
    p.step(1); on.seeked(); await wait(150);
    assert.equal(p.frame, 299, 'no frame past the video');
    el.sets.length = 0;
    p.play();
    assert.ok(el.sets.length && el.sets[0] * 1000 < 34, `Space at the end seeks to frame 0: ${el.sets}`);
  });
}

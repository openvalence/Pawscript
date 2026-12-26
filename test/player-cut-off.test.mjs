// A half-downloaded .mp4 (its index at the start): the length says 6 s, the frames end at 2 s (0.3.0 bug bash 38). It says so, and a seek
// into the missing part, which the <video> never answers, ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');
const { mediaError } = await import('../src/features/video/transport.js');

async function open(n, media = {}) {
  const said = [], app = { toast: (m) => said.push(m), settings: { get: (_k, d) => d }, backend: { frameTimes: async () => Array.from({ length: n }, (_, k) => (k * 1000) / 24) } };
  const p = new Player(app), { el, on } = fakeVideo();
  p.attach(el);
  p.load({ path: 'C:/v/clip.mp4', url: 'http://fake/clip.mp4', name: 'clip.mp4', fps: 24, isVfr: false, durationMs: 6000, frameCount: 144, framesExact: true, width: 640, height: 360, ...media });
  await settle(); on.loadedmetadata();
  return { p, said };
}

test('a cut-off file says where it ends; a whole one, one with longer sound and a trimmed one say nothing', async () => {
  assert.deepEqual((await open(49)).said, ['clip.mp4 is cut off: the picture ends at 0:02.042 of 0:06.000. Download or copy it again']);
  assert.deepEqual((await open(144)).said, []);
  assert.deepEqual((await open(49, { frameCount: 49 })).said, [], 'the sound is longer than the picture');
  assert.deepEqual((await open(49, { durationMs: 2042 })).said, [], 'a phone trim: the index keeps frames the file does not show');
  assert.deepEqual((await open(49, { frameCount: 80 })).said, [], 'a trim with longer sound: 31 hidden frames do not fill the 4 s');
  assert.deepEqual((await open(49, { framesExact: undefined })).said, [], 'an .mkv: its count is a guess');
});

test('a seek into the missing part ends', async () => {
  const { p } = await open(49);
  const seek = p.seek(4000);
  assert.equal(p.seeking, true);
  await Promise.race([seek, wait(4000)]);
  assert.equal(p.seeking, false);
  assert.match(mediaError(3, { shown: true, cut: true }).message, /^The file is cut off here/, 'not the graphics driver');
});

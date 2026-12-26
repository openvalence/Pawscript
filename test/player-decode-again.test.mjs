// paw-xlaxt: a decode error in a video that was showing: the graphics driver restarting takes the decoder with it, so the video is
// loaded again where the playhead is; only one that fails there again gets the error card, which then does not blame the file alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle, wait, fakeVideo } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');

function make() {
  const p = new Player({ backend: { stat: async () => ({ exists: true, size: 9 }), transcodePreview() {} } });
  const { el, on } = fakeVideo(); let loads = 0;
  el.load = () => { loads++; el.error = null; };
  p.load({ url: 'x://a', path: 'C:/v/a.mp4', fps: 30, durationMs: 10_000, width: 640, height: 360 });
  p.attach(el);
  const fail = (code = 3) => { el.error = { code, message: '' }; on.error(); };
  return { p, el, on, fail, loads: () => loads };
}

test('a video that was showing is loaded again at the playhead, and shows no error', async () => {
  const { p, el, on, fail, loads } = make();
  on.loadedmetadata(); on.loadeddata?.();
  p.timeMs = 4000; p.frame = 120;
  const n = loads();
  fail();
  await wait(500); await settle();
  assert.equal(loads(), n + 1); assert.equal(p.error, null);
  assert.ok(Math.abs(el.sets.at(-1) - 4) < 0.05, 'at the playhead: ' + el.sets.at(-1));
  p.detach();
});

test('one that keeps failing there gets the card after two tries, with both possible causes', async () => {
  const { p, on, fail, loads } = make();
  on.loadedmetadata(); on.loadeddata?.();
  const n = loads();
  fail(); await wait(500); on.loadedmetadata(); on.loadeddata?.();   // some files show a picture and fail right after it
  fail(); await wait(2300); on.loadedmetadata();
  assert.equal(loads(), n + 2);
  fail(); await settle();
  assert.equal(loads(), n + 2);
  assert.equal(p.error?.code, 3); assert.match(p.error.message, /graphics driver/); assert.match(p.error.message, /damaged/);
  p.detach();
});

test('a file that never showed a picture, and another kind of error, are told at once', async () => {
  for (const [shown, code] of [[false, 3], [true, 4]]) {
    const { p, on, fail, loads } = make();
    if (shown) { on.loadedmetadata(); on.loadeddata?.(); }
    const n = loads();
    fail(code); await settle();
    assert.equal(p.error?.code, code); assert.doesNotMatch(p.error.message, /graphics driver/); assert.equal(loads(), n);
    p.detach();
  }
});

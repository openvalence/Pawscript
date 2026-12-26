import test from 'node:test';
import assert from 'node:assert/strict';
import { pollFrames, openGlFirst } from '../src/lib/frame-callbacks.js';

test('one call per frame shown while it plays, one per landed seek at rest, none while seeking, after a cancel or for the same frame', () => {
  let q = new Map(), n = 0, clock = 0;
  const tick = () => { const now = (clock += 16), run = q; q = new Map(); for (const f of run.values()) f(now); };
  const V = function () {}; pollFrames(V.prototype, (f) => (q.set(++n, f), n), (id) => q.delete(id));
  const v = Object.assign(new V(), { currentTime: 0, paused: true, seeking: false, readyState: 0, total: 0, videoWidth: 960, videoHeight: 540 });
  V.prototype.getVideoPlaybackQuality = function () { return { totalVideoFrames: this.total }; };
  const got = [], again = (now, m) => { got.push([m.mediaTime, m.presentedFrames]); v.requestVideoFrameCallback(again); };
  v.requestVideoFrameCallback(again);
  tick(); assert.deepEqual(got, [], 'no picture yet');
  v.readyState = 4; tick(); tick(); assert.deepEqual(got, [[0, 1]], 'the first frame, once');
  v.paused = false; v.currentTime = 0.034; v.total = 1; tick(); v.currentTime = 0.05; tick(); v.currentTime = 0.068; v.total = 2; tick();
  assert.deepEqual(got.slice(1), [[0.034, 2], [0.068, 3]], 'the clock moved between them, the picture did not');
  v.paused = true; v.seeking = true; v.currentTime = 5; tick(); assert.equal(got.length, 3);
  v.seeking = false; tick(); tick(); assert.deepEqual(got.slice(3), [[5, 4]]);
  let two = 0; const id = v.requestVideoFrameCallback(() => two++); v.requestVideoFrameCallback(() => two++); v.cancelVideoFrameCallback(id);
  v.currentTime = 6; tick(); assert.deepEqual([two, got.length], [1, 5], 'the canceled one is not called; the others share the frame');
});

test('the frame decoder stays where WebGL opens, and goes where it does not', () => {
  const win = (gl) => ({ VideoDecoder: class {}, document: { createElement: () => ({ getContext: () => gl }) } });
  let lost = 0; const a = win({ getExtension: () => ({ loseContext: () => lost++ }) }), b = win(null);
  openGlFirst(a); openGlFirst(b);
  assert.deepEqual([typeof a.VideoDecoder, lost, 'VideoDecoder' in b], ['function', 1, false]);
});

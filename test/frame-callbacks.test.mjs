import test from 'node:test';
import assert from 'node:assert/strict';
import { pollFrames, watchFrames, openGlFirst } from '../src/lib/frame-callbacks.js';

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

test('the engine\'s own calls while they come; a video that plays on without one is polled, with what still waits', () => {
  const engine = () => { const V = function () {}, q = new Map(); let n = 0; V.prototype.requestVideoFrameCallback = (f) => (q.set(++n, f), n); V.prototype.cancelVideoFrameCallback = (id) => q.delete(id); return { V, q }; };
  const watch = (V) => { let look, stopped = 0, polled = 0; watchFrames(V.prototype, (p) => { polled++; p.requestVideoFrameCallback = function (f) { this.got = f; }; }, (f) => (look = f, 1), () => stopped++); return { look: () => look(), get stopped() { return stopped; }, get polled() { return polled; } }; };
  const a = engine(), own = a.V.prototype.requestVideoFrameCallback, w = watch(a.V), v = Object.assign(new a.V(), { currentTime: 0, paused: false });
  let got = 0; v.requestVideoFrameCallback(() => got++); [...a.q.values()][0](1, {});
  assert.deepEqual([got, w.stopped, a.V.prototype.requestVideoFrameCallback === own], [1, 1, true], 'they come: no watch left');

  const b = engine(), x = watch(b.V), u = Object.assign(new b.V(), { currentTime: 4, paused: true }), fn = () => {};
  u.requestVideoFrameCallback(fn); u.currentTime = 9; x.look(); assert.equal(x.polled, 0, 'a seek at rest is no playing');
  u.paused = false; u.currentTime = 9.2; x.look(); assert.equal(x.polled, 0);
  u.currentTime = 9.3; x.look(); assert.deepEqual([x.polled, u.got === fn, b.q.size], [1, true, 0]);
});

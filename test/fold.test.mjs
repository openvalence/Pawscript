// Fold held frames (lib/fold.js, the Player's fold, lane.js navGridOf): with it on, the playhead (seek, scrub, drag), frame steps and
// snapping land only on frames with a new drawing; off, everything is as before. Nothing is retimed: the clock and length stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeVideo, settle, wait } from './player-harness.mjs';
const { drawingsOf, foldedFrame, foldedStep, foldGrid } = await import('../src/lib/fold.js');
const { makeClock } = await import('../src/features/video/frames.js');
const { frameStartOf, nearestFrameTime, frameStep, navGridOf, gridOf } = await import('../src/lib/lane.js');
const { snapFrame, snapTime } = await import('../src/features/lanes/geom.js');
const cmdlogic = await import('../src/features/lanes/cmdlogic.js');
const { Player } = await import('../src/features/video/player.svelte.js');
const { mediaFrom } = await import('../src/app/project-logic.js');

const clock = makeClock({ fps: 30, durationMs: 10000, count: 300 });
const T = (k) => Math.round(clock.timeOf(k));
const TWOS = Int32Array.from({ length: 150 }, (_, i) => 2 * i);
const THREES = Int32Array.from({ length: 100 }, (_, i) => 3 * i);
const MIXED = Int32Array.from([0, 2, 5, 7, 10, 11, 12, 15]);   // twos, threes, ones in one shot

test('drawingsOf: new frames of a pass -> sorted unique indices, frame 0 always', () => {
  const times = [0, 33.3, 66.7, 100, 133.3, 166.7], isNew = [0, 0, 1, 0, 1, 1];
  assert.deepEqual([...drawingsOf(times, isNew, (t) => clock.frameAt(t))], [0, 2, 4, 5]);
  assert.deepEqual([...drawingsOf([T(4), T(2)], null, (t) => clock.frameAt(t))], [0, 2, 4]);
});

test('foldedFrame / foldedStep: twos, threes, mixed', () => {
  assert.equal(foldedFrame(5, TWOS), 4);
  assert.equal(foldedFrame(4, TWOS), 4);
  assert.equal(foldedFrame(8, THREES), 6);
  assert.equal(foldedStep(4, 1, TWOS), 6);
  assert.equal(foldedStep(6, -1, THREES), 3);
  assert.equal(foldedStep(9, 1, THREES), 12);
  assert.equal(foldedStep(5, 1, MIXED), 7);
  assert.equal(foldedStep(7, 1, MIXED), 10);
  assert.equal(foldedStep(10, 1, MIXED), 11);
  assert.equal(foldedStep(15, 1, MIXED), 15, 'the last drawing stays');
  assert.equal(foldedStep(0, -1, MIXED), 0);
  assert.equal(foldedStep(16, -2, MIXED), 11, 'from a held frame: its drawing, then on');
  assert.equal(foldedStep(2, 10, TWOS), 22, 'Page Down: 10 drawings');
});

test('the lane helpers on a fold grid land on drawings (mixed)', () => {
  const g = foldGrid(clock, MIXED);
  assert.equal(frameStartOf(T(6), g), T(5), 'structure: the drawing on screen');
  assert.equal(frameStartOf(T(9) + 10, g), T(7));
  assert.equal(nearestFrameTime(T(6), g), T(5));
  assert.equal(nearestFrameTime(T(9), g), T(10));
  assert.equal(snapFrame(T(6) - 5, g), T(5), 'points: the nearest drawing');
  assert.equal(snapFrame(T(4) - 5, g), T(5));
  assert.equal(snapFrame(T(13) + 20, g), T(15));
  assert.deepEqual(snapTime(T(8), g, [], 0), { t: T(7), target: false });
  assert.equal(frameStep(T(7), g, 1), T(10), 'a drag limit / nudge: the next drawing');
  assert.equal(frameStep(T(10), g, -1), T(7));
  assert.equal(cmdlogic.frameStep(T(2), 1, g), T(5), 'the nudge keys');
  assert.equal(cmdlogic.frameStep(T(5), -1, g), T(2));
  assert.equal(cmdlogic.pointTime(T(3) + 3, { frameMs: g }), T(2), 'a new point at the playhead');
});

test('off: navGridOf is the player clock, the helpers as before', () => {
  const p = { clock, frameMs: clock.frameMs };
  assert.equal(navGridOf(p), gridOf(p));
  assert.equal(snapFrame(T(6) + 5, navGridOf(p)), T(6));
  assert.equal(navGridOf({ ...p, foldGrid: foldGrid(clock, TWOS) }).fold, true);
});

const probe = { duration_ms: 10000, has_audio: false, video: { fps: 30, fps_rational: { num: 30, den: 1 }, is_vfr: false, width: 640, height: 360, frame_count: 300, duration_ms: 10000 } };
async function player() {
  const p = new Player({ settings: { get: (_k, d) => d }, backend: {} }), { el, on } = fakeVideo();
  p.attach(el); p.load({ ...mediaFrom('C:/v/anim.mp4', probe), frameCount: 300, url: 'http://fake/anim.mp4' }); await settle(); on.loadedmetadata();
  return { p, el, on };
}
const land = async (on) => { on.seeked(); await wait(150); };

test('player, fold on (threes): steps, seeks, scrubs and snap land on drawings; the clock and length stay', async () => {
  const { p, on } = await player();
  const before = { count: p.clock.count, dur: p.durationMs, frameMs: p.frameMs };
  p.setFold(Array.from(THREES, (k) => p.clock.timeOf(k)));
  assert.deepEqual({ count: p.clock.count, dur: p.durationMs, frameMs: p.frameMs }, before, 'nothing retimed');
  p.seekFrame(4); await land(on);
  assert.equal(p.frame, 3, 'a held frame -> its drawing');
  p.step(1); await land(on);
  assert.equal(p.frame, 6, 'next frame = next drawing');
  p.step(-1); await land(on);
  assert.equal(p.frame, 3);
  p.seek(T(10) + 7, { exact: true }); await land(on);
  assert.equal(p.frame, 9, 'a click lands on the drawing shown');
  assert.equal(p.playheadMs, T(9), 'the playhead rests on its start');
  p.scrub(T(14) + 3);
  assert.equal(p.heldFrame, -1);
  await wait(200); await land(on);
  assert.equal(p.frame, 12, 'a scrub lands on a drawing');
  assert.equal(p.playheadMs, T(12));
  assert.equal(p.snap(T(17)), T(18), 'snap: the nearest drawing');
  assert.equal(p.snap(T(16)), T(15));
});

test('player, fold off: as before', async () => {
  const { p, on } = await player();
  p.setFold(Array.from(THREES, (k) => p.clock.timeOf(k)));
  p.setFold(null);
  assert.equal(p.foldGrid, null);
  p.seekFrame(4); await land(on);
  assert.equal(p.frame, 4);
  p.step(1); await land(on);
  assert.equal(p.frame, 5);
  assert.equal(p.snap(T(17)), T(17));
  p.seek(T(10) + 7, { exact: true }); await land(on);
  assert.equal(p.playheadMs, T(10) + 7, 'a smooth click rests between frames');
});

test('the fold store: Fold on runs the pixel pass over the whole video; off lets go', async () => {
  const { foldOf, drawTimes } = await import('../src/features/timeline/fold.svelte.js');
  const { adoptTracking } = await import('../src/features/tracking/tracking.svelte.js');
  const { p } = await player();
  const store = new Map([['timeline.foldHeld', true]]);
  const app = { settings: { get: (k, d) => (store.has(k) ? store.get(k) : d) }, doc: { media: { path: 'C:/v/anim.mp4' } }, player: p, toast() {} };
  const t = Array.from({ length: 300 }, (_, k) => p.clock.timeOf(k)), isNew = t.map((_, k) => +(k % 2 === 0));
  assert.deepEqual(drawTimes({ t: [0, 1, 2], held: { new: [1, 1, 1], ratio: 0 } }), [], 'nothing held: no fold');
  const asked = [];
  adoptTracking(app, { job: async (cmd, req) => { asked.push([cmd, req.start_ms]); return { result: { t, held: { new: isNew, ratio: 0.5 } } }; } });
  const f = foldOf(app);
  f.apply(); await wait(0); f.apply();
  assert.deepEqual(asked, [['pixel_pass', 0]], 'one pass');
  assert.equal(p.fold.length, 150, 'twos: every other frame');
  assert.equal(p.snap(T(3) + 5), T(4));
  store.set('timeline.foldHeld', false); f.apply();
  assert.equal(p.fold, null);
  assert.equal(p.snap(T(3) + 5), T(3));
});

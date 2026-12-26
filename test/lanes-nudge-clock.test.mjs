// paw-8cr0 (bug hunt #47): Left / Right on a selection with frame snap on steps on the player's clock (paw-kxz4), not on an
// n x frameMs grid from 0: on an owner-style frame table (first frame 66 ms in, a dropped frame) each nudge goes from one real
// frame start to the next, across the dropped frame too. The real lanes commands, lanes state and Player.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFGRID, fakeVideo, settle } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');
const cmds = (await import('../src/features/lanes/commands.js')).default;

async function setup(K) {
  const store = new Map([['edit.snapFrames', true]]);
  const app = { settings: { get: (k, d) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) }, backend: { frameTimes: async () => OFFGRID.times }, toast() {} };
  const p = (app.player = new Player(app)), { el, on } = fakeVideo();
  p.attach(el);
  p.load({ path: 'C:/v/offgrid.mp4', url: 'http://fake/src.mp4', name: 'offgrid.mp4', ...OFFGRID, times: undefined });
  await settle(); on.loadedmetadata();
  assert.equal(p.clock.kind, 'table');
  const start = (k) => Math.round(p.clock.timeOf(k));
  app.durationMs = OFFGRID.durationMs;
  app.doc = { activeAxis: 'stroke', axes: { stroke: [{ at: 0, pos: 0 }, { at: start(K), pos: 90 }, { at: 9900, pos: 10 }] }, selection: { axis: 'stroke', ats: new Set([start(K)]) }, media: { path: 'C:/v/offgrid.mp4' }, fx: [] };
  app.transact = (_l, f) => f();
  app.edit = (_l, axis, s) => { app.doc.axes[axis] = s; };
  app.select = (ats, axis) => { app.doc.selection = { axis, ats: new Set(ats) }; };
  const walk = (id, n) => Array.from({ length: n }, () => { cmds.find((c) => c.id === id).run(app); return [...app.doc.selection.ats][0]; });
  return { p, start, walk };
}

for (const K of [10, 37, 100]) test(`a frame nudge goes from one real frame start to the next (from frame ${K})`, async () => {
  const { start, walk } = await setup(K);
  assert.deepEqual(walk('lanes.nudgeRight', 4), [1, 2, 3, 4].map((i) => start(K + i)));
  assert.deepEqual(walk('lanes.nudgeLeft', 4), [3, 2, 1, 0].map((i) => start(K + i)));
});

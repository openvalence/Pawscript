// paw-8cr0 (bug hunt #51): a script with no video, hover scrub on: the playhead the lanes draw while hovering is the one a number
// key places the point at (Player.scrub moves the timer clock), and after the pointer leaves the drawn playhead is the real one.
// The real Player (no media: the timer clock), LaneStack's hoverMove / pointerleave lines, lane.js headMs and lanes.point5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { settle } from './player-harness.mjs';
const { Player } = await import('../src/features/video/player.svelte.js');
const { headMs } = await import('../src/lib/lane.js');
const cmds = (await import('../src/features/lanes/commands.js')).default;

test('no video: hovering a lane moves the playhead the points use; leaving keeps drawn and real together', async () => {
  const store = new Map([['edit.snapFrames', true]]);
  const app = { settings: { get: (k, d) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) }, backend: {}, toast() {} };
  const p = (app.player = new Player(app));
  p.setDuration(60000); app.durationMs = 60000;
  await p.seek(1000);
  app.doc = { activeAxis: 'stroke', axes: { stroke: [{ at: 0, pos: 0 }] }, selection: { axis: 'stroke', ats: new Set() }, media: null, fx: [] };
  app.transact = (_l, f) => f(); app.edit = (_l, axis, s) => { app.doc.axes[axis] = s; }; app.select = (ats, axis) => { app.doc.selection = { axis, ats: new Set(ats) }; };
  // LaneStack.svelte hoverMove with the pointer at 30 s
  const c0 = 30000; p.scrubPxMs = 10; p.scrubTime = c0; p.scrub(c0);
  await settle();
  const drawn = headMs(p);
  assert.equal(drawn, c0);
  cmds.find((c) => c.id === 'lanes.point5').run(app);
  const placed = app.doc.axes.stroke.find((a) => a.pos === 50)?.at;
  assert.ok(Math.abs(placed - drawn) <= 34, `the point went to ${placed}, the playhead was drawn at ${drawn}`);
  // LaneStack.svelte onpointerleave
  p.scrubTime = null; p.scrubEnd();
  assert.equal(headMs(p), p.playheadMs, 'after the pointer leaves the lanes draw the real playhead');
  // a frame scrub (a held step, a Shift drag) lands on that frame
  p.scrub(0, { frame: 90 });
  assert.equal(p.frame, 90);
  assert.equal(headMs(p), Math.round(p.clock.timeOf(90)));
});

// paw-8cr0 (bug hunt #96): the Inspector's frame numbers (a point's Frame field, the Playhead Frame) and the 'f120' syntax of its
// time fields / Go to count on the player's clock (lane.js grid: the frame table of an owner clip, paw-kxz4), with the clock's own
// rule (the frame CONTAINING a time), so they name the frame the transport and the ruler name. A length ('f3' in Shift) stays
// frames x the average frame length.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeClock, offGridTable } from '../src/features/video/frames.js';
import { msToFrame, frameToMs, parseTime } from '../src/features/inspector/logic.js';

// 29.97, the first frame 66.7 ms in, one dropped frame (frame 50's picture missing)
const F = 1001 / 30, pts = [];
for (let k = 0; k < 1200; k++) if (k !== 50) pts.push(66.733 + k * F);
const cfr = makeClock({ fps: '30000/1001', durationMs: 40100 });
const table = makeClock({ times: offGridTable(pts, cfr), durationMs: 40100 });

test('frame table: the Playhead Frame and a point\'s Frame field name the transport\'s frame', () => {
  for (const k of [0, 1, 49, 50, 120, 1000]) {
    const timeMs = Math.round(table.timeOf(k));   // player #present: the frame's start, rounded
    assert.equal(msToFrame(timeMs, table), k, `Inspector Frame ${msToFrame(timeMs, table)}, Transport frame ${k}`);
    assert.equal(table.frameAt(frameToMs(k, table)), k, `Frame field ${k} -> ${frameToMs(k, table)} ms`);
  }
});

test('frame table: f120 / 120f lands on Transport frame 120; +f2 / -f2 move two of its frames', () => {
  assert.equal(table.frameAt(parseTime('f120', { grid: table })), 120);
  assert.equal(table.frameAt(parseTime('120f', { grid: table })), 120);
  const base = Math.round(table.timeOf(48)) + 5;   // a point 5 ms into frame 48
  assert.equal(table.frameAt(parseTime('+f2', { grid: table, base })), 50);
  assert.equal(table.frameAt(parseTime('-f2', { grid: table, base })), 46);
  assert.equal(parseTime('+500', { grid: table, base: 1000 }), 1500, 'ms stay ms');
});

test('CFR 29.97: a point inside frame 1 (55 ms) shows Frame 1, as the ruler does', () => {
  assert.equal(msToFrame(55, cfr), cfr.frameAt(55));
  assert.equal(msToFrame(55, 1001 / 30), 1, 'a frame length is a CFR clock from 0');
  assert.equal(frameToMs(30, 1000 / 30), 1000);
});

test('a length (the Shift dialog, Fix): f3 is three average frames', () => {
  assert.equal(parseTime('f3', { fps: 30 }), 100);
});

test('Quantize to frames at the live frame length snaps onto the frame table\'s real frame starts; a length typed in stays its grid', async () => {
  const { computeScope } = await import('../src/features/inspector/actions.js');
  const { OPS } = await import('../src/lib/edit/index.js');
  const q = OPS.find((o) => o.id === 'quantize');
  const at = Math.round(table.timeOf(600)) + 3;
  const app = { doc: { axes: { stroke: [{ at: 0, pos: 0 }, { at, pos: 50 }, { at: 39000, pos: 0 }] }, activeAxis: 'stroke', selection: { axis: 'stroke', ats: new Set([at]) }, range: null, ghosts: [] },
    player: { timeMs: 0, frameMs: table.frameMs, clock: table } };
  const fm = Math.round(table.frameMs * 1000) / 1000;   // the inspector's live default (state.svelte.js dynamic)
  const moved = (params) => computeScope(app, q, params, 'selection').results[0].script.find((a) => a.pos === 50).at;
  assert.equal(moved({ frameMs: fm, origin: 0 }), Math.round(table.timeOf(600)), 'on frame 600\'s start');
  assert.equal(moved({ frameMs: 40, origin: 0 }), Math.round(at / 40) * 40, 'his own frame length: his grid');
});

test('Quantize on the clock: points past the last video frame (an audio tail) keep their own frames, nothing merges', async () => {
  const { computeScope } = await import('../src/features/inspector/actions.js');
  const { OPS } = await import('../src/lib/edit/index.js');
  const q = OPS.find((o) => o.id === 'quantize');
  const clock = makeClock({ fps: 30, durationMs: 10200, count: 300 });   // 300 video frames, a 10.2 s container
  const pts = [{ at: 9000, pos: 0 }, { at: 9980, pos: 100 }, { at: 10040, pos: 0 }, { at: 10110, pos: 100 }, { at: 10190, pos: 0 }];
  const app = { doc: { axes: { stroke: pts }, activeAxis: 'stroke', selection: { axis: 'stroke', ats: new Set(pts.map((a) => a.at)) }, range: null, ghosts: [] },
    player: { timeMs: 0, frameMs: clock.frameMs, clock } };
  const out = computeScope(app, q, { frameMs: Math.round(clock.frameMs * 1000) / 1000, origin: 0 }, 'selection').results[0].script;
  assert.deepEqual(out.map((a) => a.at), [9000, 9967, 10033, 10100, 10200]);
  const tail = makeClock({ times: [0, 40, 80, 120], durationMs: 160 });   // a frame table: past its end, whole average frames
  app.player.clock = tail; app.player.frameMs = tail.frameMs;
  app.doc.axes.stroke = [{ at: 150, pos: 0 }, { at: 210, pos: 100 }];
  app.doc.selection = { axis: 'stroke', ats: new Set([150, 210]) };
  assert.deepEqual(computeScope(app, q, { frameMs: tail.frameMs, origin: 0 }, 'selection').results[0].script.map((a) => a.at), [160, 200]);
});

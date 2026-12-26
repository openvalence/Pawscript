// paw-ew28f, owner 2026-12-26: "could there be a way to make each stroke match the shape? big little, without locking a speed, or time or
// anything else", "the 3rd one, with the little bump is flawless, I'd want that across all". lib/match-strokes.js through lib/fx.js applyFx.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bigTurns, strokeShape, matchFx } from '../src/lib/match-strokes.js';
import { applyFx } from '../src/lib/fx.js';

const S = (l) => l.map(([at, pos]) => ({ at, pos }));
// his run, 2026-12-26 (the first strokes, numbers only): the third bottom bounces, 0 6 1
const HIS = S([[66, 0], [1150, 100], [1365, 93], [1964, 0], [2257, 0], [3616, 100], [3886, 86], [4282, 0], [4982, 13], [5982, 100], [6209, 93], [6691, 0], [6897, 6], [7151, 1], [8385, 100], [8544, 93], [9002, 0], [9700, 80]]);
const C = { minGapMs: 20, maxSpeed: 600 }, turns = (s) => bigTurns(s, 0, 10000).filter((x) => !x.end).map((x) => [x.at, x.pos]);
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, `${a} is not ${b} (within ${d})`);

test('the big turns: where the line arrives, a bounce at the bottom is none', () => {
  assert.deepEqual(turns(HIS), [[1150, 100], [1964, 0], [3616, 100], [4282, 0], [5982, 100], [6691, 0], [8385, 100], [9002, 0]]);
  // the second dip is the deeper one: the bottom is still where it arrives first, as deep as it gets
  assert.deepEqual(bigTurns(S([[0, 90], [500, 4], [620, 12], [760, 0], [1500, 90], [2000, 10]]), 0, 2000).filter((x) => !x.end).map((x) => [x.at, x.pos]), [[500, 0], [1500, 90]]);
});
test('every stroke gets the bounce, over its own time and travel; no big turn moves', () => {
  const m = strokeShape(HIS, 6700), out = matchFx(HIS, 0, 9100, { ...m, timing: 'shape' }, C);
  assert.equal(m.at, 6691);
  assert.deepEqual(turns(out), turns(HIS));
  for (const [b, top] of [[1964, 3616], [4282, 5982], [6691, 8385]]) {
    const k = out.findIndex((q) => q.at === b), D = top - b;
    assert.deepEqual([out[k + 1].pos, out[k + 2].pos, out[k + 3].at], [6, 1, top]);
    near((out[k + 1].at - b) / D, 206 / 1694, 0.01); near((out[k + 2].at - b) / D, 460 / 1694, 0.01);
  }
  assert.deepEqual(out.filter((q) => q.at >= 6691 && q.at <= 8385), HIS.filter((q) => q.at >= 6691 && q.at <= 8385), 'the stroke it came from is itself');
});
test('big and little: a small shallow stroke gets a small bounce, an upside-down copy never', () => {
  const s = S([[0, 90], [600, 10], [700, 26], [820, 12], [1500, 90], [1900, 40], [2300, 80], [2600, 50], [3000, 78]]), out = matchFx(s, 0, 3000, { ...strokeShape(s, 600), timing: 'shape' }, C);
  const k = out.findIndex((q) => q.at === 1900);
  assert.deepEqual([out[k].pos, out[k + 1].pos, out[k + 2].pos], [40, 48, 41]);
  assert.ok(out[k + 1].at > 1900 && out[k + 2].at < 2300);
});
test('a stroke whose own motion bounces gets it at that moment; one whose motion shows none, where the shape has it', () => {
  const m = strokeShape(HIS, 6700), t = [], v = [];
  // the motion, upside down and on its own scale: a bounce 150..300 ms after the bottom at 4282, none after 1964
  const line = S([[0, 0], [1150, 100], [1964, 0], [2400, 1], [3616, 100], [4282, 0], [4432, 8], [4582, 3], [5982, 100], [6691, 0], [6897, 9], [7151, 4], [8385, 100], [9200, 0]]);
  for (let x = 0; x < 9200; x += 25) { const k = line.findIndex((q) => q.at > x), a = line[k - 1], b = line[k]; t.push(x); v.push(1 - (a.pos + ((b.pos - a.pos) * (x - a.at)) / (b.at - a.at)) / 250); }
  const out = matchFx(HIS, 0, 9100, m, { ...C, rawMotion: () => ({ t, v }) }), after = (b) => { const k = out.findIndex((q) => q.at === b); return [out[k + 1], out[k + 2]]; };
  near(after(4282)[0].at, 4432, 30); near(after(4282)[1].at, 4582, 30);
  assert.deepEqual(after(4282).map((q) => q.pos), [6, 1], 'as high as the shape says');
  near(after(1964)[0].at, 1964 + 0.1216 * 1652, 2);
  assert.deepEqual(turns(out), turns(HIS));
});
test('as a modifier: its span alone, faded by its amount, muted it is gone; with nothing picked yet the middle stroke gives the shape', () => {
  const m = strokeShape(HIS, 6700), e = { id: 'm', kind: 'match', t0: 3600, t1: 9100, params: { down: m.down, up: m.up, at: m.at, timing: 'shape' } }, out = applyFx(HIS, [e], C);
  assert.deepEqual(out.filter((q) => q.at <= 3500), HIS.filter((q) => q.at <= 3500));
  const k = out.findIndex((q) => q.at === 4282);
  assert.deepEqual([out[k + 1].pos, out[k + 2].pos], [6, 1]);
  assert.deepEqual(applyFx(HIS, [{ ...e, muted: true }], C), HIS);
  assert.notDeepEqual(applyFx(HIS, [{ id: 'n', kind: 'match', t0: 1100, t1: 9100, params: {} }], C), HIS);
});
test('nothing to do: no strokes, no whole stroke at the spot, a fast stroke too short for the bounce', () => {
  assert.equal(strokeShape(S([[0, 50], [900, 52]]), 300), null);
  assert.equal(strokeShape(HIS, 60), null);
  const flat = S([[0, 50], [500, 52], [900, 50]]);
  assert.equal(matchFx(flat, 0, 900, {}, C), flat);
  const quick = S([[0, 90], [90, 10], [180, 90], [270, 10], [360, 90]]), out = matchFx(quick, 0, 360, { down: [], up: [[0.12, 0.06], [0.27, 0.01]], timing: 'shape' }, C);
  assert.ok(out.every((q, i) => !i || q.at - out[i - 1].at >= 20), JSON.stringify(out));
});

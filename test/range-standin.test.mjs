// paw-9h1: a stand-in (a plan row drawn as a dashed fill, no envelope piece) is a hit target: a click on it selects it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { standInAt, yOfPos } from '../src/features/timeline/range-edit.js';

const view = { start: 0, span: 60000 }, w = 1200, h = 64;
const row = (i, t0, t1, o = {}) => ({ i, t0, t1, lo: 40, hi: 80, lo1: 40, hi1: 80, source: 'gap', ...o });
const px = (t) => (t / view.span) * w;

test('standInAt: inside a gap row\'s quad hits it, outside (above, beside) does not', () => {
  const plan = [row(0, 0, 10000), row(1, 10000, 20000, { source: 'tracked', stats: { turns: 5 } })];
  const mid = (yOfPos(h, 80) + yOfPos(h, 40)) / 2;
  assert.equal(standInAt(plan, { pieces: [] }, view, w, h, px(5000), mid), plan[0]);
  assert.equal(standInAt(plan, { pieces: [] }, view, w, h, px(5000), yOfPos(h, 95)), null);   // above the band
  assert.equal(standInAt(plan, { pieces: [] }, view, w, h, px(15000), mid), null);            // a tracked row with an envelope piece is not a stand-in
  assert.equal(standInAt(plan, { pieces: [] }, view, w, h, px(25000), mid), null);            // beside every row
});

test('standInAt: a row under an envelope piece is that piece\'s, not a stand-in', () => {
  const plan = [row(0, 0, 10000)];
  assert.equal(standInAt(plan, { pieces: [{ t0: 0, t1: 10000 }] }, view, w, h, px(5000), yOfPos(h, 60)), null);
});

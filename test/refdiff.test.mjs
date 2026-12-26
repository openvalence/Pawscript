// paw-2wtr / paw-hci9m: hide or diff a reference script. The diff math (lib/analyze/refdiff.js: the reference's median offset
// removed, turns paired within max(75 ms, 2 frames), inversion), the agreement strip it draws, the per-reference toggles (any
// number diffed at once), and that they survive a project save / open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refDiff, diffCounts, countsText, stripSegs, refToggle, tolOf, coverOf, nextRefColor, REF_SERIES, PAIR_MS, OFF_MS } from '../src/lib/analyze/refdiff.js';
import { serialize, parse } from '../src/lib/io/project.js';
import { ghostAxis } from '../src/features/lanes/render.js';
import { refGhost } from '../src/app/project-logic.js';

// the reference: strokes every 500 ms from 1 s (10 / 90). Ours: one stroke left out (6.0-6.5 s), one stroke too many
// (11.17 / 11.33 s), one turn 150 ms late (16.15 s)
const REF = Array.from({ length: 40 }, (_, k) => ({ at: 1000 + k * 500, pos: k % 2 ? 90 : 10 }));
const OURS = REF.filter((p) => p.at !== 6000 && p.at !== 6500).flatMap((p) =>
  p.at === 11000 ? [p, { at: 11170, pos: 60 }, { at: 11330, pos: 30 }] : p.at === 16000 ? [{ at: 16150, pos: p.pos }] : [p]);
const flip = (s) => s.map((p) => ({ at: p.at, pos: 100 - p.pos }));
const shift = (s, ms) => s.map((p) => ({ at: p.at + ms, pos: p.pos }));
const kinds = (d, k) => d.events.filter((e) => e.kind === k).map((e) => e.at);

test('turns paired within max(75 ms, 2 frames); left-overs are missing / extra; a turn 150 ms off is a miss and an extra', () => {
  assert.equal(PAIR_MS, 150); assert.equal(OFF_MS, 75);
  assert.equal(tolOf(0), 75); assert.equal(tolOf(30), 75); assert.equal(tolOf(24), 83); assert.equal(tolOf(12), 167);
  const d = refDiff(OURS, REF);
  assert.equal(d.inverted, false); assert.equal(d.offsetMs, 0);
  assert.deepEqual(kinds(d, 'missing'), [6000, 6500, 16000]);
  assert.deepEqual(kinds(d, 'extra'), [11170, 11330, 16150]);
  assert.deepEqual(diffCounts(d), { matched: 35, missing: 3, extra: 3, medianMs: 0, inverted: false });
  assert.equal(countsText(diffCounts(d)), '35 matched, 3 missing, 3 extra');
  // at 12 fps two frames are 167 ms: the late turn matches
  assert.deepEqual(diffCounts(refDiff(OURS, REF, { fps: 12 })), { matched: 36, missing: 2, extra: 2, medianMs: 0, inverted: false });
});

test('the reference\'s constant offset is removed first: a script 1 frame late (33 ms) or 120 ms late is all matched, the tooltip says by how much', () => {
  for (const ms of [33, 120, -100]) {
    const d = refDiff(shift(REF, ms), REF, { fps: 30 }), c = diffCounts(d);
    assert.equal(d.offsetMs, ms);
    assert.deepEqual([c.matched, c.missing, c.extra, c.medianMs], [38, 0, 0, ms], String(ms));
  }
  assert.equal(countsText(diffCounts(refDiff(shift(REF, 33), REF))), '38 matched, 0 missing, 0 extra, ours 33 ms late');
  assert.equal(countsText(diffCounts(refDiff(shift(REF, -100), REF))), '38 matched, 0 missing, 0 extra, ours 100 ms early');
});

test('review 5: an offset past the 150 ms pairing window is removed too (200 ms, 300 ms early); the strip shows no gaps', () => {
  for (const ms of [200, -300]) {   // past half a stroke (250 ms here) a turn pairs with its neighbor: an alternating script can't tell
    const d = refDiff(shift(REF, ms), REF, { fps: 30 }), c = diffCounts(d);
    assert.equal(d.offsetMs, ms, String(ms));
    assert.deepEqual([c.matched, c.missing, c.extra, d.inverted], [38, 0, 0, false], String(ms));
    assert.equal(stripSegs(d).filter((x) => !x.ok).length, 0);
  }
  const d = refDiff(shift(OURS, 200), REF);
  assert.deepEqual([d.offsetMs, ...['missing', 'extra'].map((k) => kinds(d, k).length)], [200, 3, 3], 'the errors still show');
});

test('review 6: the tooltip keeps "I-O:" whenever the counts are the range\'s, and stays within 60 characters however long the script', () => {
  for (const big of [{ matched: 12345, missing: 1234, extra: 1234, medianMs: -133, inverted: true }, { matched: 123456, missing: 12345, extra: 12345, medianMs: 1333, inverted: true }]) {
    for (const r of [false, true]) {
      const t = countsText(big, r);
      assert.ok(t.length <= 60, `${t.length}: ${t}`);
      assert.equal(t.startsWith('I-O: '), r, t);
    }
  }
  assert.equal(countsText({ matched: 12345, missing: 1234, extra: 1234, medianMs: -133, inverted: true }, true), 'I-O: 12345 ok, 1234 missing, 1234 extra, -133 ms, flipped');
});

test('the counts cover the whole script or the I-O range, never what is on screen; the tooltip stays within 60 characters', () => {
  const d = refDiff(OURS, REF);
  assert.deepEqual(diffCounts(d, 5000, 12000), { matched: 13, missing: 2, extra: 2, medianMs: 0, inverted: false });
  assert.equal(countsText(diffCounts(d, 5000, 12000), true), 'I-O: 13 matched, 2 missing, 2 extra');
  assert.equal(diffCounts(d, 30000, 40000).medianMs, null);
  const big = { matched: 4321, missing: 321, extra: 321, medianMs: -321, inverted: true };
  assert.ok(countsText(big, true).length <= 60, countsText(big, true));
});

test('a fully inverted reference is diffed flipped and the strip says "flipped": the same counts as the upright one', () => {
  const d = refDiff(OURS, flip(REF)), c = diffCounts(d);
  assert.equal(d.inverted, true);
  assert.deepEqual(c, { matched: 35, missing: 3, extra: 3, medianMs: 0, inverted: true });
  assert.match(countsText(c), /, flipped$/);
  assert.equal(refDiff(REF.slice(0, 4), flip(REF.slice(0, 4))).inverted, false, 'a few turns only: never called inverted');
  assert.deepEqual(diffCounts(refDiff(REF, REF)), { matched: 38, missing: 0, extra: 0, medianMs: 0, inverted: false });
});

test('the strip: solid where turns agree, a gap around each missing / extra turn, nothing where the reference has no points', () => {
  const d = refDiff(OURS, REF), segs = stripSegs(d);
  assert.equal(segs[0].t0, 1000); assert.equal(segs.at(-1).t1, 20500);
  const gaps = segs.filter((s) => !s.ok);
  assert.deepEqual(gaps.map((s) => s.ats), [[6000, 6500], [11170, 11330], [16000, 16150]]);
  assert.deepEqual([gaps[0].t0, gaps[0].t1], [5750, 6750], 'a gap runs halfway to the turns either side');
  for (let k = 1; k < segs.length; k++) assert.equal(segs[k].t0, segs[k - 1].t1, 'no holes inside the reference');
  assert.ok(segs.every((s, k) => !k || s.ok !== segs[k - 1].ok), 'neighbors that say the same are merged');
  assert.deepEqual(stripSegs(refDiff(REF, REF)).map((s) => [s.t0, s.t1, s.ok]), [[1000, 20500, true]]);
  // a reference with a 10 s hole: nothing drawn in it, our turns there are not extra
  const holed = [...REF.slice(0, 10), ...shift(REF.slice(10), 10000)], ours = [...REF, ...shift(REF.slice(-10), 10000)];
  assert.deepEqual(coverOf(holed), [[1000, 5500], [16000, 30500]]);
  const dh = refDiff(ours, holed);
  assert.ok(!dh.events.some((e) => e.at > 5500 && e.at < 16000), JSON.stringify(dh.events.filter((e) => e.at > 5500 && e.at < 16000)));
  assert.ok(stripSegs(dh).every((s) => s.t1 <= 5500 || s.t0 >= 16000));
  assert.deepEqual(stripSegs(refDiff(OURS, [])), [], 'an empty reference: no strip');
});

test('toggles: hiding one reference touches nothing else; any number are diffed at once; both survive save / open', () => {
  const run = { id: 'run1', name: 'Run 1', color: 'sky', visible: true, source: { kind: 'tracker' }, script: [] };
  const ref = (id) => ({ id, name: id, color: 'yellow', visible: true, source: { kind: 'reference', path: `C:/x/${id}.funscript`, axis: 'stroke' }, script: [] });
  let g = [run, ref('ref'), ref('ref2')];
  g = refToggle(g, 'ref', 'visible');
  assert.deepEqual(g.map((x) => x.visible), [true, false, true]);
  assert.equal(g[0], run, 'the run is the same object');
  g = refToggle(refToggle(g, 'ref2', 'diff'), 'ref', 'diff');
  assert.deepEqual(g.map((x) => !!x.diff), [false, true, true], 'two references diffed at once');
  assert.equal(g[1].visible, false, 'the diff does not touch the eye');
  g = refToggle(g, 'ref2', 'visible');
  assert.equal(refToggle(g, 'nope', 'visible'), g);
  const back = parse(serialize({ axes: { stroke: [] }, ghosts: g }));
  assert.deepEqual(back.ghosts.map((x) => [x.id, x.visible, !!x.diff, x.color]), [['run1', true, false, 'sky'], ['ref', false, true, 'yellow'], ['ref2', false, true, 'yellow']]);
});

test('each new reference takes the next free series color (theme keys, never a literal), then they cycle', () => {
  const refs = [];
  for (let k = 0; k < REF_SERIES.length + 1; k++) refs.push({ id: 'r' + k, color: nextRefColor(refs), source: { kind: 'reference' } });
  assert.deepEqual(refs.map((r) => r.color), [...REF_SERIES, REF_SERIES[0]]);
  assert.equal(nextRefColor([{ color: 'orange', source: { kind: 'reference' } }, { color: 'green', source: { kind: 'tracker' } }]), 'green', 'runs do not take a reference color');
  assert.ok(!REF_SERIES.includes('sky'), 'never the stroke line\'s own color');
});

test('a reference draws on its own axis: refGhost keeps it in source.axis, ghostAxis reads it (old projects too)', () => {
  assert.equal(ghostAxis(refGhost('C:/x/a.surge.funscript', [], true, 'surge')), 'surge');
  assert.equal(ghostAxis(refGhost('C:/x/a.funscript', [], true)), 'stroke');
  assert.equal(ghostAxis({ id: 'ref', source: { kind: 'reference', axis: 'twist' } }), 'twist');
  assert.equal(ghostAxis({ id: 'run1', axis: 'roll', source: { kind: 'axes', axis: 'roll' } }), 'roll');
  assert.equal(ghostAxis({ id: 'run1', source: { kind: 'tracker' } }), 'stroke');
  assert.equal(ghostAxis({ id: 'x' }), 'stroke');
});

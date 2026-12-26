import test from 'node:test';
import assert from 'node:assert/strict';
import { normMarks, baseSpans, repositions, baseAt, insertBase, moveBoundary, promote, addBase, endBaseAt, clearEnd, addRanged, addMoment, moveMark, resizeMark, setTag, setMode, deleteMark } from '../src/features/timeline/marks.js';
import { base, second, mod, moment } from './timeline-fixtures.mjs';

const D = 20000;
const rows = (spans) => spans.map((s) => [s.tag, s.t0, s.t1, s.split]);

test('baseSpans: a marker runs to the next one; an end leaves a reposition; the same action again is a tracker split', () => {
  const m = normMarks([base('presenting', 0), base('AN1', 4000, { t1: 9000 }), base('AN1', 10000), base('idle', 16000)]);
  assert.deepEqual(rows(baseSpans(m, D)), [['presenting', 0, 4000, false], ['AN1', 4000, 9000, false], ['AN1', 10000, 16000, true], ['idle', 16000, 20000, false]]);
  assert.deepEqual(repositions(m, D), [{ t0: 9000, t1: 10000 }]);
  assert.equal(baseAt(m, 4500, D).tag, 'AN1');
  assert.equal(baseAt(m, 9500, D), null);
});

test('alt: two different acts of one family side by side alternate', () => {
  const m = normMarks([base('presenting', 0), base('spreading', 1000), base('sniffing', 2000), base('AN1', 3000)]);
  assert.deepEqual(baseSpans(m, 5000).map((s) => s.alt), [false, true, false, false]);
});

test('normMarks: garbage never throws and is dropped or clamped', () => {
  const m = normMarks([null, { kind: 'x' }, second('HA1', 100, 100), base('presenting', -3), mod('tied', 0, 500), moment('bogus', 10), base('AN1', 0), base('presenting', 0, { id: 'again' })]);
  assert.deepEqual(m.map((x) => [x.kind, x.tag, x.t0]), [['base', 'presenting', 0]]);
  const ok = normMarks([base('AN1', 0), mod('wiggle', 1, 2)]);
  assert.equal(normMarks(ok), ok);
  assert.equal(new Set(normMarks([base('a', 0, { id: 'x' }), base('b', 5, { id: 'x' })]).map((x) => x.id)).size, 2);
  assert.deepEqual(normMarks([base('a', 0, { t1: 50 }), base('b', 40)]).map((x) => x.t1), [undefined, undefined]);
});

test('moveBoundary clamps: never past a neighbor, never zero length, nothing else moves', () => {
  const m = normMarks([base('presenting', 0), base('AN1', 4000), base('idle', 9000)]);
  const lo = moveBoundary(m, 'baseAN14000', 't0', -500, 40), hi = moveBoundary(m, 'baseAN14000', 't0', 99999, 40);
  assert.equal(lo.find((x) => x.tag === 'AN1').t0, 40);
  assert.equal(hi.find((x) => x.tag === 'AN1').t0, 8960);
  assert.equal(hi.find((x) => x.tag === 'idle').t0, 9000);
  const cut = normMarks([base('a', 0, { t1: 3000 }), base('b', 4000)]);
  assert.equal(moveBoundary(cut, 'basea0', 't1', 99999, 40)[0].t1, undefined);
  assert.equal(moveBoundary(cut, 'basea0', 't1', 0, 40)[0].t1, 40);
  assert.equal(moveBoundary(cut, 'baseb4000', 't0', 2000, 40).find((x) => x.tag === 'a').t1, undefined);
});

test('insertBase resumes the interrupted action; promote makes a secondary the base over its span', () => {
  const got = insertBase([base('AN1', 0)], { t0: 3000, t1: 5000, tag: 'idle' });
  assert.deepEqual(rows(baseSpans(got, 8000)).map((r) => r.slice(0, 3)), [['AN1', 0, 3000], ['idle', 3000, 5000], ['AN1', 5000, 8000]]);
  const p = promote([base('AN1', 0), second('stroking', 2000, 4000)], 'secondstroking2000');
  assert.ok(!p.some((x) => x.kind === 'second'));
  assert.deepEqual(rows(baseSpans(p, 8000)).map((r) => r.slice(0, 3)), [['AN1', 0, 2000], ['stroking', 2000, 4000], ['AN1', 4000, 8000]]);
});

test('edits: add, end, clear, ranged, moment, move, resize, tag, mode, delete; no-ops and refusals are null', () => {
  let m = addBase([], { t0: 0, tag: 'presenting' });
  assert.equal(addBase(m, { t0: 0, tag: 'presenting' }), null);
  m = endBaseAt(m, 3000);
  assert.equal(m[0].t1, 3000);
  assert.equal(endBaseAt(m, 3000), null);
  assert.equal(clearEnd(m, m[0].id)[0].t1, undefined);
  assert.equal(addRanged(m, { kind: 'mod', tag: 'tied', t0: 0, t1: 5 }), null);
  assert.equal(addRanged(m, { kind: 'mod', tag: 'wiggle', t0: 5, t1: 5 }), null);
  const r = addRanged(m, { kind: 'second', tag: 'stroking', t0: 100, t1: 900 }).find((x) => x.kind === 'second');
  assert.equal(r.mode, 'blend');
  const hj = { rw: 'c1', rp: 'penis', gw: 'c2', gp: 'hand', act: 'HA1' };   // a secondary keeps its act's path (Task 4.2); a modifier has none
  assert.deepEqual([addRanged(m, { kind: 'second', tag: 'HA1', path: hj, t0: 100, t1: 900 }).find((x) => x.kind === 'second').path, addRanged(m, { kind: 'mod', tag: 'wiggle', path: hj, t0: 100, t1: 900 }).find((x) => x.kind === 'mod').path], [hj, undefined]);
  assert.equal(addMoment(m, { tag: 'bogus', t0: 1 }), null);
  const mo = addMoment(m, { tag: 'spurt', t0: 1 });
  assert.equal(addMoment(mo, { tag: 'spurt', t0: 1 }), null, 'final review I1: no second spurt on one frame');
  assert.ok(addMoment(mo, { tag: 'tie', t0: 1 }), 'another moment on that frame is fine');
  assert.equal(mo.length, 2);
  assert.equal(moveMark(mo, mo[1].id, -50)[1].t0, 0);
  assert.equal(resizeMark(m, m[0].id, 10, 10), null);
  assert.equal(resizeMark(m, m[0].id, 10, 20)[0].t1, 20);
  assert.equal(setTag(m, m[0].id, { tag: 'idle' })[0].tag, 'idle');
  assert.equal(setTag(mo, mo[1].id, { tag: 'bogus' }), null);
  const s = addRanged(m, { kind: 'second', tag: 'stroking', t0: 100, t1: 900 });
  const sid = s.find((x) => x.kind === 'second').id;
  assert.equal(setMode(s, sid, 'override').find((x) => x.id === sid).mode, 'override');
  assert.equal(setMode(s, sid, 'nope'), null);
  assert.equal(deleteMark(s, sid).length, 1);
  assert.equal(deleteMark(s, 'zzz'), null);
});

test('refusals never lose data: clearEnd on a ranged mark, a squeezed boundary, a move or resize onto a neighbor or below zero', () => {
  const sec = [base('AN1', 0), second('stroking', 100, 900)];
  assert.equal(clearEnd(sec, 'secondstroking100'), null);
  const tight = normMarks([base('a', 0), base('b', 50), base('c', 60)]);
  assert.equal(moveBoundary(tight, 'baseb50', 't0', 55, 40), null);
  assert.equal(moveBoundary(tight, 'baseb50', 't1', 55, 40), null);
  const two = normMarks([base('a', 0), base('b', 500)]);
  assert.equal(moveMark(two, 'baseb500', -500), null);
  assert.equal(resizeMark(two, 'baseb500', 0, 900), null);
  assert.equal(resizeMark(sec, 'secondstroking100', -9, -3), null);
  assert.equal(insertBase(two, { t0: -5, t1: -1, tag: 'x' }), null);
});

// bug hunt F0: an open base's span ends at the next base; a region past a closed base's end resumes nothing (no phantom action over unmarked time)
test('insertBase after a closed base: nothing resumes over the gap (region, promote, old project positioning)', async () => {
  const { oldActions } = await import('../src/features/timeline/old-acts.js');
  const start = () => normMarks([base('presenting', 0), base('stroking', 5000, { t1: 6000 })]);
  const spans = (m) => rows(baseSpans(m, D)).map((r) => r.slice(0, 3));
  assert.deepEqual(spans(insertBase(start(), { t0: 7000, t1: 8000, tag: 'lookdown' })), [['presenting', 0, 5000], ['stroking', 5000, 6000], ['lookdown', 7000, 8000]]);
  assert.deepEqual(spans(insertBase(start(), { t0: 5500, t1: 6000, tag: 'lookdown' })), [['presenting', 0, 5000], ['stroking', 5000, 5500], ['lookdown', 5500, 6000]]);
  assert.deepEqual(spans(promote([...start(), second('licking', 7000, 8000)], 'secondlicking7000')), [['presenting', 0, 5000], ['stroking', 5000, 6000], ['licking', 7000, 8000]]);
  const { marks } = oldActions([], [{ kind: 'act', t0: 0, t1: 5000, tags: ['oral'] }, { kind: 'act', t0: 5000, t1: 6000, tags: ['anal', 'penetration'] },
    { kind: 'positioning', t0: 6000, t1: 7000 }, { kind: 'act', t0: 8000, t1: 9000, tags: ['anal', 'penetration'] }]);
  assert.deepEqual(baseSpans(marks, D).map((s) => [s.t0, s.t1]), [[0, 5000], [5000, 6000], [6000, 7000], [8000, 9000]]);
});

// bug hunt F1: an action added inside a base keeps the owner's End (and the reposition after it); on the base's own t0 it changes the action only
test('addBase inside an ended base keeps its end; on its t0 it keeps the end and the range / tease', () => {
  const m = normMarks([base('presenting', 0), base('stroking', 5000, { t1: 6000, range: { lo: 10, hi: 80 }, tease: 0.3 }), base('lookdown', 8000)]);
  const mid = addBase(m, { t0: 5500, tag: 'licking' });
  assert.deepEqual(rows(baseSpans(mid, D)).map((r) => r.slice(0, 3)), [['presenting', 0, 5000], ['stroking', 5000, 5500], ['licking', 5500, 6000], ['lookdown', 8000, 20000]]);
  assert.deepEqual(repositions(mid, D), [{ t0: 6000, t1: 8000 }], 'the hatched gap stays');
  const same = addBase(m, { t0: 5000, tag: 'licking' }).find((x) => x.kind === 'base' && x.t0 === 5000);
  assert.deepEqual([same.tag, same.t1, same.range, same.tease], ['licking', 6000, { lo: 10, hi: 80 }, 0.3]);
  assert.equal(addBase(m, { t0: 7000, tag: 'licking' }).find((x) => x.t0 === 7000).t1, undefined, 'in a gap it runs to the next marker');
});

test('paw-ksaq: a move (or a drag: dragPlan moves through moveMark) never lands a spurt on a frame that already has one', async () => {
  const { dragPlan } = await import('../src/features/timeline/action-rail.js');
  const m = normMarks([base('presenting', 0), moment('spurt', 1000), moment('spurt', 2000), moment('tie', 3000)]);
  assert.equal(moveMark(m, 'momentspurt2000', -1000), null, 'onto the other spurt: refused');
  assert.ok(moveMark(m, 'momentspurt2000', 1000), 'onto a tie: another moment on that frame is fine');
  assert.equal(dragPlan({ marks: m, dur: D }, { id: 'momentspurt2000', part: 'body', at: 2000 }, 1000), null);
  assert.equal(normMarks([moment('spurt', 1000), { ...moment('spurt', 1000), id: 'other' }]).length, 1, 'a loaded list keeps one per frame');
});

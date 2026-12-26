// paw-7p1h: a knotting push (mode 'none') over part of a shot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript } from '../src/lib/finish.js';
import { rangePlan } from '../src/lib/autorange.js';
import { fromScenes } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400, lo = 0, hi = 100) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const sc = (a, b, tags) => ({ start_ms: a, end_ms: b, tags });
const PEN = ['vaginal', 'penetration'];

test('finding 2: a 2 s push at the start of a 20 s shot leaves the other 18 s unranged', () => {
  const scenes = [sc(0, 10000, PEN), sc(10000, 30000, PEN), sc(30000, 40000, PEN)];
  const raw = strokes(0, 40000);
  const push = { id: 'push', kind: 'insertion', t0: 10000, t1: 12000, params: {} };
  const T0 = fromScenes(scenes), T1 = { ...fromScenes(scenes), fx: [push] };
  const p0 = rangePlan(T0, raw), p1 = rangePlan(T1, raw, { fx: [push] });
  console.log('no push  shot2:', p0[1].rule, p0[1].source, `${p0[1].lo}-${p0[1].hi}`, '| shot3', p0[2].lo, p0[2].hi);
  console.log('with push shot2:', p1[1].rule, p1[1].source, `${p1[1].lo}-${p1[1].hi}->${p1[1].lo1}-${p1[1].hi1}`, p1[1].tags, '| shot3', p1[2].lo, p1[2].hi, p1[2].rule);
  const doc = (fx) => ({ axes: { stroke: raw }, timeline: fromScenes(scenes), fx, finish: { autorange: true } });
  const f0 = finalScript(doc([])), f1 = finalScript(doc([push]));
  const after = (f) => f.filter((p) => p.at >= 13000 && p.at < 30000);
  const ranged = (f) => after(f).filter((p) => raw.find((q) => q.at === p.at)?.pos !== p.pos).length;
  console.log(`ranged points in 13-30 s: without push ${ranged(f0)}/${after(f0).length}, with push ${ranged(f1)}/${after(f1).length}`);
  assert.ok(ranged(f1) > 0, `with a 2 s push, ${ranged(f1)} of ${after(f1).length} points in 13-30 s are ranged (rule ${p1[1].rule}, source ${p1[1].source})`);
});

test('finding 3: a push with no knot raises the run floor', () => {
  const scenes = [sc(0, 12000, PEN), sc(12000, 24000, PEN)];
  const raw = strokes(0, 24000);
  const push = { id: 'push', kind: 'insertion', t0: 3000, t1: 6000, params: {} };
  const p0 = rangePlan(fromScenes(scenes), raw), p1 = rangePlan({ ...fromScenes(scenes), fx: [push] }, raw, { fx: [push] });
  console.log('no push :', p0.map((r) => `${r.rule} ${r.lo}-${r.hi}->${r.lo1}-${r.hi1} density=${r.run?.density} floor=${r.run?.floor} :: ${r.reason}`).join('\n  '));
  console.log('with push:', p1.map((r) => `${r.rule} ${r.lo}-${r.hi}->${r.lo1}-${r.hi1} density=${r.run?.density} floor=${r.run?.floor} :: ${r.reason}`).join('\n  '));
  const s2 = p1[1];
  assert.equal(s2.run.floor, 0, `push counted as knotting: density ${s2.run.density}, floor ${s2.run.floor}; reason: ${s2.reason}`);
});

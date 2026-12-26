// detail.js: the document's Detail (a default, shot / area overrides: T.detail), Simplify (paw-izk); signal-source.js's
// document-level overrides (T.signal). Task 5.1: both read the document's span lists, no scenes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detailAt, detailSpans, setDetailIn, simplifyScript } from '../src/lib/detail.js';
import { shapeAt } from '../src/lib/stroke-shape.js';
import { runDerives } from '../src/lib/rederive.js';
import { turns } from '../src/lib/edit/strokes.js';
import { T, shots } from './timeline-fixtures.mjs';

test('detail reads the document-level list', () => {
  // one override over two shots (the cut at 4000 inside it): per shot, the values sceneDetail / detailSpans gave on the view
  const t = T({ shots: shots([4000, 4000]), detail: { shape: 'mid', sens: 70, spans: [{ t0: 2000, t1: 6000, shape: 'turns', sens: 50 }] } });
  assert.deepEqual(detailSpans(t.detail, 0, 4000), [{ t0: 0, t1: 4000, shape: 'mid', sens: 70 }, { t0: 2000, t1: 4000, shape: 'turns', sens: 50 }], 'shot 1');
  assert.deepEqual(detailSpans(t.detail, 4000, 8000), [{ t0: 4000, t1: 8000, shape: 'mid', sens: 70 }, { t0: 4000, t1: 6000, shape: 'turns', sens: 50 }], 'shot 2');
  assert.deepEqual([1000, 3000, 5000, 7000].map((ms) => detailAt(t.detail, ms).shape), ['mid', 'turns', 'turns', 'mid']);
  assert.deepEqual(detailAt(t.detail, 5000), { t0: 2000, t1: 6000, shape: 'turns', sens: 50 }, 'an override: the span itself');
  assert.deepEqual(detailAt(t.detail, 7000), { shape: 'mid', sens: 70 }, 'the default: no times');
  // nothing set: the built-in default (paw-na9u: By render) everywhere
  assert.deepEqual(detailSpans({ spans: [] }, 0, 4000), [{ t0: 0, t1: 4000, shape: 'render', sens: 50 }]);
  assert.deepEqual(detailSpans(undefined, 0, 4000), [{ t0: 0, t1: 4000, shape: 'render', sens: 50 }]);
  assert.deepEqual(detailSpans(t.detail, 5000, 5000), [], 'an empty window');
  assert.deepEqual(detailSpans(t.detail)[0], { t0: -Infinity, t1: Infinity, shape: 'mid', sens: 70 }, 'no window: the default over all time');
  // setDetailIn writes the same lists: a default, a shot override, an area that replaces what was under it, a clear
  let d = setDetailIn({ spans: [] }, null, { shape: 'mid', sens: 70 });
  d = setDetailIn(d, { t0: 4000, t1: 8000 }, { shape: 'turns', sens: 50 });
  d = setDetailIn(d, { t0: 6000, t1: 10000 }, { shape: 'free', sens: 90 });
  assert.deepEqual(d, { shape: 'mid', sens: 70, spans: [{ t0: 4000, t1: 6000, shape: 'turns', sens: 50 }, { t0: 6000, t1: 10000, shape: 'free', sens: 90 }] });
  assert.equal(setDetailIn(d, { t0: 4000, t1: 6000 }, { shape: 'turns', sens: 50 }), d, 'no change: the same object');
  assert.deepEqual(setDetailIn(d, { t0: 0, t1: 7000 }, null).spans, [{ t0: 7000, t1: 10000, shape: 'free', sens: 90 }]);
  // an inner area splits the one override under it in two; the input is left as it was
  const one = { spans: [{ t0: 0, t1: 10000, shape: 'turns', sens: 50 }] }, was = structuredClone(one);
  assert.deepEqual(setDetailIn(one, { t0: 4000, t1: 6000 }, { shape: 'free', sens: 90 }).spans,
    [{ t0: 0, t1: 4000, shape: 'turns', sens: 50 }, { t0: 4000, t1: 6000, shape: 'free', sens: 90 }, { t0: 6000, t1: 10000, shape: 'turns', sens: 50 }]);
  assert.deepEqual(one, was, 'the input unchanged');
});

test('runDerives hands every run scene the Detail over its time (strokes step or not: paw-otoh)', () => {
  const detail = { spans: [{ t0: 2000, t1: 3000, shape: 'mid', sens: 50 }] };   // the document's Detail (T.detail)
  const L = shots([10000, 10000, 10000]).map((s) => ({ ...s, derive: { strokes: {} } }));
  const run = { scenes: [{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 30000 }] };
  const d = runDerives(run, T({ shots: L, detail }));
  assert.deepEqual(d[0].detail.map((s) => s.shape), ['render', 'mid']);
  assert.deepEqual(d[1].detail, [{ t0: 20000, t1: 30000, shape: 'render', sens: 50 }]);
  assert.deepEqual(runDerives(run, T({ shots: shots([10000, 10000, 10000]) })).map((d) => d.detail.map((s) => s.shape)), [['render'], ['render']], 'the classic path too (the default)');
  assert.deepEqual(runDerives(run, T()), [], 'no shots: nothing');
});

test('Simplify to this detail: a dense, wobbly script back to turns + at most one midpoint per half + holds', () => {
  // 1 s halves: slow-in fast-out moves, a 1 s rest at the bottom every other stroke, a point every 33 ms with wobble
  const dense = [];
  for (let at = 0; at <= 12000; at += 33) {
    const c = Math.floor(at / 3000), u = (at % 3000) / 1000;
    let y = u < 1 ? (u < 0.7 ? 0.25 * u / 0.7 : 0.25 + 0.75 * (u - 0.7) / 0.3) : u < 2 ? 1 - (u - 1) : c % 2 ? 0 : 0;
    y = u >= 2 ? 0 : y;
    dense.push({ at, pos: Math.round(100 * y + 2 * Math.sin(at / 40)) });
  }
  const at = shapeAt({ shape: 'hold', sens: 50 });
  const out = simplifyScript(dense, 0, 12000, at);
  assert.ok(out.length < dense.length / 8, `${dense.length} -> ${out.length}`);
  const T = turns(out, 10).map((x) => x.i);
  for (let q = 1; q < T.length; q++) assert.ok(T[q] - T[q - 1] - 1 <= 2, `at most a hold + a midpoint between turns: ${JSON.stringify(out.slice(T[q - 1], T[q] + 1))}`);
  // the turns stay exactly where they were (time and depth): every top of the original is in the output; a held bottom
  // sits at its arrival (the first point of the rest) at the level of the original turn
  for (const t of turns(dense, 10).slice(1, -1)) {
    const o = dense[t.i];
    if (t.kind === 'top') assert.ok(out.some((p) => p.at === o.at && p.pos === o.pos), `top ${o.at}`);
    else assert.ok(out.some((p) => Math.abs(p.at - o.at) < 1200 && p.pos === o.pos), `bottom ${o.at}`);
  }
  assert.ok(out.some((p, k) => k && p.pos === out[k - 1].pos && p.at - out[k - 1].at > 600), 'the rest is turn + hold');
  assert.equal(simplifyScript(out, 0, 12000, at), out, 'idempotent');
  assert.deepEqual(simplifyScript(dense, 3000, 6000, at).filter((p) => p.at < 3000 || p.at > 6000), dense.filter((p) => p.at < 3000 || p.at > 6000), 'outside the span untouched');
  const tOnly = simplifyScript(dense, 0, 12000, shapeAt({ shape: 'turns' }));
  assert.ok(tOnly.length <= T.length + 2);
});

test('what plays: the finishing pass (Autorange on, a spurt) keeps the count and the monotonic halves of a shaped script', async () => {
  const { finalScript } = await import('../src/lib/finish.js');
  const base = [];   // per 1.6 s stroke: bottom, a midpoint (slow then fast), top, a hold at the top, then down
  for (let t = 0; t + 1600 <= 60000; t += 1600) base.push({ at: t, pos: 15 }, { at: t + 450, pos: 30 }, { at: t + 600, pos: 85 }, { at: t + 1200, pos: 85 });
  const sc = (a, b, tags) => ({ start_ms: a, end_ms: b, tags });
  const { fromScenes } = await import('./timeline-fixtures.mjs'), scenes = [sc(0, 20000, ['anal', 'penetration']), sc(20000, 40000, ['anal', 'penetration']), sc(40000, 60000, ['anal', 'penetration'])];
  const doc = { axes: { stroke: base }, scenes, timeline: fromScenes(scenes), fx: [{ id: 'o', kind: 'orgasm', t0: 40000, t1: 60000, muted: true }], finish: { autorange: true, joins: { off: true } } };   // the Joins: their own tests   // a muted Orgasm modifier: Autorange's band, nothing played
  const out = finalScript(doc);
  assert.equal(out.length, base.length, 'no point added or dropped');
  assert.deepEqual(out.map((p) => p.at), base.map((p) => p.at), 'times kept');
  for (let k = 0; k + 3 < out.length; k += 4) {
    const [b, m, t, h] = out.slice(k, k + 4);
    assert.ok(b.pos <= m.pos && m.pos <= t.pos, `the in-move stays monotonic at ${b.at}: ${b.pos} ${m.pos} ${t.pos}`);
    if (Math.floor(t.at / 20000) === Math.floor(h.at / 20000)) assert.ok(Math.abs(h.pos - t.pos) <= 2, `the hold stays flat at ${t.at}: ${t.pos} -> ${h.pos}`);   // (across a scene cut the band may differ)
  }
});

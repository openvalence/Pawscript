// paw-bdcy2 (UI audit 2, batch C): the popover's models and fields (features/timeline/fx-edit.js): a kind with no curve gets its numbers, Nudge
// has no strength envelope, Flick and Slap are the bump's curve, an as-tracked param is null and goes back to it, units read as a person says them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fxParams, fxSchema, FX_KINDS, ENV } from '../src/lib/fx.js';
import { applyFx } from '../src/lib/fx.js';
import { curveModel, curveTwins, choicesOf, hasEnv, unitOf, setFxParams } from '../src/features/timeline/fx-edit.js';

const E = (kind, params = {}) => ({ id: 'a', kind, t0: 0, t1: 6000, params });
const twinsOf = (kind, params) => { const p = fxParams(E(kind, params)), m = curveModel(kind, p); return { p, m, tw: curveTwins(kind, p, m.handles) }; };
const ENV_KEYS = ENV.map((s) => s.key);

test('a kind drawn on its sample strokes gets a field for every number of its schema, the envelope aside; its choices are choicesOf', () => {
  for (const kind of ['smooth', 'speedLimit', 'amplitude', 'offset', 'timeShift', 'double', 'halve', 'humanize', 'tremolo', 'wriggle', 'shudder', 'grind']) {
    const { m, tw, p } = twinsOf(kind), S = fxSchema(kind).filter((s) => !ENV_KEYS.includes(s.key));
    assert.equal(m.lines.length, 2, `${kind}: the strokes before and after it`);
    assert.ok(m.lines.flatMap((l) => l.pts).every((q) => q.every(Number.isFinite)) && m.handles.every((h) => Number.isFinite(h.x + h.y) && h.text), kind);
    assert.deepEqual([...tw, ...choicesOf(kind, p)].map((t) => t.key).sort(), S.map((s) => s.key).sort(), `${kind}: nothing left out`);
    // a handle on the sample writes a number of the kind, near what it was when it is not moved
    for (const h of m.handles) assert.ok(S.some((s) => s.key === h.key) && Math.abs(h.toValue(h.x, h.y) - h.value) <= Math.max(0.1, Math.abs(h.value) * 0.15), `${kind}.${h.key}: ${h.value} -> ${h.toValue(h.x, h.y)}`);
  }
  const speed = twinsOf('speedLimit').tw[0];
  assert.deepEqual([speed.key, speed.unit, speed.value], ['maxSpeed', 'pos/s', 400], 'Speed limit: the top speed, in pos/s');
  const amp = choicesOf('amplitude', twinsOf('amplitude').p).find((t) => t.key === 'pivot');
  assert.deepEqual([amp.type, amp.value, amp.choices.map((c) => c.value)], ['choice', 'mid', ['mid', 'top', 'bottom', 'mean']]);
  assert.deepEqual(twinsOf('humanize').tw.map((t) => [t.key, t.type ?? 'number']), [['amount', 'number'], ['seed', 'number']]);
  assert.deepEqual(twinsOf('double').tw.map((t) => [t.key, t.value]), [['factor', 2]]);
});

test('a kind with a curve keeps its fields to its handles (and EXTRA): no blank fields appear', () => {
  const { m, tw } = twinsOf('bumping');
  assert.deepEqual(tw.map((t) => t.key).sort(), m.handles.map((h) => h.key).sort());
});

test('Nudge and Patch have no amount over the span', () => {
  assert.deepEqual([hasEnv('nudge'), hasEnv('patch'), hasEnv('shape'), hasEnv('spurt'), hasEnv('join')], [false, false, true, false, false]);
});

test('Flick and Slap use the bump curve: its handles, from their own apply, not a blank box', () => {
  for (const kind of ['flick', 'slap']) {
    const { p, m } = twinsOf(kind);
    assert.deepEqual(m.handles.map((h) => h.key).filter((k) => ['short', 'hit', 'bounce', 'spacing', 'count'].includes(k)), ['short', ...(kind === 'slap' ? [] : ['hit']), 'bounce', 'spacing', 'count'], kind);
    assert.ok(m.handles.every((h) => Number.isFinite(h.x) && Number.isFinite(h.y)), `${kind}: no NaN handle`);
    assert.ok(m.lines.at(-1).pts.length > 3, `${kind}: the real result is drawn`);
    assert.ok(p.count >= 1);
  }
  assert.match(curveModel('flick', fxParams(E('flick'))).handles[0].label, /out end/, 'Flick bumps off the out end');
  assert.deepEqual(['flick', 'slap', 'bumping'].map((k) => FX_KINDS[k].schema.find((s) => s.key === 'short').label), ['Stops short of the top by', 'Stops short of the bottom by', 'Stops short of the bottom by'], 'its number field says the same');
  assert.match(curveModel('bumping', fxParams(E('bumping'))).handles[0].label, /deep end/);
});

test('an as-tracked param is an optional twin: null reads as empty, a double-click or the clear writes null', () => {
  const { tw } = twinsOf('shape');
  const lo = tw.find((t) => t.key === 'lo'), inFrac = tw.find((t) => t.key === 'inFrac'), dwell = tw.find((t) => t.key === 'dwellTop');
  assert.deepEqual([lo.optional, lo.value, lo.reset, Number.isFinite(lo.seed)], [true, null, null, true]);
  assert.deepEqual([inFrac.optional, inFrac.value, inFrac.reset], [true, null, null]);
  assert.deepEqual([dwell.optional, dwell.value, dwell.reset], [undefined, 0, 0], 'a plain param shows its value; its reset is the default');
  // what the editor writes (preview(key, null), one commit) is stored as null and plays as tracked
  const list = setFxParams([E('shape', { lo: 30 })], 'a', { lo: lo.reset });
  assert.equal(fxParams(list[0]).lo, null);
  // a handle carries the same reset
  const h = curveModel('shape', fxParams(E('shape', { lo: 30, hi: 70 }))).handles;
  assert.deepEqual(['lo', 'hi', 'dwellTop'].map((k) => h.find((x) => x.key === k).reset), [null, null, 0]);
});

test('a new Tremolo\'s reset is its fresh value (under the device\'s top rate), not the schema default', () => {
  const h = curveModel('spurt', fxParams(E('spurt'))).handles.find((x) => x.key === 'amount');
  assert.equal(h.reset, fxSchema('spurt').find((s) => s.key === 'amount').default);
});

test('units read as a person says them: a depth is a plain number, a share of something a percent (x100), a size ×', () => {
  assert.deepEqual([unitOf('pos'), unitOf('span'), unitOf('share'), unitOf('x'), unitOf('ms'), unitOf('pos/s'), unitOf(undefined)],
    [{ unit: '', scale: 1 }, { unit: '%', scale: 100 }, { unit: '%', scale: 100 }, { unit: '×', scale: 1 }, { unit: 'ms', scale: 1 }, { unit: 'pos/s', scale: 1 }, { unit: '', scale: 1 }]);
  const { tw } = twinsOf('bumping');
  assert.equal(tw.find((t) => t.key === 'short').unit, '', 'First kick 25 pos is 25');
});

test('words: out / deep in the popover; knot depth; the labels name the end, not "(depth)"', () => {
  const h = curveModel('shape', fxParams(E('shape'))).handles, by = (k) => h.find((x) => x.key === k);
  assert.deepEqual([by('hi').label, by('lo').label, by('hi').text, by('lo').text], ['Out end', 'Deep end', 'out as tracked', 'deep as tracked']);
  const set = curveModel('shape', fxParams(E('shape', { lo: 20, hi: 70 }))).handles;
  assert.deepEqual([set.find((x) => x.key === 'hi').text, set.find((x) => x.key === 'lo').text], ['out 70', 'deep 20']);
  const tie = curveModel('knotting', fxParams(E('knotting', { mode: 'single' }))).handles;
  assert.match(tie.find((x) => x.key === 'press').text, /^knot depth /);
});

test('Strength follows for Amplitude, Depth shift and Humanize: each point goes strengthAt of the way from the trace to the result', () => {
  for (const k of ['amplitude', 'offset', 'humanize']) assert.ok(FX_KINDS[k].strength?.key, k);
  const base = Array.from({ length: 13 }, (_, k) => ({ at: k * 500, pos: k % 2 ? 80 : 20 })), at = (cur, t) => cur.find((q) => q.at === t).pos;
  const run = (kind, params, m) => FX_KINDS[kind].apply(base, 0, 6000, { ...fxParams(E(kind, params)) }, m == null ? {} : { strengthAt: () => m });
  // Amplitude 1.4x about the middle (80 -> 92): the full value, none of it (the trace), half of it (1.2x)
  assert.deepEqual([at(run('amplitude', { factor: 1.4 }), 500), at(run('amplitude', { factor: 1.4 }, 0), 500), at(run('amplitude', { factor: 1.4 }, 0.5), 500)], [92, 80, 86]);
  assert.deepEqual([at(run('offset', { amount: -20 }, 0.5), 500), at(run('offset', { amount: -20 }), 500)], [70, 60]);
  const h = run('humanize', { amount: 1, preset: 'loose' }, 0), full = run('humanize', { amount: 1, preset: 'loose' });
  assert.deepEqual(h, base, 'strength 0: the trace, every point as it was');
  assert.notDeepEqual(full, base);
  // through applyFx: a mid-span strength source is what ctx.strengthAt carries; no source (Flat) plays as before
  const flat = applyFx(base, [{ ...E('amplitude', { factor: 1.4 }), t1: 6000 }], {});
  assert.equal(at(flat, 500), 92);
});

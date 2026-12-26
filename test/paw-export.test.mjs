// paw-qno0.1 / paw-qno0.6: the project as a paw document (src/lib/paw/export.js). Evaluated with the vendored library at its
// defaults it is Pawscript's own final script (lib/finish.js finalScript), key for key; its controls take the layers off one by
// one, and the effects that ride on the trace (offsets) follow whatever is under them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { finalScript } from '../src/lib/finish.js';
import { pawDocument, pawCheck, keysOf } from '../src/lib/paw/export.js';
import { parse, evaluate, bake, valueAt } from '../src/lib/paw/vendor/paw.js';
import { handScript } from '../src/lib/hand.js';
import { fromScenes } from './timeline-fixtures.mjs';

/** The control values a loop should stay level under: the defaults, each toggle flipped, each number at its min and middle. */
const controlGrid = (doc) => [{}, ...(doc.controls || []).flatMap((c) => (c.type === 'bool' ? [{ [c.id]: !c.default }] : c.type === 'number' ? [{ [c.id]: c.min }, { [c.id]: (c.min + c.max) / 2 }] : []))];
/** The grid points at which loop [t0, t1] is not at one level: [] = level everywhere. */
const unlevelAt = (doc, t0, t1) => controlGrid(doc).filter((controls) => { const K = evaluate(doc, { controls }).channels.stroke ?? []; return valueAt(K, t0) !== valueAt(K, t1); });

// synthetic strokes with fractional positions (a tracked run's), 400 ms half strokes
const strokes = (t0, t1, half = 400) => { const s = []; let k = 0; for (let t = t0; t <= t1; t += half) s.push({ at: t, pos: k++ % 2 ? 78.37 + (k % 3) : 21.15 - (k % 4) * 0.5 }); return s; };
const sc = (a, b, tags) => ({ start_ms: a, end_ms: b, tags });
const PEN = ['anal', 'penetration'];
/** The project with its timeline (what Autorange's plan reads: test/timeline-fixtures.mjs fromScenes of its scenes). */
const project = (o = {}) => { const d = projectOf(o); return { ...d, timeline: fromScenes(d.scenes) }; };
const projectOf = (o) => ({
  axes: { stroke: strokes(0, 60000), roll: [{ at: 0, pos: 50 }, { at: 1000, pos: 62.25 }] },
  scenes: [sc(0, 20000, PEN), sc(20000, 40000, PEN), sc(40000, 58000, PEN), { start_ms: 58000, end_ms: 60000, kind: 'blank' }],
  fx: [
    { id: 'o', kind: 'orgasm', t0: 40000, t1: 56000, params: {} },
    { id: 's1', kind: 'spurt', t0: 50000, t1: 50000 },
    { id: 'k', kind: 'knotting', t0: 30000, t1: 34000, params: { mode: 'single' } },
    { id: 'u', kind: 'knotting', t0: 36000, t1: 39000, params: { mode: 'unknot' } },   // paw-b7rl9: untied before the orgasm (a Tie holds to its Untie)
    { id: 'th', kind: 'throbbing', t0: 10000, t1: 14000, params: {}, label: 'Throb' },
    { id: 'm', kind: 'idle', t0: 5000, t1: 6000, muted: true },
  ],
  finish: { autorange: true, joins: { off: true } },   // the Joins (on by default now, owner 2026-12-03): their own tests below
  loops: [{ id: 'l1', t0: 2400, t1: 4000 }, { id: 'l2', t0: 2400, t1: 4400 }],
  media: { durationMs: 60000 },
  ...o,
});

// the Fleshlight Launch profile is gone (paw-fdryc): a custom profile with its old figures stands in
const SLOW = { id: 'slow', name: 'Slow stroker', maxSpeed: 200, minIntervalMs: 100, range: [0, 100], latencyMs: 150 };
for (const [what, env] of [['no device', {}], ['a Launch (the limiter acts)', { profile: SLOW, maxSpeed: 400 }]]) {
  test(`evaluated at its defaults the paw document is the final script, key for key (${what})`, () => {
    const d = project(), { doc, notes } = pawDocument(d, env), want = keysOf(finalScript(d, 'stroke', env));
    parse(JSON.stringify(doc));   // a valid document, as text
    const chk = pawCheck(doc, want);
    assert.deepEqual(chk, { same: true, maxDiff: 0, keys: want.length });
    // paw-nhxuq: the orgasm leaves the trace's keys that already sit in its band as they are, so it is several offset regions
    assert.deepEqual(doc.layers.map((l) => `${l.kind} ${l.label}`).filter((x, i, a) => x !== a[i - 1]), ['range Autorange', 'offset Throb', 'variant knotting', 'offset orgasm', 'offset spurt'], 'autorange, then the five live modifiers (the muted one is no layer): the ones riding on the trace as offsets (a spurt too, paw-mxn5j), a knot a variant');
    assert.deepEqual(doc.controls.map((c) => c.id), ['autorange', 'fx1', 'fx2', 'fx3', 'fx4', 'fx5', 'effects']);
    assert.equal(doc.layers[1].label, 'Throb', 'a modifier is named by its label, else its kind');
    assert.deepEqual(doc.channels.roll, [[0, 500], [1000, 622]], 'other axes: their points x10, rounded half to even');
    assert.ok(doc.sections.some((s) => s.name === 'climax' && s.t0 === 40000 && s.t1 === 56000));
    assert.ok(doc.sections.some((s) => s.name === 'blank' && s.t0 === 58000));
    assert.ok(notes.every((n) => /loop/.test(n)), notes.join('; '));
    // the controls: effects off = the ranged trace; autorange off too = the base
    const ranged = keysOf(finalScript(d, 'stroke', { ...env, mods: { of: d.fx, list: [] } }));
    assert.deepEqual(evaluate(doc, { controls: { effects: 0 } }).channels.stroke, ranged);
    // paw-b7rl9: every knob down is the base with its tied stretch held (the Tie holds with Autorange off too: read from doc.fx, so
    // a shaft-measured Tie, muted as a curve, still holds); outside the hold, the base
    const held = keysOf(finalScript({ ...d, finish: { ...d.finish, autorange: false } }, 'stroke', { ...env, mods: { of: d.fx, list: [] } }));
    assert.deepEqual(evaluate(doc, { controls: { effects: 0, autorange: 0 } }).channels.stroke, held);
    assert.deepEqual(held.filter(([t]) => t < 34000 || t > 36000), keysOf(d.axes.stroke).filter(([t]) => t < 34000 || t > 36000));
    // and it bakes
    assert.equal(bake(doc).funscripts.stroke.actions.length, want.length);
  });
}

test('sections: intro / outro from the endings the timeline reads (a converted intro / outro tag is no shot fact)', () => {
  const sections = (scenes) => pawDocument(project({ scenes, fx: [], loops: [] })).doc.sections?.filter((s) => s.name !== 'climax') ?? [];
  const still = (a, b, tags) => ({ ...sc(a, b, tags), kind: 'still' });
  assert.deepEqual(sections([still(0, 5000, ['intro']), sc(5000, 30000, PEN), still(30000, 40000, ['outro'])]),
    [{ name: 'intro', t0: 0, t1: 5000 }, { name: 'outro', t0: 30000, t1: 40000 }]);
  // shotsFromSaved drops the view tags and markEnding has no intro / outro, so an undescribed tagged shot has no ending; the old
  // export read the scenes view of the timeline (gone in Task 6.3), which had no intro tag either: no section then or now
  assert.deepEqual(sections([sc(0, 5000, ['intro']), sc(5000, 30000, PEN), sc(30000, 40000, ['outro'])]), []);
});

test('loops: written only when they start and end on a turn at one level', () => {
  const d = project({ finish: { autorange: false, joins: { off: true } }, fx: [] }), { doc, notes } = pawDocument(d);
  assert.deepEqual(doc.sections.filter((s) => s.name === 'loop').map((s) => [s.t0, s.t1]), [[2400, 4000]]);
  assert.equal(notes.length, 1);
  assert.match(notes[0], /loop 2400\.\.4400 ms left out/);
  assert.equal(doc.layers, undefined, 'no layer acts: none written');
  assert.deepEqual(evaluate(doc).channels.stroke, keysOf(d.axes.stroke));
});

test('the vendored library is the OpenValence/Paw lib/paw.js pinned in THIRD-PARTY.md, byte for byte', () => {
  const tp = readFileSync(new URL('../THIRD-PARTY.md', import.meta.url), 'utf8');
  const m = /src\/lib\/paw\/vendor\/.*OpenValence\/Paw.* at commit `[0-9a-f]{7,}` \(blob `([0-9a-f]{7,})`\)/.exec(tp);
  assert.ok(m, 'the pin note');
  const bytes = Buffer.from(readFileSync(new URL('../src/lib/paw/vendor/paw.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
  const blob = createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest('hex');
  assert.ok(blob.startsWith(m[1]), `vendor/paw.js is blob ${blob.slice(0, 7)}, the pin says ${m[1]}: copy it again from OpenValence/Paw and move the pin`);
});

const strokeOf = (doc, controls) => evaluate(doc, { controls }).channels.stroke;
const ctl = (doc, label) => doc.controls.find((c) => c.label === label).id;

test('offsets meet the layers under them at their edges at any Autorange strength; a variant there steps', () => {
  const d = project();
  for (const offsets of [true, false]) {
    const { doc } = pawDocument(d, {}, { offsets }), steps = [];
    const on = strokeOf(doc, { autorange: 0.5 });
    for (const l of doc.layers.filter((x) => x.label !== 'Autorange' && x.label !== 'knotting')) {   // the variants of an offsets document
      const off = strokeOf(doc, { autorange: 0.5, [ctl(doc, l.label)]: false });   // only this layer off
      for (const k of [l.keys[0], l.keys[l.keys.length - 1]]) steps.push(valueAt(on, k[0]) - valueAt(off, k[0]));
    }
    if (offsets) assert.ok(steps.every((x) => x === 0), `no step: ${steps}`);
    else assert.ok(steps.some((x) => x !== 0), 'the v1 variants freeze the full range at their edges');
  }
});

test('the orgasm off: the spurt (paw-mxn5j: an offset, its kicks added onto the trace) kicks on the trace under it; outside it the orgasm is gone', () => {
  const d = project(), { doc } = pawDocument(d), org = ctl(doc, 'orgasm'), sp = doc.layers.find((l) => l.label === 'spurt');
  assert.equal(sp.kind, 'offset');
  const got = strokeOf(doc, { [org]: false }), under = strokeOf(doc, { [org]: false, [ctl(doc, 'spurt')]: false });
  const t0 = sp.keys[0][0], t1 = sp.keys[sp.keys.length - 1][0];
  assert.deepEqual(got.filter((k) => k[0] < t0 || k[0] > t1), under.filter((k) => k[0] < t0 || k[0] > t1), 'outside the spurt: the orgasm is gone');
  assert.ok(sp.keys.some(([, o]) => o !== 0) && sp.keys.every(([t, o]) => Math.abs(valueAt(got, t) - (valueAt(under, t) + o)) <= 1), 'inside it: the kicks on the unsqueezed trace');
});

for (const [what, env] of [['no device', {}], ['a Launch', { profile: SLOW, maxSpeed: 400 }]]) {
  test(`joins: baked into the channels, no toggle (agreement O3); still exact (${what})`, () => {
    const d = project({ finish: { autorange: true, joins: { all: {} } } }), { doc } = pawDocument(d, env), want = keysOf(finalScript(d, 'stroke', env));
    assert.deepEqual(pawCheck(doc, want), { same: true, maxDiff: 0, keys: want.length });
    assert.ok(!doc.controls.some((c) => /join/i.test(c.id + c.label)) && !doc.layers.some((l) => /join/i.test(l.label)));
    const joined = keysOf(finalScript({ ...d, finish: { ...d.finish, autorange: false } }, 'stroke', { ...env, mods: { of: d.fx, list: [] } }));
    assert.notDeepEqual(joined, keysOf(d.axes.stroke), 'the joins change the stroke');
    assert.deepEqual(doc.channels.stroke, joined, 'the channel is the base with the joins');
    assert.deepEqual(strokeOf(doc, { effects: 0, autorange: 0 }), joined, 'every knob down: still joined');
  });
}

test('loops: level at the defaults is the rule; where one is not level at other control values, an effect toggle is never why', () => {
  const loops = []; for (let t = 800; t + 1600 <= 58000; t += 800) loops.push({ id: `l${t}`, t0: t, t1: t + 1600 });
  const d = project({ loops, finish: { autorange: true, joins: { all: {} } } }), count = {};
  for (const offsets of [false, true]) {
    const { doc } = pawDocument(d, {}, { offsets }), kept = doc.sections.filter((s) => s.name === 'loop');
    const unlevel = kept.map((s) => unlevelAt(doc, s.t0, s.t1).flatMap(Object.keys)).filter((w) => w.length);
    count[offsets] = [kept.length, unlevel.length];
    assert.ok(unlevel.flat().every((k) => k === 'autorange'), unlevel.flat().join());
  }
  // 2026-12-03, joins baked (O3): of 70 candidates 15 kept at the defaults, 4 of them unlevel somewhere, all at low Autorange
  assert.equal(count.true[0], count.false[0], 'offsets keep the same loops at the defaults');
  // paw-b7rl9: the fixture's Untie (36-39 s) takes the loops over 28.8-40 s. paw-nhxuq: the orgasm no longer lays a tremor
  // over 40-56 s, so its loops are level too (9 -> 23). paw-mxn5j: the spurt rides on the trace, so with offsets its loops
  // follow the range like the rest (4 -> 2 unlevel at low Autorange)
  // paw-lx3yf: a modifier over the fixture's tied stretch keeps the line at the deep end: one more level loop there (23 -> 24)
  assert.deepEqual([count.true, count.false], [[24, 2], [24, 2]]);
});

test('joins that tidy other points once the stroke is ranged: the rest rides on the Autorange knob as variants; still exact', () => {
  let fixed = 0;
  for (const type of ['crossfade', 'bridge']) {   // paw-l2we5: the default and a bridge (strokes at the shots' pace: new points)
    let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 20; n++) {
      const s = []; for (let t = 0, k = 0; t <= 30000; t += 150 + Math.round(rnd() * 500)) { const amp = 10 + rnd() * 40, mid = 30 + rnd() * 40; s.push({ at: t, pos: k++ % 2 ? mid + amp : mid - amp }); }
      const d = project({ axes: { stroke: s }, scenes: [sc(0, 10000, PEN), sc(10000, 20000, PEN), sc(20000, 30000, PEN)], fx: [], loops: [], finish: { autorange: true, joins: { all: { type } } } });
      const { doc } = pawDocument(d), want = keysOf(finalScript(d));
      assert.deepEqual(pawCheck(doc, want), { same: true, maxDiff: 0, keys: want.length }, `${type} run ${n}`);
      const fix = doc.layers.filter((l) => l.id.startsWith('autorange.'));
      if (fix.length) fixed++;
      assert.deepEqual(doc.controls[0].binds.map((b) => b.layer), ['autorange', ...fix.map((l) => l.id)]);
    }
  }
  assert.ok(fixed > 0, 'some runs need them');
});

test('paw-bmlb6.1: modifiers with a curve, chosen strokes, a drive, a stack order or a path export as they play', () => {
  const d = project({ fx: [
    { id: 'a', kind: 'amplitude', t0: 2000, t1: 12000, z: 1, env: [[0, 0], [0.5, 1], [1, 0]], params: { factor: 0.5 } },
    { id: 'w', kind: 'wriggle', t0: 4000, t1: 15000, only: { every: 2 }, drive: { slip: { src: 'speed', lo: 0.5, hi: 1.5 } }, params: { slip: 10 } },
    { id: 't', kind: 'tremolo', t0: 22000, t1: 30000, only: { dir: 'out' }, params: {} },
    { id: 'p', kind: 'insertion', t0: 32000, t1: 35000, params: { path: [[0, null], [0.4, 60], [0.6, 70], [1, 0]] } },
  ] }), { doc } = pawDocument(d), want = keysOf(finalScript(d, 'stroke'));
  parse(JSON.stringify(doc));
  assert.deepEqual(pawCheck(doc, want), { same: true, maxDiff: 0, keys: want.length });
  assert.deepEqual([...new Set(doc.layers.map((l) => l.label))].slice(-4), ['wriggle', 'tremolo', 'insertion', 'amplitude'], 'lower z first');
});

test('a modifier that takes the first point away (Time offset over the start) is no reason to refuse; the next one there still plays right', () => {
  const s = strokes(200, 60000), over = (o) => ({ id: 't', kind: 'timeShift', t0: 0, t1: 5000, params: {}, ...o });
  for (const autorange of [false, true]) for (const fx of [[over()], [over({ t1: 60000 })], [over(), { id: 'a', kind: 'amplitude', t0: 0, t1: 5000, z: 1, params: { factor: 0.5 } }]]) {
    const d = project({ axes: { stroke: s }, fx, loops: [], finish: { autorange, joins: { off: true } } }), { doc } = pawDocument(d), fin = finalScript(d);
    assert.equal(fin[0].at, 240, 'the script starts 40 ms later');
    assert.deepEqual(pawCheck(doc, keysOf(fin)), { same: true, maxDiff: 0, keys: fin.length });
    const got = evaluate(doc).channels.stroke;   // millisecond by millisecond, before the first point too
    for (let t = 0; t <= 6000; t++) assert.equal(valueAt(got, t), valueAt(keysOf(fin), t), `at ${t} ms`);
  }
});

test('Make loop with Autorange: the join at the end may drop the last point, and the bean still goes out', () => {
  let less = 0;
  for (let n = 0; n < 20; n++) {
    let seed = n + 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, a = [];
    for (let t = Math.round(rnd() * 500), k = 0; t < 59900; t += 180 + Math.round(rnd() * 500)) a.push({ at: t, pos: Math.round(k++ % 2 ? 50 + rnd() * 45 : 50 - rnd() * 45) });
    const d = project({ axes: { stroke: a }, scenes: [sc(0, 11000, PEN), sc(11000, 30000, PEN), sc(30000, 60000, PEN)], fx: [], loops: [], finish: { autorange: true, loop: true, joins: { all: { type: 'bridge' } } } });
    const { doc } = pawDocument(d), want = keysOf(finalScript(d));
    assert.deepEqual(pawCheck(doc, want), { same: true, maxDiff: 0, keys: want.length }, `run ${n}`);
    if (evaluate(doc).channels.stroke.length > want.length) less++;
  }
  assert.ok(less > 0, 'some runs drop an end point');
});

test('a muted Throbbing, Winking or Orgasm with its moments inside: the bean plays what the final plays', () => {
  for (const [kind, moment, params] of [['throbbing', 'throb', {}], ['winking', 'wink', {}], ['orgasm', 'spurt', { count: 6, amount: 60 }]]) for (const autorange of [false, true]) {
    const d = project({ fx: [{ id: 'p', kind, t0: 6000, t1: 14000, params, muted: true }, { id: 'c', kind: moment, t0: 10000, t1: 10000 }], loops: [], finish: { autorange, joins: { off: true } } });
    const { doc } = pawDocument(d), want = keysOf(finalScript(d));
    assert.deepEqual(pawCheck(doc, want), { same: true, maxDiff: 0, keys: want.length }, `${kind}, Autorange ${autorange}`);
  }
});

test('a Patch and a Nudge are in the bean, so nothing says that they were left out', () => {
  const raw = strokes(0, 60000).map((p) => ({ at: p.at, pos: Math.round(p.pos) }));
  const fx = [{ id: 'p', kind: 'patch', t0: 4000, t1: 5600, params: { pts: [{ at: 4400, pos: 60 }, { at: 4800, pos: 35 }, { at: 5200, pos: 55 }] } }, { id: 'n', kind: 'nudge', t0: 10000, t1: 10800, params: { at: 10400, dms: 0, dpos: -20 } }];
  for (const autorange of [false, true]) {
    const stroke = handScript(raw, fx), d = project({ axes: { stroke }, fx, loops: [], finish: { autorange, joins: { off: true } } }), { doc, notes } = pawDocument(d), want = keysOf(finalScript(d));
    assert.deepEqual(notes, []);
    assert.deepEqual(pawCheck(doc, want), { same: true, maxDiff: 0, keys: want.length });
    assert.ok(want.some(([t, v]) => t === 4800 && v === 350) && want.some(([t]) => t === 10400), 'the hand edits play');
  }
});

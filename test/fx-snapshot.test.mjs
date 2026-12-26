// What every modifier kind plays, frozen (paw-bmlb6.1): hashes taken from the code tagged before-modifiers-dec23, so a modifier
// without the new keys (env, only, drive, z, params.path) plays byte for byte what it played. A hash here changes only with a
// decision to change what old projects play: PAW_SNAPSHOT=write node --test test/fx-snapshot.test.mjs writes them again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { applyFx, FX_KINDS, SPURT_PRESETS, ENV_PRESETS } from '../src/lib/fx.js';
import { finalScript } from '../src/lib/finish.js';


// the Effects library's presets of that day, kept here: the module is gone (lib/fx-looks-table.js has the looks now)
const LIBRARY = JSON.parse(readFileSync(new URL('./fx-snapshot-presets.json', import.meta.url), 'utf8'));
const FILE = new URL('./fx-snapshot.json', import.meta.url);
const hash = (s) => createHash('sha1').update(JSON.stringify(s)).digest('hex').slice(0, 10);
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// ---- the scripts: 30 s each ----
const uneven = (() => { const s = []; for (let k = 0, t = 0; t <= 30000; k++) { s.push({ at: t, pos: k % 2 ? 88 - ((k * 7) % 13) : 8 + ((k * 5) % 11) }); t += 260 + ((k * 37) % 190); } return s; })();
const dense = (() => { const r = rng(7), s = []; for (let t = 0; t <= 30000; t += 33) s.push({ at: t, pos: Math.max(0, Math.min(100, Math.round(50 + (20 + 15 * Math.sin(t / 4000)) * Math.sin(t / 130) + 4 * (r() - 0.5)))) }); return s; })();
const mixed = (() => {   // big strokes, a hold, small fast ones, a slow pull out
  const s = []; let t = 0;
  for (; t < 9000; t += 400) s.push({ at: t, pos: (t / 400) % 2 ? 95 : 5 });
  s.push({ at: 9000, pos: 40 }, { at: 13000, pos: 40 });
  for (t = 13200; t < 19000; t += 170) s.push({ at: t, pos: Math.round((t - 13200) / 170) % 2 ? 55 : 35 });
  for (; t <= 30000; t += 33) s.push({ at: t, pos: Math.round(10 + 80 * Math.min(1, Math.max(0, (t - 21000) / 6000))) });
  return s;
})();
const sparse = [{ at: 0, pos: 50 }, { at: 15000, pos: 20 }, { at: 30000, pos: 50 }];
const SCRIPTS = { uneven, dense, mixed, sparse };

// ---- the modifiers ----
const T0 = 6010, T1 = 16020;
const PARAMS = {
  orgasm: [{}, { lo: 10, hi: 10 }, { lo: 5, hi: 30 }],
  knotting: [{}, { hi: 100, press: 12 }, { mode: 'single' }, { mode: 'single', pullOut: 0, from: 70, popAt: 0.7 }, { mode: 'unknot' }, { mode: 'unknot', tugs: 4, to: null }, { mode: 'cycles', variation: 0.3 }],
  insertion: [{}, { push: 0.4 }, { popAt: 0.5, push: 0.5, from: 80, to: 20 }, { to: null }],
  pullout: [{}, { push: 0.4 }, { popAt: 0.5, from: 10, to: 60 }],
  bumping: [{}, { short: 0, bounce: 12, count: 5 }, { spacing: 70, hit: 2 }],
  flick: [{}, { bounce: 30, count: 1 }], slap: [{}, { short: 0, bounce: 28 }],
  throbbing: [{}, { mix: 60, double: 0.5, jitter: 0.2 }, { dir: 'swell', period: 400, amount: 25 }, { beat: 'mask', edits: [{ from: null, to: 9000 }] }],
  winking: [{}, { mix: 100, amount: 20 }, { beat: 'mask' }],
  shape: [{}, { dwellTop: 0.35 }, { dwellBottom: 0.35, accelIn: 0.6, accelOut: -0.4 }, { inFrac: 0.3 }, { lo: 25, hi: 70, loEnd: 0, hiEnd: 100 }, { lo: 10, hi: 60, accelIn: 0.4 }],
  tremolo: [{}, { rate: 13, depth: 30 }], wriggle: [{}, { dir: 'both', from: 0.4, slip: 12, slipEnd: 2 }, { dir: 'down', rate: 12 }], shudder: [{}, { at: 'both', size: 14 }], grind: [{}, { at: 95, size: 15, uneven: 0.3 }],
  smooth: [{}, { window: 600 }], speedLimit: [{}, { maxSpeed: 120 }], amplitude: [{}, { factor: 0.4, pivot: 'bottom' }], offset: [{}, { amount: 25 }],
  extremes: [{}, { which: 'tops', amount: 15 }], double: [{}, { factor: 3 }], halve: [{}, { factor: 3 }], timeShift: [{}, { dt: -300 }],
  humanize: [{}, { preset: 'loose', amount: 2, seed: 9 }], midpoints: [{}], turnsOnly: [{}, { minProminence: 12 }], nudge: [{ at: 9000, dms: 60, dpos: -20 }],
  patch: [{ pts: [{ at: 8000, pos: 10 }, { at: 8400, pos: 90 }, { at: 8900, pos: 30 }] }],
};
const ENVS = { ...ENV_PRESETS, part: { envFrom: 0.2, envIn: 0.3, envPeak: 0.7, envOut: 0.4, envTo: 0.5 }, follow: { follow: 0.8 } };
const series = (t0, t1) => { const t = [], v = []; for (let x = t0; x <= t1; x += 40) { t.push(x); v.push(x % 1000 < 80 ? null : 5 + 5 * Math.sin(x / 900) + (x % 700) / 300); } return { t, v }; };
const parts = { partMotion: (n, a, b) => (n === 'c1_penis' ? series(a, b) : null), samStretch: (run, g, sig, a, b) => (run === 'run3' ? series(a - 200, b) : null), partsId: 1 };
const CEIL = { maxSpeed: 800, minGapMs: 20 }, GRID = 1000 / 24;
const fx = (kind, params, extra = {}) => ({ id: `m-${kind}`, kind, t0: FX_KINDS[kind].point ? 9000 : T0, t1: FX_KINDS[kind].point ? 9000 : T1, params, ...extra });

function* cases() {
  for (const [kind, list] of Object.entries(PARAMS)) for (const [i, p] of list.entries()) {
    yield [`${kind}.${i}`, [fx(kind, p)], CEIL];
    if (!i) { yield [`${kind}.default-ctx`, [fx(kind, p)], {}]; yield [`${kind}.old-device`, [fx(kind, p)], { maxSpeed: 300, minGapMs: 60, seed: 5 }]; yield [`${kind}.whole`, [fx(kind, p, { t0: -500, t1: 40000 })], CEIL]; }
  }
  for (const kind of Object.keys(PARAMS)) for (const [name, env] of Object.entries(ENVS)) yield [`${kind}.env-${name}`, [fx(kind, { ...PARAMS[kind][PARAMS[kind].length - 1], ...env })], CEIL];
  yield ['throbbing.old-ramp', [fx('throbbing', { rampIn: 0.4, rampOut: 0.3 })], CEIL];
  for (const kind of Object.keys(PARAMS).filter((k) => FX_KINDS[k].strength)) for (const from of ['thrust', 'part:c1_penis', 'part:c2_gone', 'mask:penis', 'sam:run3:c2_penis:area', 'nonsense'])
    yield [`${kind}.follows-${from}`, [fx(kind, { strengthFrom: from, ...(from === 'mask:penis' ? { strengthLo: 0, strengthHi: 2.5 } : {}) }, { strengthMask: { t0: T0, t1: T1, part: 'penis', ...series(T0, T1) } })], { ...CEIL, ...parts }];
  // the pushes over a run, a knot by a tied stretch
  for (const kind of ['insertion', 'pullout']) yield [`${kind}.followed`, [fx(kind, {}, { t0: 20000, t1: 28000, follow: true })], CEIL];
  for (const mode of ['single', 'unknot']) yield [`knotting.held-${mode}`, [fx('knotting', { mode }, { held: true })], CEIL];
  yield ['orgasm.held', [fx('orgasm', { lo: 0, hi: 60 }, { held: true })], CEIL];
  // on frames
  for (const kind of ['throbbing', 'winking', 'bumping', 'knotting']) yield [`${kind}.grid`, [fx(kind, PARAMS[kind][PARAMS[kind].length > 2 ? 2 : 0])], { ...CEIL, grid: GRID }];
  // moments: alone, under their parent, under a muted one
  const spurt = (id, t, p = {}) => ({ id, kind: 'spurt', t0: t, t1: t, params: p }), at = [7000, 7900, 9100, 11000];
  for (const pr of SPURT_PRESETS) yield [`spurt.${pr.id}`, at.map((t, i) => spurt(`s${i}`, t, pr.params)), CEIL];
  yield ['spurt.old', [spurt('s', 9000, { rise: 40, fall: 200, depth: 20, count: 3 })], CEIL];
  yield ['spurt.under-orgasm', [fx('orgasm', { amount: 35, count: 2 }), ...at.map((t, i) => spurt(`s${i}`, t, { vel: 0.5 + i / 3 }))], CEIL];
  yield ['spurt.under-muted', [fx('orgasm', { amount: 35 }, { muted: true }), spurt('s', T0, { vel: 1.4 })], CEIL];
  for (const [k, par] of [['throb', 'throbbing'], ['wink', 'winking']]) {
    yield [`${k}.alone`, [{ id: 'k', kind: k, t0: 9000, t1: 9000, params: { amount: 22 } }], CEIL];
    yield [`${k}.under-${par}`, [fx(par, { amount: 18, mix: 40 }), ...at.map((t, i) => ({ id: `k${i}`, kind: k, t0: t, t1: t, params: {} }))], CEIL];
  }
  const twitches = at.map((x, i) => ({ at: x, size: 1 + i }));
  yield ['throbbing.mask', [fx('throbbing', { beat: 'mask', edits: [{ from: 7900, to: 8100 }, { from: 9100, to: null }] }, { mask: { t0: T0, t1: T1, twitches, cam: [[6900, 7100]] } })], CEIL];
  yield ['throbbing.run-mask', [fx('throbbing', { beat: 'mask', maskFrom: 'run3:c2_penis' }, { runMask: { t0: T0, t1: T1, from: 'run3:c2_penis', twitches } })], CEIL];
  // links, mutes, bakes, what the list order means
  yield ['linked', [{ ...fx('amplitude', { factor: 0.5 }), link: 'L' }, { ...fx('amplitude', { factor: 0.5 }), id: 'm2', link: 'L', t0: 20000, t1: 24000 }], CEIL];
  yield ['muted-baked', [fx('amplitude', {}, { muted: true }), fx('offset', {}, { baked: true }), fx('tremolo', {})], CEIL];
  yield ['stack', [fx('wriggle', {}, { t0: 8000 }), fx('amplitude', { factor: 0.6 }), fx('tremolo', {}, { t0: 8000 }), fx('offset', { amount: 12 }, { t0: 10000, t1: 20000 }), fx('knotting', { mode: 'single' }, { t0: 14000, t1: 18000 })], CEIL];
  for (const e of LIBRARY) if (FX_KINDS[e.kind] && e.kind !== 'join') yield [`library.${e.id}`, [fx(e.kind, { ...(e.kind === 'nudge' ? { at: 9000 } : {}), ...e.params })], CEIL];
}
function* finals() {
  const shots = [0, 8000, 13000, 21000, 30000].slice(0, -1).map((a, i, l) => ({ id: `s${i}`, start_ms: a, end_ms: l[i + 1] ?? 30000 })), tl = { shots, marks: [], detail: { spans: [] }, dur: 30000 };
  const M = [fx('amplitude', { factor: 0.5 }), fx('tremolo', {}, { t0: 12000, t1: 22000 }), fx('orgasm', {}, { t0: 23000, t1: 28000 }), { id: 's', kind: 'spurt', t0: 24000, t1: 24000, params: {} }];
  for (const autorange of [false, true]) for (const [name, joins] of Object.entries({ plain: undefined, bridge: { all: { type: 'bridge', fadeL: 800, meet: 0.5 } }, hold: { all: { type: 'hold' } } })) for (const list of [[], M]) yield [`final.${autorange ? 'auto' : 'base'}.${name}.${list.length}`, { timeline: tl, fx: list, finish: { autorange, ...(joins ? { joins } : {}) } }];
  yield ['final.loop', { timeline: tl, fx: M, finish: { loop: true } }];
}

test('every kind plays what it played before the new keys', () => {
  const got = {};
  for (const [script, base] of Object.entries(SCRIPTS)) {
    for (const [name, list, ctx] of cases()) { assert.ok(!(`${name}|${script}` in got), name); got[`${name}|${script}`] = hash(applyFx(base.slice(), list, ctx)); }
    for (const [name, doc] of finals()) got[`${name}|${script}`] = hash(finalScript({ ...doc, axes: { stroke: base.slice() } }));
  }
  if (process.env.PAW_SNAPSHOT === 'write') writeFileSync(FILE, `${JSON.stringify(got, null, 0).replace(/,"/g, ',\n"')}\n`);
  const want = JSON.parse(readFileSync(FILE, 'utf8'));
  const off = Object.keys(want).filter((k) => got[k] !== want[k]);
  assert.deepEqual(off, [], `${off.length} of ${Object.keys(want).length} play something else`);
  assert.equal(Object.keys(got).length, Object.keys(want).length);
  // the cases really act: most kinds change most scripts
  const plain = Object.fromEntries(Object.entries(SCRIPTS).map(([k, s]) => [k, hash(s)])), acts = Object.entries(got).filter(([k, h]) => h !== plain[k.split('|')[1]]).length;
  assert.ok(acts > 0.6 * Object.keys(got).length, `${acts} of ${Object.keys(got).length} change the script`);
});

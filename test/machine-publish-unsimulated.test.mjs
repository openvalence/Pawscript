// paw-23d4: the Machine panel published events = [] (its starting value, and in Stroker mode) with a real setup. An empty
// list reads as "simulated, nothing happened": every Knotting effect then said the knot would not go in. The panel's
// knot-events block runs here from its own source text (stubbed runes, the real knotStats and publishKnots).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && !url.includes('node_modules') && url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(fileURLToPath(url), 'utf8'), { filename: fileURLToPath(url), generate: 'server' }).js.code };
    return next(url, ctx);
  },
});
const { publishKnots, machineKnots } = await import('../src/features/machine/lane-events.svelte.js');
const { knotStats, paramsFor } = await import('../src/features/machine/physics.js');
const { BUILTIN_TOYS } = await import('../src/features/machine/toys.js');

const src = readFileSync(new URL('../src/features/machine/MachinePanel.svelte', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const init = src.match(/events = \$state\.raw\(([^)]*)\)/)[1];
const a = src.indexOf('  // ---- knot events over the whole script'), endMark = '  $effect(() => () => publishKnots(app, null, null));\n', b = src.indexOf(endMark, a) + endMark.length;
assert.ok(a > 0 && b > a, 'found the knot-events block');

/** The block with its inputs stubbed; effects run in order (a mount), again with run(). */
function panel(env) {
  return new Function('env', 'publishKnots', 'knotStats', `
    const app = env.app, off = env.off, untrack = (f) => f(), followOf = () => ({ script: env.script }), drivenOf = (s) => s;
    const effects = [], $effect = (f) => effects.push(f), $derived = (v) => v, $state = (v) => v;
    let mode = env.mode, toy = env.toy, rig = env.rig, P = env.P, vMode = 'script';
    let events = ${init};
    ${src.slice(a, b)}
    const run = () => { mode = env.mode; for (const f of effects) f(); };
    run();
    return { run, events: () => events };`)(env, publishKnots, knotStats);
}
const toy = BUILTIN_TOYS.find((t) => t.id === 'b-knot');
const base = () => ({ app: { view: { start: 0, span: 60000 }, doc: { activeAxis: 'stroke' } }, toy, rig: { offsetMm: -15, strokeMm: 180 }, P: {}, script: [{ at: 0, pos: 100 }, { at: 500, pos: 0 }] });

test('Stroker mode publishes no knot verdicts and no Machine fit', () => {
  const env = { ...base(), mode: 'stroker', off: { knots: () => new Promise(() => {}) } };
  panel(env);
  assert.equal(machineKnots.verdict(env.app, 10000, 14000), null);
  assert.equal(machineKnots.ready(env.app), false);
});

test('before the first simulation lands: no verdict; then the simulated events give one', async () => {
  let land;
  const env = { ...base(), mode: 'machine', off: { knots: () => new Promise((r) => { land = r; }) } };
  const p = panel(env);
  assert.equal(machineKnots.verdict(env.app, 10000, 14000), null, 'not simulated yet: no warning');
  assert.equal(machineKnots.ready(env.app), true, 'the fit has its setup');
  await new Promise((r) => setTimeout(r, 300));   // (the 250 ms debounce)
  land([]);
  await new Promise((r) => setTimeout(r, 0));
  p.run();   // (events changed: the publish effect runs again)
  assert.deepEqual(machineKnots.verdict(env.app, 10000, 14000), { ok: false, need: NaN }, 'simulated, nothing went in');
});

test('a failed simulation withdraws the last setup\'s events (no stale verdict)', async () => {
  const answers = [Promise.resolve([{ kind: 'in', tRigid: 10500, t: 11000, lag: 500 }]), Promise.reject(new Error('boom'))];
  answers[1].catch(() => {});
  const env = { ...base(), mode: 'machine', off: { knots: () => answers.shift() ?? new Promise(() => {}) } };
  const warn = console.warn; console.warn = () => {};
  try {
    const p = panel(env);
    await new Promise((r) => setTimeout(r, 300));
    p.run();
    assert.equal(machineKnots.verdict(env.app, 10000, 14000).ok, true, 'the first answer landed');
    await new Promise((r) => setTimeout(r, 300));   // (the run() above asked again: this one fails)
    p.run();
    assert.equal(machineKnots.verdict(env.app, 10000, 14000), null);
  } finally { console.warn = warn; }
});

test('events simulated from another axis (six-axis work) give the stroke lane\'s Knotting effects no verdict', async () => {
  const env = { ...base(), mode: 'machine', off: { knots: () => Promise.resolve([{ kind: 'fail', tRigid: 10500, t: 12000, need: 800 }]) } };
  env.app.doc.activeAxis = 'roll';
  const p = panel(env);
  await new Promise((r) => setTimeout(r, 300));
  p.run();
  assert.equal(machineKnots.verdict(env.app, 10000, 14000), null);
});

// paw-3fts review: the published setup drives the fit through app.devicePreview.plannedSpan (the panel's stroke, the
// stretch around the span), and the fit runs in slices between frames: with Kinetic each candidate plans its stretch
test('the Machine fit plans each candidate through the device preview, in slices (never one long block)', async () => {
  const calls = [], spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };
  const env = { ...base(), mode: 'machine', P: paramsFor('very', { firmness: '5', forceLimitN: 267, w0: 0.5 }), off: { knots: () => new Promise(() => {}) } };
  env.app.devicePreview = { plannedSpan: (s, mm, a, b) => { calls.push([mm, a, b]); spin(2); return s; } };
  panel(env);
  const scriptFor = () => [{ at: 0, pos: 100 }, { at: 10000, pos: 100 }, { at: 12000, pos: 0 }, { at: 14000, pos: 100 }];
  const job = machineKnots.fit(env.app, scriptFor, 10000, 14000, { push: 0.3, popAt: 0.6, lo: 0, press: 10, pressTakes: 0, knotOut: 5 });
  const sync = calls.length;
  assert.equal(typeof job?.then, 'function', 'a promise: the fit yields to the page');
  const r = await job;
  assert.ok(r && calls.length > 20 && sync < calls.length / 4, `${sync} of ${calls.length} candidates before the first yield`);
  assert.deepEqual(calls[0], [180, 7000, 16000], 'the panel\'s stroke; 3 s before the span to 2 s after');
});

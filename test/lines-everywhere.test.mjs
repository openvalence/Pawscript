// paw-r7ps5: everything that shows the script between its points (the stroke panel, the position bar, SR6 view, a card's
// strokes) draws the lines the lanes draw (setting view.lines), from one function (features/lanes/device-lines.svelte.js lineAt).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8'), noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'client' }).js.code) };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});
const { lineAt, curveAt, deviceLineOf, clearDeviceLines } = await import('../src/features/lanes/device-lines.svelte.js');
const { pchipAt, pchipSlopes } = await import('../packages/device/feed.js');
const { posAt } = await import('../src/lib/core/script.js');
const { makeSimState, drawGraph, drawAxes, readColors } = await import('../src/features/video/simdraw.js');
const { machinePos } = await import('../src/features/video/posbar.js');
const { valuesAt } = await import('../src/features/video/sr6pose.js');

const script = [[0, 0], [400, 30], [1000, 100], [1100, 95], [1900, 10], [2500, 10], [3000, 80], [11000, 20], [11300, 90]].map(([at, pos]) => ({ at, pos }));
const app = (how, extra = {}) => ({ settings: { get: (k, d) => ({ 'view.lines': how, ...extra })[k] ?? d }, doc: { axes: { stroke: { actions: script } }, activeAxis: 'stroke' } });
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);
const C = readColors(() => '');
/** A 2D context that keeps the vertices of each stroked path. */
function ctxOf() {
  const paths = []; let p = [];
  const base = { beginPath() { p = []; }, moveTo: (x, y) => p.push([x, y]), lineTo: (x, y) => p.push([x, y]), stroke() { paths.push(p); }, createLinearGradient: () => ({ addColorStop() {} }), measureText: () => ({ width: 0 }) };
  return { paths, ctx: new Proxy(base, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true }) };
}

test('curveAt is the PCHIP curve, whichever the point', () => {
  const m = pchipSlopes(script);
  for (let t = -50; t <= 11400; t += 7) assert.equal(curveAt(script, t), pchipAt(script, t, m), `t ${t}`);
});

test('lineAt follows the setting and agrees with the lanes', () => {
  assert.equal(lineAt(app('straight')), posAt, 'straight: posAt itself');
  assert.ok(Math.abs(curveAt(script, 200) - posAt(script, 200)) > 1, 'the test script has a bend');
  for (const how of ['curve', 'device']) {
    clearDeviceLines();
    const a = app(how), at = lineAt(a);
    let lane;
    do lane = deviceLineOf(a)(script, 0, 11300); while (lane(0) === undefined || lane(8000) === undefined);   // (a slow computer: a tile left for the next paint)
    // (the lanes draw the curve in the pieces a device gets, up to 60 ms long: under 2 of 100 off it inside a fast stroke)
    for (let t = 0; t <= 11300; t += 10) near(at(script, t), lane(t), how === 'curve' ? 2 : 1e-9, `${how} t ${t}`);
  }
  const dev = lineAt(app('device'));
  assert.equal(dev(script, 200, 'roll'), curveAt(script, 200), 'an axis the device does not play: the curve');
});

test('the stroke panel: the head and its incoming line are on the curve, and the line starts at the head', () => {
  for (const how of ['curve', 'straight']) {
    const at = lineAt(app(how)), S = Object.assign(makeSimState(), { script, at, w: 300, h: 220, lead: 1000 });
    for (const t of [200, 700, 1500, 2700, 11150]) {
      S.t = t;
      const { ctx, paths } = ctxOf(), out = drawGraph(ctx, S, C), line = paths[0], g = S.g;
      assert.equal(out.pos, at(script, t), `${how}: head at ${t}`);
      assert.equal(line[0][1], g.bot - (out.pos / 100) * (g.bot - g.top), 'the line starts at the head');
      for (const [x, y] of line) near(((g.bot - y) / (g.bot - g.top)) * 100, at(script, t + (x - g.nowX) / g.ppm), 1e-6, `${how}: vertex of the line at ${t}`);
      if (how === 'curve') for (let i = 1; i < line.length; i++) assert.ok(line[i][0] - line[i - 1][0] <= 2.001 || at(script, t + (line[i][0] - g.nowX) / g.ppm) === script.at(-1).pos, 'no long chord across a bend');
    }
  }
});

test('the position bar and SR6 view are on the curve', () => {
  const at = lineAt(app('curve'));
  assert.equal(machinePos({}, script, null, 200, at).pos, curveAt(script, 200));
  assert.equal(valuesAt({ stroke: script }, 200, at).stroke, curveAt(script, 200));
  const seen = [];
  drawAxes(ctxOf().ctx, [{ id: 'roll', label: 'R', kind: 'roll', script }], 200, 100, 60, C, (s, t, id) => { seen.push(id); return at(s, t, id); });
  assert.deepEqual(seen, ['roll']);
});

test('a lookup costs the same in a long script', () => {
  const long = Array.from({ length: 200000 }, (_, i) => ({ at: i * 100, pos: i % 2 ? 90 : 10 })), at = lineAt(app('curve')), t0 = performance.now();
  for (let i = 0; i < 20000; i++) at(long, 1e7 + i * 3.3);   // ~130 frames of the stroke panel
  assert.ok(performance.now() - t0 < 1000);
});

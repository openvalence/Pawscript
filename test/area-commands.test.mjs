// View > Split area and Close area act on the area under the pointer. From the menu the pointer is on the menu, so they did
// nothing and said nothing; now they are off there and say how (as Toggle maximize area does). An area's own menu names its area.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

const noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8');
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: noGlob(compile(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + src() };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});
const { Registry } = await import('../src/app/commands.js');
const { default: core } = await import('../src/app/core-commands.js');
const { Layout } = await import('../src/app/layout.svelte.js');
const { leaves } = await import('../src/app/areas.js');

const make = () => {
  const values = {}, app = { mode: 'refine', panels: [{ id: 'p', dock: 'left' }, { id: 'q', dock: 'right' }], toast() {}, settings: { get: (k, d) => values[k] ?? d, set: (k, v) => { values[k] = v; } } };
  app.layout = new Layout(app);
  app.layout.splitHalf = (id, side) => app.layout.split(id, side, 100);   // Areas.svelte: half of what is drawn
  const reg = new Registry({ app });
  reg.register(core, 'app');
  return { app, reg, n: () => leaves(app.layout.tree).length };
};
const IDS = ['area.splitRight', 'area.splitBottom', 'area.close'];

test('no area under the pointer (the View menu is open): off, with the reason', () => {
  const { reg } = make();
  for (const id of IDS) { assert.equal(reg.run(id), false, id); assert.match(reg.whyNot(id), /^Point at an? .*⋯ menu$/, id); }
});

test('with an area under the pointer they act on it; Close is off over the video and the timeline, which stay', () => {
  const { app, reg, n } = make(), was = n();
  app.layout.hover = 'left';
  assert.equal(reg.run('area.splitRight'), true);
  assert.equal(n(), was + 1);
  assert.equal(reg.run('area.close'), true);
  assert.equal(n(), was);
  app.layout.hover = 'video';
  assert.equal(reg.enabled('area.splitBottom'), true);
  assert.equal(reg.enabled('area.close'), false);
});

test('the options menu of an area works on its own area, wherever the pointer is', () => {
  const area = readFileSync(new URL('../src/app/Area.svelte', import.meta.url), 'utf8');
  assert.doesNotMatch(area, /commands\.run\('area\./, 'not through the commands: they need an area under the pointer');
});

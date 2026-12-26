// A hand edit (Nudge, Patch) moved or duplicated on the Hand edits row takes the times it holds with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

const noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8'), made = (source) => ({ format: 'module', shortCircuit: true, source });
    if (url.endsWith('.svelte.js')) return made(noGlob(compileModule(src(), { filename: file, generate: 'server' }).js.code));
    if (url.endsWith('.svelte')) return made(noGlob(compile(src(), { filename: file, generate: 'server' }).js.code));
    if (url.endsWith('.css')) return made('');
    if (url.endsWith('.json')) return made('export default ' + src());
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return made(noGlob(src()));
    return next(url, ctx);
  },
});
const { applyFx } = await import('../src/lib/fx.js');
const { dragFx, duplicateFx } = await import('../src/features/timeline/fx-edit.js');
const { shiftFx } = await import('../src/features/timeline/commands-fx.js');

const raw = Array.from({ length: 41 }, (_, i) => ({ at: i * 300, pos: i % 2 ? 90 : 10 }));
const play = (fx) => applyFx(raw, fx, { maxSpeed: 0, minGapMs: 1 });
const within = (s, a, b) => s.filter((p) => p.at > a && p.at < b).map((p) => [p.at, p.pos]);
const patch = { id: 'p', kind: 'patch', t0: 1200, t1: 2400, params: { pts: [{ at: 1500, pos: 60 }, { at: 1800, pos: 20 }, { at: 2100, pos: 60 }], a0: 10, a1: 10 } };
const nudge = { id: 'n', kind: 'nudge', t0: 2000, t1: 4000, params: { at: 3000, dms: 0, dpos: 25 } };

test('a Patch duplicated or moved lays its own points there, not an empty stretch', () => {
  const copy = duplicateFx([patch], 'p', { newId: () => 'c' }).list;
  assert.deepEqual(within(play(copy), 2400, 3600), [[2700, 60], [3000, 20], [3300, 60]]);
  assert.deepEqual(within(play(copy), 1200, 2400), [[1500, 60], [1800, 20], [2100, 60]], 'the first one plays as it did');
  for (const l of [dragFx([patch], 'p', 'body', { dt: 2400 }), shiftFx([patch], ['p'], 2400).list]) {
    assert.deepEqual(within(play(l), 3600, 4800), [[3900, 60], [4200, 20], [4500, 60]]);
    assert.deepEqual(within(play(l), 1200, 2400), within(raw, 1200, 2400), 'the strokes are back where it was');
  }
  assert.equal(patch.params.pts[0].at, 1500);
});

test('a Nudge duplicated or moved moves the turn that far on, not the first one under it', () => {
  const changed = (l) => play(l).filter((p, i) => p.pos !== raw[i].pos).map((p) => p.at);
  assert.deepEqual(changed(duplicateFx([nudge], 'n', { newId: () => 'c' }).list), [3000, 5100]);   // 5100: the turn nearest 5000
  for (const l of [dragFx([nudge], 'n', 'body', { dt: 2400 }), shiftFx([nudge], ['n'], 2400).list]) assert.deepEqual(changed(l), [5400]);
});

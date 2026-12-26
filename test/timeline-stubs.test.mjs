// Task 3.2: every tab has the Actions and Shots rows (the Chapters row went: owner 2026-12-14); a kind the user hides leaves a stub (kinds-hidden.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';
import { HIDEABLE, hiddenOf, setHidden, kindCount, rowState } from '../src/features/timeline/kinds-hidden.js';
import { T, base, second, mod, moment, shots } from './timeline-fixtures.mjs';

// commands-view.js pulls in lane.js (its .svelte rows stubbed: only the commands matter here)
const noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8');
    if (url.endsWith('.svelte')) return { format: 'module', shortCircuit: true, source: 'export default function Stub() {}' };
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.endsWith('.json')) return { format: 'module', shortCircuit: true, source: 'export default ' + src() };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});
const viewCommands = (await import('../src/features/timeline/commands-view.js')).default;

test('rowState: a kinds row never folds away, it leaves a stub; other rows fold as before', () => {
  assert.deepEqual([rowState({ kinds: ['shots'] }, new Set(['shots']), true), rowState({ kinds: ['base', 'modifiers'] }, new Set(['modifiers']), false), rowState({ id: 'timeline.waveform' }, new Set(), true)], ['stub', 'shown', 'folded']);
  assert.equal(rowState({ id: 'timeline.fx' }, new Set(['shots']), false), 'shown');
});

test('hiddenOf / setHidden: the hidden kinds live in one setting, every tab', () => {
  const v = {};
  const app = { settings: { get: (k, d) => v[k] ?? d, set: (k, x) => { v[k] = x; } } };
  assert.deepEqual([...hiddenOf(app)], []);
  setHidden(app, ['shots', 'modifiers'], true);
  setHidden(app, ['moments'], true);
  assert.deepEqual([...hiddenOf(app)].sort(), ['modifiers', 'moments', 'shots']);
  setHidden(app, ['shots', 'modifiers'], false);
  assert.deepEqual(v['timeline.hiddenKinds'], ['moments']);
  v['timeline.hiddenKinds'] = ['camera', 'moments'];   // stored before the camera ranges went (paw-d0cd8)
  assert.deepEqual([...hiddenOf(app)], ['moments']);
});

test('kindCount: what a stub says is hidden, per kind', () => {
  const t = T({
    shots: shots([1000, 1000]),
    marks: [base('AN1', 0), base('OR1', 1000), second('HA1', 0, 500), mod('knotting', 0, 900), moment('spurt', 1500)],
  });
  assert.deepEqual(Object.keys(HIDEABLE).map((k) => kindCount(t, k)), [2, 1, 1, 1, 2]);
});

test('View menu: Toggle Shots lane hides / shows the Shots kinds (every tab), never a per-tab collapsed; other rows still fold', () => {
  const v = {}, rows = {};
  const app = { settings: { get: (k, d) => v[k] ?? d, set: (k, x) => { v[k] = x; } }, toast() {},
    layout: { row: (id) => ({ height: null, collapsed: false, ...rows[id] }), setRow: (id, p) => { rows[id] = { ...rows[id], ...p }; } } };
  const run = (id) => viewCommands.find((c) => c.id === id).run(app);
  run('timeline.toggle.scenes');
  assert.deepEqual(v['timeline.hiddenKinds'], ['shots']);
  run('timeline.toggle.scenes');
  assert.deepEqual(v['timeline.hiddenKinds'], []);
  assert.deepEqual(rows, {}, 'no collapsed written for a kinds row');
  run('timeline.toggle.waveform');
  assert.deepEqual(rows, { 'timeline.waveform': { collapsed: true } });
});

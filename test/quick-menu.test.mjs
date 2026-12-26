// The right-click entries every [data-command] element gets (features/palette/quick.js: Assign / Change shortcut). The Quick
// menu and its lists are gone (call 7, Dec 19). The .svelte / .svelte.js modules compile for the server on load.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

// (quick.js reaches features/settings/logic.js, whose imports use vite's import.meta.glob: an empty set here)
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
const { Settings, SCHEMA } = await import('../src/app/settings.svelte.js');
const { commandEntries } = await import('../src/features/palette/quick.js');

test('the Quick lists are gone: no setting, no list helpers', async () => {
  assert.equal(SCHEMA['quick.lists'], undefined);
  const Q = await import('../src/features/palette/quick.js'), L = await import('../src/features/palette/logic.js');
  assert.deepEqual(['quickList', 'quickHas', 'quickToggle'].filter((k) => k in Q), []);
  assert.deepEqual(['quickKey', 'quickIds', 'quickEdit', 'quickAdd', 'quickRemove'].filter((k) => k in L), []);
});

// a fake app: registry calls only, the settings real (in memory)
function fakeApp() {
  const cmds = { 'edit.undo': { id: 'edit.undo', title: 'Undo' }, 'track.run': { id: 'track.run', title: 'Track part' }, 'lanes.toggleSolo': { id: 'lanes.toggleSolo', title: 'Solo' } };
  const keys = { 'edit.undo': ['Ctrl+Z'], 'track.run': ['Ctrl+T'] }, ran = [];
  return { ran, settings: new Settings(null), mode: 'track', tabs: { home: false },
    commands: { get: (id) => cmds[id] || null, keysFor: (id) => keys[id] || [], enabled: () => true, whyNot: () => '', run: (id, args) => ran.push([id, args]) } };
}
/** An element as the right-click sees it: inside a [data-command] (or not). */
const el = (cmd) => ({ closest: (sel) => (sel === '[data-command]' && cmd ? { dataset: { command: cmd } } : null) });
const labels = (items) => items.map((i) => i.label + (i.disabled ? ' (off)' : ''));

test('the right-click entries: Assign / Change shortcut; nothing for no command; no custom tracks (call 7)', () => {
  const app = fakeApp();
  assert.deepEqual(commandEntries(app, el(null)), [], 'no command: nothing');
  assert.deepEqual(commandEntries(app, el('nope.cmd')), [], 'an unknown command: nothing');
  assert.deepEqual(labels(commandEntries(app, el('lanes.toggleSolo'))), ['Assign shortcut…']);
  assert.deepEqual(labels(commandEntries(app, el('edit.undo'))), ['Change shortcut (currently Ctrl+Z)…']);
  assert.deepEqual(labels(commandEntries(app, el('track.run'))), ['Change shortcut (currently Ctrl+T)…']);
  // the shortcut entries open the keybinding editor on the command: a new binding, or the first one
  commandEntries(app, el('lanes.toggleSolo')).at(-1).run();
  commandEntries(app, el('edit.undo')).at(-1).run();
  assert.deepEqual(app.ran, [['palette.keys', { focus: 'lanes.toggleSolo', slot: -1 }], ['palette.keys', { focus: 'edit.undo', slot: 0 }]]);
});

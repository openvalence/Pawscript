// One thing, one name: a control that writes a setting is called what Settings calls it, and the guide uses that name alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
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

const { SCHEMA } = await import('../src/app/settings.svelte.js');
const modelCommands = (await import('../src/features/models/commands.js')).default;
const trackingCommands = (await import('../src/features/tracking/commands.js')).default;

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const guide = readdirSync(new URL('../docs/guide/', import.meta.url)).filter((f) => f.endsWith('.md')).map((f) => [f, read('docs/guide/' + f)]);
const overlay = read('src/features/tracking/GroupsOverlay.svelte');

test('the Groups tool names its controls as Settings does', () => {
  const ask = SCHEMA['tracking.groups.askAfter'].label, margin = SCHEMA['tracking.groups.margin'].label, conf = SCHEMA['tracking.suggest.confidence'].label;
  assert.ok(overlay.includes(`label="${ask}"`), ask);
  assert.ok(overlay.includes(`<span class="k-hint">${margin}</span>`) && overlay.includes(`label="${margin}"`), margin);
  assert.ok(overlay.includes(`tooltip('${conf}: drag up or down, or scroll')`), conf);
});

test('the track cog and the lane toolbar name their values as Settings does', () => {
  const own = (file, key) => read(file).match(new RegExp(`key="${key.replace('.', '\\.')}"[^>]* label="([^"]+)"`))[1];
  for (const [file, key] of [['src/features/tracking/TrackMenu.svelte', 'tracking.gridPoints'], ['src/features/lanes/LaneToolbar.svelte', 'edit.cleanMicroMs'], ['src/features/lanes/LaneToolbar.svelte', 'edit.cleanMicroPos']]) assert.equal(own(file, key), SCHEMA[key].label);
});

test('the command and the button for model files you have use the same words', () => {
  assert.equal(modelCommands.find((c) => c.id === 'models.chooseFiles').title, 'Choose model files…');
});

test('the ignore region says what it does not keep out', () => {
  assert.match(trackingCommands.find((c) => c.id === 'tracking.groupsIgnore').tip || '', /SAM.*points/);
});

test('the guide does not use the names that went', () => {
  const gone = /Paint margin|Name a group after painting|Bring model files|\*\*shown ≥\*\*|Join glitch|Called \*\*Grid points\*\*/g;
  assert.deepEqual(guide.flatMap(([f, t]) => (t.match(gone) || []).map((m) => `${f}: ${m}`)), []);
});

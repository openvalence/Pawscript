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

test('the ignore region says what it does not keep out', () => {
  assert.match(trackingCommands.find((c) => c.id === 'tracking.groupsIgnore').tip || '', /SAM.*points/);
});

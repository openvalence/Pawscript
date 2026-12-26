// The command list (docs/guide/commands.md) against the real registry: every command with a menu place or a search row is
// on the page once, with its title and default keys, and no row names a command that does not exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

// the same registry as test/guide-keys.test.mjs builds, plus the usage commands app.svelte.js adds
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

const root = new URL('../src/', import.meta.url), featDir = new URL('features/', root);
const load = (p) => import(new URL(p, root));
const { Registry } = await load('app/commands.js');
const { parseKeys } = await load('app/keymap.js');
const { paletteOff } = await load('features/palette/logic.js');
const FIRST = ['palette', 'tracking', 'timeline', 'review', 'inspector', 'video', 'lanes'];
const features = readdirSync(featDir).filter((f) => existsSync(new URL(`${f}/commands.js`, featDir))).sort();
const rank = (f) => { const i = FIRST.indexOf(f); return i < 0 ? FIRST.length : i; };
const app = { mode: 'track', doc: { axes: {}, media: null, scenes: [] }, settings: { get: (k, d) => d, set() {} } };
const reg = new Registry({ app, onError: () => {} });
reg.register((await load('app/tabs.svelte.js')).tabsCommands(app), 'app');
reg.register((await load('app/editor-commands.js')).default, 'app');
for (const f of [...features].sort((a, b) => rank(a) - rank(b))) {
  const files = f === 'timeline' ? readdirSync(new URL('timeline/', featDir)).filter((n) => /^commands-.*\.js$/.test(n)).sort().map((n) => `timeline/${n}`) : [`${f}/commands.js`];
  for (const p of files) reg.register((await load(`features/${p}`)).default, f);
}
reg.register((await load('app/project-commands.js')).default, 'project');
reg.register((await load('app/core-commands.js')).coreFor(features), 'app');
reg.register((await load('app/usage.svelte.js')).usageCommands, 'app');

// the page writes arrows and page keys as the app shows them
const SHOWN = { '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown', PgUp: 'PageUp', PgDn: 'PageDown' };
const key = (s) => parseKeys(s.replace(/(←|→|↑|↓|PgUp|PgDn)$/, (m) => SHOWN[m]));
const cellKeys = (cell) => (cell.trim() === 'backtick' ? ['`'] : [...cell.matchAll(/`([^`]+)`/g)].map((m) => key(m[1])));

test('commands.md: every command in a menu or the search, with its title and keys, and no other', () => {
  const page = readFileSync(new URL('../docs/guide/commands.md', import.meta.url), 'utf8');
  const rows = [...page.matchAll(/^\| \*\*(.+?)\*\*(?: \(menu \*\*[^*]+\*\*\))? \|([^|]*)\|/gm)].map(([, title, keys]) => ({ title, keys: cellKeys(keys) }));
  const want = reg.list({ enabled: false }).filter((c) => !c.hidden && !paletteOff(c));
  // 'Back to <the document>' changes with the document
  const title = (c) => (c.id === 'tabs.doc' ? 'Back to …' : c.title);
  const byTitle = new Map(want.map((c) => [title(c), c]));
  assert.equal(byTitle.size, want.length, 'two commands share a title: the page cannot tell them apart');
  assert.ok(want.length > 300, `read the commands (${want.length})`);

  const listed = rows.map((r) => r.title);
  assert.deepEqual(want.map(title).filter((t) => !listed.includes(t)), [], 'commands missing from docs/guide/commands.md');
  assert.deepEqual(listed.filter((t) => !byTitle.has(t)), [], 'rows that name no command');
  assert.deepEqual(listed.filter((t, i) => listed.indexOf(t) !== i), [], 'rows listed twice');
  const bad = rows.filter((r) => String([...r.keys].sort()) !== String([...reg.keysFor(byTitle.get(r.title).id)].sort()))
    .map((r) => `${r.title}: page ${r.keys.join(', ') || 'none'}, app ${reg.keysFor(byTitle.get(r.title).id).join(', ') || 'none'}`);
  assert.deepEqual(bad, []);
});

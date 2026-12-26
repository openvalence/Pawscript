// The tips of the F1 help (docs/guide/tips.md): every tip is a term, a definition of one or two sentences and the
// <!-- for: --> line, and that line names only commands, settings and guide headings that exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compile, compileModule } from 'svelte/compiler';

// the same registry as test/guide-commands.test.mjs builds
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

const root = new URL('../src/', import.meta.url), featDir = new URL('features/', root), guide = new URL('../docs/guide/', import.meta.url);
const load = (p) => import(new URL(p, root));
const { Registry } = await load('app/commands.js');
const { SCHEMA } = await load('app/settings.svelte.js');
const features = readdirSync(featDir).filter((f) => existsSync(new URL(`${f}/commands.js`, featDir))).sort();
const app = { mode: 'track', doc: { axes: {}, media: null, scenes: [] }, settings: { get: (k, d) => d, set() {} } };
const reg = new Registry({ app, onError: () => {} });
reg.register((await load('app/tabs.svelte.js')).tabsCommands(app), 'app');
reg.register((await load('app/editor-commands.js')).default, 'app');
for (const f of features) {
  const files = f === 'timeline' ? readdirSync(new URL('timeline/', featDir)).filter((n) => /^commands-.*\.js$/.test(n)).map((n) => `timeline/${n}`) : [`${f}/commands.js`];
  for (const p of files) reg.register((await load(`features/${p}`)).default, f);
}
reg.register((await load('app/project-commands.js')).default, 'project');
reg.register((await load('app/core-commands.js')).coreFor(features), 'app');
reg.register((await load('app/usage.svelte.js')).usageCommands, 'app');
const commands = new Set(reg.list({ enabled: false }).map((c) => c.id));

const read = (name) => readFileSync(new URL(name, guide), 'utf8').replace(/\r\n/g, '\n');
// GitHub's anchors of a page's headings; a second heading of the same name is name-1
const slug = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
const pages = new Map();
const anchors = (id) => {
  if (!pages.has(id)) {
    const seen = new Map(), set = new Set();
    if (existsSync(new URL(`${id}.md`, guide))) for (const [, h] of read(`${id}.md`).replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6}\s+(.+)$/gm)) {
      const a = slug(h.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')), n = seen.get(a) ?? 0;
      seen.set(a, n + 1);
      set.add(n ? `${a}-${n}` : a);
    }
    pages.set(id, set);
  }
  return pages.get(id);
};
const exists = (id) => {
  if (!id.includes('#')) return commands.has(id) || id in SCHEMA;
  const [page, anchor] = id.split('#');
  return anchors(page).has(anchor.split('/')[0]);   // the term or row after the '/': test/help-topics.test.mjs
};

const TIP = /^\*\*([^*]+)\*\*\n: (.+)\n<!-- for: ([^\n]+) -->$/;
const [head, ...sections] = read('tips.md').trim().split(/\n(?=## )/);
const tips = sections.flatMap((s) => s.split(/\n{2,}/).slice(1).map((b) => b.trim()).map((block) => ({ area: s.split('\n')[0], block, m: block.match(TIP) })));

test('tips.md: a title, an opening, then sections of tips and nothing else', () => {
  assert.match(head, /^# .+\n\n[^#*:<].+/);
  assert.deepEqual(tips.filter((t) => !t.m).map((t) => t.block), [], 'blocks that are not a tip');
  assert.ok(tips.length >= 80 && tips.length <= 220, `80 to 220 tips (${tips.length})`);
  for (const s of sections) assert.ok(tips.some((t) => t.area === s.split('\n')[0]), `${s.split('\n')[0]} has no tip`);
  const titles = tips.map((t) => t.m?.[1]);
  assert.deepEqual(titles.filter((t, i) => titles.indexOf(t) !== i), [], 'titles used twice');
  const sentences = (s) => s.match(/[.!?](?=\s+[A-Z`*]|$)/g)?.length ?? 0;
  const wrong = tips.filter(({ m }) => m && (/[.!?]/.test(m[1]) || ![1, 2].includes(sentences(m[2])))).map(({ m }) => m[1]);
  assert.deepEqual(wrong, [], 'a title with a full stop, or a tip that is not one or two sentences');
});

test('tips.md: every address is a command, a setting or a heading of the guide', () => {
  assert.ok(commands.size > 300, `read the commands (${commands.size})`);
  const bad = tips.flatMap((t) => (t.m?.[3] ?? '').split(/\s+/).filter((id) => !exists(id)).map((id) => `${t.m?.[1]}: ${id}`));
  assert.deepEqual(bad, []);
  assert.equal(exists('track.noSuchThing'), false);
  assert.equal(exists('tracking#no-such-heading'), false);
});

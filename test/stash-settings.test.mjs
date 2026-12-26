// paw-tghb8: Settings > Projects & tabs, the Stash connection (features/stash/StashGroup.svelte): the schema entries, the
// key going only to the shell (Credential Manager, never settings.json), the path pairs guessed once on Connect and kept
// as he set them after, and the group's markup. Against the Node fake Stash.
import { test, after } from 'node:test';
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

const { render } = await import('svelte/server');
const { SCHEMA, Settings } = await import('../src/app/settings.svelte.js');
const { default: StashGroup, connect } = await import('../src/features/stash/StashGroup.svelte');
const { startFakeStash, graphqlOver } = await import('./fake-stash.mjs');

const fakes = [];
after(() => Promise.all(fakes.map((f) => f.close())));

// one file under Stash's root /data/media, found on this PC at S:/media
async function setup(paths, roots = ['/data/media']) {
  const f = await startFakeStash({ key: 'k1', roots, scenes: [{ id: '1', title: 'clip-1' }], files: [{ id: '11', path: '/data/media/a/clip-1.mp4', size: 200003, oshash: '0000000000000001', sceneId: '1' }] });
  fakes.push(f);
  const keys = [];
  const backend = {
    stashGraphql: graphqlOver('k1'),
    async stashKeySet(k) { keys.push(k); },
    async stashKeyPresent() { return keys.length > 0; },
    async exists(p) { return p === 'C:/' || p === 'S:/'; },
    async stat(p) { return p === 'S:/media/a/clip-1.mp4' ? { exists: true, is_file: true, size: 200003 } : { exists: false, is_file: false, size: 0 }; },
  };
  const settings = new Settings(null);
  settings.set('stash.url', f.url);
  if (paths) settings.set('stash.paths', paths);
  return { app: { settings, backend }, keys, f };
}

test('an address typed without http:// is taken as http; one with a scheme stays as it is', () => {
  const s = new Settings(null), read = (v) => { s.set('stash.url', v); return s.get('stash.url'); };
  assert.equal(read('stash.example:9999'), 'http://stash.example:9999');
  assert.equal(read(' nas:9999 '), 'http://nas:9999');
  assert.equal(read('https://stash.lan'), 'https://stash.lan');
  assert.deepEqual([read(''), read('  ').trim()], ['', ''], 'empty is still no Stash');
});

test('schema: the Stash server, its path pairs, the Paw folder and its path in Stash', () => {
  const s = new Settings(null);
  assert.equal(s.get('stash.url'), '');
  assert.deepEqual(s.get('stash.paths'), []);
  assert.equal(s.get('paw.folder'), '');
  assert.equal(s.get('paw.viewPath'), '');
  for (const k of ['stash.url', 'stash.paths', 'paw.folder', 'paw.viewPath']) assert.equal(SCHEMA[k].group, 'Projects & tabs', k);
  assert.equal(SCHEMA['paw.folder'].folder, true);
  assert.ok(SCHEMA['stash.paths'].internal && SCHEMA['paw.viewPath'].internal);
  assert.equal(s.accepts('stash.paths', [{ stash: '/data', local: 'D:/share/data' }]), true);
  assert.equal(s.accepts('stash.paths', ['/data']), false);
});

test('the key never reaches settings: it goes to the shell alone', async () => {
  const { app, keys } = await setup();
  const line = await connect(app, 'k1');
  assert.deepEqual(keys, ['k1']);
  assert.doesNotMatch(JSON.stringify(app.settings.values), /k1/);
  assert.match(line, /v0\.32\.1/);
});

test('connect guesses pairs once: an empty list is filled, his pairs are kept', async () => {
  const a = await setup();
  await connect(a.app, '');
  assert.deepEqual(a.app.settings.get('stash.paths'), [{ stash: '/data/media', local: 'S:/media' }]);
  assert.deepEqual(a.keys, [], 'an empty field keeps the stored key');
  const mine = [{ stash: '/data/media', local: 'T:/media' }];
  const b = await setup(mine);
  await connect(b.app, '');
  assert.deepEqual(b.app.settings.get('stash.paths'), mine);
});

test('connect still guesses over rows he added but left blank; his half-filled row stays', async () => {
  const { app } = await setup([{ stash: '', local: '' }, { stash: '/data/other', local: '' }]);
  const line = await connect(app, '');
  assert.deepEqual(app.settings.get('stash.paths'), [{ stash: '/data/other', local: '' }, { stash: '/data/media', local: 'S:/media' }]);
  assert.doesNotMatch(line, /no folder/);
});

test('connect fills the Paw folder in Stash from pawview\'s library while it is empty, and keeps his', async () => {
  const a = await setup(undefined, ['/data/media', '/pawview/Paw']);
  const line = await connect(a.app, '');
  assert.equal(a.app.settings.get('paw.viewPath'), '/pawview/Paw');
  assert.doesNotMatch(line, /pawview/, 'pawview\'s mount has no folder on this PC, so it is not reported missing');
  const b = await setup(undefined, ['/data/media', '/pawview/Paw']);
  b.app.settings.set('paw.viewPath', '/mine');
  await connect(b.app, '');
  assert.equal(b.app.settings.get('paw.viewPath'), '/mine');
  const c = await setup();
  await connect(c.app, '');
  assert.equal(c.app.settings.get('paw.viewPath'), '', 'no pawview library: left empty');
});

test('connect with no server set says so', async () => {
  const { app } = await setup();
  app.settings.set('stash.url', '');
  await assert.rejects(connect(app, ''), /Stash server/);
});

test('render: Connect, one row per pair, no native title', () => {
  const settings = new Settings(null);
  settings.set('stash.paths', [{ stash: '/data', local: 'D:/share/data' }, { stash: '/pawview', local: 'D:/share/paw' }]);
  const body = render(StashGroup, { props: { app: { settings, backend: {} } } }).body;
  assert.doesNotMatch(body, /\btitle=/);
  assert.match(body, />\s*Connect\s*</);
  assert.equal([...body.matchAll(/data-testid="stash-pair"/g)].length, 2);
});

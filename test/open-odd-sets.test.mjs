// Opening: what was picked opens, and nothing that is open is replaced by it. The harness is one-project-one-tab's.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, A, P, PC, TB;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, A, P, PC, TB] = await Promise.all(['/dev/mock-app.js', '/src/app/app.svelte.js', '/src/app/project.svelte.js', '/src/app/project-commands.js', '/src/features/timeline/boot.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const ONE = 'C:/clips/one.mp4', TWO = 'C:/clips/two.mp4', fs = (pos) => JSON.stringify({ actions: [{ at: 0, pos: 0 }, { at: 500, pos }, { at: 900, pos: 5 }] });
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }]);
function windowOn() {
  const be = M.mockBackend(), asked = [], toasts = [], storage = memStorage();
  be.appPaths = async () => ({ data_dir: 'D:/one', cache_dir: 'D:/one/cache', library: 'L:/Lib' });
  be.files.set(ONE, 'video one content'); be.files.set(TWO, 'video two content');
  const mk = (opts) => {
    const app = A.createApp({ backend: be, storage, ...opts });
    app.toast = (m) => { toasts.push(m); };
    app.choose = async (q) => { asked.push(q.title); return q.choices.some((c) => c.id === 'ghost') ? 'ghost' : q.choices[0].id; };
    app.commands.register(PC.default, 'project');
    app.project = P.createProject(app);
    TB.default(app);
    return app;
  };
  const first = mk({});
  first.settings.set('project.newIn', 'beside');
  first.tabs.make = () => mk({ settings: first.settings, usage: first.usage, tabs: first.tabs });
  return { be, first, tabs: first.tabs, asked, toasts };
}
const newProject = async (tabs, video, at) => { assert.ok(await tabs.open([video])); add(tabs.current, at); assert.equal(await tabs.current.project.flush(), true); return tabs.current; };

test('a pack dropped together with a script opens in a tab of its own, the open document stays', async () => {
  const { be, tabs } = windowOn(), sum = (c) => c.repeat(64);
  const m = { format: 'paw', version: '2.0', files: [{ name: 'f.mp4', role: 'video', size: 5, sha256: sum('a') }, { name: 'f.funscript', role: 'script', size: 5, sha256: sum('b') }, { name: 'f.bean', role: 'bean', size: 5, sha256: sum('c') }] };
  be.packManifest = async () => m;
  be.packUnpack = (p, dir) => { be.files.set(dir + '/f.mp4', 'video f'); be.files.set(dir + '/f.funscript', fs(90)); return { promise: Promise.resolve(m.files), cancel() {} }; };
  be.files.set('C:/dl/f.funscript', fs(90));
  const a = await newProject(tabs, ONE, 1000);
  assert.ok(await tabs.open(['C:/dl/f.funscript', 'C:/dl/f.paw']));
  assert.equal(a.doc.media?.path, ONE, 'the open document is still there');
  assert.equal(tabs.list.length, 2);
});

test('a project picked together with a video that is open opens too', async () => {
  const { be, tabs } = windowOn();
  const a = await newProject(tabs, ONE, 1000), text = be.files.get('C:/clips/one.pawproj');
  be.files.set('C:/alt/second.pawproj', typeof text === 'string' ? text : text.text);
  assert.ok(await tabs.open([ONE, 'C:/alt/second.pawproj']));
  assert.equal(tabs.current.project.path, 'C:/alt/second.pawproj');
  assert.ok(tabs.list.some((t) => t.app === a));
});

test('a script opened by itself whose video has a project without it is offered, never dropped in silence', async () => {
  const { be, tabs, asked, toasts } = windowOn(), S = 'C:/clips/one.funscript';
  const a = await newProject(tabs, ONE, 1000);
  await a.project.close();
  be.files.set(S, fs(90));   // came later, from someone else
  toasts.length = 0;
  assert.ok(await tabs.open([S]));
  assert.equal(tabs.current.project.path, 'C:/clips/one.pawproj');
  assert.deepEqual(asked, ['Import one.funscript'], toasts.join('|'));
  assert.equal(tabs.current.doc.ghosts.length, 1);
  await tabs.current.project.flush(); await tabs.current.project.close();
  assert.ok(await tabs.open([S]));
  assert.equal(asked.length, 1, 'the project has it now: no question');
});

test('a script kept as a reference right after the open is written with the project', async () => {
  const { be, tabs, asked } = windowOn(), S = 'C:/other/x.funscript', saved = () => { const f = be.files.get('C:/clips/one.pawproj'); return JSON.parse(f.text ?? f).ghosts || []; };
  const a = await newProject(tabs, ONE, 1000);
  await a.project.close();
  be.files.set(S, fs(90));
  assert.ok(await tabs.open([ONE, S]));   // answered at once, before the project has settled
  assert.deepEqual(asked, ['Import x.funscript']);
  await tabs.current.project.close();
  assert.equal(saved().length, 1);
});

test('a recent file on a drive that was off at start opens once the drive is back, from the File menu too', async () => {
  const { be, first, tabs } = windowOn(), video = be.files.get(ONE);
  await tabs.open([ONE]); await tabs.current.project.close();
  be.files.delete(ONE); await first.project.refreshRecent();
  assert.equal(first.project.recent[0].missing, true);
  be.files.set(ONE, video);
  const bar = readFileSync(new URL('../src/app/TopBar.svelte', import.meta.url), 'utf8').split('\n').find((l) => l.includes("label: 'Open recent'"));
  assert.doesNotMatch(bar, /disabled/, 'nothing looks again while the window is open: the entry itself has to');
  assert.ok(await first.project.openRecent(ONE));
  assert.equal(first.project.recent[0].missing, false);
});

test('Locate on a missing funscript card offers funscripts', () => {
  const src = readFileSync(new URL('../src/app/ProjectPage.svelte', import.meta.url), 'utf8'), at = src.indexOf('async function locate(c)');
  const filters = new Function('proj', 'c', 'VIDEO_EXT', 'return ' + /filters: (\[.*?\])\s*\}\);/.exec(src.slice(at))[1]);
  assert.deepEqual(filters(false, { kind: 'funscript' }, ['mp4'])[0].extensions, ['funscript']);
  assert.deepEqual(filters(false, { kind: 'video' }, ['mp4'])[0].extensions, ['mp4']);
  assert.deepEqual(filters(true, { kind: 'project' }, ['mp4'])[0].extensions, ['pawproj']);
});

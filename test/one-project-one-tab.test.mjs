// A project is open in one tab, whichever way it is opened: a tab from the last start that is not loaded yet, its video (the
// library's project has another name and folder), the video with its script, two opens at once, Save as onto it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, A, P, PC, TB;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, A, P, PC, TB] = await Promise.all(['/dev/mock-app.js', '/src/app/app.svelte.js', '/src/app/project.svelte.js', '/src/app/project-commands.js', '/src/features/timeline/boot.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const ONE = 'C:/clips/one.mp4', TWO = 'C:/clips/two.mp4';
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }]);
const names = (tabs) => tabs.list.map((t) => t.app.project.path || t.parked.key);
const disk = () => {
  const be = M.mockBackend();
  be.appPaths = async () => ({ data_dir: 'D:/one', cache_dir: 'D:/one/cache', library: 'L:/Lib' });
  be.files.set(ONE, 'video one content'); be.files.set(TWO, 'video two content');
  return be;
};
function windowOn(be, storage = memStorage()) {
  const toasts = [];
  const mk = (opts) => {
    const app = A.createApp({ backend: be, storage, ...opts });
    app.toast = (m) => { toasts.push(m); };
    app.choose = async (q) => q.choices[0].id;
    app.commands.register(PC.default, 'project');
    app.project = P.createProject(app);
    TB.default(app);
    return app;
  };
  const first = mk({});
  first.settings.set('project.newIn', 'appData');   // new projects in the library
  first.tabs.make = () => mk({ settings: first.settings, usage: first.usage, tabs: first.tabs });
  return { first, tabs: first.tabs, toasts };
}
const newProject = async (tabs, video, at) => { assert.ok(await tabs.open([video])); add(tabs.current, at); assert.equal(await tabs.current.project.flush(), true); return tabs.current; };

test('after a restart the video of a library project shows its tab, loaded or not', async () => {
  const be = disk(), storage = memStorage(), w1 = windowOn(be, storage);
  await w1.tabs.restore();
  await newProject(w1.tabs, ONE, 1000);
  await newProject(w1.tabs, TWO, 1000);
  await w1.tabs.closeAll();
  const { tabs } = windowOn(be, storage);
  await tabs.restore();
  const was = names(tabs);
  assert.match(was[0], /^L:\/Lib\/.*one\.pawproj$/);
  assert.ok(tabs.list[0].parked, 'one is not loaded yet');
  assert.ok(await tabs.open([ONE]));
  for (let i = 0; i < 100 && tabs.list.some((t) => t.parked); i++) await wait(10);
  assert.deepEqual(names(tabs), was, 'no third tab');
  assert.equal(tabs.current.project.path, was[0], 'its tab shows');
});

test('the video with its script, and with another script, goes to the open tab', async () => {
  const be = disk(), { tabs } = windowOn(be), fs = JSON.stringify({ actions: [{ at: 0, pos: 0 }, { at: 500, pos: 90 }] });
  const a = await newProject(tabs, ONE, 1000);
  be.files.set('C:/clips/one.funscript', fs); be.files.set('C:/other/x.roll.funscript', fs);
  assert.ok(await tabs.open(['C:/clips/one.funscript', ONE]));
  assert.deepEqual(tabs.list.map((t) => t.app), [a]);
  assert.ok(await tabs.open([ONE, 'C:/other/x.roll.funscript']));
  assert.deepEqual(tabs.list.map((t) => t.app), [a]);
  assert.equal(a.doc.axes.roll?.length, 2, 'the other script is imported there');
});

test('scripts dropped with a video whose tab is not loaded yet, or with the script of an open project, are imported there', async () => {
  const be = disk(), storage = memStorage(), w1 = windowOn(be, storage), fs = JSON.stringify({ actions: [{ at: 0, pos: 0 }, { at: 500, pos: 90 }] });
  await w1.tabs.restore();
  await newProject(w1.tabs, ONE, 1000);
  await newProject(w1.tabs, TWO, 1000);
  await w1.tabs.closeAll();
  be.files.set('C:/other/x.roll.funscript', fs); be.files.set('C:/other/x.pitch.funscript', fs); be.files.set('C:/clips/one.funscript', fs);
  const { tabs } = windowOn(be, storage);
  await tabs.restore();
  assert.ok(tabs.list[0].parked);
  assert.ok(await tabs.open([ONE, 'C:/other/x.roll.funscript']));
  assert.equal(tabs.current.doc.axes.roll?.length, 2);
  tabs.show('home');
  assert.ok(await tabs.open(['C:/clips/one.funscript', 'C:/other/x.pitch.funscript']));
  assert.equal(tabs.list.length, 2, 'no tab of its own for the script');
  assert.equal(tabs.current.doc.axes.pitch?.length, 2);
});

test('an open that only shows the tab its project is in leaves no entry for the next start', async () => {
  const be = disk(), storage = memStorage(), { tabs } = windowOn(be, storage);
  await tabs.restore();
  await newProject(tabs, ONE, 1000);
  await newProject(tabs, TWO, 1000);
  be.files.set('E:/moved/one.mp4', be.files.get(ONE));   // the library finds its project by the contents
  assert.ok(await tabs.open(['E:/moved/one.mp4']));
  assert.deepEqual(JSON.parse(storage.getItem('pawscript.resume')).open, names(tabs));
});

test('a project and its video opened at once make one tab; a tab named by the video goes when its project is open', async () => {
  const be = disk(), { tabs } = windowOn(be), a = await newProject(tabs, ONE, 1000), path = a.project.path;
  await a.project.close();
  await Promise.all([tabs.open([path]), tabs.open([ONE])]);
  for (let i = 0; i < 100 && tabs.list.some((t) => t.parked); i++) await wait(10);
  assert.deepEqual(names(tabs), [path]);
});

test('Save as onto a project open in another tab is refused', async () => {
  const be = disk(), { tabs, toasts } = windowOn(be), a = await newProject(tabs, ONE, 1000), b = await newProject(tabs, TWO, 2000);
  const own = b.project.path, was = be.files.get(a.project.path);
  be.saveDialog = async () => a.project.path;
  assert.equal(await b.project.saveAs(), false);
  assert.equal(await b.project.saveCopy(), false);
  assert.equal(b.project.path, own);
  assert.equal(be.files.get(a.project.path), was);
  assert.match(toasts.at(-1), /is open in another tab/);
});

test('clip.mkv beside clip.mp4 and its project is a video of its own, with the other tab open or closed', async () => {
  for (const open of [true, false]) {
    const be = disk(), { first, tabs, toasts } = windowOn(be), MP4 = 'C:/clips/clip.mp4', MKV = 'C:/clips/clip.mkv';
    first.settings.set('project.newIn', 'beside');
    be.files.set(MP4, 'video one content'); be.files.set(MKV, 'video two other content');
    const a = await newProject(tabs, MP4, 1000);
    assert.equal(a.project.path, 'C:/clips/clip.pawproj');
    if (!open) await a.project.close();
    const b = await newProject(tabs, MKV, 2000), path = b.project.path;
    assert.equal(b.doc.media.path, MKV, toasts.at(-1));
    assert.match(path, /^D:\/one\/projects\/clip-/);
    assert.deepEqual(JSON.parse(be.files.get('C:/clips/clip.pawproj')).axes.stroke.map((p) => p[0]), [1000]);
    await b.project.close();
    assert.ok(await tabs.open([MKV]));
    assert.equal(tabs.current.project.path, path, 'opened again: its own project');
    assert.ok(await tabs.open([MP4]));
    assert.equal(tabs.current.project.path, 'C:/clips/clip.pawproj');
    // the .mp4 gone: the .mkv is the same video in another container
    await tabs.closeAll({ quit: false });
    be.files.delete(MP4); be.files.delete(path); first.settings.set('recent', []);
    assert.ok(await tabs.open([MKV]));
    assert.equal(tabs.current.project.path, 'C:/clips/clip.pawproj');
  }
});

test('a video open with no project yet: its script opened from the Projects page, and the pack it came in opened again, show its tab', async () => {
  const be = disk(), { tabs } = windowOn(be), fs = JSON.stringify({ actions: [{ at: 0, pos: 0 }, { at: 500, pos: 90 }] }), sum = (c) => c.repeat(64);
  const m = { format: 'paw', version: '2.0', files: [{ name: 'f.mp4', role: 'video', size: 5, sha256: sum('a') }, { name: 'f.funscript', role: 'script', size: 5, sha256: sum('b') }, { name: 'f.bean', role: 'bean', size: 5, sha256: sum('c') }] };
  be.packManifest = async () => m;
  be.packUnpack = (p, dir) => { be.files.set(dir + '/f.mp4', 'video f'); be.files.set(dir + '/f.funscript', fs); return { promise: Promise.resolve(m.files), cancel() {} }; };
  be.files.set('C:/clips/one.funscript', fs); be.files.set('C:/other/x.roll.funscript', fs);
  for (const [open, again] of [[[ONE], ['C:/clips/one.funscript', 'C:/other/x.roll.funscript']], [['C:/dl/f.paw'], ['C:/dl/f.paw']]]) {
    assert.ok(await tabs.open(open));
    const a = tabs.current, n = tabs.list.length;
    assert.equal(a.project.path, null);
    tabs.show('home');
    assert.ok(await tabs.open(again));
    assert.deepEqual([tabs.list.length, tabs.current === a], [n, true], open[0]);
  }
  assert.equal(tabs.list[0].app.doc.axes.roll?.length, 2, 'the other script is imported there');
});

test('the Welcome answer "Live action" is for new videos: a project saved with no shots keeps its switch off', async () => {
  const be = disk(), { first, tabs } = windowOn(be), P4 = 'C:/clips/old.pawproj';
  first.settings.set('onboard.scripts', 'live');
  be.files.set(P4, JSON.stringify({ format: 'pawproj', version: 4, media: { path: ONE, name: 'one.mp4', durationMs: 60000 }, axes: { stroke: [[0, 0], [500, 100]] }, bookmarks: [], loops: [], ghosts: [], settings: {} }));
  be.mediaProbe = async () => ({ duration_ms: 60000, video: { fps: 30 } });
  assert.ok(await tabs.open([P4]));
  assert.deepEqual([tabs.current.doc.liveAction, tabs.current.doc.shots.length], [null, 1]);
  assert.ok(await tabs.open([TWO]));
  assert.ok(tabs.current.doc.liveAction, 'a new video has it on');
});

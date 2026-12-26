// paw-tghb8 (task 9): opening a Stash scene (src/app/stash-open.js) against the Node fake Stash: in place when a path pair
// makes its file reachable with Stash's size, else downloaded into the library folder's media\ with Stash's funscript
// beside it. Either way the project goes into the library, whatever project.newIn says, and a transcode opens nothing.
// be.stashDownload / be.stashFunscript are fetch stand-ins for the shell's (src-tauri/src/stash.rs) over the fake.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startFakeStash, graphqlOver, testVideo } from './fake-stash.mjs';
import { stashClient } from '../src/lib/stash.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, S, A;
const fakes = [];
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  S = await server.ssrLoadModule('/src/app/stash-open.js');
  A = await server.ssrLoadModule('/src/app/app.svelte.js');
});
after(async () => { await Promise.all(fakes.map((f) => f.close())); await server?.close(); });

const OSH = '003f7fc000436d43', LIB = `D:/lib/${OSH}`, SHARE = 'D:/share/data';
const FUN = JSON.stringify({ version: '1.0', inverted: false, range: 100, actions: [{ at: 1000, pos: 10 }, { at: 1500, pos: 90 }, { at: 2000, pos: 10 }] });
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }].sort((a, b) => a.at - b.at));
const under = (be, dir) => [...be.files.keys()].filter((k) => k.replace(/\\/g, '/').toLowerCase().startsWith(dir.toLowerCase() + '/')).sort();
const fail = (code, message) => Object.assign(new Error(message), { code });
const gets = (f) => f.seen.filter((r) => r.method === 'GET').map((r) => r.url.split('?')[0]);

async function start(opts = {}) {
  const f = await startFakeStash({
    key: 'k1',
    scenes: [{ id: '7', title: 'clip', interactive: true }],
    files: [{ id: '11', path: '/data/clip.mp4', size: 200003, oshash: OSH, sceneId: '7', bytes: testVideo(), funscript: FUN }],
    ...opts,
  });
  fakes.push(f);
  return f;
}

/** The shell's download (stash.rs download) over fetch: <dest>.part, Range from what it holds, name and size checked
 *  against the scene's primary file, then its oshash; the part goes on a refusal. */
function shellOver(be) {
  be.stashFunscript = async (url, id) => { const r = await fetch(`${url}/scene/${id}/funscript`, { headers: { ApiKey: 'k1' } }); return r.status === 404 ? null : r.text(); };
  be.stashDownload = (url, id, dest, { size, basename, oshash, onProgress }) => {
    const promise = (async () => {
      if (be.files.has(dest)) throw fail('exists', `${dest}: already there, so nothing was downloaded`);
      const part = dest + '.part', have = be.files.get(part)?.length || 0;
      const r = await fetch(`${url}/scene/${id}/stream`, { headers: { ApiKey: 'k1', ...(have ? { Range: `bytes=${have}-` } : {}) } });
      if (!r.ok) throw fail('http', `Stash answered ${r.status}`);
      const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1];
      const body = new Uint8Array(await r.arrayBuffer());
      const all = r.status === 206 ? new Uint8Array([...be.files.get(part), ...body]) : body;
      if ((name && name !== basename) || all.length !== size) { be.files.delete(part); throw fail('transcode', `Stash sent a file named ${name} in place of ${basename} (${size} bytes), likely a transcode; it was not kept`); }
      be.files.set(part, all);
      if ((await be.fileOshash(part)) !== oshash) { be.files.delete(part); throw fail('hash_mismatch', `${basename}: oshash differs`); }
      be.files.delete(part);
      be.files.set(dest, all);
      onProgress?.(1, 'download');
      return { path: dest, size: all.length };
    })();
    promise.catch(() => {});
    return { promise, cancel() {} };
  };
}

async function setup(f, { pairs = [], newIn = 'appData' } = {}) {
  const be = M.mockBackend();
  // the mock's q1 hash reads strings only; a video's bytes get a fixed one (its length is real)
  be.fileFingerprint = async (p) => { if (!be.files.has(p)) throw fail('not_found', 'not found: ' + p); return { size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` }; };
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'D:/lib' });
  shellOver(be);
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [], asked = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  // the open question: every file is left at its default (a file Pawscript didn't write: Reference)
  app.choose = async (o) => { if (!o.rows) return null; asked.push(o.rows.map((r) => r.label)); return 'open'; };
  app.confirm = async () => false;
  app.project = P.createProject(app);
  app.settings.set('project.newIn', newIn);
  app.settings.set('stash.url', f.url);
  app.settings.set('stash.paths', pairs);
  const card = (await stashClient({ stashGraphql: graphqlOver('k1') }, f.url).scenes({})).scenes.find((s) => s.id === '7');
  return { be, app, project: app.project, toasts, asked, card };
}

const stashSource = (f, path, downloaded) => ({ kind: 'stash', server: f.url, sceneId: '7', fileId: '11', stashPath: '/data/clip.mp4', path, downloaded });

test('mapped and reachable: opens in place', async () => {
  const f = await start();
  const { be, app, project, asked, card, toasts } = await setup(f, { pairs: [{ stash: '/data', local: SHARE }] });
  be.files.set(`${SHARE}/clip.mp4`, testVideo());
  be.files.set(`${SHARE}/clip.OG.funscript`, FUN);
  const ok = await S.openStashScene(app, card); assert.equal(ok, true, JSON.stringify(toasts));
  assert.deepEqual(asked, [['clip.OG.funscript']]);
  assert.equal(app.doc.media.path, `${SHARE}/clip.mp4`);
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.deepEqual(under(be, 'D:/share'), [`${SHARE}/clip.OG.funscript`, `${SHARE}/clip.mp4`], 'nothing new beside the video');
  assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)).video, stashSource(f, `${SHARE}/clip.mp4`, false));
  assert.deepEqual(gets(f), [], 'nothing downloaded');
});

test('size differs in place: downloads instead', async () => {
  const f = await start();
  const { be, app, card } = await setup(f, { pairs: [{ stash: '/data', local: SHARE }] });
  be.files.set(`${SHARE}/clip.mp4`, testVideo(1000));
  assert.equal(await S.openStashScene(app, card), true);
  assert.ok(gets(f).includes('/scene/7/stream'), JSON.stringify(gets(f)));
  assert.equal(app.doc.media.path, `${LIB}/media/clip.mp4`);
  assert.equal(be.files.get(`${SHARE}/clip.mp4`).length, 1000, 'his file is left as it is');
});

test('not reachable: downloads video and funscript', async () => {
  const f = await start();
  const { be, app, project, asked, card } = await setup(f);
  assert.equal(await S.openStashScene(app, card), true);
  assert.deepEqual(be.files.get(`${LIB}/media/clip.mp4`), testVideo());
  assert.equal(be.files.get(`${LIB}/media/clip.funscript`), FUN);
  assert.deepEqual(asked, [['clip.funscript']]);
  assert.deepEqual(gets(f), ['/scene/7/stream', '/scene/7/funscript']);
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)).video, stashSource(f, `${LIB}/media/clip.mp4`, true));
  assert.ok(!be.files.has(`${LIB}/media/clip.mp4.part`));
});

test('transcode refused: nothing opened', async () => {
  const f = await start({ transcode: true });
  const { be, app, project, toasts, card } = await setup(f);
  assert.equal(await S.openStashScene(app, card), false);
  const err = toasts.find((t) => t.kind === 'error');
  assert.ok(err && /converted copy of clip\.mp4/.test(err.msg) && /nothing was opened/.test(err.msg), JSON.stringify(toasts));
  assert.deepEqual(under(be, 'D:/lib'), []);
  assert.equal(project.hasDoc, false);
});

test('opening the scene again finds the project', async () => {
  const f = await start();
  const { app, project, card } = await setup(f);
  assert.equal(await S.openStashScene(app, card), true);
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.equal(await project.close(), true);
  assert.equal(await S.openStashScene(app, card), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.deepEqual(app.doc.axes.stroke.map((p) => p.at), [3000]);
  assert.equal(gets(f).filter((u) => u === '/scene/7/stream').length, 1, 'downloaded once');
});

test('a download that was never saved into a project is used again', async () => {
  const f = await start();
  const { app, project, card } = await setup(f);
  assert.equal(await S.openStashScene(app, card), true);
  assert.equal(await project.close(), true);
  assert.equal(await S.openStashScene(app, card), true);
  assert.equal(app.doc.media.path, `${LIB}/media/clip.mp4`);
  assert.equal(gets(f).filter((u) => u === '/scene/7/stream').length, 1, 'downloaded once');
});

test('setting Beside does not matter', async () => {
  const f = await start();
  const { be, app, project, card } = await setup(f, { pairs: [{ stash: '/data', local: SHARE }], newIn: 'beside' });
  be.files.set(`${SHARE}/clip.mp4`, testVideo());
  assert.equal(await S.openStashScene(app, card), true);
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.deepEqual(under(be, 'D:/share'), [`${SHARE}/clip.mp4`]);
});

test('a project beside the file in place is the one opened', async () => {
  const f = await start();
  const { be, app, project, card } = await setup(f, { pairs: [{ stash: '/data', local: SHARE }] });
  be.files.set(`${SHARE}/clip.mp4`, testVideo());
  be.files.set(`${SHARE}/clip.pawproj`, JSON.stringify({ format: 'pawproj', version: 5, media: { path: `${SHARE}/clip.mp4`, name: 'clip.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100]] } }));
  assert.equal(await S.openStashScene(app, card), true);
  assert.equal(project.path, `${SHARE}/clip.pawproj`);
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.deepEqual(under(be, 'D:/lib'), [], 'no second project in the library');
});

// review: a reopen by path (tab restore, Recent, reopenLast all go through openPaths) of a scene never edited stays in the
// library; nothing is ever written beside the file in place or into media\
for (const how of ['in place', 'download']) {
  test(`a scene reopened by path before any edit stays in the library (${how})`, async () => {
    const f = await start();
    const inPlace = how === 'in place';
    const { be, app, project, card, toasts } = await setup(f, { pairs: inPlace ? [{ stash: '/data', local: SHARE }] : [], newIn: 'beside' });
    if (inPlace) be.files.set(`${SHARE}/clip.mp4`, testVideo());
    assert.equal(await S.openStashScene(app, card), true);
    const video = app.doc.media.path;
    assert.equal(await project.close(), true);
    assert.equal(await project.openPaths([video]), true, JSON.stringify(toasts));
    assert.equal(project.path, `${LIB}/clip.pawproj`);
    add(app, 3000);
    assert.equal(await project.flush(), true);
    assert.equal(project.path, `${LIB}/clip.pawproj`);
    assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)).video, stashSource(f, video, !inPlace));
    assert.deepEqual(under(be, 'D:/share'), inPlace ? [`${SHARE}/clip.mp4`] : []);
    assert.ok(![...be.files.keys()].some((k) => /media\/.*\.pawproj$/.test(k)), 'no project in media');
  });
}

test('a video inside the library folder is placed there whatever project.newIn says', async () => {
  const f = await start();
  const { be, app, project, toasts } = await setup(f, { newIn: 'beside' });
  be.files.set(`${LIB}/media/clip.mp4`, testVideo());
  assert.equal(await project.openPaths([`${LIB}/media/clip.mp4`]), true, JSON.stringify(toasts));
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.equal(be.files.has(`${LIB}/media/clip.pawproj`), false);
});

/** A window with tabs, as boot.js builds it (the parts this needs), on setup's backend and settings. */
function windowOn(be, app0) {
  const mk = (opts) => {
    const a = A.createApp({ backend: be, storage: memStorage(), ...opts });
    a.toast = app0.toast; a.choose = app0.choose; a.confirm = app0.confirm;
    a.project = P.createProject(a);
    return a;
  };
  const first = mk({ settings: app0.settings });
  first.tabs.make = () => mk({ settings: first.settings, usage: first.usage, tabs: first.tabs });
  return first;
}

for (const [how, pairs] of [['in place', [{ stash: '/data', local: SHARE }]], ['downloaded', []]]) {
  test(`a scene open already, or still opening, only shows its tab (${how})`, async () => {
    const f = await start();
    const s = await setup(f, { pairs }), { be, card } = s;
    if (pairs.length) be.files.set(`${SHARE}/clip.mp4`, testVideo());
    const app = windowOn(be, s.app), tabs = app.tabs;
    assert.equal(S.sceneOpen(app, card, 'D:/lib'), false);
    // two quick clicks (the second during a download: 'Already downloading'), then a third once it is open (no edit: no
    // project written yet)
    assert.deepEqual(await Promise.all([S.openStashScene(app, card), S.openStashScene(app, card)]), [true, !!pairs.length]);
    assert.equal(await S.openStashScene(app, card), true);
    assert.equal(tabs.list.length, 1, JSON.stringify(tabs.list.map((t) => t.app.doc.media?.path)));
    assert.equal(S.sceneOpen(app, card, 'D:/lib'), true);
    assert.ok(gets(f).filter((u) => u === '/scene/7/stream').length <= 1, 'downloaded once at most');
  });
}

test('paw-but9u: Add to while the same scene\'s tab is still opening, or open with no project written yet: one app has it, and its project is the answer', async () => {
  for (const wait of [false, true]) for (const pairs of [[], [{ stash: '/data', local: SHARE }]]) {
    const f = await start();
    const s = await setup(f, { pairs }), { be, card } = s;
    if (pairs.length) be.files.set(`${SHARE}/clip.mp4`, testVideo());
    const app = windowOn(be, s.app), tabs = app.tabs;
    const seen = new Set(), bg = tabs.background.bind(tabs);
    tabs.background = (fn) => bg((a) => { seen.add(a); return fn(a); });
    const o = S.openStashScene(app, card);
    if (wait) await o;
    assert.equal(await S.openStashScene(app, card, { add: true }), `${LIB}/clip.pawproj`, JSON.stringify(s.toasts));
    assert.equal(await o, true);
    assert.equal(seen.size, 0, 'no second app opened it');
    assert.equal(tabs.list.length, 1);
    assert.equal(tabs.list[0].app.project.path, `${LIB}/clip.pawproj`);
  }
});

test('paw-but9u: a scene added hidden whose work comes back from app data still asks about the scripts beside the video, once', async () => {
  const f = await start();
  const s = await setup(f), { be, card } = s;
  const app = windowOn(be, s.app), tabs = app.tabs;
  await S.openStashScene(app, card, { add: true });
  // newer work in app data than the project: its record says undecided too (the hidden write failed)
  const pd = JSON.parse(be.files.get(`${LIB}/clip.pawproj`));
  assert.equal(pd.scriptFiles?.undecided, true);
  await be.autosaveWrite({ projectPath: `${LIB}/clip.pawproj`, session: 's1', title: 'clip', content: be.files.get(`${LIB}/clip.pawproj`) });
  assert.equal(await S.openStashScene(app, card), true);
  assert.match(s.toasts.map((t) => t.msg).join('\n'), /Restored the work kept in app data/);
  assert.deepEqual(s.asked, [['clip.funscript']]);
  const a = tabs.list[0].app;
  assert.equal(a.doc.ghosts.length, 1);
  await a.project.flush();
  assert.equal(JSON.parse(be.files.get(`${LIB}/clip.pawproj`)).scriptFiles?.undecided, undefined);
});

// Add to > Library: the project is made the way opening makes it, with no tab shown or left
for (const [how, pairs] of [['in place', [{ stash: '/data', local: SHARE }]], ['downloaded', []]]) {
  test(`add to the library: its project is written, no tab opens (${how})`, async () => {
    const f = await start();
    const s = await setup(f, { pairs }), { be, card } = s;
    if (pairs.length) { be.files.set(`${SHARE}/clip.mp4`, testVideo()); be.files.set(`${SHARE}/clip.OG.funscript`, FUN); }
    const app = windowOn(be, s.app), tabs = app.tabs, steps = [];
    assert.equal(await S.openStashScene(app, card, { add: true, onProgress: (x) => steps.push(x) }), `${LIB}/clip.pawproj`, JSON.stringify(s.toasts));
    assert.deepEqual(s.asked, [], 'a hidden add never asks about the scripts beside the video');
    assert.equal(tabs.list.length, 0, 'no tab left');
    assert.equal(tabs.home, true, 'the page stays');
    assert.equal(tabs.apps.length, 1, 'its app is gone');
    assert.ok(be.files.has(`${LIB}/clip.pawproj`), JSON.stringify(under(be, 'D:/lib')));
    assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)).video, stashSource(f, pairs.length ? `${SHARE}/clip.mp4` : `${LIB}/media/clip.mp4`, !pairs.length));
    assert.equal(steps.at(-1), pairs.length ? undefined : 1, 'progress to the end when downloaded');
    assert.equal(S.sceneOpen(app, card, 'D:/lib'), false);
    // again: it is in the library, nothing is downloaded or written again
    const before = gets(f).length, files = under(be, 'D:/lib').join();
    assert.equal(await S.openStashScene(app, card, { add: true }), `${LIB}/clip.pawproj`);
    assert.equal(gets(f).length, before);
    assert.equal(under(be, 'D:/lib').join(), files);
    assert.equal(tabs.list.length, 0);
    // and opening it afterwards is the library project, and it asks about the scripts beside the video as a first open does
    assert.equal(await S.openStashScene(app, card), true);
    assert.equal(tabs.list.length, 1);
    assert.equal(tabs.list[0].app.project.path, `${LIB}/clip.pawproj`);
    assert.deepEqual(s.asked, [[pairs.length ? 'clip.OG.funscript' : 'clip.funscript']], 'the first real open asks Edit / Reference / Ignore');
    const opened = tabs.list[0].app;
    assert.equal(opened.doc.ghosts.length, 1, 'its answer (Reference, the default for a file Pawscript did not write) is applied');
    await opened.project.flush();   // no edit: the answer itself is written
    assert.equal(JSON.parse(be.files.get(`${LIB}/clip.pawproj`)).scriptFiles?.undecided, undefined, 'and written: undecided is gone');
    assert.equal(await opened.project.close({ anyway: true }), true);
    assert.equal(await S.openStashScene(app, card), true);
    assert.equal(s.asked.length, 1, 'the next open does not ask again');
  });
}

test('add to the library: a transcode adds nothing and says so', async () => {
  const f = await start({ transcode: true });
  const s = await setup(f), { be, card } = s;
  const app = windowOn(be, s.app);
  assert.equal(await S.openStashScene(app, card, { add: true }), false);
  assert.equal(app.tabs.list.length, 0);
  assert.equal(app.tabs.apps.length, 1);
  assert.deepEqual(under(be, 'D:/lib'), []);
  assert.match(s.toasts.at(-1).msg, /converted copy/);
});

test('a background open and a plain open at once each get an app of their own', async () => {
  const f = await start();
  const s = await setup(f), app = windowOn(s.be, s.app), tabs = app.tabs, seen = [];
  const slow = tabs.background(async (a) => { seen.push(a); await new Promise((r) => setTimeout(r, 30)); return false; });
  const other = tabs.into(async (a) => { seen.push(a); return false; });
  await Promise.all([slow, other]);
  assert.equal(seen.length, 2);
  assert.notEqual(seen[0], seen[1]);
  // and two backgrounds
  seen.length = 0;
  await Promise.all([tabs.background(async (a) => { seen.push(a); await new Promise((r) => setTimeout(r, 20)); return false; }), tabs.background(async (a) => { seen.push(a); return false; })]);
  assert.notEqual(seen[0], seen[1]);
  assert.equal(tabs.apps.length, 1, 'both apps gone again');
});

test('add to the library: a document that cannot be closed shows as a tab, with its error', async () => {
  const f = await start();
  const s = await setup(f), { be, card } = s;
  const app = windowOn(be, s.app), tabs = app.tabs, make = tabs.make;
  tabs.make = () => { const a = make(); a.project.close = async () => { a.toast('kept open', 'error'); return false; }; return a; };
  assert.equal(await S.openStashScene(app, card, { add: true }), `${LIB}/clip.pawproj`);
  assert.equal(tabs.list.length, 1, 'its tab shows');
  assert.equal(tabs.home, false);
  assert.ok(be.files.has(`${LIB}/clip.pawproj`));
});

test('add in place: a project the file has beside it is returned, no second one is made in the library', async () => {
  const f = await start();
  const s = await setup(f, { pairs: [{ stash: '/data', local: SHARE }] }), { be, card } = s;
  be.files.set(`${SHARE}/clip.mp4`, testVideo());
  be.files.set(`${SHARE}/clip.pawproj`, JSON.stringify({ format: 'pawproj', version: 5, media: { path: `${SHARE}/clip.mp4`, name: 'clip.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100]] } }));
  const app = windowOn(be, s.app);
  assert.equal(await S.openStashScene(app, card, { add: true }), `${SHARE}/clip.pawproj`);
  assert.deepEqual(under(be, 'D:/lib'), []);
  assert.equal(app.tabs.list.length, 0);
});

test('open while the same scene is being added: it waits, says so, and opens the result; a second add is the same job', async () => {
  const f = await start();
  const s = await setup(f), { be, card, toasts } = s;
  const app = windowOn(be, s.app), tabs = app.tabs;
  const a = S.openStashScene(app, card, { add: true });
  const again = S.openStashScene(app, card, { add: true });
  const o = S.openStashScene(app, card);
  assert.equal(await a, `${LIB}/clip.pawproj`);
  assert.equal(await again, `${LIB}/clip.pawproj`);
  assert.equal(await o, true);
  assert.ok(toasts.some((t) => /Still adding clip\.mp4/.test(t.msg)), JSON.stringify(toasts));
  assert.equal(tabs.list.length, 1);
  assert.equal(tabs.list[0].app.project.path, `${LIB}/clip.pawproj`);
  assert.equal(gets(f).filter((u) => u === '/scene/7/stream').length, 1, 'downloaded once');
});

test('a scene without a file: no tab is looked for, and opening it says why', async () => {
  const f = await start({ files: [] });
  const { app, card, toasts } = await setup(f);
  assert.equal(S.sceneOpen(app, card, 'D:/lib'), false);
  assert.equal(await S.openStashScene(app, card), false);
  assert.deepEqual(toasts.map((t) => t.msg), ["Can't open clip: Stash has no file for this scene"]);
});

test('a name Windows refuses (a Stash on Linux): downloaded under a name it takes, and found again', async () => {
  const f = await start({ files: [{ id: '11', path: '/data/Part 1: what? #5 100%.mp4', size: 200003, oshash: OSH, sceneId: '7', bytes: testVideo(), funscript: FUN }] });
  const { be, app, project, card, toasts } = await setup(f), media = `${LIB}/media/Part 1_ what_ #5 100%.mp4`;
  assert.equal(await S.openStashScene(app, card), true, JSON.stringify(toasts));
  assert.ok(be.files.get(media)?.length === 200003, JSON.stringify([...be.files.keys()]));
  assert.ok(be.files.has(media.replace(/mp4$/, 'funscript')));
  assert.equal(app.doc.media.path, media);
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.equal(project.path, `${LIB}/Part 1_ what_ _5 100_.pawproj`);
});

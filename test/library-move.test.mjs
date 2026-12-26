// paw-tghb8 (task 4): Move to library (asks first, carries the project, its runs and history, leaves the published funscripts
// where they are as published earlier) and the fold of <data_dir>/projects into the library at start.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, F;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  F = await server.ssrLoadModule('/src/app/library-fold.js');
});
after(() => server?.close());

const V = 'C:/clips/clip.mp4', OSH = '003f7fc000436d43', LIB = `D:/lib/${OSH}`;
const bytes = () => Uint8Array.from({ length: 200003 }, (_, i) => (i * 31 + 7) & 0xff);
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }].sort((a, b) => a.at - b.at));
const under = (be, dir) => [...be.files.keys()].filter((k) => k.replace(/\\/g, '/').toLowerCase().startsWith(dir.toLowerCase() + '/')).sort();
const proj = (media) => JSON.stringify({ format: 'pawproj', version: 3, media: { path: media, name: media.split('/').pop(), durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100]] } });

function setup({ newIn = 'beside', confirm = true } = {}) {
  const be = M.mockBackend();
  be.files.set(V, bytes());
  be.fileFingerprint = async (p) => { if (!be.files.has(p)) throw Object.assign(new Error('not found: ' + p), { code: 'not_found' }); return { size: be.files.get(p).length, fingerprint: `q1-${be.files.get(p).length}-c0ffee00` }; };
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'D:/lib' });
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  const toasts = [], asked = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.choose = async () => null;
  app.confirm = async (o) => { asked.push(o); return confirm; };
  app.project = P.createProject(app);
  app.settings.set('project.newIn', newIn);
  return { be, app, project: app.project, toasts, asked };
}

/** A project beside the video, published twice (v2), with a tracker run. */
async function besideProject(s) {
  const { app, project } = s;
  assert.equal(await project.openPaths([V]), true);
  add(app, 1000);
  app.doc.ghosts = [...app.doc.ghosts, { id: 'run1', name: 'Run 1', script: [{ at: 0, pos: 0 }, { at: 500, pos: 100 }], visible: true, source: { kind: 'tracker', tracker: 'flow' } }];
  assert.equal(await project.flush(), true);
  assert.equal(project.path, 'C:/clips/clip.pawproj');
  assert.equal(await project.publish(), true);
  add(app, 2000);
  assert.equal(await project.publish(), true);
  assert.equal(project.published.version, 2);
}

test('move asks first', async () => {
  const s = setup({ confirm: false });
  await besideProject(s);
  const keys = [...s.be.files.keys()].sort();
  assert.equal(await s.project.moveToLibrary(), false);
  assert.equal(s.asked.length, 1);
  assert.equal(s.asked[0].title, 'Move to library?');
  assert.match(s.asked[0].message, /clip\.pawproj/);
  assert.match(s.asked[0].message, /D:\/lib/);
  assert.deepEqual([...s.be.files.keys()].sort(), keys);
  assert.equal(s.project.path, 'C:/clips/clip.pawproj');
});

test('move carries project, runs and history', async () => {
  const s = setup();
  const { be, app, project } = s;
  await besideProject(s);
  const FS = 'C:/clips/clip.funscript', pub = be.files.get(FS);
  be.files.set('C:/clips/clip.pawruns', 'runs');   // the mock app has no tracking block to write one
  const hist = under(be, 'C:/clips/clip.pawhistory').filter((k) => !/lock\.json$/.test(k));
  assert.ok(hist.some((k) => /index\.json$/.test(k)), 'a history to move');
  assert.ok(hist.length >= 2, 'and a checkpoint');
  // the Projects page filed it in a folder
  app.settings.set('library', { v: 1, folders: [{ id: 'f1', name: 'Mine' }], items: [{ path: 'C:/clips/clip.pawproj', folder: 'f1', tags: [] }] });
  assert.equal(await project.moveToLibrary(), true);
  const NEW = `${LIB}/clip.pawproj`;
  assert.equal(project.path, NEW);
  assert.equal(project.isLibrary, true);
  assert.deepEqual(under(be, 'C:/clips'), [FS, V], 'only the video and its published funscript stay');
  assert.equal(be.files.get(FS), pub, 'the published funscript is untouched');
  assert.ok(be.files.has(NEW));
  assert.equal(be.files.get(`${LIB}/clip.pawruns`), 'runs');
  for (const k of hist) assert.ok(be.files.has(k.replace('C:/clips/', `${LIB}/`)), k);
  assert.deepEqual(JSON.parse(be.files.get(`${LIB}/source.json`)), { v: 1, oshash: OSH, project: 'clip.pawproj', video: { kind: 'local', path: V } });
  assert.equal(project.published.version, 2);
  assert.deepEqual(app.doc.project.extra.publishedEarlier, [{ path: FS, axis: 'stroke', version: 2 }]);
  assert.equal(app.doc.files.stroke?.path ?? null, null);
  assert.deepEqual(JSON.parse(be.files.get(NEW)).publishedEarlier, [{ path: FS, axis: 'stroke', version: 2 }], 'written');
  const recent = app.settings.get('recent').map((e) => e.path);
  assert.ok(recent.includes(NEW));
  assert.ok(!recent.some((p) => /^C:\/clips\/clip\.pawproj$/i.test(p)), 'the old recent entry is gone');
  assert.deepEqual(app.settings.get('library').items.map((i) => i.path), [NEW], 'its Projects page folder follows it');
  assert.equal(app.tabs.appFor(NEW), app, 'the tab shows the moved project');
  // an edit writes only in the library
  add(app, 3000);
  assert.equal(await project.flush(), true);
  assert.deepEqual(under(be, 'C:/clips'), [FS, V]);
  assert.equal(be.files.get(FS), pub);
  // reopened: still v2, still no save target beside the video
  await project.close();
  assert.equal(await project.openPaths([V]), true);
  assert.equal(project.path, NEW);
  assert.equal(project.published.version, 2);
  assert.equal(app.doc.files.stroke?.path ?? null, null);
});

test('move refuses a taken folder', async () => {
  const s = setup();
  const { be, project, toasts } = s;
  await besideProject(s);
  be.files.set(`${LIB}/other.pawproj`, proj(V));
  be.files.set(`${LIB}/source.json`, JSON.stringify({ v: 1, oshash: OSH, project: 'other.pawproj', video: { kind: 'local', path: V } }));
  const keys = [...be.files.keys()].sort();
  assert.equal(await project.moveToLibrary(), false);
  assert.deepEqual([...be.files.keys()].sort(), keys);
  assert.equal(project.path, 'C:/clips/clip.pawproj');
  const t = toasts.find((x) => x.kind === 'warn');
  assert.ok(t, JSON.stringify(toasts));
  assert.equal(t.msg, 'This video already has a library project, other.pawproj');
  assert.equal(t.opts.action?.label, 'Open it');
});

test('move: a failed step moves the moved files back', async () => {
  const s = setup();
  const { be, project, toasts } = s;
  await besideProject(s);
  const mv = be.movePath.bind(be);
  be.movePath = async (from, to) => { if (/pawhistory$/.test(from) && to.startsWith('D:/lib')) throw Object.assign(new Error('access denied'), { code: 'permission_denied' }); return mv(from, to); };
  const noLock = () => under(be, 'C:/clips').filter((k) => !/lock\.json$/.test(k));   // the lock is taken again
  const before = noLock();
  assert.equal(await project.moveToLibrary(), false);
  assert.deepEqual(noLock(), before);
  assert.equal(project.path, 'C:/clips/clip.pawproj');
  assert.ok(!be.files.has(`${LIB}/clip.pawproj`));
  assert.ok(toasts.some((t) => t.kind === 'error' && /access denied/.test(t.msg)), JSON.stringify(toasts));
});

const OLD = 'D:/data/projects/clip-1a2b3c4d.pawproj', GONE = 'D:/data/projects/gone-5e6f7a8b.pawproj';

test('fold: projects folder into the library', async () => {
  const { be, app, toasts } = setup();
  be.files.set(OLD, proj(V));
  be.files.set('D:/data/projects/clip-1a2b3c4d.pawruns', '{}');
  be.files.set(GONE, proj('C:/clips/gone.mp4'));
  app.settings.set('recent', [{ path: OLD, kind: 'project', video: V, openedAt: 5 }]);
  assert.deepEqual(await F.foldProjects(app), { moved: 1, stayed: 1 });
  const NEW = `${LIB}/clip-1a2b3c4d.pawproj`;
  assert.ok(be.files.has(NEW) && !be.files.has(OLD));
  assert.ok(be.files.has(`${LIB}/clip-1a2b3c4d.pawruns`));
  assert.equal(JSON.parse(be.files.get(`${LIB}/source.json`)).project, 'clip-1a2b3c4d.pawproj');
  assert.ok(be.files.has(GONE), 'its video is missing: it stays');
  assert.deepEqual(app.settings.get('recent').map((e) => e.path), [NEW]);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].kind, 'quiet');
  assert.match(toasts[0].msg, /1 project moved into the library/);
  assert.deepEqual(await F.foldProjects(app), { moved: 0, stayed: 1 });
  assert.equal(toasts.length, 1, 'no toast when nothing moved');
  // and the video finds it
  assert.equal(await app.project.openPaths([V]), true);
  assert.equal(app.project.path, NEW);
});

test('fold: a folder already taken', async () => {
  const { be, app, toasts } = setup();
  be.files.set(OLD, proj(V));
  be.files.set(`${LIB}/other.pawproj`, proj(V));
  be.files.set(`${LIB}/source.json`, JSON.stringify({ v: 1, oshash: OSH, project: 'other.pawproj', video: { kind: 'local', path: V } }));
  const keys = [...be.files.keys()].sort();
  assert.deepEqual(await F.foldProjects(app), { moved: 0, stayed: 1 });
  assert.deepEqual([...be.files.keys()].sort(), keys);
  assert.equal(toasts.length, 0);
});

test('move: an edit made while it moves is kept', async () => {
  const s = setup();
  const { be, app, project } = s;
  await besideProject(s);
  const mv = be.movePath.bind(be);
  be.movePath = async (from, to) => { const r = await mv(from, to); if (/pawproj$/.test(from)) add(app, 4000); return r; };
  assert.equal(await project.moveToLibrary(), true);
  assert.ok(app.doc.axes.stroke.some((p) => p.at === 4000), 'the edit is still in the document');
  assert.ok(JSON.parse(be.files.get(`${LIB}/clip.pawproj`)).axes.stroke.some((p) => (Array.isArray(p) ? p[0] : p.at) === 4000), 'and in the moved file');
});

test('move: a write during the edit write goes to the moved file, never back', async () => {
  const s = setup();
  const { be, app, project } = s;
  await besideProject(s);
  const mv = be.movePath.bind(be);
  be.movePath = async (from, to) => { const r = await mv(from, to); if (/pawproj$/.test(from)) add(app, 4000); return r; };
  // the autosave tick fires while the edits are being written into the moved file
  let tick = null;
  for (const k of ['writeText', 'writeWithBackup']) {
    const w = be[k].bind(be);
    be[k] = async (p, ...a) => { if (!tick && /^D:\/lib\/.*\.pawproj$/.test(p)) tick = project.flush(); return w(p, ...a); };
  }
  assert.equal(await project.moveToLibrary(), true);
  await tick;
  assert.ok(tick, 'the tick fired');
  assert.ok(!be.files.has('C:/clips/clip.pawproj'), 'no project recreated at the old place');
  assert.ok(JSON.parse(be.files.get(`${LIB}/clip.pawproj`)).axes.stroke.some((p) => (Array.isArray(p) ? p[0] : p.at) === 4000));
});

test('move: edits that cannot be written into the moved file stay bound to it', async () => {
  const s = setup();
  const { be, app, project, toasts } = s;
  await besideProject(s);
  const mv = be.movePath.bind(be);
  be.movePath = async (from, to) => { const r = await mv(from, to); if (/pawproj$/.test(from)) add(app, 4000); return r; };
  for (const k of ['writeText', 'writeWithBackup']) {
    const w = be[k].bind(be);
    be[k] = async (p, ...a) => { if (/^D:\/lib\/.*\.pawproj$/.test(p) && be.files.has(p)) throw Object.assign(new Error('disk full'), { code: 'io' }); return w(p, ...a); };
  }
  assert.equal(await project.moveToLibrary(), false);
  assert.equal(project.path, `${LIB}/clip.pawproj`);
  assert.ok(app.doc.dirty, 'the edits are still open');
  const t = toasts.find((x) => x.kind === 'warn' && /Moved clip\.pawproj into the library/.test(x.msg));
  assert.ok(t, JSON.stringify(toasts));
  assert.match(t.msg, /D:\/lib\/003f7fc000436d43\/clip\.pawproj/);
  await project.flush();   // the next tick
  assert.ok(!be.files.has('C:/clips/clip.pawproj'), 'no second project at the old place');
});

test('move: a folder whose source could not be removed says where its copy is', async () => {
  const s = setup();
  const { be, project, toasts } = s;
  await besideProject(s);
  const mv = be.movePath.bind(be);
  // across drives: the copy is made, then removing the source fails partway
  be.movePath = async (from, to) => {
    if (!(/pawhistory$/.test(from) && to.startsWith('D:/lib'))) return mv(from, to);
    for (const k of under(be, from)) be.files.set(to + k.slice(from.length), be.files.get(k));
    throw Object.assign(new Error('the file is in use'), { code: 'io' });
  };
  assert.equal(await project.moveToLibrary(), false);
  const t = toasts.find((x) => x.kind === 'error');
  assert.ok(t, JSON.stringify(toasts));
  assert.match(t.msg, /clip\.pawhistory could not be moved: the file is in use\. A copy of it was left at D:\/lib\/003f7fc000436d43\/clip\.pawhistory/);
});

// bughunt: the share went away between two moves, so the .pawproj could not be moved back and the video opened as new the next time
test('move: a project that could not be moved back is written beside its video again', async () => {
  const s = setup();
  const { be, app, project } = s;
  await besideProject(s);
  const mv = be.movePath.bind(be);
  let gone = false;
  be.movePath = async (from, to) => {
    if (gone || /pawhistory$/.test(from)) { gone = true; throw Object.assign(new Error('the share is gone'), { code: 'io' }); }
    return mv(from, to);
  };
  assert.equal(await project.moveToLibrary(), false);
  be.movePath = mv;
  assert.equal(await project.flush(), true);
  assert.ok(be.files.has('C:/clips/clip.pawproj'), 'written again');
  await project.close();
  assert.equal(await project.openPaths([V]), true);
  assert.deepEqual(app.doc.axes.stroke.map((p) => p.at), [1000, 2000]);
});

test('fold: a project with unsaved work in app data stays', async () => {
  const { be, app } = setup();
  be.files.set(OLD, proj(V));
  be.autosaveList = async () => [{ id: 'a1', project_path: OLD.replace(/\//g, '\\'), unsaved_work: true, snapshots: [{ path: 'D:/data/autosave/a1/s.json' }], updated_ms: 9 }];
  assert.deepEqual(await F.foldProjects(app), { moved: 0, stayed: 1 });
  assert.ok(be.files.has(OLD));
  be.autosaveList = async () => { throw new Error('unreadable'); };
  assert.deepEqual(await F.foldProjects(app), { moved: 0, stayed: 0 }, 'autosaves not read: nothing moves');
  assert.ok(be.files.has(OLD));
});

test('fold: a project a tab names stays, and the fold runs after the tabs are back', async () => {
  const { be, app } = setup();
  be.files.set(OLD, proj(V));
  app.tabs.parked = { ...app.tabs.parked, [app.tabId]: { key: OLD, name: 'clip', loading: false } };
  assert.deepEqual(await F.foldProjects(app), { moved: 0, stayed: 1 });
  assert.ok(be.files.has(OLD));
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8');
  assert.ok(src.indexOf('await foldProjects(app)') > src.indexOf('await app.tabs.restore()'), 'an offline video never holds the tabs up');
});

// bughunt: a reference record (Track › Use as a reference) names the .pawproj and .pawruns; a move takes them along
test('move and fold: reference records follow the project', async () => {
  const ref = (project, runsFile) => JSON.stringify({ kind: 'pawscript-reference', v: 1, project, runsFile, run: 'r1', t0: 0, t1: 2000 });
  const OTHER = ref('C:/elsewhere/x.pawproj', 'C:/elsewhere/x.pawruns');
  // the fold
  let s = setup();
  s.be.files.set(OLD, proj(V));
  s.be.files.set('D:/data/projects/clip-1a2b3c4d.pawruns', '{}');
  s.be.files.set('D:/data/references/a.json', ref(OLD, 'D:/data/projects/clip-1a2b3c4d.pawruns'));
  s.be.files.set('D:/data/references/b.json', OTHER);
  assert.deepEqual(await F.foldProjects(s.app), { moved: 1, stayed: 0 });
  let r = JSON.parse(s.be.files.get('D:/data/references/a.json'));
  assert.deepEqual([r.project, r.runsFile], [`${LIB}/clip-1a2b3c4d.pawproj`, `${LIB}/clip-1a2b3c4d.pawruns`]);
  assert.equal(r.run, 'r1');
  assert.equal(s.be.files.get('D:/data/references/b.json'), OTHER, 'another project\'s record is untouched');
  // Move to library
  s = setup();
  await besideProject(s);
  s.be.files.set('C:/clips/clip.pawruns', 'runs');
  s.be.files.set('D:/data/references/a.json', ref('C:/clips/clip.pawproj', 'C:/clips/clip.pawruns'));
  assert.equal(await s.project.moveToLibrary(), true);
  r = JSON.parse(s.be.files.get('D:/data/references/a.json'));
  assert.deepEqual([r.project, r.runsFile], [`${LIB}/clip.pawproj`, `${LIB}/clip.pawruns`]);
});

// bughunt: move_path moved the history whole but couldn't delete its old copy (renamed aside): the move is done and says so
test('move: an old copy that could not be deleted is said', async () => {
  const s = setup();
  const { be, project, toasts } = s;
  await besideProject(s);
  const mv = be.movePath.bind(be), ASIDE = 'C:/clips/clip.pawhistory.moved-1';
  be.movePath = async (from, to) => {
    const r = await mv(from, to);
    return /pawhistory$/.test(from) ? { ...r, copied: true, left: ASIDE } : r;
  };
  assert.equal(await project.moveToLibrary(), true);
  const t = toasts.filter((x) => /moved-1/.test(x.msg));
  assert.equal(t.length, 1, JSON.stringify(toasts));
  assert.equal(t[0].kind, 'warn');
  assert.match(t[0].msg, /^Moved clip\.pawproj into the library\. An old copy could not be deleted, delete it yourself: C:\/clips\/clip\.pawhistory\.moved-1$/);
});

// review: a move moved back after a later step failed can leave its own copy aside too: said in the error
test('moveAll: a rollback that left an old copy says so', async () => {
  const be = { stat: async () => ({ exists: false }),
    movePath: async (from, to) => {
      if (from === 'C:/p/b.pawruns') throw Object.assign(new Error('disk full'), { code: 'io' });
      return { path: to, copied: true, left: from + '.moved-1' };
    } };
  await assert.rejects(F.moveAll(be, [['C:/p/a.pawproj', 'D:/l/a.pawproj'], ['C:/p/b.pawruns', 'D:/l/b.pawruns']]),
    (e) => /b\.pawruns could not be moved: disk full\. An old copy could not be deleted, delete it yourself: C:\/p\/a\.pawproj\.moved-1, D:\/l\/a\.pawproj\.moved-1$/.test(e.message) || assert.fail(e.message));
});

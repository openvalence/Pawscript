// The setup's "move the ones there are" (src/app/library-fold.js besideProjects, moveProjects): which projects are found, each one copied
// and its old files in the Recycle Bin, Cancel between two, and every one that cannot move left whole and named.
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

const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const under = (be, dir) => [...be.files.keys()].filter((k) => k.startsWith(dir + '/')).sort();
const proj = (media, more = {}) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: media, name: media.split('/').pop(), durationMs: 60000, fps: 30, ...more }, axes: { stroke: [[1000, 0], [1500, 100]] } });

function setup() {
  const be = M.mockBackend();
  be.fileFingerprint = async (p) => { if (!be.files.has(p)) throw new Error('not found: ' + p); return { size: 1, fingerprint: `q1-1-${be.files.get(p)[0].toString(16).padStart(8, '0')}` }; };
  be.appPaths = async () => ({ data_dir: 'D:/data', cache_dir: 'D:/cache', library: 'D:/lib' });
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false }), toasts = [];
  app.toast = (msg, kind = 'info', opts = {}) => { toasts.push({ msg, kind, opts }); };
  app.project = P.createProject(app);
  let n = 0;
  /** A project beside its video, with a script, runs and a history. -> its path */
  const make = (stem, recent = true) => {
    const seed = ++n;
    be.files.set(`${stem}.mp4`, Uint8Array.from({ length: 200000 }, (_, i) => (i * 31 + 7 * seed + seed) & 0xff).fill(seed, 0, 9));
    be.files.set(`${stem}.funscript`, 'script');
    be.files.set(`${stem}.pawproj`, proj(`${stem}.mp4`));
    be.files.set(`${stem}.pawruns`, 'runs' + seed);
    be.files.set(`${stem}.pawhistory/index.json`, '{"v":1,"checkpoints":[]}');
    if (recent) app.settings.set('recent', [...app.settings.get('recent'), { path: `${stem}.pawproj`, kind: 'project', video: `${stem}.mp4`, openedAt: seed }]);
    return `${stem}.pawproj`;
  };
  return { be, app, toasts, make };
}
const ODD = ['C:/a/plain', 'C:/a/50% #1 “it\'s” 🐾', 'C:/b/Größe [x] & y'];

test('every project the page knows is found, moved with its runs and history, and the old files are in the Recycle Bin', async () => {
  const { be, app, make } = setup();
  const list = ODD.map((s) => make(s));
  const linked = make('E:/set/sub/linked', false);
  app.settings.set('library', { v: 1, folders: [{ id: 'f1', name: 'Set', dir: 'E:/set' }], items: [{ path: list[0], folder: 'f1', tags: ['x'] }] });
  be.files.set('D:/lib/00/in.pawproj', proj('C:/x.mp4'));
  app.settings.set('recent', [...app.settings.get('recent'), { path: 'D:/lib/00/in.pawproj', kind: 'project' }, { path: 'C:/a/deleted.pawproj', kind: 'project' }, { path: 'Z:/away/gone.pawproj', kind: 'project' }, { path: 'C:/a/plain.mp4', kind: 'video' }]);
  const found = await F.besideProjects(app);
  assert.deepEqual([...found.list].sort(), [...list, linked].sort());
  assert.deepEqual(found.away, [{ path: 'Z:/away/gone.pawproj', why: 'its folder is not there' }], 'a deleted one is not named, one on a drive that is gone is');
  const steps = [];
  const r = await F.moveProjects(app, found.list, { onstep: (i, p) => steps.push([i, p]) });
  assert.deepEqual(r, { moved: 4, stayed: [], left: [] });
  assert.deepEqual(steps, found.list.map((p, i) => [i, p]));
  for (const p of found.list) {
    const stem = p.replace(/\.pawproj$/, ''), name = stem.split('/').pop();
    assert.deepEqual([be.files.has(`${stem}.mp4`), be.files.has(`${stem}.funscript`), be.files.has(p), be.files.has(`${stem}.pawruns`), under(be, `${stem}.pawhistory`).length], [true, true, false, false, 0], name);
    for (const f of ['.pawproj', '.pawruns', '.pawhistory/index.json']) {
      const to = [...be.files.keys()].filter((k) => k.startsWith('D:/lib/') && k.endsWith('/' + name + f));
      assert.equal(to.length, 1, name + f);
      assert.equal(be.files.get(to[0]), be.recycled.get(stem + f), 'the same bytes in the Recycle Bin');
    }
  }
  assert.ok(app.settings.get('recent').filter((e) => e.kind === 'project' && !/gone|deleted/.test(e.path)).every((e) => e.path.startsWith('D:/lib/')));
  assert.deepEqual(app.settings.get('library').items.map((i) => [i.path.startsWith('D:/lib/'), i.folder, i.tags]), [[true, 'f1', ['x']]], 'its folder and tags follow');
  assert.deepEqual((await F.besideProjects(app)).list, [], 'a second look finds nothing left');
  assert.equal(await app.project.openPaths([`${ODD[1]}.mp4`]), true);
  assert.ok(app.project.path.startsWith('D:/lib/'), 'and the video finds its project there');
});

test('Cancel stops after the one that is being moved; the rest stay and a second run moves them', async () => {
  const { be, app, make } = setup();
  const list = ['C:/a/1', 'C:/a/2', 'C:/a/3'].map((s) => make(s));
  let n = 0;
  const r = await F.moveProjects(app, list, { onstep: () => n++, stopped: () => n === 1 });
  assert.deepEqual([r.moved, r.stayed], [1, []]);
  assert.deepEqual(list.map((p) => be.files.has(p)), [false, true, true]);
  assert.ok(be.files.has('C:/a/2.pawruns') && be.files.has('C:/a/2.pawhistory/index.json'));
  assert.equal((await F.moveProjects(app, (await F.besideProjects(app)).list)).moved, 2);
});

test('one that is just being opened, open in another window, read-only, newer in app data, without its video or whose video has moved stays whole and is named; the others go', async () => {
  const { be, app, make } = setup();
  const p = Object.fromEntries(['opening', 'locked', 'readonly', 'newer', 'novideo', 'copied', 'taken', 'good'].map((k) => [k, make('C:/a/' + k)]));
  app.tabs.parked = { ...app.tabs.parked, [app.tabId]: { key: p.opening, name: 'opening', loading: true } };
  be.files.set('C:/a/locked.pawhistory/lock.json', JSON.stringify({ id: 'other', app: 'X:/elsewhere', at: Date.now() }));
  const stat = be.stat.bind(be);
  be.stat = async (x) => ({ ...(await stat(x)), readonly: x === p.readonly });
  be.autosaveList = async () => [{ id: 'a', project_path: p.newer, unsaved_work: true, snapshots: [], updated_ms: 1 }];
  be.files.delete('C:/a/novideo.mp4');
  be.files.set(p.copied, proj('C:/elsewhere/copied.mp4', { relativePath: 'copied.mp4' }));
  const osh = await be.fileOshash('C:/a/taken.mp4');
  be.files.set(`D:/lib/${osh}/other.pawproj`, proj('C:/a/taken.mp4'));
  be.files.set(`D:/lib/${osh}/source.json`, JSON.stringify({ v: 1, oshash: osh, project: 'other.pawproj', video: { kind: 'local', path: 'C:/a/taken.mp4' } }));
  const before = new Map(under(be, 'C:/a').map((k) => [k, be.files.get(k)]));
  const r = await F.moveProjects(app, Object.values(p));
  assert.equal(r.moved, 1);
  assert.deepEqual(Object.fromEntries(r.stayed.map((x) => [x.path.slice(5, -8), x.why])), {
    opening: 'it is open in a tab', locked: 'it is open in another Pawscript window', readonly: 'it is read-only', newer: 'it has changes that are not written yet, open it once',
    novideo: 'its video could not be read', copied: 'its video was moved since, open it and use Move to library', taken: 'its video already has a project in the library' });
  for (const [k, v] of before) if (!/\/good\./.test(k) || /\.(mp4|funscript)$/.test(k)) assert.equal(be.files.get(k), v, k);
});

// owner 2026-12-26: "this is the currently open project", named as open in another window and left behind
test('the project open in this window is written, moved and open again in its tab; a parked tab follows', async () => {
  const { be, app, toasts, make } = setup();
  const [open, other] = ['C:/a/open', 'C:/a/other'].map((s) => make(s));
  be.files.delete('C:/a/open.funscript');
  assert.equal(await app.project.openProject(open), true);
  await app.project.checkLock();
  assert.ok(be.files.has('C:/a/open.pawhistory/lock.json'), 'this window holds its lock');
  app.edit('Points', 'stroke', [{ at: 700, pos: 0 }, { at: 1400, pos: 100 }, { at: 2100, pos: 0 }]);   // not written yet
  app.jobBusy = () => true;
  const mid = await F.moveProjects(app, [open]);
  assert.deepEqual([mid.moved, mid.stayed, app.project.path], [0, [{ path: open, why: 'a track or another job is running on it' }], open], 'a running track is not lost');
  app.jobBusy = () => false;
  toasts.length = 0;
  assert.deepEqual(await F.moveProjects(app, [open, other]), { moved: 2, stayed: [], left: [] });
  assert.match(app.project.path, /^D:\/lib\/.*\/open\.pawproj$/);
  assert.equal(app.doc.axes.stroke.length, 3, 'the edit made before the move is there');
  assert.equal(JSON.parse(be.files.get(app.project.path)).axes.stroke.length, 3, 'and in the moved file');
  assert.deepEqual(under(be, 'C:/a').filter((k) => /\/open\./.test(k) && !/\.bak$/.test(k)), ['C:/a/open.mp4']);   // .bak: the made-up file was not Pawscript's own
  assert.ok(be.recycled.has(open), 'the old file is in the Recycle Bin');
  assert.deepEqual(toasts.filter((t) => t.kind !== 'quiet').map((t) => t.msg), [], 'the list says it, no message of its own');

  const parked = make('C:/a/parked');
  app.tabs.parked = { ...app.tabs.parked, extra: { key: parked, name: 'parked', loading: false } };
  app.tabs.apps = [...app.tabs.apps, { tabId: 'extra', doc: { axes: {} }, project: {} }];
  assert.equal((await F.moveProjects(app, [parked])).moved, 1);
  assert.match(app.tabs.parked.extra.key, /^D:\/lib\/.*\/parked\.pawproj$/, 'its tab opens it from there');
});

test('a folder that refuses: nothing of that project is moved, the next one is', async () => {
  const { be, app, make } = setup();
  const list = ['C:/a/1', 'C:/a/2'].map((s) => make(s)), mv = be.movePath.bind(be);
  be.movePath = async (from, to, bin) => { if (from === 'C:/a/1.pawruns') throw Object.assign(new Error('access denied'), { code: 'permission_denied' }); return mv(from, to, bin); };
  const r = await F.moveProjects(app, list);
  assert.equal(r.moved, 1);
  assert.match(r.stayed[0].why, /1\.pawruns could not be moved: access denied/);
  assert.deepEqual(under(be, 'C:/a').filter((k) => /\/1\./.test(k)), ['C:/a/1.funscript', 'C:/a/1.mp4', 'C:/a/1.pawhistory/index.json', 'C:/a/1.pawproj', 'C:/a/1.pawruns']);
});

test('a shell with no library finds nothing', async () => {
  const { be, app, make } = setup();
  make('C:/a/1');
  be.appPaths = async () => ({ data_dir: 'D:/data' });
  assert.deepEqual(await F.besideProjects(app), { list: [], away: [] });
});

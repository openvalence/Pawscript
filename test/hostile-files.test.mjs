// Files from strangers: what a project, a history folder or a script may name, and what opening one may do.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PROJ = 'C:/videos/fun.pawproj', VIDEO = 'C:/videos/fun.mp4';
let server, M, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
});
after(() => server?.close());

function setup(files) {
  const be = M.mockBackend(), app = M.createMockApp({ backend: be, keys: false }), toasts = [], seen = [], asked = [], s = { be, app, toasts, seen, asked, answer: false };
  for (const [k, v] of Object.entries(files)) be.files.set(k, v);
  for (const k of ['exists', 'stat', 'readText', 'listDir', 'mediaProbe', 'relinkSearch', 'fileFingerprint']) { const f = be[k]?.bind(be); if (f) be[k] = (p, ...a) => { seen.push(`${k} ${p}`); return f(p, ...a); }; }
  app.toast = (msg, kind) => toasts.push(`${kind}: ${msg}`);
  app.confirm = async (o) => { asked.push(o); return s.answer; };
  s.project = app.project = P.createProject(app);
  return s;
}
const projectText = (more = {}) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: VIDEO, name: 'fun.mp4', durationMs: 60000 }, axes: { stroke: [[0, 0], [500, 100], [1000, 0]] },
  bookmarks: [{ id: 'a', at: 0, note: '<script>run()</script>' }], loops: [], ghosts: [], settings: {}, ...more });

test('a project names only funscripts as the files Publish writes and Remove the original deletes', async () => {
  const evil = 'C:/Users/me/AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Startup/x.hta', roll = 'C:/exports/fun.roll.funscript';
  const { be, app, project } = setup({ [VIDEO]: 'v', [PROJ]: projectText({ scriptFiles: { v: 1, files: [{ axis: 'stroke', path: evil }, { axis: 'roll', path: roll }] }, publishedEarlier: [{ path: 'C:/work/thesis.docx' }, { path: roll }] }) });
  assert.equal(await project.openProject(PROJ), true);
  assert.deepEqual(app.doc.project.extra.publishedEarlier, [{ path: roll }]);
  assert.equal(app.doc.files.roll.path, roll, 'a script exported to another folder keeps its place');
  assert.equal(await project.publish(), true);
  assert.equal(be.files.has(evil), false);
  assert.ok(be.files.has('C:/videos/fun.funscript'), 'the stroke goes beside the video');
});

test('a history entry with a path for its id is no entry: pruning never deletes another project', async () => {
  const mine = 'C:/work/mine.pawproj', checkpoints = Array.from({ length: 40 }, (_, i) => ({ id: i === 5 ? '../../work/mine' : i === 6 ? undefined : `n${i}`, at: 1000 + i, auto: true, label: 'x' }));
  const { be, app, project } = setup({ [VIDEO]: 'v', [mine]: 'mine', [PROJ]: projectText(), 'C:/videos/fun.pawhistory/index.json': JSON.stringify({ v: 1, checkpoints }) });
  const removed = [], remove = be.remove.bind(be);
  be.remove = (p) => { removed.push(p); return remove(p); };
  assert.equal(await project.openProject(PROJ), true);
  assert.equal(project.checkpoints.length, 38, 'nor is one without an id');
  app.history.markDirty();
  await project.commit({ note: 'x' });
  assert.ok(removed.length > 0);
  assert.deepEqual(removed.filter((p) => !p.startsWith('C:/videos/fun.pawhistory/n')), []);
});

test('a project that names files on another computer asks before anything there is looked at', async () => {
  const there = '\\\\far.example\\s\\', files = { [PROJ]: projectText({ media: { path: there + 'v.mp4', name: 'v.mp4' }, ghosts: [{ id: 'r', name: 'r', source: { kind: 'reference', path: there + 'r.funscript' } }], scriptFiles: { v: 1, files: [{ axis: 'roll', path: there + 'y.funscript' }] } }) };
  const s = setup(files), at = () => s.seen.filter((x) => x.includes('far.example'));
  assert.equal(await s.project.openProject(PROJ), false);
  assert.equal(s.asked.length, 1);
  assert.match(s.asked[0].title, /far\.example/);
  assert.deepEqual(at(), []);
  s.answer = true;
  assert.equal(await s.project.openProject(PROJ), true);
  assert.ok(at().length);
  assert.equal(await s.project.openProject(PROJ), true);
  assert.equal(s.asked.length, 2, 'opened here before: not asked again');
  const video = setup({ ...files, 'C:/videos/fun.mkv': 'v' });
  assert.equal(await video.project.openPaths(['C:/videos/fun.mkv']), false);
  assert.deepEqual([video.asked.length, video.seen.filter((x) => x.includes('far.example'))], [1, []], 'opened through the video beside it: nothing there is looked at before the question');
  const near = setup({ '//nas/v/a.pawproj': projectText({ media: { path: '//NAS/v/a.mp4', name: 'a.mp4' } }) });
  assert.equal(await near.project.openProject('//nas/v/a.pawproj'), true);
  assert.equal(near.asked.length, 0, 'the computer the project itself is on');
});

test('every way a project names another computer is asked about, and what plays is the video it names', async () => {
  for (const [at, more] of [[PROJ, { beans: [{ path: '//far.example/s/a.bean' }] }], [PROJ, { publishedEarlier: [{ path: '//far.example/s/a.funscript' }] }], [PROJ, { exportDir: '//far.example/s' }],
    ['//nas/s/fun.pawproj', { media: { path: VIDEO, name: 'fun.mp4', relativePath: '../../..//far.example/s/v.mp4' } }]]) {
    const s = setup({ [VIDEO]: 'v', [at]: projectText(more) });
    assert.equal(await s.project.openProject(at), false);
    assert.deepEqual([s.asked.length, s.seen.filter((x) => x.includes('far.example'))], [1, []], JSON.stringify(more));
  }
  const s = setup({ [VIDEO]: 'v', [PROJ]: projectText({ media: { path: VIDEO, name: 'fun.mp4', url: 'http://asset.localhost/%2F%2Ffar.example%2Fs%2Fv.mp4', proxyOf: '//far.example/s/v.mp4', proxyH: 720 } }) });
  assert.equal(await s.project.openProject(PROJ), true);
  assert.deepEqual([s.app.doc.media.path, s.app.doc.media.url, s.app.doc.media.proxyOf], [VIDEO, undefined, undefined]);
});

test('the computer in a network path, however it is written', async () => {
  const { hostOf } = await server.ssrLoadModule('/src/app/project-logic.js');
  for (const p of ['\\\\Nas\\v\\a', '//nas/v/a', '\\/nas\\v', '\\\\?\\UNC\\nas\\v', '\\\\.\\UNC\\nas\\v', '\\??\\UNC\\nas\\v', '\\\\?\\GLOBALROOT\\Device\\Mup\\nas\\v']) assert.equal(hostOf(p), 'nas', p);
  for (const p of ['C:\\a\\b', 'C:/a//b', '\\\\?\\C:\\a', '/home/me/a', 'a.mp4', '', null, undefined]) assert.equal(hostOf(p), '', String(p));
});

test('a point or a video length past a week is dropped: the window froze on a timeline that long', async () => {
  const { parseFunscript, parse } = await server.ssrLoadModule('/src/lib/io/index.js');
  const f = parseFunscript('{"actions":[{"at":0,"pos":0},{"at":1000,"pos":50},{"at":1e15,"pos":100},{"at":1e300,"pos":100}]}');
  assert.deepEqual(f.script, [{ at: 0, pos: 0 }, { at: 1000, pos: 50 }]);
  assert.deepEqual(f.notes, ['2 actions later than 7 days dropped']);
  const warnings = [], d = parse(projectText({ axes: { stroke: [[0, 0], [1000, 50], [1e15, 100]] }, media: { path: VIDEO, durationMs: 1e300 } }), { lenient: true, warnings });
  assert.deepEqual([d.axes.stroke.length, d.media.durationMs, warnings.length], [2, null, 2]);
});

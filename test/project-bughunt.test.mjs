// paw-49la: the project store's confirmed bug-hunt findings (src/app/project.svelte.js), each on the real stores over the mock
// backend, as test/project-lock.test.mjs drives them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun, channelOf, newFrames, appendFrames } from '../src/lib/runs.js';
import { decodeRuns, runsFileState } from '../src/lib/runs-file.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, T, RO;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  RO = await server.ssrLoadModule('/src/features/tracking/roster.svelte.js');
});
after(() => server?.close());

const VIDEO = 'C:/clips/main.mp4', PROJ = 'C:/clips/main.pawproj', RUNS = 'C:/clips/main.pawruns', INDEX = 'C:/clips/main.pawhistory/index.json';
const projectText = (extra = {}) => JSON.stringify({ format: 'pawproj', version: 5, media: { path: VIDEO, name: 'main.mp4', durationMs: 60000, fps: 30 }, axes: { stroke: [[1000, 0], [1500, 100], [2000, 0]] }, ...extra });
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
// each window its own app (its own data folder) over one disk
const asApp = (be, dir) => { const b = Object.create(be); b.appPaths = async () => ({ data_dir: dir, cache_dir: dir + '/cache' }); return b; };
const start = (be, { dir = 'D:/one', tracking = false, storage = memStorage() } = {}) => {
  const app = M.createMockApp({ backend: asApp(be, dir), storage, doc: {}, keys: false });
  const toasts = [];
  app.toast = (m) => { toasts.push(m); };
  app.choose = async () => null; app.confirm = async () => false;
  const tr = tracking ? T.trackingFor(app) : null;
  app.project = P.createProject(app);
  return { app, tr, toasts, project: app.project };
};
const win = async (be, dir = 'D:/one', opts = {}) => {
  const w = start(be, { dir, ...opts });
  assert.equal(await w.project.openProject(PROJ), true);
  if (w.tr) await w.tr.runsLoad;
  return w;
};
const fresh = (extra) => { const be = M.mockBackend(); be.files.set(VIDEO, 'v'); be.files.set(PROJ, projectText(extra)); return be; };
const add = (app, at) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos: 50 }].sort((a, b) => a.at - b.at));
const onDisk = (be, p = PROJ) => JSON.parse(be.files.get(p)).axes.stroke.map((x) => x[0]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));


// #30: a read-only window that takes the lock over (the other closed) never writes its stale state over the newer project
function gridRun(n) {
  const frames = newFrames();
  appendFrames(frames, Array.from({ length: 30 }, (_, i) => ({ t_ms: i * 33, value: i / 30, overlay: { points: [[0.5, 0.5]], boxes: [], pts: [[0.5, 0.5, 1, 2]] } })));
  return makeRun({ n, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 1000 }, roi: { kind: 'box', x: 0, y: 0, w: 1, h: 1 }, frames, runs: [],
    result: { samples: [[0, 0.1], [33, 0.2]], points: [{ at: 0, pos: 10 }, { at: 500, pos: 90 }], channels: {} } });
}
const track = (w, n) => { const r = gridRun(n); w.tr.runs = [...w.tr.runs, r]; w.app.doc.ghosts = [...w.app.doc.ghosts, w.tr.ghostOf(r)]; w.app.history.markDirty(); };
test('#30 B takes the lock after A closes: A\'s newer edit and newly tracked run survive B\'s first write', async () => {
  const be = M.mockBackend({ cow: true });
  be.files.set(VIDEO, 'v'); be.files.set(PROJ, projectText());
  const a = await win(be, 'D:/one', { tracking: true });
  track(a, 7);
  assert.equal(await a.project.flush(), true);
  const b = await win(be, 'D:/two', { tracking: true });
  assert.match(b.project.readOnly, /another Pawscript window/);
  track(a, 8); add(a.app, 3000);
  assert.equal(await a.project.flush(), true);
  assert.deepEqual(decodeRuns(be.files.get(RUNS)).map((r) => r.id).sort(), ['run7', 'run8']);
  add(b.app, 4000);
  assert.equal(await b.project.flush(), false);
  assert.equal(await a.project.close(), true);
  await b.project.checkLock();
  assert.equal(b.project.readOnly, '');
  await b.tr.runsLoad;
  assert.equal(await b.project.flush(), true);
  // A's run8 (frames too) stays in the runs file: live, or kept for the history entry that has it (Go back brings it back)
  const file = decodeRuns(be.files.get(RUNS)), blocks = runsFileState(file)?.blocks;
  const ref = JSON.parse(be.files.get(INDEX)).checkpoints.find((c) => c.runRefs?.run8)?.runRefs.run8;
  assert.ok(file.some((r) => r.id === 'run8') || (ref && blocks?.has(ref)), `A's run8 is gone from ${RUNS} (runs now: ${file.map((r) => r.id).join(', ')})`);
  // B's work is written, as its window promised; A's newer project is a kept history entry, never written over
  assert.ok(onDisk(be).includes(4000), `B's point at 4000 is not written (stroke: ${onDisk(be).join(', ')})`);
  const entries = JSON.parse(be.files.get(INDEX)).checkpoints;
  const kept = entries.filter((c) => be.files.has(`C:/clips/main.pawhistory/${c.id}.pawproj`) && onDisk(be, `C:/clips/main.pawhistory/${c.id}.pawproj`).includes(3000));
  assert.ok(kept.length, `A's point at 3000 is in no history entry (${entries.map((c) => c.label).join(', ')})`);
  assert.equal(await b.project.restoreCheckpoint(entries.find((c) => c.runRefs?.run8).id), true);
  assert.ok(b.tr.runs.some((r) => r.id === 'run8'), 'Go back brings run8 back');
});
test('#30 B (no edits of its own) takes the lock after A wrote: it shows A\'s project, never writes its old one', async () => {
  const be = fresh();
  const a = await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  add(a.app, 3000);
  assert.equal(await a.project.flush(), true);
  assert.equal(await a.project.close(), true);
  await b.project.checkLock();
  assert.equal(b.project.readOnly, '');
  assert.deepEqual(b.app.doc.axes.stroke.map((x) => x.at), [1000, 1500, 2000, 3000]);
  assert.deepEqual(onDisk(be), [1000, 1500, 2000, 3000]);
});
test('#30 B takes the lock after A committed (the project unchanged): A\'s commit stays in the history', async () => {
  const be = fresh();
  const a = await win(be, 'D:/one');
  add(a.app, 3000);
  assert.equal(await a.project.flush(), true);
  const b = await win(be, 'D:/two');
  assert.ok(await a.project.commit({ note: 'A commit' }));
  assert.equal(await a.project.close(), true);
  await b.project.checkLock();
  assert.equal(b.project.readOnly, '');
  add(b.app, 4000);
  assert.equal(await b.project.flush(), true);
  assert.ok(await b.project.commit({ note: 'B commit' }));
  const now = JSON.parse(be.files.get(INDEX)).checkpoints.map((c) => c.note || c.label);
  assert.ok(now.includes('A commit') && now.includes('B commit'), JSON.stringify(now));
});

// #31: doc.finish (and a relink's doc.media) count in what a write / snapshot compares
const finishEdit = (app, patch) => app.transact('Fade envelope height', () => { app.doc.finish = { ...(app.doc.finish || {}), ...patch }; });
test('#31 a finish edit made while the .pawproj is written is not marked saved', async () => {
  const be = fresh();
  const { app, project } = await win(be);
  add(app, 3000);
  const real = be.writeWithBackup.bind(be);
  let hit = 0;
  be.writeWithBackup = async (p, text, o) => { if (p === PROJ && !hit++) finishEdit(app, { fades: { probe: 42 } }); return real(p, text, o); };
  assert.equal(await project.flush(), true);
  assert.ok(/"probe":\s*42/.test(be.files.get(PROJ)) || app.doc.dirty, `the finish edit is neither in the file nor pending (dirty=${app.doc.dirty})`);
});
test('#31 a relink made while the .pawproj is written is not marked saved', async () => {
  const be = fresh(); be.files.set('C:/clips/other.mp4', 'w');
  const { app, project } = await win(be);
  add(app, 3000);
  const real = be.writeWithBackup.bind(be);
  let hit = 0;
  be.writeWithBackup = async (p, text, o) => { if (p === PROJ && !hit++) { app.doc.media = { ...app.doc.media, path: 'C:/clips/other.mp4', name: 'other.mp4' }; app.history.markDirty(); } return real(p, text, o); };
  assert.equal(await project.flush(), true);
  const disk = JSON.parse(be.files.get(PROJ));
  assert.ok(disk.media.path === app.doc.media.path || app.doc.dirty, `the relink is neither in the file nor pending (dirty=${app.doc.dirty})`);
});
test('#31 read-only window: a finish-only change after the snapshot is snapshotted too', async () => {
  const be = fresh();
  await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  assert.match(b.project.readOnly, /another Pawscript window/);
  add(b.app, 4000);
  assert.equal(await b.project.flush(), false);
  assert.ok(b.project.keptIn);
  finishEdit(b.app, { fades: { probe: 42 } });
  await b.project.flush();
  assert.ok(/"probe":\s*42/.test(be.files.get(b.project.keptIn) || "") || b.project.unsaved, `the finish change is in no snapshot, yet unsaved=${b.project.unsaved}`);
});

// #32: a read-only window writes neither the project (Publish) nor the history index (Commit)
test('#32 Publish in the read-only window does not replace the lock holder\'s .pawproj', async () => {
  const be = fresh();
  const a = await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  assert.match(b.project.readOnly, /another Pawscript window/);
  add(a.app, 3000);
  assert.equal(await a.project.flush(), true);
  await b.project.publish();
  assert.ok(onDisk(be).includes(3000), `A's point at 3000 was replaced by read-only B's stale document: ${onDisk(be).join(', ')}`);
});
test('#32 Commit in the read-only window does not drop the lock holder\'s checkpoints from index.json', async () => {
  const be = fresh();
  const a = await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  add(a.app, 3000);
  assert.equal(await a.project.flush(), true);
  assert.ok(await a.project.commit({ note: 'A commit' }));
  add(b.app, 4000);
  await b.project.commit({ note: 'B commit' });
  const now = JSON.parse(be.files.get(INDEX)).checkpoints.map((c) => c.note || c.label);
  assert.ok(now.includes('A commit'), `A's commit dropped out of index.json: ${JSON.stringify(now)}`);
});

// #33: a video whose project was placed in the app-data projects folder opens that project again
test('#33 project.newIn appData: opening the video again goes back into its project', async () => {
  const be = M.mockBackend(), V = 'C:/clips/clip.mp4';
  be.files.set(V, 'v');
  const { app, project } = start(be, { dir: 'D:/data' });
  app.settings.set('project.newIn', 'appData');
  assert.equal(await project.openPaths([V]), true);
  add(app, 1000); add(app, 2000);
  assert.equal(await project.flush(), true);
  const placed = project.path;
  assert.match(placed, /^D:\/data[\\/]projects[\\/]clip-/);
  assert.equal(await project.close(), true);
  assert.equal(await project.openPaths([V]), true);
  assert.equal(project.path, placed, 'reopening the video did not find its project');
  assert.deepEqual(app.doc.axes.stroke.map((x) => x.at), [1000, 2000]);
});

// #34: a funscript changed outside is a compare ghost: removable, never "the reference script", one per file
test('#34 an outside edit of the published funscript: ghost removable, Publish still writes it, no duplicate ghost per open', async () => {
  const be = M.mockBackend(), V = 'C:/clips/clip.mp4', PR = 'C:/clips/clip.pawproj', FS = 'C:/clips/clip.funscript';
  be.files.set(V, 'v'); be.files.set(PR, projectText({ media: { path: V, name: 'clip.mp4', durationMs: 60000, fps: 30 } }));
  const w1 = start(be, { dir: 'D:/data', tracking: true });
  assert.equal(await w1.project.openProject(PR), true);
  assert.equal(await w1.project.publish(), true);
  await w1.project.close();
  const j = JSON.parse(be.files.get(FS)); j.actions.push({ at: 9000, pos: 10 }); be.files.set(FS, JSON.stringify(j));
  const w2 = start(be, { dir: 'D:/data', tracking: true });
  assert.equal(await w2.project.openProject(PR), true);
  const disk = w2.app.doc.ghosts.filter((g) => g.source?.path === FS);
  assert.equal(disk.length, 1, 'the changed file is shown as a ghost');
  add(w2.app, 4000);
  const pub = await w2.project.publish();
  assert.equal(pub, true, 'Publish refused: clip.funscript counted as "this project\'s reference script"');
  // a third open with the outside change still there (published again over it above: make it differ again)
  const k = JSON.parse(be.files.get(FS)); k.actions.push({ at: 9500, pos: 20 }); be.files.set(FS, JSON.stringify(k));
  await w2.project.close();
  const w3 = start(be, { dir: 'D:/data', tracking: true });
  assert.equal(await w3.project.openProject(PR), true);
  const ids = w3.app.doc.ghosts.filter((g) => g.source?.path === FS).map((g) => g.id);
  assert.equal(ids.length, 1, `one file, ${ids.length} ghosts: ${ids.join(', ')}`);
  w3.tr.remove(ids[0]);
  assert.ok(!w3.app.doc.ghosts.some((g) => g.id === ids[0]), 'tracking.remove() left the disk ghost in place');
});
test('#34 a project saved with an older pinned disk ghost publishes and can drop it', async () => {
  const FS = 'C:/clips/main.funscript', old = { id: 'disk_', name: 'Reference main.funscript', color: '#fff', visible: true, pinned: true, source: { kind: 'reference', path: FS, axis: 'stroke' }, script: [[0, 0], [500, 100]] };
  const be = fresh({ ghosts: [old] });
  const w = await win(be, 'D:/one', { tracking: true });
  const g = w.app.doc.ghosts.find((x) => x.id === 'disk_');
  assert.equal(!!g.pinned, false);   // paw-hci9m: no reference is pinned (the key goes)
  assert.equal(g.source.compare, true);
  assert.equal(await w.project.publish(), true, 'Publish refused over the old disk ghost');
  w.tr.remove('disk_');
  assert.ok(!w.app.doc.ghosts.some((x) => x.id === 'disk_'));
});

// #35: a project beside a different video of the same name is not silently re-pointed; the stored fingerprint stays
test('#35 a project moved beside a different video of the same name: not silently re-pointed, fingerprint kept', async () => {
  const be = M.mockBackend();
  be.files.set('C:/a/video.mp4', 'the real footage');
  const w1 = start(be, { dir: 'D:/data' });
  assert.equal(await w1.project.openPaths(['C:/a/video.mp4']), true);
  add(w1.app, 1000); add(w1.app, 2000);
  assert.equal(await w1.project.flush(), true);
  const realHash = JSON.parse(be.files.get('C:/a/video.pawproj')).media.hash?.value;
  assert.ok(realHash);
  await w1.project.close();
  be.files.set('E:/dl/video.pawproj', be.files.get('C:/a/video.pawproj'));
  be.files.set('E:/dl/video.mp4', 'some other download with the same name');
  be.files.delete('C:/a/video.mp4');
  const w2 = start(be, { dir: 'D:/data' });
  assert.equal(await w2.project.openProject('E:/dl/video.pawproj'), true);
  add(w2.app, 3000);
  await w2.project.flush();
  const after = JSON.parse(be.files.get('E:/dl/video.pawproj')).media;
  const warned = w2.toasts.some((m) => /another video/.test(m));
  assert.notEqual(w2.app.doc.media.path, 'E:/dl/video.mp4', 'opened on a different video of the same name');
  assert.ok(warned, 'the other video of the same name is not said');
  assert.equal(after.hash?.value, realHash, 'the stored fingerprint of the real video was replaced by the other file\'s');
});

// #36: Revert to saved discards the edit even when its dialog stays up while the continuous write ticks
test('#36 Revert to saved discards the edit even when the dialog stays up for a few seconds', async () => {
  const be = fresh();
  const { app, project } = start(be);
  app.confirm = async () => { await wait(2500); return true; };
  assert.equal(await project.openProject(PROJ), true);
  project.startAutosave();
  try {
    app.edit('Bad edit', 'stroke', [...app.doc.axes.stroke, { at: 3000, pos: 77 }]);
    assert.equal(app.doc.dirty, true);
    await project.revert();
    assert.deepEqual(app.doc.axes.stroke.map((p) => p.at), [1000, 1500, 2000], 'the edit the dialog said it would discard is still there');
  } finally { project.stopAutosave(); }
});

// #42 / #79: a whole 'Go back to' changes the beans and the roster inside its undo step
test('#42 Go back to a commit, then Ctrl+Z: the linked beans come back with the points', async () => {
  const be = fresh();
  const { app, project } = await win(be);
  add(app, 7100);
  const c1 = await project.commit({ note: 'one' });
  add(app, 7200);
  const links = [{ path: 'C:/clips/main.bean', match: 'exact', confidence: 1 }];
  app.transact('Link beans', () => app.doc.write('beans', links));
  assert.equal(await project.restoreCheckpoint(c1.id), true);
  assert.equal(app.doc.project?.extra?.beans, undefined, 'the entry had no beans');
  app.undo();
  assert.deepEqual(app.doc.axes.stroke.map((a) => a.at).slice(-2), [7100, 7200], 'Ctrl+Z brings the points back');
  assert.deepEqual(app.doc.project?.extra?.beans, links, 'Ctrl+Z brings the linked beans back');
});
test('#79 Go back to an entry, Ctrl+Z, Ctrl+Y: the characters and cards are still there', async () => {
  const be = fresh();
  const { app, project } = start(be);
  const roster = RO.rosterFor(app);
  assert.equal(await project.openProject(PROJ), true);
  roster.add('c2'); roster.setSolo(true); roster.setCard('c1', { species: 'wolf' });
  const R = JSON.stringify(app.doc.roster);
  add(app, 7100);
  const c1 = await project.commit({ note: 'one' });
  add(app, 7200);
  assert.equal(await project.restoreCheckpoint(c1.id), true);
  assert.equal(JSON.stringify(app.doc.roster), R, 'the entry had the same roster');
  app.undo();
  assert.equal(JSON.stringify(app.doc.roster), R, 'Ctrl+Z keeps the roster');
  app.redo();
  assert.equal(JSON.stringify(app.doc.roster), R, 'Ctrl+Y keeps the roster');
});

// #88: an edit made while the project's undo.json still loads is neither dropped from undo nor marked saved
test('#88 an edit made while undo.json is read survives the open and reaches the file', async () => {
  const be = fresh(), storage = memStorage();
  const a = await win(be, 'D:/one', { storage });
  add(a.app, 3000);
  await a.project.flush();
  await a.project.close({ quit: true });
  const orig = be.readText.bind(be);
  let release, hit;
  const reached = new Promise((r) => { hit = r; });
  be.readText = async (p) => { if (String(p).endsWith('undo.json')) { hit(); await new Promise((r) => { release = r; }); } return orig(p); };
  const b = start(be, { storage });
  const opening = b.project.openProject(PROJ);
  await reached;
  add(b.app, 4000);
  release();
  assert.equal(await opening, true);
  be.readText = orig;
  assert.equal(b.app.doc.dirty, true, 'the edit is still pending');
  b.app.undo();
  assert.deepEqual(b.app.doc.axes.stroke.map((x) => x.at), [1000, 1500, 2000, 3000], 'Ctrl+Z takes the edit back');
  b.app.redo();
  await b.project.close({ quit: true });
  assert.ok(onDisk(be).includes(4000), 'the edit made during the load reached the file on close');
});

// #89: Compare re-reads the ghost list after reading its entry
test('#89 a ghost added while Compare reads its entry stays', async () => {
  const be = fresh(), storage = memStorage();
  const a = await win(be, 'D:/one', { storage });
  add(a.app, 3000);
  const c = await a.project.checkpoint('Before something');
  assert.ok(c?.id);
  await a.project.close({ quit: true });
  const { app, project } = await win(be, 'D:/one', { storage });
  const orig = be.readText.bind(be);
  let release, hit;
  const reached = new Promise((r) => { hit = r; });
  be.readText = async (p) => { if (String(p).endsWith(c.id + '.pawproj')) { hit(); await new Promise((r) => { release = r; }); } return orig(p); };
  const cmp = project.compareCheckpoint(c.id);
  await reached;
  app.doc.ghosts = [...app.doc.ghosts, { id: 'run-new', name: 'Track', color: '#fff', script: [{ at: 0, pos: 0 }, { at: 100, pos: 100 }], visible: true, axis: 'stroke', source: { kind: 'tracker' } }];
  release();
  assert.equal(await cmp, true);
  assert.ok(app.doc.ghosts.some((g) => g.id === 'run-new'), 'the run ghost that landed during the read is still listed');
  assert.ok(app.doc.ghosts.some((g) => g.source?.kind === 'checkpoint'), 'the compare ghost is there');
});

// #103: an index.json that is there but cannot be read is never rewritten from an empty list
test('#103 a transient read failure of index.json at open: the commits made before survive the next checkpoint', async () => {
  const be = fresh();
  let s = await win(be);
  add(s.app, 2000); await s.project.commit({ note: 'first' });
  add(s.app, 3000); await s.project.commit({ note: 'second' });
  await s.project.close();
  let fails = 1;
  const rt = be.readText.bind(be);
  be.readText = async (p) => { if (p === INDEX && fails-- > 0) { const e = new Error('The network name is no longer available'); e.code = 'io'; throw e; } return rt(p); };
  s = await win(be);
  add(s.app, 4000); await s.project.commit({ note: 'third' });
  const now = JSON.parse(be.files.get(INDEX)).checkpoints.map((c) => c.note || c.label);
  assert.ok(['first', 'second'].every((n) => now.includes(n)), `the earlier commits are still in index.json: ${JSON.stringify(now)}`);
});
test('#103 a damaged index.json is kept as index.bad.json before the history starts again', async () => {
  const be = fresh();
  be.files.set(INDEX, '{"v":1,"checkpoints":[{"id":"1","at":1,"la');
  const { app, project } = await win(be);
  add(app, 4000); await project.commit({ note: 'next' });
  assert.equal(be.files.get('C:/clips/main.pawhistory/index.bad.json'), '{"v":1,"checkpoints":[{"id":"1","at":1,"la');
  assert.ok(JSON.parse(be.files.get(INDEX)).checkpoints.some((c) => c.note === 'next'));
});

// review of paw-49la: what the first round of fixes left open
const failRead = (be, test, code) => {
  const rt = be.readText.bind(be);
  be.readText = async (p) => { if (test(p)) { const e = new Error(`${p}: ${code}`); e.code = code; throw e; } return rt(p); };
};
test('#103 an index.json that cannot be read for good (permission denied): the second window is still read-only', async () => {
  const be = fresh();
  be.files.set(INDEX, 'x');
  failRead(be, (p) => p === INDEX, 'permission_denied');
  const a = await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  assert.match(b.project.readOnly, /another Pawscript window/, 'B writes the project A holds');
  add(a.app, 3000); assert.equal(await a.project.flush(), true);
  add(b.app, 4000); await b.project.flush();
  assert.ok(onDisk(be).includes(3000), `B's stale document replaced A's point: ${onDisk(be).join(', ')}`);
});
test('#103 an index.json that is not UTF-8 (a write cut inside a character): kept as index.bad.json, commits work again', async () => {
  const be = fresh(), bytes = new Uint8Array([0x7b, 0x22, 0xe2, 0x80]);
  be.files.set(INDEX, bytes);
  failRead(be, (p) => be.files.get(p) instanceof Uint8Array, 'not_utf8');
  const a = await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  assert.match(b.project.readOnly, /another Pawscript window/);
  add(a.app, 3000); assert.equal(await a.project.flush(), true);
  assert.ok(await a.project.commit({ note: 'after the damage' }), 'commit refused while index.json is not UTF-8');
  assert.deepEqual([...be.files.get('C:/clips/main.pawhistory/index.bad.json')], [...bytes]);
  assert.ok(JSON.parse(be.files.get(INDEX)).checkpoints.some((c) => c.note === 'after the damage'));
});
test('#103 while index.json cannot be read, the runs file is told nothing about the history (it keeps every record)', async () => {
  const be = fresh();
  be.files.set(INDEX, 'x');
  failRead(be, (p) => p === INDEX, 'io');
  const { project } = await win(be);
  assert.equal(project.runRefsKept(), null);
});

test('#30 after the takeover, the "could not write" toast goes once B writes', async () => {
  const be = fresh();
  const a = await win(be, 'D:/one');
  const b = start(be, { dir: 'D:/two' });
  let n = 0; const live = new Map();
  b.app.toast = (m, kind, o) => { const id = ++n; live.set(id, { m, kind, timeout: o?.timeout }); return id; };
  b.app.dismiss = (id) => { live.delete(id); };
  assert.equal(await b.project.openProject(PROJ), true);
  add(a.app, 3000); assert.equal(await a.project.flush(), true);
  add(b.app, 4000); assert.equal(await b.project.flush(), false);
  assert.ok([...live.values()].some((t) => t.kind === 'error' && t.timeout === 0));
  assert.equal(await a.project.close(), true);
  await b.project.checkLock();
  assert.equal(await b.project.flush(), true);
  const sticky = [...live.values()].filter((t) => t.kind === 'error' && t.timeout === 0).map((t) => t.m);
  assert.deepEqual(sticky, [], 'a failure toast stays up after B wrote');
});
test('#30 B takes over with its own edits kept in app data: A\'s version is a kept entry in Commits, and the toast says so', async () => {
  const be = fresh();
  const a = await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  add(a.app, 3000); assert.equal(await a.project.flush(), true);
  add(b.app, 4000); assert.equal(await b.project.flush(), false);
  assert.equal(await a.project.close(), true);
  await b.project.checkLock();
  assert.equal(await b.project.flush(), true);
  const entries = JSON.parse(be.files.get(INDEX)).checkpoints;
  const withA = entries.filter((c) => onDisk(be, `C:/clips/main.pawhistory/${c.id}.pawproj`).includes(3000));
  assert.ok(withA.some((c) => c.keep), `A's version is only in entries that can be pruned: ${JSON.stringify(withA.map((c) => ({ label: c.label, keep: !!c.keep })))}`);
  assert.ok(!b.toasts.some((m) => /newer than the files/.test(m)), `a toast says B's copy is newer than A's file: ${b.toasts.join(' | ')}`);
  assert.ok(b.toasts.some((m) => /other Pawscript window/.test(m) && /kept in Commits/.test(m)), `no toast says where A's version is: ${b.toasts.join(' | ')}`);
});

test('#36 a write tick while Revert clears the app-data copies does not save the edit', async () => {
  const be = fresh();
  const { app, project } = start(be);
  const al = be.autosaveList.bind(be);
  be.autosaveList = async () => { await wait(1500); return al(); };
  app.confirm = async () => { await wait(200); return true; };
  assert.equal(await project.openProject(PROJ), true);
  project.startAutosave();
  try {
    app.edit('Bad edit', 'stroke', [...app.doc.axes.stroke, { at: 3000, pos: 77 }]);
    await project.revert();
    assert.deepEqual(app.doc.axes.stroke.map((p) => p.at), [1000, 1500, 2000]);
    assert.deepEqual(onDisk(be), [1000, 1500, 2000]);
  } finally { project.stopAutosave(); }
});

test('#32 Save project as… over the same file in the read-only window refuses; another name is written', async () => {
  const be = fresh();
  const a = await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  assert.match(b.project.readOnly, /another Pawscript window/);
  add(a.app, 3000); assert.equal(await a.project.flush(), true);
  add(b.app, 4000);
  assert.equal(await b.project.saveAs(), false);
  assert.ok(onDisk(be).includes(3000), `read-only B's Save As replaced A's project: ${onDisk(be).join(', ')}`);
  assert.ok(b.toasts.some((m) => /Not saved/.test(m) && /another Pawscript window/.test(m)), b.toasts.join(' | '));
  const FORK = 'C:/clips/fork.pawproj';
  b.app.backend.saveDialog = async () => FORK;
  assert.equal(await b.project.saveAs(), true);
  assert.equal(b.project.path, FORK);
  assert.ok(onDisk(be, FORK).includes(4000));
  assert.ok(onDisk(be).includes(3000));
});
test('#36 a video never written to a project: a write tick while Revert probes the video again does not place the edit', async () => {
  const be = M.mockBackend(), V = 'C:/clips/solo.mp4';
  be.files.set(V, 'v');
  const { app, project } = start(be);
  assert.equal(await project.openVideo(V), true);
  const mp = be.mediaProbe.bind(be);
  be.mediaProbe = async (p) => { await wait(1500); return mp(p); };
  app.confirm = async () => { await wait(200); return true; };
  project.startAutosave();
  try {
    app.edit('Bad edit', 'stroke', [{ at: 3000, pos: 77 }]);
    await project.revert();
    assert.deepEqual((app.doc.axes.stroke || []).map((p) => p.at), []);
    const placed = [...be.files.keys()].filter((p) => p.endsWith('.pawproj') && !p.includes('/history/'));
    assert.deepEqual(placed.filter((p) => (JSON.parse(be.files.get(p)).axes?.stroke || []).some((x) => x[0] === 3000)), [], 'the discarded edit was written to a project');
  } finally { project.stopAutosave(); }
});
test('#32 Clean project in the read-only window touches nothing of the project and says why', async () => {
  const be = fresh();
  await win(be, 'D:/one');
  const b = await win(be, 'D:/two');
  assert.match(b.project.readOnly, /another Pawscript window/);
  let removed = false;
  b.app.backend.mediaCacheRemoveOf = async () => { removed = true; return { freed: [], kept: [] }; };
  const { cleanProject } = await server.ssrLoadModule('/src/app/clean.svelte.js');
  assert.equal(await cleanProject(b.app), false);
  assert.equal(removed, false, 'Clean ran in the window that does not hold the project');
  assert.ok(b.toasts.some((m) => /Not cleaned/.test(m) && /another Pawscript window/.test(m)), b.toasts.join(' | '));
});
test('#33 a project in the projects folder is found again after it fell off the recent list', async () => {
  const be = M.mockBackend(), V = 'C:/clips/clip.mp4', OTHER = 'E:/elsewhere/clip.mp4';
  be.files.set(V, 'v'); be.files.set(OTHER, 'w');
  const { app, project } = start(be, { dir: 'D:/data' });
  app.settings.set('project.newIn', 'appData');
  assert.equal(await project.openPaths([OTHER]), true);   // another video of the same name: its own project, never this one's
  add(app, 500); assert.equal(await project.flush(), true);
  assert.equal(await project.close(), true);
  assert.equal(await project.openPaths([V]), true);
  add(app, 1000); assert.equal(await project.flush(), true);
  const placed = project.path;
  assert.equal(await project.close(), true);
  app.settings.set('recent', []);   // twenty other opens later
  assert.equal(await project.openPaths([V]), true);
  assert.equal(project.path, placed, 'reopening the video did not find its project');
  assert.deepEqual(app.doc.axes.stroke.map((x) => x.at), [1000]);
});

// paw-ors0y: a run edit (a flip, what it plays, a color) is an undo step after a reopen too: what it changed is in undo.json beside its step
test('a flip, a channel pick and a color undo and redo after a reopen; a Remove and the edits of the run it took are no step there', async () => {
  const be = fresh(), a = await win(be, 'D:/one', { tracking: true }), id = 'run7';
  const say = (w) => { const r = w.tr.run(id); return JSON.stringify([r.flips || [], r.color, w.tr.ghost(id).color, w.tr.links.map((l) => [l.t0, l.t1, l.run, l.channel])]); };
  const walk = (w, how) => { w.app[how](); w.tr.syncShelf(); return say(w); };
  const shots = [{ start_ms: 0, end_ms: 1000 }, { start_ms: 1000, end_ms: 60000 }];
  a.app.doc.shots = shots;
  track(a, 7); track(a, 8);
  a.tr.runs = a.tr.runs.map((r) => ({ ...r, scenes: [{ start_ms: 0, end_ms: 1000, sign: 1 }], channels: { hips_y: channelOf(Array.from({ length: 30 }, (_, i) => [i * 33, 0.5 + 0.4 * Math.sin(i / 2)]), 'hips_y') } }));
  const at = [say(a)];
  a.tr.flipScene(0, a.tr.run(id)); at.push(say(a));
  assert.ok(a.tr.linkScene(0, id, 'hips_y')); at.push(say(a));
  a.tr.recolor(id, a.tr.freeColors(id).find((c) => c !== a.tr.run(id).color)); at.push(say(a));
  a.tr.flipScene(0, a.tr.run('run8'));
  add(a.app, 2500);
  a.tr.removeRun('run8');
  assert.equal(new Set(at).size, 4, 'each edit changes what the run is');
  const n = a.app.history.index;
  assert.equal(await a.project.flush(), true);
  await a.project.close({ quit: true });
  let b = await win(be, 'D:/one', { tracking: true });
  assert.equal(say(b), at[3]);
  assert.equal(b.app.doc.dirty, false, 'opening is no change');
  assert.equal(b.app.history.index, n - 2, 'run8 is gone, with the steps that were only its own');
  b.app.undo();   // the point
  assert.deepEqual([walk(b, 'undo'), walk(b, 'undo'), walk(b, 'undo')], [at[2], at[1], at[0]]);
  assert.deepEqual([walk(b, 'redo'), walk(b, 'redo'), walk(b, 'redo')], [at[1], at[2], at[3]]);
  // an edit made after the reopen, and another reopen halfway back
  b.app.undo(); b.tr.syncShelf();
  b.tr.flipScene(0, b.tr.run(id));
  const again = say(b);
  assert.equal(await b.project.flush(), true);
  await b.project.close({ quit: true });
  b = await win(be, 'D:/one', { tracking: true });
  assert.equal(say(b), again);
  assert.deepEqual([walk(b, 'undo'), walk(b, 'undo'), walk(b, 'undo')], [at[2], at[1], at[0]]);
});

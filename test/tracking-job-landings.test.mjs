// Bug hunt (tracking-logic f1, f3, f5, f7), the real tracking store: a describe whose shot was edited meanwhile still lands;
// Esc during the groups re-find stops the Track; a canceled add of later-painted groups still finishes the run (recompose,
// markDirty); the hidden camera check after a Track ROI leaves the playhead alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const FAKE = fileURLToPath(new URL('./fake-pawtrack.mjs', import.meta.url));
const SQ = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const G = (who, part, t_ms, box) => ({ name: `${who}_${part}`, who, part, poly: SQ(...box), pinned: true, t_ms, source: 'user' });
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const until = async (f, n = 400) => { for (let k = 0; k < n && !f(); k++) await tick(10); return f(); };

let server, M, T, C, S, SH;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, C, S, SH] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/commands.js', '/src/features/timeline/state.svelte.js', '/src/lib/shown.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

const media = (dur) => ({ path: 'C:/v/t.mp4', name: 't.mp4', durationMs: dur, fps: 30, width: 640, height: 360 });
function mk(doc, backend = null) {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', fx: [], ghosts: [], loops: [], plan: [], ...doc }, keys: false, ...(backend ? { backend } : {}) });
  app.toast = () => {};
  app.mode = 'track';
  const tr = T.trackingFor(app);
  tr.openVideo(app.doc.media.path);
  return { app, tr };
}
/** A backend.sidecar running the fake sidecar (test/fake-pawtrack.mjs) as a process; hook(req, ctx) may answer first. */
function fakeSidecar(log, hook = () => null) {
  return (request, ctx) => {
    log.push(request);
    const h = hook(request, ctx);
    if (h) return h;
    const { onEvent, onFrames } = ctx;
    return new Promise((resolve) => {
      const p = spawn(process.execPath, [FAKE], { env: { ...process.env, FAKE_DURATION_MS: '6000', FAKE_FPS: '30', FAKE_DELAY_MS: '0' }, windowsHide: true });
      let buf = '', result = null, error = null;
      p.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          let e; try { e = JSON.parse(line); } catch { continue; }
          if (e.type === 'frame') onFrames?.([e]); else onEvent?.(e);
          if (e.type === 'result') result = e;
          if (e.type === 'error') error = e.message;
        }
      });
      p.on('close', () => resolve({ result: result && (({ type, ...r }) => r)(result), error, canceled: false }));   // eslint-disable-line no-unused-vars
      p.stdin.end(JSON.stringify(request) + '\n');
    });
  };
}

test('a group painted on the shot being described: the describe still lands and the shot is not left busy', async () => {
  const { app, tr } = mk({ media: media(6000), shots: [0, 2000, 4000].map((t) => ({ start_ms: t, end_ms: t + 2000 })) });
  tr.describeParams = [];
  const pend = [];
  tr.job = (label, req) => new Promise((res) => pend.push({ label, req, res }));
  const p = tr.describeScene(2);
  app.transact('Groups: paint', () => { app.doc.shots = app.doc.shots.map((s, k) => (k === 2 ? { ...s, groups: [G('c2', 'penis', 4500, [0.4, 0.4, 0.6, 0.6])] } : s)); });
  pend[0].res({ result: { tags: [{ tag: 'b', score: 0.9 }] } });
  await p;
  assert.ok(app.doc.shots[2].describe, 'the describe result landed on the shot');
  assert.ok(app.doc.shots[2].groups?.length, 'the painted group stays');
  assert.notEqual(tr.sceneUi[2]?.busy, 'describe', 'the shot is not left busy');
});

test('a shot cut while it is described: no result lands on the wrong shot, and no shot is left busy', async () => {
  const { app, tr } = mk({ media: media(6000), shots: [0, 2000, 4000].map((t) => ({ start_ms: t, end_ms: t + 2000 })) });
  tr.describeParams = [];
  const pend = [];
  tr.job = (label, req) => new Promise((res) => pend.push({ label, req, res }));
  const p = tr.describeScene(1);
  app.transact('Add cut', () => { const s = app.doc.shots; app.doc.shots = [s[0], { ...s[1], end_ms: 3000 }, { ...s[1], start_ms: 3000 }, s[2]]; });
  pend[0].res({ result: { tags: [{ tag: 'b', score: 0.9 }] } });
  const out = await p;
  assert.ok(out.error, 'the shot is gone: an error');
  assert.ok(app.doc.shots.every((s) => !s.describe), 'nothing written');
  assert.ok(tr.sceneUi.every((u) => !u?.busy), 'no shot left busy');
});

test('Esc during "Finding the groups again after a cut" stops the Track', async () => {
  const log = [];
  let pending = null;
  const backend = { ...M.mockBackend(), isTauri: false,
    sidecar: (req) => { log.push(req); if (req.cmd === 'suggest_groups') return new Promise((res) => { pending = res; }); return Promise.resolve({ result: null, error: null, canceled: true }); },
    cancelSidecar: () => { const r = pending; pending = null; r?.({ result: null, error: null, canceled: true }); } };
  const shots = [0, 2000, 4000].map((t) => ({ start_ms: t, end_ms: t + 2000 }));
  shots[0].groups = [G('c2', 'penis', 500, [0.4, 0.4, 0.6, 0.6])];
  const { app, tr } = mk({ media: media(6000), shots, marks: [{ id: 'b1', kind: 'base', tag: 'oral', t0: 0, t1: 6000 }] }, backend);
  SH.shown.app = app; S.setSel();
  tr.listed = true;
  tr.trackers = [{ id: 'tapnext_points', name: 'TAPNext++', roi: 'box', params: [{ key: 'sem_groups', type: 'bool', default: true }] }];
  const done = tr.gridFrame({ span: { t0: 0, t1: 6000 } });
  assert.ok(await until(() => !!pending), 'a refind job runs');
  assert.equal(tr.busy, 'groups');
  const cancel = C.default.find((c) => c.id === 'track.cancel');
  assert.ok(cancel.when(app), 'Esc (track.cancel) is enabled');
  cancel.run(app);
  if (await until(() => !!pending, 30)) { pending({ result: null, error: null, canceled: true }); pending = null; }   // a second re-find (the bug): let it end
  await done;
  await tick(20);
  assert.deepEqual(log.map((r) => r.cmd), ['suggest_groups'], 'one refind, no more re-finds and no track job after Esc');
  assert.equal(tr.notice, 'Track canceled.');
  tr.error = 'Tracking failed: x';
  assert.equal(tr.notice, '', "a failure takes the last run's line away (paw-4ltiq)");
  tr.error = '';
  // the next T is not stopped by the old Esc
  pending = null;
  const again = tr.gridFrame({ span: { t0: 0, t1: 6000 } });
  assert.ok(await until(() => !!pending), 'the next Track re-finds again');
  pending({ result: null, error: 'x', canceled: false }); pending = null;
  if (await until(() => !!pending, 50)) { pending({ result: null, error: 'x', canceled: false }); pending = null; }
  await again;
  assert.ok(log.some((r) => r.cmd === 'track'), 'the next Track runs');
});

async function addRun(failSecond) {
  const log = [];
  let n = 0;
  const backend = { ...M.mockBackend(), sidecar: fakeSidecar(log, (r) => (r.cmd === 'track' && r.groups_only && ++n === 2 ? Promise.resolve(failSecond === 'cancel' ? { result: null, error: null, canceled: true } : { result: null, error: 'fake: failed', canceled: false }) : null)) };
  const doc = { media: { ...media(6000), path: 'C:/v/clip.mp4' }, shots: [{ start_ms: 0, end_ms: 6000, groups: [G('c1', 'torso', 500, [0.3, 0.2, 0.5, 0.4])] }] };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', fx: [], ghosts: [], loops: [], plan: [], ...doc }, keys: false, backend });
  app.toast = () => {}; app.mode = 'track';
  const tr = T.trackingFor(app);
  tr.path = doc.media.path;
  await tr.list();
  tr.selectTracker('fake.groups');
  app.doc.range = { t0: 0, t1: 6000 };
  await tr.track();
  assert.equal(tr.runs.length, 1, tr.error);
  tr.takeRange(tr.runs[0].id, 0, 6000);   // its fake script is empty (one part): no range of its own (paw-m477k); an add goes only into the run playing there
  app.history.markSaved?.();
  app.doc.shots = [{ ...app.doc.shots[0], groups: [...app.doc.shots[0].groups, G('c2', 'penis', 2500, [0.5, 0.6, 0.6, 0.8]), G('c1', 'hips', 4000, [0.3, 0.5, 0.45, 0.7])] }];
  assert.ok(tr.addPlan(), 'Track adds the two new groups');
  let patches = 0, dirty = 0;
  const ap = tr.applyRunPatch.bind(tr); tr.applyRunPatch = (...a) => { patches++; return ap(...a); };
  const md = app.history.markDirty; app.history.markDirty = () => { dirty++; return md(); };
  await tr.track();
  return { tr, run: tr.runs[0], patches, dirty, adds: log.filter((r) => r.groups_only).length };
}
test('a canceled second batch of later-painted groups still recomposes the run with the first batch it merged', async () => {
  const can = await addRun('cancel');
  assert.equal(can.adds, 2);
  assert.ok(can.run.channels.sem_c2_penis_x, 'the first batch merged');
  assert.ok(can.patches > 0, 'the run was recomposed after the merge (as on the error path)');
  assert.ok(can.dirty > 0, 'the merge marked the document dirty (as on the error path)');
  assert.match(can.tr.notice, /stopped/);
});

test('the hidden camera check after a Track ROI leaves the playhead where the owner parked it', async () => {
  const log = [];
  let parked = null, app;
  const backend = { ...M.mockBackend(), sidecar: fakeSidecar(log, (req, ctx) => {
    if (req.cmd !== 'track' || req.tracker !== 'fake.none') return null;   // the camera reference run
    const of = ctx.onFrames; let first = true;
    ctx.onFrames = (b) => { if (first) { first = false; app.player.seek(9000); parked = app.player.timeMs; } of(b); };
    return null;
  }) };
  const doc = { media: { ...media(10000), path: 'C:/v/clip.mp4' }, shots: [{ start_ms: 0, end_ms: 6000, groups: [G('c2', 'penis', 2500, [0.4, 0.4, 0.6, 0.6])] }, { start_ms: 6000, end_ms: 10000 }] };
  app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', fx: [], ghosts: [], loops: [], plan: [], ...doc }, keys: false, backend });
  app.toast = () => {}; app.mode = 'track';
  const tr = T.trackingFor(app);
  tr.path = doc.media.path;
  await tr.list();
  const r = await tr.trackPart('c2_penis', { t0: 0, t1: 6000 });
  assert.ok(r, tr.error || 'the part run landed');
  await until(() => log.some((q) => q.tracker === 'fake.none'));
  await tr.chain; await tick(50);
  assert.ok(tr.runs.find((x) => x.tag === 'camera'), 'the camera run was made');
  assert.equal(parked, 9000, 'the owner moved the playhead during the camera check');
  assert.equal(app.player.timeMs, 9000, 'the playhead stays where the owner put it');
});

// paw-0z9: the first Esc of a Track keeps what is tracked, the second drops it
function stoppable({ can = true, doc = {} } = {}) {
  const asked = [];
  let end = null;
  const backend = { ...M.mockBackend(), isTauri: false, sidecar: (req) => (req.cmd === 'track' ? new Promise((res) => { end = res; }) : Promise.resolve({ result: null, error: null, canceled: true })),
    keepSidecar: async () => { asked.push('keep'); return can; },
    cancelSidecar: async () => { asked.push('cancel'); end?.({ result: null, error: null, canceled: true }); } };
  const shots = [0, 2000, 4000].map((t) => ({ start_ms: t, end_ms: t + 2000 }));
  const { app, tr } = mk({ media: media(6000), shots, ...doc }, backend);
  tr.listed = true;
  tr.trackers = [{ id: 'tapnext_points', name: 'TAPNext++', roi: 'box', params: [] }];
  /** the sidecar's result, tracked from a to b */
  const land = (a, b, partial) => {
    const t = Array.from({ length: Math.round((b - a) / 100) }, (_, k) => a + k * 100);
    end({ result: { samples: t.map((x) => [x, 0.5 + 0.5 * Math.sin(x / 150)]), points: t.map((x, k) => ({ at: x, pos: k % 2 ? 90 : 10 })), events: [], media: media(6000), channels: {}, confidence: t.map((x) => [x, 0.9]),
      scenes: [{ start_ms: a, end_ms: b, sign: 1 }], notes: [], ...(partial ? { partial: true } : {}) }, error: null, canceled: false });
  };
  return { app, tr, asked, land, running: () => until(() => !!end && tr.busy === 'track'), again: () => { end = null; } };
}
const BOXED = { kind: 'box', x: 0.2, y: 0.2, w: 0.5, h: 0.5 };

test('Esc while a Track runs keeps the stretch it tracked as a run', async () => {
  const { tr, asked, land, running } = stoppable();
  const p = tr.runTrack(tr.trackers[0], { start: 0, end: 6000 }, {}, BOXED, [], { replace: true, check: false });
  await running();
  tr.cancel();
  await tick();
  assert.deepEqual(asked, ['keep']);
  assert.ok(tr.stopping && tr.busy === 'track', 'it runs until the sidecar closes it');
  land(0, 2500, true);
  const { run } = await p;
  assert.deepEqual([run.partial, run.range.start, run.range.end], [true, 0, 2500]);
  assert.deepEqual(tr.runRanges.filter((x) => x.run === run.id).map((x) => [x.t0, x.t1]), [[0, 2500]], 'and it plays there only');
  assert.equal(tr.busy, '');
  assert.deepEqual([run.cuts0, run.field], [[2000], undefined], 'it follows the cuts it covers; the flow of a part is not kept');
});

test('a second Esc drops it, and so does the first where the sidecar cannot keep', async () => {
  for (const can of [true, false]) {
    const { app, tr, asked, running } = stoppable({ can }), said = [];
    app.toast = (m) => said.push(m);
    const p = tr.runTrack(tr.trackers[0], { start: 0, end: 6000 }, {}, BOXED, [], { replace: true, check: false });
    await running();
    tr.cancel();
    await tick();
    if (can) tr.cancel();
    assert.equal((await p).canceled, true);
    assert.deepEqual(asked, ['keep', 'cancel']);
    assert.equal(tr.runs.length, 0);
    assert.equal(said.some((m) => /keeping what is tracked/.test(m)), can, 'keeping is said only where it is done');
  }
});

test('Esc before anything is tracked says so and leaves no run', async () => {
  const { app, tr, running } = stoppable(), said = [];
  app.toast = (m) => said.push(m);
  const p = tr.runTrack(tr.trackers[0], { start: 0, end: 6000 }, {}, BOXED, [], { replace: true, check: false });
  await running();
  tr.cancel();
  await tick();
  app.backend.cancelSidecar();   // the sidecar closes it with nothing: canceled
  assert.equal((await p).canceled, true);
  assert.equal(tr.runs.length, 0);
  assert.match(said.at(-1), /Nothing was tracked yet/);
});

test('a Track stopped because its video was closed says so once', async () => {
  const { app, tr, running } = stoppable(), said = [];
  app.toast = (m) => said.push(m);
  const p = tr.runTrack(tr.trackers[0], { start: 0, end: 6000 }, {}, BOXED, [], { replace: true, check: false });
  await running();
  tr.openVideo('');
  await p;
  assert.deepEqual(said, ['Tracking on t.mp4 was stopped: its video was closed']);
});

test('a stopped re-track never takes the place of the run that plays there', async () => {
  const { app, tr, land, running, again } = stoppable(), said = [];
  app.toast = (m) => said.push(m);
  const go = (end, check = false) => tr.runTrack(tr.trackers[0], { start: 0, end }, {}, BOXED, [], { replace: true, check });
  let p = go(4000);
  await running();
  land(0, 4000, false);
  const first = (await p).run;
  again();
  p = go(6000);
  await running();
  tr.cancel();
  await tick();
  land(0, 5000, true);
  const second = (await p).run, of = (id) => tr.runRanges.filter((x) => x.run === id).map((x) => [x.t0, x.t1]);
  assert.deepEqual(of(first.id), [[0, 4000]]);
  assert.deepEqual(of(second.id), [[4000, 5000]]);
  assert.ok(tr.run(first.id), 'and the first run stays');
  again();
  p = go(4000, true);
  await running();
  tr.cancel();
  await tick();
  app.backend.sidecar = async () => ({ result: null, error: null, canceled: true });   // the camera check after it
  land(0, 2500, true);
  assert.deepEqual(of((await p).run.id), []);
  assert.ok(said.some((m) => /stopped early.*earlier run still plays/.test(m)), 'one that plays nowhere says which one plays');
});

test('without the tagger, Describe and Suggest say it once with the Models button and start nothing; other errors read as words', async () => {
  const [{ models }, { groupsFor }, { parseLine }] = await Promise.all(['/src/features/models/store.svelte.js', '/src/features/tracking/groups.svelte.js', '/src/lib/protocol.js'].map((p) => server.ssrLoadModule(p)));
  const { app, tr } = mk({ media: media(4000), shots: [0, 2000].map((t) => ({ start_ms: t, end_ms: t + 2000 })) });
  const said = [], ran = [];
  app.toast = (m, kind, opts) => said.push([m, opts?.action?.label]);
  tr.describeParams = [];
  // what the sidecar sends: the exception and its traceback
  tr.job = async (label) => { ran.push(label); return { result: null, canceled: false, error: `${parseLine('{"type":"error","message":"RuntimeError: No frames in this shot"}').message}\nTraceback (most recent call last):\n    ^^^^^^` }; };
  const was = models.info;
  models.info = { fake: false };   // known, and no file of the tagger is there (models.facts is empty)
  try {
    await tr.describeAll();
    await tr.describeScene(0);
    const G = groupsFor(app);
    G.on = true; G.scene = 0; Object.defineProperty(G, 'onFrame', { value: true });
    await G.suggest();
    assert.deepEqual(ran, []);
    assert.deepEqual(said, Array(3).fill(['Download the tagger first. Describe and Suggest need it', 'Models…']), 'one toast a click');
    assert.ok(![0, 1].some((i) => tr.sceneInfo[i]?.error || tr.sceneInfo[i]?.busy), 'no error on a shot');
    assert.equal(await tr.refindGroups(0, 4000), 0, 'a Track goes on without the groups of the shot before');
    models.info = { fake: true };
    await tr.describeAll();
    assert.deepEqual([0, 1].map((i) => tr.sceneInfo[i].error), Array(2).fill('No frames in this shot'));
  } finally { models.info = was; }
});

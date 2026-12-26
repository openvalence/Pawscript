// paw-bu73p: with Live action on, the Flow pass asks for a model's strokes (request `live`) and plays them as they came, each camera kind;
// F, a changed cut and another run over a part still work on it. Off, and on every other track, the requests are what they were.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, L, S;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, T, L, S] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/tracking.svelte.js', '/src/features/tracking/live-action.js', '/src/features/tracking/signal-store.js'].map((f) => server.ssrLoadModule(f)));
});
after(() => server?.close());

const DUR = 20000, FLOW = { id: 'flow_field', name: 'Flow field', roi: 'none', params: [{ key: 'flow_strokes', type: 'choice', default: 'picture model', choices: ['picture model', 'flow strokes', 'plain'] }, { key: 'pipe_cam_detrend', type: 'bool', default: true }] };
const TAP = { id: 'tapnext_points', name: 'TAPNext++', roi: 'box_or_points', params: [{ key: 'box_seed', type: 'choice', default: 'motion', choices: ['motion', 'grid'] }] };
/** The sidecar: finished turns at 10 / 90 for a live request that wants them, else a plain pass of another beat. */
function measure(req) {
  const learned = req.live === true && req.params.flow_strokes !== 'plain', step = learned ? 330 : 500, a = req.start_ms, b = req.end_ms, points = [];
  for (let t = Math.ceil(a / step) * step; t < b; t += step) points.push({ at: t, pos: (t / step) % 2 ? 90 : 10 });
  const ts = []; for (let t = a; t < b; t += 40) ts.push(t);
  const starts = [a, ...(req.cuts || []).map((c) => c.t_ms ?? c)];
  return { samples: ts.map((t) => { const x = (t / step) % 2; return [t, 0.1 + 0.8 * (x < 1 ? x : 2 - x)]; }), points, scenes: starts.map((s, k) => ({ start_ms: s, end_ms: starts[k + 1] ?? b, sign: 1, camera: [] })), channels: {}, notes: [], field: 'kept', ...(learned ? { levels: 'points' } : { confidence: ts.map((t) => [t, 0.9]) }) };
}
function open(cuts = [10000]) {
  const media = { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: DUR, fps: 25, isVfr: false, width: 640, height: 360 };
  const shots = [0, ...cuts].map((s, k) => ({ start_ms: s, end_ms: cuts[k] ?? DUR }));
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [], shots, media }, keys: false }), tr = T.trackingFor(app), jobs = [], asked = [];
  app.loadBlocks({});
  tr.openVideo(media.path);
  tr.trackers = [TAP, FLOW];
  tr.paramsBy = { tapnext_points: {}, flow_field: { flow_strokes: 'picture model' } };
  tr.trackerId = TAP.id;
  tr.job = async (label, req) => { if (label !== 'track') return { canceled: true }; jobs.push(req); return { result: measure(req) }; };
  app.backend.sidecar = async (req) => { asked.push(req); return { result: measure(req) }; };
  return { app, tr, jobs, asked, plays: () => tr.liveOf('stroke').script.map((p) => [p.at, Math.round(p.pos)]) };
}
const rest = async (a) => { S.rederive(a.tr); a.tr.syncShelf(); for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const want = (r) => r.points.map((p) => [p.at, p.pos]);
const near = (got, exp) => exp.filter(([t, v]) => !got.some(([u, w]) => Math.abs(u - t) <= 2 && Math.abs(w - v) <= 2));

test('Live action off: the requests are as before', async () => {
  const a = open();
  await a.tr.flowPass();
  assert.ok(!('live' in a.jobs.at(-1)) && !a.tr.runs.at(-1).levels);
});

for (const camera of ['static', 'handheld', 'pov']) {
  test(`Live action on (${camera}): asked for, and played as they came`, async () => {
    const a = open();
    L.setLive(a.app, true); L.setCamera(a.app, camera);
    const run = await a.tr.flowPass(), req = a.jobs.at(-1);
    await rest(a);
    assert.equal(req.live, true);
    assert.equal(a.tr.run(run.id).levels, 'points');
    const turns = want(measure(req)), got = a.plays();
    assert.deepEqual(near(got, turns), []);
    assert.ok(got.length <= turns.length + 4, `${got.length} points for ${turns.length}`);
    a.app.player.seek(2000); a.tr.flipAtPlayhead(); await rest(a);
    assert.deepEqual(near(a.plays(), turns.filter(([t]) => t < 9500).map(([t, v]) => [t, 100 - v])), [], 'F');
    assert.deepEqual(near(a.plays(), turns.filter(([t]) => t > 10500)), [], 'the other shot is left');
  });
}

test('the setting on plain: the plain pass on live action', async () => {
  const a = open();
  L.setLive(a.app, true);
  a.tr.paramsBy.flow_field.flow_strokes = 'plain';
  const run = await a.tr.flowPass();
  assert.deepEqual([a.jobs.at(-1).params.flow_strokes, a.tr.run(run.id).levels], ['plain', undefined]);
});

test('a cut added later is read the same way from the kept field, also with Live action off by then; a plain run stays plain', async () => {
  for (const live of [true, false]) {
    const a = open();
    L.setLive(a.app, live);
    await a.tr.flowPass(); await rest(a);
    L.setLive(a.app, !live);
    a.app.transact('Cut', () => { const [x, y] = a.app.doc.shots; a.app.doc.shots = [{ ...x, end_ms: 5000 }, { ...x, start_ms: 5000 }, y]; });
    await rest(a);
    assert.ok(a.asked.length >= 1);
    assert.ok(a.asked.every((q) => q.field === 'kept' && ('live' in q) === live));
    if (live) assert.deepEqual(near(a.plays(), want(measure(a.jobs[0])).filter(([t]) => Math.abs(t - 5000) > 400)), []);
  }
});

test('no other track is asked for them', async () => {
  const a = open();
  L.setLive(a.app, true);
  await a.tr.runTrack(TAP, { start: 0, end: DUR }, { box_seed: 'grid' }, null, [], { check: false, replace: true });
  assert.ok(!('live' in a.jobs.at(-1)));
});

/** A grid Track's answer: its own points, and per scene flow's; a scene inside the asked spans gives a model's true strokes. */
const PLAIN = (t) => ((t / 500) % 2 ? 70 : 30), MODEL = (t) => ((t / 330) % 2 ? 62 : 7);
function grid(req) {
  const a = req.start_ms, b = req.end_ms, starts = [a, ...(req.cuts || []).map((c) => c.t_ms)], spans = req.flow_strokes?.spans || [], flow = [], ts = [];
  for (let t = a; t < b; t += 40) ts.push(t);
  const read = starts.map((s, k) => { const m = (s + (starts[k + 1] ?? b)) / 2; return spans.some(([u, v]) => m >= u && m < v); });
  starts.forEach((s, k) => { const step = read[k] ? 330 : 500; for (let t = Math.ceil(s / step) * step; t < (starts[k + 1] ?? b); t += step) flow.push({ at: t, pos: (read[k] ? MODEL : PLAIN)(t) }); });
  if (req.timing) return { flow, read };
  const points = []; for (let t = a; t < b; t += 400) points.push({ at: t, pos: (t / 400) % 2 ? 100 : 0 });
  return { samples: ts.map((t) => { const x = (t / 400) % 2; return [t, x < 1 ? x : 2 - x]; }), points, flow, scenes: starts.map((s, k) => ({ start_ms: s, end_ms: starts[k + 1] ?? b, sign: 1, camera: [], ...(read[k] ? { levels: 'flow' } : {}) })), channels: {}, notes: [], field: 'kept' };
}
const HIS = { name: 'penis', part: 'penis', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6]], t_ms: 1000, pinned: true };
async function trackGrid({ live = true, how, painted = false, cuts } = {}) {
  const a = open(cuts);
  a.tr.job = async (label, req) => { if (label !== 'track') return { canceled: true }; a.jobs.push(req); return { result: grid(req) }; };
  a.app.backend.sidecar = async (req) => { a.asked.push(req); return { result: grid(req) }; };
  if (live) L.setLive(a.app, true);
  if (how) a.tr.paramsBy.flow_field.flow_strokes = how;
  await a.tr.runTrack(TAP, { start: 0, end: DUR }, { box_seed: 'grid' }, { kind: 'box', x: 0, y: 0, w: 1, h: 1 }, [], { check: false, replace: true, scenes: 'document', groups: painted ? [HIS] : [] });
  await rest(a);
  return a;
}
const strokes = (f, step, a, b) => { const out = []; for (let t = Math.ceil(a / step) * step; t < b; t += step) out.push([t, f(t)]); return out; };

test('a grid Track on live action: a shot nobody painted plays the model\'s strokes as they are, a painted one plays as before', async () => {
  const a = await trackGrid({ painted: true }), b = await trackGrid({ painted: true, live: false });
  assert.deepEqual(a.jobs[0].flow_strokes, { how: 'picture model', spans: [[10000, DUR]] });
  assert.ok(!('live' in a.jobs[0]) && !('flow_strokes' in b.jobs[0]));
  assert.deepEqual(near(a.plays(), strokes(MODEL, 330, 10500, 19500)), []);
  const first = (x) => x.plays().filter(([t]) => t < 9000);
  assert.deepEqual(first(a), first(b)); assert.ok(first(a).length > 10);
  a.app.player.seek(12000); a.tr.flipAtPlayhead(); await rest(a);
  assert.deepEqual(near(a.plays(), strokes(MODEL, 330, 10500, 19500).map(([t, v]) => [t, 100 - v])), [], 'F');
});

test('the setting on plain, and a Track with every shot painted: nothing is asked for', async () => {
  assert.ok(!('flow_strokes' in (await trackGrid({ how: 'plain' })).jobs[0]));
  assert.ok(!('flow_strokes' in (await trackGrid({ painted: true, cuts: [] })).jobs[0]));
  assert.equal((await trackGrid({ how: 'flow strokes' })).jobs[0].flow_strokes.how, 'flow strokes');
});

test('a cut added to a grid Track: the shot is read again by the model, and stays flow\'s where the kept pass cannot', async () => {
  for (const can of [true, false]) {
    const a = await trackGrid();
    if (!can) a.app.backend.sidecar = async (req) => { a.asked.push(req); return { result: { flow: grid({ ...req, flow_strokes: null }).flow } }; };
    a.app.transact('Cut', () => { const [x, y] = a.app.doc.shots; a.app.doc.shots = [{ ...x, end_ms: 5000 }, { ...x, start_ms: 5000 }, y]; });
    await rest(a);
    const q = a.asked.at(-1), run = a.tr.runs.at(-1);
    assert.equal(q.timing, true); assert.deepEqual(q.flow_strokes.spans, [[0, 5000], [5000, 10000]]);
    assert.deepEqual(run.scenes.map((s) => s.levels), can ? ['flow', 'flow', 'flow'] : [undefined, undefined, 'flow']);
    if (can) assert.deepEqual(near(a.plays(), strokes(MODEL, 330, 500, 4500)), []);
  }
});

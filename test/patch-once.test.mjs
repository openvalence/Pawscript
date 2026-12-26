// paw-g5hio, the owner: "changing signals lags the main window on long shots". A run's composes are kept per state (runs-channel.js
// patchOnce), a menu row's preview is made off the window's thread (signal-store.js ahead, fitpool.js), and what is written is never one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun } from '../src/lib/runs.js';
import { channelPatch, patchOnce, stitchPoints, pickerChannels } from '../src/lib/runs-channel.js';
import { runDerives } from '../src/lib/rederive.js';
import { askFits, fitAll, fitLeg } from '../src/lib/stroke-shape.js';
import { createFitPool } from '../src/features/tracking/fitpool.js';
import { longShot } from '../dev/perf/long-shot.mjs';

const M0 = { inherit: true, smart: true, match: true };
const ctxOf = (run, d, more = {}) => ({ aspect: 16 / 9, spans: [], flips: [], derives: runDerives(run, { shots: [{ start_ms: run.range.start, end_ms: run.range.end, derives: { run2: d } }], marks: [], detail: { spans: [] }, signal: { spans: [] }, fx: [], dur: run.range.end }), ...more });
const plain = (p) => { const { channels, ...rest } = p; return { ...rest, fused: channels?.fused?.v }; };

test('patchOnce: a state seen before is not composed again, and is what composing it anew gives, whatever the run played since', () => {
  let run = longShot({ makeRun }, 20).run;
  const states = [...pickerChannels(run).slice(0, 6).map((source) => ({ ...M0, source })), { ...M0, against: 'none' }, { ...M0, smart: false, source: 'proj_cam' }, { ...M0, fuse: { pad: { x: 0.4, y: 0.2 } } }];
  const seen = states.map((d) => { const p = patchOnce(run, 'primary', {}, [], ctxOf(run, d)); run = { ...run, ...p, points: p.points0, stitches: [] }; return p; });
  states.forEach((d, i) => {
    const again = patchOnce(run, 'primary', {}, [], ctxOf(run, d));
    assert.equal(again.points0, seen[i].points0, `${JSON.stringify(d)}: composed a second time`);
    assert.deepEqual(plain(again), plain(channelPatch(run, 'primary', {}, [], ctxOf(run, d))), `${JSON.stringify(d)}: the same as anew`);
    run = { ...run, ...again, points: again.points0 };
  });
});

test('paw-2hxxg: a compose reads only what was tracked: the fused signal the last one left on the run turns nothing over (undoing "measured against" did)', () => {
  const { run } = longShot({ makeRun }, 20), link = { t0: 0, t1: 20000, run: 'run2', channel: 'fused' }, cx = ctxOf(run, { ...M0, smart: false, source: 'proj_cam', against: 'none' });
  const make = (r) => { const { points0, match, channels } = channelPatch(r, 'primary', {}, [link], cx); return { points0, match, fused: channels.fused.v }; }, clean = make(run);
  assert.equal(clean.match[0].ref, 'fused', 'it is matched to the fused signal');
  const f = channelPatch(run, 'primary', {}, [link], cx).channels.fused, left = { ...f, v: Float32Array.from(f.v, (x) => 1 - x) };
  assert.deepEqual(make({ ...run, channels: { ...run.channels, fused: left } }), clean);
});

test('patchOnce: anything it is made from that changed is a new compose; a link that says what plays anyway is not', () => {
  const { run } = longShot({ makeRun }, 20), d = { ...M0, source: 'proj_cam' }, cx = ctxOf(run, d), a = patchOnce(run, 'primary', {}, [], cx), link = { t0: 0, t1: 20000, run: 'run2', channel: 'primary' };
  const same = (r, c, links = [], ch = 'primary') => patchOnce(r, ch, {}, links, c).points0 === a.points0;
  assert.ok(same({ ...run }, { ...cx }));
  assert.ok(same(run, cx, [link]), 'the link the click makes');
  assert.ok(!same(run, cx, [{ ...link, channel: 'proj' }]));
  assert.ok(!same({ ...run, flips: [0] }, cx), 'his flip');
  assert.ok(!same({ ...run, channels: { ...run.channels, proj_cam: { ...run.channels.proj_cam } } }, cx), 'a channel tracked again');
  assert.ok(!same({ ...run, flow: null }, cx));
  for (const more of [{ aspect: 1 }, { flips: [[2000, 4000]] }, { mask: [[2000, 4000]] }, { renorm: [9000] }, { picAt: () => -1 }, { loopAvg: { loops: [], ix: {}, fm: 33 } }]) assert.ok(!same(run, { ...cx, ...more }), Object.keys(more)[0]);
  assert.ok(same(run, cx), 'and the first is still there');
});

test('askFits: a compose without the fits it lacks says which; made elsewhere, by several workers, they are the ones it makes itself', async () => {
  const leg = (q) => Float64Array.from({ length: 33 }, (_, k) => (k / 32) ** (1 + q / 97)), list = Array.from({ length: 300 }, (_, q) => [leg(q), { du: 0.1, price: 0.02 }]);
  const make = () => list.map(([t, o]) => fitLeg(t, o)), { need } = askFits(make);
  assert.equal(need.size, 300);
  const sent = [], pool = createFitPool(() => ({ postMessage(l) { sent.push(l.length); setTimeout(() => this.onmessage({ data: structuredClone(fitAll(structuredClone(l))) })); } }));
  const p = pool.fit(need); assert.equal(pool.fit(need, 1), p, 'asked twice, made once'); await p;
  assert.equal(sent.reduce((a, b) => a + b), 300);
  const { out } = askFits(make);
  assert.deepEqual(out, JSON.parse(JSON.stringify(fitAll(list))));
});

test('the fit pool: no worker, or one that fails: nothing hangs, the compose makes its own', async () => {
  const none = createFitPool(null), need = new Map([['k', [new Float64Array(33), {}]]]);
  assert.equal(none.on(), false); await none.fit(need);
  const bad = createFitPool(() => ({ postMessage() { setTimeout(() => this.onerror()); } }));
  assert.equal(bad.on(), true); await bad.fit(need); assert.equal(bad.on(), false);
});

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T, G;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js'); T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'); G = await server.ssrLoadModule('/src/features/tracking/signal-store.js');
});
after(() => server?.close());
async function project() {
  const { flow, run, range } = longShot({ makeRun }, 30);
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', shots: [{ start_ms: 0, end_ms: range.end, derives: { run2: M0 } }], fx: [], plan: [], loops: [] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  await tr.runsLoad;
  tr.runs = [flow, run]; app.doc.ghosts = [tr.ghostOf(flow), tr.ghostOf(run)]; tr.select('run2'); tr.links = [];
  G.rederive(tr);   // (the app's $effect, which does not run under SSR)
  return { app, tr, plays: () => tr.run('run2').points0, script: () => JSON.stringify(tr.ghost('run2').script), hover: (source) => { tr.previewPick(source && { source }, 'run2'); G.rederive(tr); } };
}

test('a menu looked through: a row hovered before, leaving, the click and its undo compose nothing; looking leaves nothing to write', async () => {
  const { app, tr, plays, hover } = await project(), own = plays();
  tr.runsDirty = false;
  hover('proj_cam'); const a = plays();
  hover('who_c1_proj'); const b = plays();
  assert.notEqual(a, own); assert.notEqual(b, a);
  hover('proj_cam'); assert.equal(plays(), a, 'the row again: composed twice');
  hover(null); assert.equal(plays(), own, 'left: composed again');
  assert.equal(tr.runsDirty, false, 'a row looked at is nothing to write');
  hover('who_c1_proj'); tr.previewPick(null); tr.setSource('who_c1_proj', 'run2', 'row'); G.rederive(tr);
  assert.equal(plays(), b, 'the click: composed again');
  assert.equal(tr.runsDirty, true, 'a pick is written');
  app.undo(); G.rederive(tr);
  assert.equal(plays(), own, 'the undo: composed again');
});

test('a preview on its way: the run plays what it played until all of it is there; a write or a click meanwhile gets its own script at once', async () => {
  const { app, tr, plays, script, hover } = await project(), own = plays(), was = script();
  const { fitAll: fits } = await server.ssrLoadModule('/src/lib/stroke-shape.js'), P = await server.ssrLoadModule('/src/features/tracking/fitpool.js');
  let hold = [];
  tr.fits = P.createFitPool(() => ({ postMessage(l) { hold.push(() => this.onmessage({ data: fits(l) })); } }));
  const land = async () => { while (hold.length) { hold.splice(0).forEach((f) => f()); await new Promise((r) => setTimeout(r, 5)); } await new Promise((r) => setTimeout(r, 20)); };
  hover('cam_x');   // (sources no other test fitted: the fits are kept)
  assert.ok(hold.length, 'its fits were asked for'); assert.equal(plays(), own); assert.equal(script(), was);
  app.beforeWrite(); assert.equal(script(), was, 'a save while it is on its way');
  await land(); assert.equal(plays(), own, 'and it does not land after that');
  hover('cam_y'); hover('who_p2h1_proj'); await land();   // the newer row
  const shown = script(); assert.notEqual(shown, was);
  assert.equal(tr.shotSource(tr.run('run2'), 0), 'who_p2h1_proj');
  assert.equal(JSON.stringify(tr.pickedScript('who_p2h1_proj', 'run2', 0)), shown, 'the newest row plays, whole');
  hover(null); assert.equal(plays(), own);
  tr.previewPick({ source: 'sem_c1_balls_scale' }, 'run2'); G.rederive(tr);   // clicked before it came
  tr.previewPick(null); tr.setSource('sem_c1_balls_scale', 'run2', 'row'); G.rederive(tr);
  const now = script(); assert.notEqual(now, was, 'the pick plays at once');
  await land(); assert.equal(script(), now);
});

test('a fusion drag let go (paw-0apju): its points come in turns of the thread and are what a set made at once gives; a save, an edit or the undo meanwhile has the right ones; one undo step', async () => {
  const pad = (x) => ({ pad: { x, y: 0.1 } }), { fitAll: fits } = await server.ssrLoadModule('/src/lib/stroke-shape.js'), P = await server.ssrLoadModule('/src/features/tracking/fitpool.js');
  const open = async (pool) => {
    const p = await project();
    p.app.doc.shots = [{ ...p.app.doc.shots[0], derives: { run2: { ...M0, source: 'fused' } } }]; G.rederive(p.tr);
    if (pool) p.tr.fits = P.createFitPool(() => ({ postMessage(l) { setTimeout(() => this.onmessage({ data: fits(l) })); } }));
    const set = (x, commit) => { p.tr.setFuse(0, pad(x), { commit, run: 'run2' }); G.rederive(p.tr); };
    return { ...p, drag: (x) => { set(x - 0.1, false); set(x, false); set(x, true); }, set, made: async () => { for (let i = 0; p.app.looking() && i < 400; i++) await new Promise((r) => setTimeout(r, 5)); } };
  };
  const ref = await open(false), want = {};
  for (const x of [0.5, -0.4, 0.8]) { ref.set(x, true); want[x] = ref.script(); }
  const q = await open(true), was = q.script(), n0 = q.app.history.index;
  assert.equal(new Set([was, ...Object.values(want)]).size, 4, 'four scripts');
  q.drag(0.5);
  assert.equal(q.script(), was, 'not composed in the release itself');
  assert.equal(q.app.looking(), true, 'the autosave waits for them');
  await q.made(); assert.equal(q.script(), want[0.5]);
  assert.equal(q.app.history.index, n0 + 1, 'one undo step');
  q.drag(-0.4); q.app.beforeWrite(); assert.equal(q.script(), want[-0.4], 'a save meanwhile');
  assert.equal(q.app.looking(), false);
  q.drag(0.8); q.app.undo(); G.rederive(q.tr); await q.made(); assert.equal(q.script(), want[-0.4], 'the undo meanwhile');
  q.drag(0.8); await q.made(); assert.equal(q.script(), want[0.8]);
});

// Owner 2026-12-26: "the stroke does not change, at all". The camera-corrected centers were made anew in every turn, the analysis kept per
// center with them, so every turn started over and none ended. 0.3.0 had it on every shot with its camera set, too long for one turn.
test('a fusion control on a shot with its own camera handling is made: its turns go on from the last one', async () => {
  const { fitAll: fits } = await server.ssrLoadModule('/src/lib/stroke-shape.js'), P = await server.ssrLoadModule('/src/features/tracking/fitpool.js'), F = await server.ssrLoadModule('/src/lib/signal-source.js');
  const p = await project(), d = { ...M0, source: 'fused', cam: { mode: 'auto' } };
  p.app.doc.shots = [{ ...p.app.doc.shots[0], derives: { run2: d } }]; G.rederive(p.tr);
  const run = p.tr.run('run2'), first = Object.keys(run.channels).find((k) => /^sem_.*_x$/.test(k)), a = F.fusionInput(run, [d]), b = F.fusionInput({ ...run }, [{ ...d }]);
  assert.notEqual(a.channels[first], run.channels[first], 'the camera is taken out of the centers');
  assert.equal(a.channels[first], b.channels[first], 'made once');
  assert.notEqual(F.fusionInput(run, [{ ...d, cam: { mode: 'auto', strength: 40 } }]).channels[first], a.channels[first], 'another camera setting: other centers');
  assert.notEqual(F.fusionInput({ ...run, channels: { ...run.channels, [first]: { ...run.channels[first] } } }, [d]).channels[first], a.channels[first], 'tracked again: other centers');
  p.tr.fits = P.createFitPool(() => ({ postMessage(l) { setTimeout(() => this.onmessage({ data: fits(l) })); } }));
  const was = p.script(), real = performance.now.bind(performance); let skip = 0;
  performance.now = () => real() + (skip += 20);   // a slow machine: every turn is over after one step
  try {
    p.tr.setFuse(0, { pad: { x: 0.9, y: 0.1 } }, { run: 'run2' }); G.rederive(p.tr);
    let turns = 0; const how = p.tr._ahead;
    while (p.tr._ahead === how && how && turns < 3000) { turns++; skip = 0; await new Promise((r) => setTimeout(r, 1)); if (how.t0) how.t0 = performance.now(); }   // (its time limit is not what ends it here)
    assert.ok(turns < 3000, `it ended after ${turns} turns`);
  } finally { performance.now = real; }
  for (let i = 0; p.app.looking() && i < 200; i++) await new Promise((r) => setTimeout(r, 5));
  assert.notEqual(p.script(), was, 'and the stroke changed');
});

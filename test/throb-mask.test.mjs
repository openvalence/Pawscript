// paw-059jm: a Throbbing modifier's pulses from the penis mask (lib/fx.js throbPulses / throbFx, lib/fx-handles.js, timeline
// throb-mask.js + commands-throb.js through vite's SSR transform): one pulse per twitch on its frame, its depth held to
// PULSE_BAND, the even beat when the mask has nothing, his edits anchored to the mask's twitches (they survive a re-run),
// undo, the fix log.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { applyFx, fxParams, throbPulses, editPulse, addPulse, pulseNear, PULSE_BAND, EDIT_MS } from '../src/lib/fx.js';
import { handlesOf } from '../src/lib/fx-handles.js';
import { Detector } from '../src/app/fixlog.js';
import { docT, fromScenes } from './timeline-fixtures.mjs';

const flat = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }];
const TW = [{ at: 1500, size: 8 }, { at: 2300, size: 4 }, { at: 3000, size: 6 }, { at: 4400, size: 3 }];
const mod = (o = {}) => ({ id: 'th', kind: 'throbbing', t0: 1000, t1: 5000, mask: { t0: 1000, t1: 5000, twitches: TW, seed: 'painted' }, ...o, params: { beat: 'mask', ...o.params } });
const dipAt = (out, t) => 100 - out.find((a) => a.at === t).pos;

test('mask pulses: one per twitch on its frame, depth = amount x its size over the biggest, held to 0.75..1; no steady tempo', () => {
  const P = throbPulses(mod());
  assert.deepEqual(P.map((q) => q.at), [1500, 2300, 3000, 4400]);
  assert.deepEqual(P.map((q) => q.amp), [1, PULSE_BAND[0], 0.75, PULSE_BAND[0]]);
  const out = applyFx(flat, [mod()]);
  assert.deepEqual([1500, 2300, 3000, 4400].map((t) => dipAt(out, t)), [10, 7, 7, 7], 'dips on the twitch frames (7.5 rounds to a whole position)');
  assert.equal(out.filter((a) => a.pos < 100).length, 4, 'nothing between them: no beat filled in');
  const big = applyFx(flat, [mod({ params: { amount: 40, attack: 200 } })]);   // a slower dip: the default speed cap leaves it whole
  assert.deepEqual([1500, 2300].map((t) => dipAt(big, t)), [40, 30]);
  assert.deepEqual(out.filter((a) => a.at < 1000 || a.at > 5000), flat);
});

test('a pulse close behind another cuts its return short; a twitch outside the span plays nothing', () => {
  const e = mod({ mask: { t0: 1000, t1: 5000, twitches: [{ at: 2000, size: 5 }, { at: 2160, size: 5 }, { at: 6000, size: 9 }] } });
  const out = applyFx(flat, [e]);
  assert.deepEqual(out.filter((a) => a.at >= 1960 && a.at <= 2500).map((a) => [a.at, a.pos]), [[1960, 100], [2000, 90], [2120, 100], [2160, 90], [2450, 100]]);
  assert.equal(throbPulses(e).length, 2, 'the twitch at 6 s is outside: the biggest in the span sets the depth');
});

test('fallback: the even beat when he picked it, before the mask answered, when the mask found no twitch', () => {
  const even = applyFx(flat, [{ id: 'th', kind: 'throbbing', t0: 1000, t1: 5000 }]);
  for (const e of [mod({ params: { beat: 'even' } }), mod({ mask: undefined }), mod({ mask: { t0: 1000, t1: 5000, twitches: [] } }), mod({ mask: { t0: 1000, t1: 5000, twitches: [{ at: 9000, size: 3 }] } })]) {
    assert.deepEqual(throbPulses(e) ?? [], []);
    assert.deepEqual(applyFx(flat, [e]), even);
  }
  assert.equal(fxParams(mod({ params: { beat: 'bogus' } })).beat, 'even');
});

test('his edits: move, delete, add; anchored to the twitch, they survive a re-run that shifts it a frame; his moved pulse stays when its twitch is gone', () => {
  let e = mod(), P = throbPulses(e);
  let edits = editPulse([], P[1], 2400);                 // moved
  edits = editPulse(edits, P[3], null);                  // deleted
  edits = addPulse(edits, 3600);                         // added
  e = mod({ params: { edits } });
  assert.deepEqual(throbPulses(e).map((q) => [q.at, q.from]), [[1500, 1500], [2400, 2300], [3000, 3000], [3600, null]]);
  // moving it again replaces his edit; back on its own frame: no edit left
  const q = throbPulses(e)[1];
  assert.equal(editPulse(edits, q, 2500).filter((d) => d.from === 2300).length, 1);
  assert.deepEqual(editPulse(edits, q, 2300).filter((d) => d.from === 2300), []);
  // a re-run: the mask's twitches a frame off, one more found
  const rerun = mod({ params: { edits }, mask: { t0: 1000, t1: 5000, twitches: [{ at: 1533, size: 8 }, { at: 2333, size: 4 }, { at: 3000, size: 6 }, { at: 4367, size: 3 }, { at: 4800, size: 5 }] } });
  assert.deepEqual(throbPulses(rerun).map((q) => q.at), [1533, 2400, 3000, 3600, 4800]);
  const far = mod({ params: { edits }, mask: { t0: 1000, t1: 5000, twitches: [{ at: 1500, size: 8 }, { at: 2300 + EDIT_MS + 50, size: 4 }] } });
  assert.ok(throbPulses(far).some((q) => q.at === 2400 && q.from == null), 'his move wins with its twitch gone');
  assert.equal(pulseNear(rerun, 3500).at, 3600);
  assert.equal(pulseNear(rerun, 4100), null);
});

test('handles: a diamond per pulse (drag = move on the frame grid, double-click = delete), the depth pill; the even beat keeps its pills', () => {
  const e = mod(), p = fxParams(e), H = handlesOf(e, p, { base: flat, frameMs: 1000 / 30 });
  const pulses = H.filter((h) => h.pulse);
  assert.deepEqual(pulses.map((h) => [h.glyph, h.t]), TW.map((x) => ['diamond', x.at]));
  assert.deepEqual(pulses[0].set({ t: 1561 }).edits, [{ from: 1500, to: 1567 }]);
  assert.deepEqual(pulses[2].dbl().edits, [{ from: 3000, to: null }]);
  assert.ok(H.some((h) => h.id === 'amount') && !H.some((h) => h.id === 'period'));
  assert.ok(handlesOf(mod({ params: { beat: 'even' } }), fxParams(mod({ params: { beat: 'even' } })), { base: flat }).some((h) => h.id === 'period'));
});

test('fix log: his pulse edit carries the mask proposal; the answer is an auto fact; the step label is not a second fact', () => {
  const d = new Detector();
  const [f] = d.see({ t: 1, s: 's', k: 'timeline:throb.pulse', op: 'move', from: 2300, to: 2400, mask: { at: 2300, size: 4 }, n: 4, t0: 1000, t1: 5000 });
  assert.equal(f.kind, 'fix:throb.pulse');
  assert.deepEqual([f.auto, f.manual], [{ mask: { at: 2300, size: 4 }, n: 4 }, { op: 'move', from: 2300, to: 2400 }]);
  assert.equal(d.see({ t: 2, s: 's', k: 'timeline:throb.mask', t0: 1000, t1: 5000, n: 4, seed: 'tagger' })[0].kind, 'auto:throb.mask');
  assert.deepEqual(d.see({ t: 3, s: 's', k: 'edit:commit', label: 'Throbbing: move a pulse', paths: 'fx' }), []);
});

// ---- the app: the job, the stored answer, the menu's edits, undo ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, TM, CT, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  TM = await server.ssrLoadModule('/src/features/timeline/throb-mask.js');
  CT = await server.ssrLoadModule('/src/features/timeline/commands-throb.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
});
after(() => server?.close());
const S = (a, b, o = {}) => ({ start_ms: a, end_ms: b, ...o });
function mkApp(fx, answer) {
  const groups = [{ name: 'c2_penis', who: 'c2', part: 'penis', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.5]], t_ms: 2000 }];
  const app = MA.createMockApp({ doc: { axes: { stroke: flat }, ...docT([S(0, 10000, { tags: ['solo'], groups })]), fx }, commands: CT.default, keys: false });
  const toasts = [], notes = [], asked = [];
  app.toast = (m) => toasts.push(m);
  app.usage = { note: (k, o) => notes.push({ k, ...o }) };
  app.tracking = { videoPath: 'C:/v.mp4', job: async (kind, req) => { asked.push(req); return typeof answer === 'function' ? answer(req) : answer; } };
  ST.bindApp(app);
  return { app, toasts, notes, asked };
}
const bare = () => ({ id: 'th', kind: 'throbbing', t0: 1000, t1: 5000, params: { beat: 'mask' } });

test('the job runs for a stale modifier with his painted penis, lands on it outside the undo steps; ends moved: stale again', async () => {
  const { app, asked, notes } = mkApp([bare()], { result: { throb: { twitches: TW, seed: 'painted', frames: 120, lost: 0 } } });
  assert.deepEqual(TM.staleThrobs(app.doc.fx).map((e) => e.id), ['th']);
  assert.deepEqual(TM.staleThrobs([{ ...bare(), params: { beat: 'even' } }, { ...bare(), params: { beat: 'mask', period: 2000 }, t1: 1331 }, { ...bare(), muted: true }]), [], 'even beat, a single throb, muted: no job');
  const steps = app.history.entries.length;
  const mask = await TM.runThrob(app, app.doc.fx[0]);
  assert.equal(asked[0].cmd, 'throb');
  assert.deepEqual([asked[0].start_ms, asked[0].end_ms, asked[0].seed.t_ms], [1000, 5000, 2000]);
  assert.deepEqual(app.doc.fx[0].mask, mask);
  assert.equal(app.history.entries.length, steps, 'no undo step');
  assert.equal(TM.throbText(app, app.doc.fx[0]), '4 pulses from the penis mask');
  assert.equal(notes.at(-1).k, 'timeline:throb.mask');
  assert.deepEqual(TM.staleThrobs(app.doc.fx), []);
  assert.deepEqual(TM.staleThrobs([{ ...app.doc.fx[0], t1: 6000 }]).length, 1);
});

test('the pointer resting on a look does not hold the job back', async () => {
  const { app, asked } = mkApp([bare()], { result: { throb: { twitches: TW, seed: 'painted', frames: 120, lost: 0 } } });
  const g = app.begin('Look (preview)', { preview: true });
  app.doc.fx = app.doc.fx.map((e) => ({ ...e, params: { ...e.params, beat: 'even' } }));
  TM.syncThrobs(app, 0); await new Promise((r) => setTimeout(r, 20));
  assert.equal(asked.length, 1);
  g.cancel();
  assert.ok(app.doc.fx[0].mask?.twitches.length, 'the answer outlives the preview');
});

test('no twitches / the job fails: the even beat, and the toast and the hover say why', async () => {
  let r = mkApp([bare()], { result: { throb: { twitches: [], seed: 'tagger' } } });
  await TM.runThrob(r.app, r.app.doc.fx[0]);
  assert.match(r.toasts.at(-1), /no twitches.*even beat/);
  assert.equal(TM.throbText(r.app, r.app.doc.fx[0]), 'even beat: no twitches in the mask');
  r = mkApp([bare()], { error: 'throb needs a CUDA GPU' });
  assert.equal(await TM.runThrob(r.app, r.app.doc.fx[0]), null);
  assert.match(r.toasts.at(-1), /did not run \(throb needs a CUDA GPU\).*even beat/);
  assert.equal(TM.throbText(r.app, r.app.doc.fx[0]), 'even beat: the mask did not run');
  assert.equal(r.app.doc.fx[0].mask, undefined);
});

test('the menu\'s edits: one undo step each, logged with the mask proposal; undo keeps the landed mask; a re-run keeps his edits', async () => {
  const { app, notes } = mkApp([bare()], (req) => ({ result: { throb: { twitches: req.end_ms > 5000 ? [...TW.map((x) => ({ ...x, at: x.at + 33 })), { at: 5500, size: 5 }] : TW, seed: 'painted' } } }));
  app.transact('Throbbing: even beat', () => { app.doc.fx = [{ ...app.doc.fx[0], params: { beat: 'mask' } }]; });   // a step before the answer
  await TM.runThrob(app, app.doc.fx[0]);
  app.commands.run('timeline.throb.pulse', { id: 'th', op: 'delete', t: 2350 });
  app.commands.run('timeline.throb.pulse', { id: 'th', op: 'add', t: 3600 });
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 3000, 3600, 4400]);
  assert.deepEqual(notes.filter((n) => n.k === 'timeline:throb.pulse').map((n) => [n.op, n.from, n.to, n.mask?.at ?? null]), [['delete', 2300, null, 2300], ['add', null, 3600, null]]);
  assert.equal(app.history.undoLabel, 'Throbbing: add a pulse');
  app.undo(); app.undo(); app.undo();
  assert.ok(app.doc.fx[0].mask?.twitches.length === 4, 'undo past the step before the answer: the mask stays (rebased)');
  app.redo(); app.redo(); app.redo();
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 3000, 3600, 4400]);
  // he moves its end: a re-run over the new span, his edits held on the shifted twitches
  app.transact('Move Throbbing end', () => { app.doc.fx = [{ ...app.doc.fx[0], t1: 6000 }]; });
  await TM.runThrob(app, app.doc.fx[0]);
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1533, 3033, 3600, 4433, 5500]);
  app.commands.run('timeline.throb.beat', { id: 'th', beat: 'even' });
  assert.equal(throbPulses(app.doc.fx[0]), null);
  app.undo();
  assert.equal(throbPulses(app.doc.fx[0]).length, 5);
});

// ---- review round (paw-059jm): old projects, his edits with no twitch, no silent fallback, the queue ----
const ANSWER = { result: { throb: { twitches: TW, seed: 'painted' } } };
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const dips = (out) => out.filter((a) => a.pos < 100 && out.find((b) => b.at < a.at && b.pos === 100)).map((a) => a.at);

test('an old project: a Throbbing modifier saved without `beat` keeps its even beat and runs no job; a new one plays the mask', async () => {
  const old = { id: 'th', kind: 'throbbing', t0: 1000, t1: 5000, params: { period: 500, amount: 12 } };
  const { app, asked, toasts } = mkApp([old], ANSWER);
  const before = applyFx(flat, app.doc.fx);
  TM.syncThrobs(app, 0);
  await tick(20);
  assert.equal(asked.length, 0, 'no job on open');
  assert.equal(fxParams(app.doc.fx[0]).beat, 'even');
  assert.deepEqual(applyFx(flat, app.doc.fx), before);
  assert.deepEqual(dips(before).slice(0, 3), [1040, 1540, 2040], 'its tuned 500 ms beat');
  assert.equal(TM.throbText(app, app.doc.fx[0]), 'even beat');
  assert.deepEqual(toasts, []);
  const { makeMod } = await server.ssrLoadModule('/src/features/timeline/mods.js');
  assert.equal(makeMod('n', 'throbbing', 0, 4000).params.beat, 'mask');
  assert.equal(makeMod('n', 'throbbing', 0, 4000, { period: 700 }).params.beat, 'mask');
});

test('his added and moved pulses keep playing when a re-run finds no twitch, on top of the even beat; the menu keeps the pulse items', async () => {
  const { app } = mkApp([bare()], (req) => ({ result: { throb: { twitches: req.end_ms > 5000 ? [] : TW, seed: 'painted' } } }));
  await TM.runThrob(app, app.doc.fx[0]);
  app.commands.run('timeline.throb.pulse', { id: 'th', op: 'add', t: 3600 });
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 2300, 3000, 3600, 4400]);
  app.transact('Move Throbbing end', () => { app.doc.fx = [{ ...app.doc.fx[0], t1: 6000 }]; });
  await TM.runThrob(app, app.doc.fx[0]);
  const e = app.doc.fx[0];
  assert.deepEqual(e.mask.twitches, []);
  assert.deepEqual(throbPulses(e).map((q) => q.at), [3600], 'his pulse is still there');
  const out = applyFx(flat, [e]), even = applyFx(flat, [{ ...e, params: { ...e.params, beat: 'even' } }]);
  assert.equal(100 - out.find((a) => a.at === 3600).pos, fxParams(e).amount, 'it plays');
  assert.ok(even.filter((a) => Math.abs(a.at - 3600) > 500).every((a) => out.some((b) => b.at === a.at && b.pos === a.pos)), 'the even beat plays under it');
  assert.equal(TM.throbText(app, e), 'even beat: no twitches in the mask + 1 of yours');
  const { modMenuItems } = await server.ssrLoadModule('/src/features/timeline/mod-menu.js');   // the Actions row's rows (A15)
  const items = modMenuItems(app, e, { t: 3600 });
  assert.ok(items.some((i) => i.label === 'Add a pulse here') && items.find((i) => i.label === 'Delete the pulse here')?.disabled === false);
  app.commands.run('timeline.throb.pulse', { id: 'th', op: 'delete', t: 3600 });
  assert.deepEqual(throbPulses(app.doc.fx[0]), []);
});

test('a span over 60 s: no job, a toast and the hover say why, and the menu radio does not claim the mask', async () => {
  const { app, asked, toasts } = mkApp([{ id: 'th', kind: 'throbbing', t0: 1000, t1: 70000, params: { beat: 'mask' } }], ANSWER);
  TM.syncThrobs(app, 0);
  await tick(20);
  TM.syncThrobs(app, 0);
  await tick(20);
  assert.equal(asked.length, 0);
  assert.equal(toasts.length, 1, 'said once');
  assert.match(toasts[0], /over 60 s.*even beat/);
  assert.match(TM.throbText(app, app.doc.fx[0]), /^even beat: over the mask's 60 s limit/);
  const { driveItems } = await server.ssrLoadModule('/src/features/timeline/mod-menu.js');   // Pulses from ▸ (A15)
  const items = driveItems(app, app.doc.fx[0], 'pulses');
  const mask = items.find((i) => i.label === 'The penis'), even = items.find((i) => /^Even beat|^One beat/.test(i.label));
  assert.deepEqual([mask.checked, mask.disabled, even.checked], [false, true, true]);
});

test('a stopped job says why and runs again when he picks the mask; a failed one runs again on the next change', async () => {
  let r = mkApp([bare()], { result: null, error: null, canceled: true });
  TM.syncThrobs(r.app, 0); await tick(20);
  TM.syncThrobs(r.app, 0); await tick(20);
  assert.equal(r.asked.length, 1);
  assert.match(r.toasts.at(-1), /stopped.*even beat/);
  assert.equal(TM.throbText(r.app, r.app.doc.fx[0]), 'even beat: the mask was stopped');
  r.app.commands.run('timeline.throb.beat', { id: 'th', beat: 'mask' });
  await tick(900);
  assert.equal(r.asked.length, 2, 'picked again: asked again');
  r = mkApp([bare()], { error: 'sidecar hiccup' });
  TM.syncThrobs(r.app, 0); await tick(20);
  assert.equal(r.asked.length, 1);
  TM.syncThrobs(r.app, 0); await tick(20);
  assert.equal(r.asked.length, 2, 'the next sync asks again');
  assert.equal(r.toasts.length, 1, 'the same reason is said once');
  assert.equal(TM.throbText(r.app, r.app.doc.fx[0]), 'even beat: the mask did not run');
});

test('an answer landing after he moved an end reaches the undo states with that span; the landed answer makes the project dirty', async () => {
  let release;
  const { app } = mkApp([bare()], (req) => (req.end_ms === 5000 ? new Promise((res) => { release = () => res(ANSWER); }) : { result: { throb: { twitches: [{ at: 5500, size: 3 }], seed: 'painted' } } }));
  app.history.markSaved();
  const first = TM.runThrob(app, app.doc.fx[0]);
  app.transact('Move Throbbing end', () => { app.doc.fx = [{ ...app.doc.fx[0], t1: 6000 }]; });
  await TM.runThrob(app, app.doc.fx[0]);
  release(); await first;
  assert.equal(app.doc.fx[0].mask.t1, 6000);
  app.undo();
  assert.equal(app.doc.fx[0].t1, 5000);
  assert.equal(app.doc.fx[0].mask?.twitches.length, 4, 'the undone span has its answer');
  assert.deepEqual(TM.staleThrobs(app.doc.fx), []);
  const { app: b } = mkApp([bare()], ANSWER);
  b.history.markSaved();
  assert.equal(b.doc.dirty, false);
  await TM.runThrob(b, b.doc.fx[0]);
  assert.equal(b.doc.dirty, true, 'e.mask is saved');
});

test('the seed: his painting outside the span is not used (the decode stays on the span)', () => {
  const groups = [{ name: 'c2_penis', part: 'penis', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.5]] }];
  const m = { ...bare(), t0: 60000, t1: 65000, seeds: [{ t_ms: 2000, groups }] };
  assert.equal(TM.seedFor(m, docT([S(0, 90000, { tags: ['solo'] })]).timeline), null);
  assert.equal(TM.seedFor({ ...m, seeds: [{ t_ms: 61000, groups }] }, docT([S(0, 90000, { tags: ['solo'] })]).timeline).t_ms, 61000);
});

test('a pulse handle keeps its id when dragged past its neighbor: the playhead follows that pulse', async () => {
  const { handleTimeAfter } = await server.ssrLoadModule('/src/features/timeline/fx-edit.js');
  const e = mod(), ctx = { base: flat, frameMs: 1000 / 30 };
  const h = handlesOf(e, fxParams(e), ctx).find((x) => x.pulse?.at === 1500);
  assert.equal(handleTimeAfter(e, h.id, h.set({ t: 2600 }), ctx), 2600);
  const mine = mod({ params: { edits: [{ from: null, to: 1800 }, { from: null, to: 4000 }] } });
  const hm = handlesOf(mine, fxParams(mine), ctx).find((x) => x.pulse?.at === 1800);
  assert.equal(handleTimeAfter(mine, hm.id, hm.set({ t: 4200 }), ctx), 4200);
});

test('a job of his (a Track) stops a running throb job and runs first; the throb job runs again when the tracker is free', async () => {
  const TS = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  const started = [];
  let release;
  const backend = { ...MA.mockBackend(),
    sidecar: (req) => { started.push(req.cmd); return req.cmd === 'throb' && started.length === 1 ? new Promise((res) => { release = () => res({ result: null, error: null, canceled: true }); }) : Promise.resolve({ result: req.cmd === 'throb' ? ANSWER.result : {}, error: null, canceled: false }); },
    cancelSidecar: () => release?.() };
  const app = MA.createMockApp({ doc: { axes: { stroke: flat }, ...docT([S(0, 10000, { tags: ['solo'] })]), fx: [bare()], media: { path: 'C:/v.mp4' } }, commands: CT.default, keys: false, backend });
  const toasts = [];
  app.toast = (m) => toasts.push(m);
  const tr = TS.trackingFor(app);
  app.tracking = tr;
  TM.syncThrobs(app, 0);
  await tick(20);
  assert.deepEqual(started, ['throb']);
  assert.equal(tr.preempt, true, 'Track is not blocked by it');
  const track = tr.job('track', { cmd: 'track' }, { task: false });
  await track;
  assert.deepEqual(started, ['throb', 'track'], 'his Track ran first');
  assert.equal(tr.throbYields, 1);
  assert.equal(TM.throbText(app, app.doc.fx[0]), 'even beat: the mask waits for your job');
  await tick(1000);
  assert.deepEqual(started, ['throb', 'track', 'throb'], 'asked again after');
  assert.equal(app.doc.fx[0].mask?.twitches.length, 4);
  assert.deepEqual(toasts.filter((t) => /Throbbing/.test(t)), [], 'a yield is not a failure');
});

// ---- review round 2 (paw-059jm): a stale answer, other tabs, his commands, a failure that can't pass, the reset toast ----
const long = [{ at: 0, pos: 100 }, { at: 80000, pos: 100 }];
const evenOf = (e) => applyFx(long, [{ ...e, params: { ...e.params, beat: 'even' } }]);

test('a stale answer (he dragged an end) plays the even beat over the whole span, and the hover says why: over 60 s, failed, in flight', async () => {
  // he dragged the end of an answered 4 s modifier to 70 s
  let r = mkApp([mod({ t1: 70000 })], ANSWER);
  TM.syncThrobs(r.app, 0); await tick(20);
  let e = r.app.doc.fx[0];
  assert.equal(r.asked.length, 0);
  assert.match(r.toasts[0], /over 60 s.*even beat/);
  assert.deepEqual(applyFx(long, [e]), evenOf(e), 'the even beat it says it plays');
  assert.ok(dips(applyFx(long, [e])).some((t) => t > 60000), 'to the end of the span');
  assert.equal(TM.throbText(r.app, e), "even beat: over the mask's 60 s limit");
  // to 20 s, and the re-run fails
  r = mkApp([mod({ t1: 20000 })], { result: null, error: 'CUDA out of memory' });
  TM.syncThrobs(r.app, 0); await tick(20);
  e = r.app.doc.fx[0];
  assert.equal(r.asked.length, 1);
  assert.deepEqual(applyFx(long, [e]), evenOf(e));
  assert.equal(TM.throbText(r.app, e), 'even beat: the mask did not run');
  // his own pulse plays on top while stale; the hover says the re-run is on its way
  let release;
  r = mkApp([mod({ t1: 6000, params: { edits: [{ from: null, to: 5500 }] } })], () => new Promise((res) => { release = () => res(ANSWER); }));
  TM.syncThrobs(r.app, 0); await tick(20);
  e = r.app.doc.fx[0];
  assert.deepEqual(throbPulses(e).map((q) => q.at), [5500]);
  assert.equal(TM.throbText(r.app, e), 'even beat, finding the throbs… + 1 of yours');
  release(); await tick(5);
});

test('a job that can never run here (no CUDA) is not asked again on each edit: only when he picks the mask', async () => {
  const { app, asked, toasts } = mkApp([bare()], { result: null, error: 'needs CUDA' });
  for (let i = 0; i < 5; i++) {
    TM.syncThrobs(app, 0); await tick(20);
    app.transact('Throbbing: period', () => { app.doc.fx = [{ ...app.doc.fx[0], params: { ...app.doc.fx[0].params, period: 400 + 10 * i } }]; });
  }
  TM.syncThrobs(app, 0); await tick(20);
  assert.equal(asked.length, 1);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /did not run \(needs CUDA\).*Pick Pulses from › The penis/);
  assert.equal(TM.throbText(app, app.doc.fx[0]), 'even beat: the mask did not run');
  app.commands.run('timeline.throb.beat', { id: 'th', beat: 'mask' });
  await tick(900);
  assert.equal(asked.length, 2, 'picked again: asked again');
});

/** Tab apps sharing one backend whose throb job runs until it is stopped; -> {apps, stores, started, done()}. */
async function tabsWith(n) {
  const TS = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  const started = [], waits = new Map(), tabs = {};
  const backend = { ...MA.mockBackend(),
    sidecar: (req, o) => { started.push(req.cmd); return req.cmd === 'throb' && started.filter((c) => c === 'throb').length === 1 ? new Promise((res) => waits.set(o?.owner, () => res({ result: null, error: null, canceled: true }))) : Promise.resolve({ result: req.cmd === 'throb' ? ANSWER.result : {}, error: null, canceled: false }); },
    cancelSidecar: (owner) => waits.get(owner)?.() };
  const apps = [], stores = [];
  for (let i = 0; i < n; i++) {
    const app = MA.createMockApp({ doc: { axes: { stroke: flat }, ...docT([S(0, 10000, { tags: ['solo'] })]), fx: i ? [bare()] : [], media: { path: 'C:/v.mp4' } }, commands: CT.default, keys: false, backend });
    app.tabs = tabs; app.toasts = []; app.toast = (m) => app.toasts.push(m);
    app.tracking = TS.trackingFor(app);
    apps.push(app); stores.push(app.tracking);
  }
  return { apps, stores, started, done: () => stores.forEach((s) => s.destroy()) };
}

test('a throb job in one tab gives way to his Track in another tab, never refuses it', async () => {
  const { apps: [A, B], stores: [a], started, done } = await tabsWith(2);
  try {
    TM.syncThrobs(B, 0); await tick(20);
    assert.deepEqual(started, ['throb']);
    const r = await a.job('track', { cmd: 'track' }, { task: false });
    assert.equal(r.canceled, false);
    assert.deepEqual(started, ['throb', 'track'], 'his Track ran');
    assert.deepEqual(A.toasts, [], 'no "running in another tab"');
    assert.equal(TM.throbText(B, B.doc.fx[0]), 'even beat: the mask waits for your job');
  } finally { done(); }
});

test('his commands are not locked by a throb job: they stop it like Track does', async () => {
  const { apps: [, B], stores: [, b], started, done } = await tabsWith(2);
  try {
    TM.syncThrobs(B, 0); await tick(20);
    assert.equal(b.busy, 'throb');
    assert.equal(b.locked, false);
    const r = await b.detectScenes();
    assert.doesNotMatch(String(r.error ?? ''), /Busy/, 'not refused');
    assert.deepEqual(started.slice(0, 2), ['throb', 'scenes'], 'Detect shots ran, the throb job stopped');
  } finally { done(); }
});

// ---- review round 3 (paw-059jm): every job of his stops a throb job, a reload asks again, a drag, the hover's reasons ----
test('jobs of his with other owners (a labeling paint prompt, heat, score, scenes) stop a throb job in another tab; the seeder does not', async () => {
  for (const [label, o] of [['segment', { owner: 'maskSam' }], ['seed', { owner: 'heat' }], ['score', {}], ['scenes', { owner: 'api' }], ['seed', { owner: 'seeder' }]]) {
    const { apps: [, B], stores: [a, b], done } = await tabsWith(2);
    try {
      TM.syncThrobs(B, 0); await tick(20);
      assert.equal(b.busy, 'throb');
      await a.job(label, { cmd: label }, { task: false, ...o });
      assert.equal(b.throbYields, o.owner === 'seeder' ? 0 : 1, `${label} ${o.owner ?? ''}`);
    } finally { done(); }
  }
});

test('the same project loaded again without the answer (Revert, a file saved before it landed): the mask is asked again', async () => {
  const groups = [{ name: 'c2_penis', who: 'c2', part: 'penis', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.5]], t_ms: 2000 }];
  const { app, asked } = mkApp([bare()], ANSWER);
  TM.syncThrobs(app, 0); await tick(20);
  assert.equal(app.doc.fx[0].mask?.twitches.length, 4);
  app.load({ axes: { stroke: flat }, ...docT([S(0, 10000, { tags: ['solo'], groups })]), fx: [bare()] });
  TM.syncThrobs(app, 0); await tick(20);
  assert.equal(asked.length, 2);
  assert.equal(app.doc.fx[0].mask?.twitches.length, 4);
  assert.equal(TM.throbText(app, app.doc.fx[0]), '4 pulses from the penis mask');
});

test('an answer landing while a drag is open leaves no empty undo step; a drag that changed something keeps the mask', async () => {
  let { app } = mkApp([bare()], ANSWER);
  let g = app.begin('Move points');
  await TM.runThrob(app, app.doc.fx[0]);
  g.commit();
  assert.equal(app.history.entries.length, 0, 'no step');
  assert.equal(app.doc.fx[0].mask?.twitches.length, 4);
  ({ app } = mkApp([bare(), { id: 'o', kind: 'orgasm', t0: 6000, t1: 8000 }], ANSWER));
  g = app.begin('Move Orgasm end');
  app.doc.fx = [app.doc.fx[0], { ...app.doc.fx[1], t1: 9000 }];
  await TM.runThrob(app, app.doc.fx[0]);
  g.commit();
  assert.equal(app.history.entries.length, 1);
  app.undo();
  assert.deepEqual([app.doc.fx[1].t1, app.doc.fx[0].mask?.twitches.length], [8000, 4]);
});

test('where the mask never runs (one beat long, muted) the hover says why and the radio does not claim the mask', async () => {
  const short = { id: 'th', kind: 'throbbing', t0: 1000, t1: 1400, params: { beat: 'mask' } };
  const { app, asked, toasts } = mkApp([short], ANSWER);
  TM.syncThrobs(app, 0); await tick(20);
  assert.deepEqual([asked.length, toasts.length], [0, 0]);
  assert.equal(TM.throbText(app, app.doc.fx[0]), 'even beat: one beat long, too short for the mask');
  assert.equal(TM.throbText(app, { ...bare(), muted: true }), 'muted');
  const { driveItems } = await server.ssrLoadModule('/src/features/timeline/mod-menu.js');   // Pulses from ▸ (A15)
  const items = driveItems(app, app.doc.fx[0], 'pulses');
  const mask = items.find((i) => i.label === 'The penis'), even = items.find((i) => /^Even beat|^One beat/.test(i.label));
  assert.deepEqual([mask.checked, mask.disabled, even.checked], [false, true, true]);
  assert.ok(mask.tip.length <= 60, mask.tip);
});

// Owner project Dec 18: Throbbing on shot 6 played 20 mask pulses, 6 of them inside a camera pan (the mask's size moves with
// the camera there, not with a throb). An answer from that finder (no `end`) holds no mask pulse where Detect
// measured the camera moving; his own pulses stay; the mask's answer is kept whole, so a camera edit brings its pulses back.
test('an older answer: no mask pulse where Detect saw the camera move; his pulses stay; the camera moved back: the pulses come back', async () => {
  const cam = [{ t0: 0, t1: 2000, kind: 'static' }, { t0: 2000, t1: 3500, kind: 'pan' }, { t0: 3500, t1: 10000, kind: 'static' }];
  const edits = [{ from: null, to: 2600 }];   // his own pulse inside the pan
  const { app } = mkApp([{ ...bare(), params: { beat: 'mask', edits } }], ANSWER);
  app.doc.shots = app.doc.shots.map((s) => ({ ...s, camera: cam }));
  await TM.runThrob(app, app.doc.fx[0]);
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 2600, 4400], 'the twitches at 2.3 s and 3.0 s sit in the pan');
  assert.equal(app.doc.fx[0].mask.twitches.length, 4, "the mask's answer is kept whole");
  assert.equal(TM.throbText(app, app.doc.fx[0]), '3 pulses from the penis mask');
  // the pan read as static now: on the next sync its pulses play again (no job)
  app.doc.shots = app.doc.shots.map((s) => ({ ...s, camera: [{ t0: 0, t1: 10000, kind: 'static' }] }));
  TM.syncThrobs(app, 0); await tick(20);
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 2300, 2600, 3000, 4400]);
  // what he marks or tags is no measurement: his pulses play (a whole-shot Camera move silenced all of them)
  app.doc.shots = app.doc.shots.map((s) => ({ ...s, type: 'moving' }));
  TM.syncThrobs(app, 0); await tick(20);
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 2300, 2600, 3000, 4400]);
});

// ---- paw-mhtcu (owner 2026-12-24: "the throb goes the wrong way ... the sam data needs inverted") ----
test("the size's swings: the app's twin finds what the sidecar's does (trackers/tests/test_throb.py reads the same file)", async () => {
  const { readFileSync } = await import('node:fs'), { swings } = await import('../src/lib/mask-signal.js');
  const log = (v) => v.map((x) => (x == null ? NaN : Math.log(x)));
  for (const c of JSON.parse(readFileSync(new URL('./fixtures/throb-swings.json', import.meta.url), 'utf8'))) {
    const got = swings(c.t, log(c.area), log(c.area), log(c.length), c.a, c.b);
    assert.deepEqual(got.map((x) => [x.at, x.end]), c.swings.map((x) => [x.at, x.end]), c.kind);
    assert.ok(got.every((x, i) => Math.abs(x.size - c.swings[i].size) < 0.11), c.kind);
  }
});

const ENDS = [1500, 2300, 3100, 3900, 4700].flatMap((at) => [{ at: at - 300, size: 20, end: 'big' }, { at, size: 20, end: 'small' }]);
test('a throb plays through any camera move; only a camera that bobs in time with the strokes holds its pulses', async () => {
  const at = (app) => throbPulses(app.doc.fx[0]).map((q) => q.at), all = [1500, 2300, 3100, 3900, 4700];
  const { app } = mkApp([{ ...bare(), mask: { t0: 1000, t1: 5000, twitches: ENDS } }], ANSWER);
  const cam = async (kind, o = {}) => { app.doc.shots = app.doc.shots.map((s) => ({ ...s, camera: [{ t0: 0, t1: 10000, kind }], ...o })); TM.syncThrobs(app, 0); await tick(20); return at(app); };
  for (const k of ['pan', 'zoom', 'orbit', 'handheld', 'reciprocal']) assert.deepEqual(await cam(k), all, k);
  assert.deepEqual(await cam('zoom', { type: 'moving' }), all, 'his shot set to Moving');
  app.doc.axes.stroke = []; for (let t = 300; t <= 8000; t += 400) app.doc.axes.stroke.push({ at: t, pos: ((t - 300) / 400) % 2 ? 90 : 10 });   // a stroke every 800 ms, as the swings
  assert.deepEqual(await cam('reciprocal'), [], 'it rides the stroke: the size is the stroke');
  assert.deepEqual(app.doc.fx[0].mask.cam, [[1000, 5000, 'stroke']]);
  assert.match(TM.throbText(app, app.doc.fx[0]), /^even beat: the size follows the strokes/);
  assert.deepEqual(await cam('zoom'), all, 'nothing bobs: they play');
});

test('his edit on one end of a swing stays on that swing when it is inverted', () => {
  const e = { ...bare(), mask: { t0: 1000, t1: 5000, twitches: ENDS }, params: { beat: 'mask', edits: [{ from: 2300, to: null }] } };
  assert.deepEqual(throbPulses(e).map((q) => q.at), [1500, 3100, 3900, 4700]);
  assert.deepEqual(throbPulses({ ...e, params: { ...e.params, invert: true } }).map((q) => q.at), [1200, 2800, 3600, 4400]);
});

// Owner Dec 18: "pipe existing sam into modifiers and pick what signal". A SAM run already in the project feeds Throbbing /
// Winking pulses and Strength follows with no new job (lib/mask-signal.js, timeline/sam-source.js, throb-mask.js,
// commands-throb.js, strength-follow.js through vite's SSR transform). Synthetic runs only: no video, no GPU, no audio.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { applyFx, throbPulses, driveOf } from '../src/lib/fx.js';
import { samParts, samTwitches, samStretch, samSource } from '../src/lib/mask-signal.js';
import { docT } from './timeline-fixtures.mjs';

const ch = (t, v) => ({ t: Float64Array.from(t), v: Float32Array.from(v) });
/** A seeded noise in -1..1. */
const rnd = (s) => () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
const TW = [2000, 3300, 4100, 6500];
/** A SAM run of `group` from a to b at 30 fps: the area and length breathe 1 % with a 1 s rhythm and 1 % noise (a held scene, as
 *  throbs mostly are); each twitch (`at`) puts 30 % on the area and 12 % on the length for 100 ms. wink: the area drops 40 % for 200 ms instead. */
function samRun(id, group = 'c2_penis', { a = 0, b = 10000, at = TW, wink = false, n = 3 } = {}) {
  const r = rnd(7), t = [], A = [], L = [];
  for (let s = a; s <= b; s += 1000 / 30) {
    const k = at.some((x) => s >= x && s < x + (wink ? 200 : 100)) ? (wink ? 0.6 : 1.3) : 1, w = 1 + 0.01 * Math.sin((2 * Math.PI * s) / 1000);
    t.push(Math.round(s)); A.push(0.02 * w * k * (1 + 0.01 * r())); L.push(0.3 * w * (wink || k === 1 ? 1 : 1.12) * (1 + 0.01 * r()));
  }
  return { id, n, tracker: 'sam2_mask', name: 'Top penis · SAM', channels: { [`sem_${group}_area`]: ch(t, A), [`sem_${group}_alen`]: ch(t, L), [`sem_${group}_x`]: ch(t, t.map(() => 0.5)), [`sem_${group}_y`]: ch(t, t.map(() => 0.5)) } };
}
const SMALL = TW.map((x) => x + 133);   // a Dip lands on the small end: the first frame it is back down (paw-mhtcu)
const near = (got, want, tol = 70) => want.every((w) => got.some((g) => Math.abs(g - w) <= tol)) && got.length === want.length;

test('the picker lists only the SAM run parts whose mask data covers the span', () => {
  const pts = { id: 'run1', tracker: 'tapnext_points', channels: { sem_c2_penis_x: ch([0, 9000], [0.5, 0.5]), sem_c2_penis_y: ch([0, 9000], [0.5, 0.5]) } };
  const short = samRun('run2', 'c2_penis', { b: 3000 }), whole = samRun('run3', 'c2_knot'), late = samRun('run4', 'c1_anus', { a: 1500 });
  assert.deepEqual(samParts([pts, short, whole, late], 1000, 5000), [{ run: 'run3', group: 'c2_knot' }]);
  assert.deepEqual(samParts([whole, late], 2000, 5000).map((s) => s.run), ['run3', 'run4']);
  assert.deepEqual(samSource('run3:c2_knot:length'), { run: 'run3', group: 'c2_knot', signal: 'length' });
  assert.equal(samSource('nonsense'), null);
});

test('pulses from a run\'s mask: one on each synthetic twitch, none from the stroke; each signal alone too; winking on the clenches', () => {
  const run = samRun('run3');
  for (const sig of ['', 'area', 'length']) {
    const r = samTwitches(run, 'c2_penis', sig, 1000, 8000);
    for (const [end, want] of [['big', TW], ['small', SMALL]]) assert.ok(near(r.twitches.filter((x) => x.end === end).map((x) => x.at), want), `${sig || 'size'} ${end}: ${JSON.stringify(r.twitches)}`);
  }
  assert.deepEqual(samTwitches(samRun('run3', 'c2_penis', { at: [] }), 'c2_penis', '', 1000, 8000).twitches, [], 'the stroke alone is no twitch');
  const CL = [2000, 4500, 7000], w = samTwitches(samRun('run5', 'c1_anus', { at: CL, wink: true }), 'c1_anus', 'area', 1000, 8000, 'winking');
  assert.ok(near(w.twitches.map((x) => x.at), CL, 120), JSON.stringify(w.twitches));
  assert.equal(samTwitches(run, 'c1_anus', '', 1000, 8000), null, 'no data for that part');
});

test('strength from a run\'s mask: bigger where the part grows', () => {
  const s = samStretch(samRun('run3'), 'c2_penis', '', 1000, 8000), at = (t) => s.v[s.t.findIndex((x) => x >= t)];
  assert.ok(at(2050) > 5 && Math.abs(at(5000)) < 3, `${at(2050)} ${at(5000)}`);
});

// ---- the app ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, TM, CT, ST, SF, MM;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  TM = await server.ssrLoadModule('/src/features/timeline/throb-mask.js');
  CT = await server.ssrLoadModule('/src/features/timeline/commands-throb.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  SF = await server.ssrLoadModule('/src/features/timeline/strength-follow.js');
  MM = await server.ssrLoadModule('/src/features/timeline/mod-menu.js');
});
after(() => server?.close());
const flat = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }];
const AUTO = [{ at: 1500, size: 8 }, { at: 4400, size: 3 }];
function mkApp(fx, runs = [samRun('run3')]) {
  const app = MA.createMockApp({ doc: { axes: { stroke: flat }, ...docT([{ start_ms: 0, end_ms: 10000, tags: ['solo'] }]), fx }, commands: CT.default, keys: false });
  const toasts = [], asked = [];
  app.toast = (m) => toasts.push(m);
  app.usage = { note: () => {} };
  app.doc.ghosts = runs.map((r) => ({ id: r.id, name: r.name }));
  app.tracking = { videoPath: 'C:/v.mp4', runs, run: (id) => app.tracking.runs.find((r) => r.id === id) ?? null, noOf: (r) => String(r.n),
    job: async (kind, req) => { asked.push(req); return { result: { throb: { twitches: AUTO, seed: 'painted' } } }; } };
  ST.bindApp(app);
  return { app, toasts, asked };
}
const throb = () => ({ id: 'th', kind: 'throbbing', t0: 1000, t1: 8000, params: { beat: 'mask' } });
const word = (app) => MM.slotInfo(app, app.doc.fx[0], 'pulses').word;
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test('Throbbing: the penis is its own job; a run picked is one undo step, its pulses with no job, saved; undo is the job\'s answer again', async () => {
  const { app, asked } = mkApp([throb()], [samRun('run3'), samRun('run6', 'c2_penis', { b: 2000 })]);
  assert.equal(word(app), 'Even beat until the mask runs');
  const items = MM.driveItems(app, app.doc.fx[0], 'pulses');
  assert.deepEqual(items.filter((i) => i.type === 'radio').map((i) => [i.label, i.checked]), [['Even beat · 90 bpm', false], ['The penis', true], ['#3 SAM · Top penis', false]]);
  // the penis: the job as before
  assert.deepEqual(TM.staleThrobs(app.doc.fx).map((e) => e.id), ['th']);
  await TM.runThrob(app, app.doc.fx[0]);
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 4400]);
  // a run
  const steps = app.history.entries.length;
  items.find((i) => i.label === '#3 SAM · Top penis').run();
  assert.equal(app.history.entries.length, steps + 1);
  assert.equal(app.history.undoLabel, 'Throbbing: pulses from #3 SAM · Top penis');
  TM.syncThrobs(app, 0);
  assert.equal(app.history.entries.length, steps + 1, 'the pulses land outside the undo steps');
  assert.ok(near(throbPulses(app.doc.fx[0]).map((q) => q.at), SMALL), JSON.stringify(throbPulses(app.doc.fx[0])));
  assert.equal(TM.throbText(app, app.doc.fx[0]), '4 pulses from #3 SAM · Top penis');
  assert.equal(word(app), '#3 SAM · Top penis · 4 pulses');
  assert.deepEqual(TM.staleThrobs(app.doc.fx, (e) => e.params.maskFrom), [], 'no job for it');
  await tick(20);
  assert.equal(asked.length, 1, 'still only its own job');
  // the signal: a second pick, one more step
  const sig = MM.driveItems(app, app.doc.fx[0], 'pulses');
  assert.deepEqual(sig.filter((i) => i.checked).map((i) => i.label), ['#3 SAM · Top penis', 'Size']);
  sig.find((i) => i.label === 'Length').run();
  TM.syncThrobs(app, 0);
  assert.equal(app.doc.fx[0].params.maskFrom, 'run3:c2_penis:length');
  assert.ok(near(throbPulses(app.doc.fx[0]).map((q) => q.at), SMALL));
  // saved and opened again
  const re = JSON.parse(JSON.stringify(app.doc.fx));
  assert.deepEqual(applyFx(flat, re), applyFx(flat, app.doc.fx));
  // his edit stays on top of the run's pulses
  app.commands.run('timeline.throb.pulse', { id: 'th', op: 'add', t: 5500 });
  assert.ok(throbPulses(app.doc.fx[0]).some((q) => q.at === 5500 && q.from == null));
  app.undo(); app.undo(); app.undo();
  assert.equal(word(app), 'The penis · 2 pulses');
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 4400], 'its own answer plays again, no re-run');
});

test('its run deleted: back on its own job, said once; undo the delete and the run plays again', async () => {
  const { app, toasts, asked } = mkApp([{ ...throb(), params: { beat: 'mask', maskFrom: 'run3:c2_penis' } }]);
  TM.syncThrobs(app, 0);
  assert.equal(throbPulses(app.doc.fx[0]).length, 4);
  const was = { runs: app.tracking.runs, ghosts: app.doc.ghosts };
  app.tracking.runs = []; app.doc.ghosts = [];
  TM.syncThrobs(app, 0); TM.syncThrobs(app, 0);
  assert.equal(app.doc.fx[0].runMask, undefined);
  assert.deepEqual(toasts, ['Throbbing 0:01.000: run #3 is gone, so its pulses are read from the penis again']);
  await tick(20);
  assert.equal(asked.length, 1, 'its own job runs');
  assert.equal(word(app), 'The penis · 2 pulses');
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 4400]);
  // the runs file still being read: it waits, no job, nothing said
  Object.assign(app.tracking, { runs: [], runsLoad: Promise.resolve() });
  assert.equal(TM.staleThrobs(app.doc.fx.map((e) => ({ ...e, mask: undefined })), (e) => e.params.maskFrom && true).length, 0);
  app.tracking.runsLoad = null;
  app.tracking.runs = was.runs; app.doc.ghosts = was.ghosts;
  TM.syncThrobs(app, 0);
  assert.equal(throbPulses(app.doc.fx[0]).length, 4);
});

test('Strength follows: a SAM run\'s part as the source, no job; its run gone: the part\'s mask job', async () => {
  const strokes = []; for (let t = 0; t <= 10000; t += 20) strokes.push({ at: t, pos: Math.round(50 + 40 * Math.cos((2 * Math.PI * t) / 1000)) });
  const fx = [{ id: 'th', kind: 'throbbing', t0: 1000, t1: 8000, params: { beat: 'even', period: 500 } }];
  const { app, asked } = mkApp(fx);
  app.doc.axes = { stroke: strokes };
  const rows = MM.driveItems(app, app.doc.fx[0], 'strength').filter((x) => x.peek);
  assert.ok(rows.some((x) => x.peek.drive?.src === 'sam:run3:c2_penis' && x.label === '#3 SAM · Top penis'));
  const src = () => driveOf(app.doc.fx[0]).amount?.src;   // paw-bmlb6.5: a pick writes the drive
  SF.setFollow(app, 'th', 'sam:run3:c2_penis');
  assert.equal(SF.followLabel(src(), app), '#3 SAM · Top penis');
  assert.deepEqual(SF.staleGrows(app.doc.fx, () => true), []);
  SF.syncGrows(app, 0); await tick(20);
  assert.equal(asked.length, 0, 'no job');
  const ctx = SF.partMotionOf(app), out = applyFx(strokes, app.doc.fx, ctx), plain = applyFx(strokes, app.doc.fx);
  assert.notDeepEqual(out, plain, 'its strength follows the run');
  assert.equal(SF.followWhy(app, app.doc.fx[0], strokes), '');
  app.tracking.runs = []; app.doc.ghosts = [];
  assert.equal(SF.staleGrows(app.doc.fx, () => false).length, 1, 'gone: the penis mask job');
  assert.equal(SF.followLabel(src(), app), 'The penis mask');
});

test('Invert: the pulses land on the other end of the size, one undo step, previewed; a Swell lands where it is biggest', () => {
  const { app } = mkApp([{ ...throb(), params: { beat: 'mask', maskFrom: 'run3:c2_penis' } }]);
  TM.syncThrobs(app, 0);
  const at = (e = app.doc.fx[0]) => throbPulses(e).map((q) => q.at), row = () => MM.driveItems(app, app.doc.fx[0], 'pulses').find((i) => i.label === 'Invert');
  assert.ok(near(at(), SMALL), 'a Dip where it is smallest');
  assert.equal(MM.slotInfo(app, app.doc.fx[0], 'pulses').say, 'Each dip lands where it is smallest');
  assert.deepEqual([row().checked, row().disabled, row().tip], [false, false, 'Land each pulse where it is biggest']);
  assert.ok(near(at(SF.peekApply(app.doc.fx, 'th', row().peek)[0]), TW), 'hovered, it plays');
  const n = app.history.entries.length;
  row().run();
  assert.equal(app.history.entries.length, n + 1);
  assert.equal(app.history.undoLabel, 'Throbbing: pulses inverted');
  assert.ok(near(at(), TW));
  assert.equal(row().checked, true);
  row().run();
  assert.equal('invert' in app.doc.fx[0].params, false);
  assert.ok(near(at({ ...app.doc.fx[0], params: { ...app.doc.fx[0].params, dir: 'swell' } }), TW), 'a Swell');
});

test("a Dip's strength off the size is strongest where it is smallest; on an even beat, or once set, the range is as given", () => {
  const e = { ...throb(), params: { beat: 'mask', maskFrom: 'run3:c2_penis' } }, D = (x) => { const d = driveOf(SF.peekApply([x], 'th', SF.peekSrc('amount', 'sam:run3:c2_penis'))[0]).amount; return [d.lo, d.hi]; };
  assert.deepEqual(D(e), [1.75, 0.25]);
  assert.deepEqual(D({ ...e, params: { ...e.params, dir: 'swell' } }), [0.25, 1.75]);
  assert.deepEqual(D({ ...e, params: { ...e.params, invert: true } }), [0.25, 1.75]);
  assert.deepEqual(D({ ...e, params: { beat: 'even' } }), [0.25, 1.75]);
  assert.deepEqual(D({ ...e, drive: { amount: { src: 'thrust', lo: 0.5, hi: 1.2 } } }), [0.5, 1.2]);
});

test("an answer the finder before read from a run is read again on its own: a steady throb it found nothing in plays", () => {
  const { app } = mkApp([{ ...throb(), params: { beat: 'mask', maskFrom: 'run3:c2_penis' }, runMask: { t0: 1000, t1: 8000, from: 'run3:c2_penis', twitches: [] } }]);
  const n = app.history.entries.length;
  TM.syncThrobs(app, 0);
  assert.ok(near(throbPulses(app.doc.fx[0]).map((q) => q.at), SMALL));
  assert.equal(app.history.entries.length, n);
});

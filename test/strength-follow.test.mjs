// paw-5q927, Strength follows in the app (timeline/strength-follow.js through vite's SSR transform): a tracked part's motion
// from the run playing there, the picker and its one undo step, the mask job (never for a modifier that does not follow a
// mask; its answer outside the undo steps), the reasons it plays flat. No audio, no real project.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { applyFx, driveOf } from '../src/lib/fx.js';
import { docT } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, SF, CT, ST, FIN, MM, CF, CC, CA;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  SF = await server.ssrLoadModule('/src/features/timeline/strength-follow.js');
  CT = await server.ssrLoadModule('/src/features/timeline/commands-throb.js');
  MM = await server.ssrLoadModule('/src/features/timeline/mod-menu.js');
  CF = await server.ssrLoadModule('/src/features/timeline/commands-fx.js');
  CA = await server.ssrLoadModule('/src/features/timeline/commands-add.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  CC = await server.ssrLoadModule('/src/features/timeline/commands-card.js');
  FIN = await server.ssrLoadModule('/src/lib/finish.js');
});
after(() => server?.close());

const PER = 1000;
/** 90 -> 10 -> 90 every second (bottoms at 500 + k 1000), every 20 ms. */
const strokes = []; for (let t = 0; t <= 10000; t += 20) strokes.push({ at: t, pos: Math.round(50 + 40 * Math.cos((2 * Math.PI * t) / PER)) });
/** A run with the penis's center: still, a jolt of `big` (else 0.01) at each listed bottom. */
function run(id, bigAt) {
  const t = [], x = [], y = [];
  for (let s = 0; s <= 10000; s += 33) {
    const b = Math.round((s - 500) / PER), near = Math.abs(s - (b * PER + 500)) < 40;
    t.push(s); x.push(0.5 + (near && bigAt.includes(b) ? (s % 66 ? 0.05 : -0.05) : (s % 66 ? 0.002 : -0.002))); y.push(0.5);
  }
  return { id, channels: { sem_c2_penis_x: { t: Float64Array.from(t), v: Float32Array.from(x) }, sem_c2_penis_y: { t: Float64Array.from(t), v: Float32Array.from(y) } } };
}
const S = (a, b, o = {}) => ({ start_ms: a, end_ms: b, ...o });
const bump = (params = {}, o = {}) => ({ id: 'b', kind: 'bumping', t0: 1000, t1: 9000, params: { bounce: 10, count: 1, ...params }, ...o });
function mkApp(fx, answer, runs = [run('r1', [2, 5, 7])]) {
  const groups = [{ name: 'c2_stomachbulge', who: 'c2', part: 'stomachbulge', poly: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.5]], t_ms: 3000 }];
  const app = MA.createMockApp({ doc: { axes: { stroke: strokes }, ...docT([S(0, 10000, { tags: ['solo'], groups })]), fx }, commands: [CT.default, CF.default, CC.default], keys: false });
  const toasts = [], notes = [], asked = [];
  app.toast = (m) => toasts.push(m);
  app.usage = { note: (k, o) => notes.push({ k, ...o }) };
  app.tracking = { videoPath: 'C:/v.mp4', runs, runRanges: [{ id: 'x1', run: 'r1', t0: 0, t1: 10000, layer: 0 }], run: (id) => runs.find((r) => r.id === id) ?? null,
    job: async (kind, req) => { asked.push(req); return typeof answer === 'function' ? answer(req) : answer; } };
  ST.bindApp(app);
  return { app, toasts, notes, asked };
}
const floorAt = (out, b) => { const near = out.filter((q) => q.at > b - 250 && q.at < b + 150), f = Math.min(...near.map((q) => q.pos)), k = out.findIndex((q) => q.at > b - 250 && q.pos === f); return Math.max(...out.slice(k, k + 3).map((q) => q.pos)) - f; };

test('a tracked part: the speed of its center from the run playing there; only while a modifier follows a part', () => {
  let { app } = mkApp([bump()]);
  assert.equal(SF.partMotionOf(app), null, 'nothing follows a part: the final is computed as before');
  ({ app } = mkApp([bump({ strengthFrom: 'part:c2_penis' })]));
  const pm = SF.partMotionOf(app), s = pm.partMotion('c2_penis', 1000, 9000);
  assert.ok(s.t.length > 200 && Math.max(...s.v) > 2, `${s.t.length} samples, top ${Math.max(...s.v)}`);
  assert.equal(pm.partMotion('c1_hips', 1000, 9000), null);
  assert.equal(SF.partMotionOf(app).partsId, pm.partsId, 'the same runs: the same id');
  app.tracking.runs = [...app.tracking.runs];
  assert.notEqual(SF.partMotionOf(app).partsId, pm.partsId, 'a re-track: computed again');
  // the final plays it (finishEnv passes it): bumps at the big jolts bigger
  const env = { ...pm }, fin = FIN.finalScript({ axes: { stroke: strokes }, fx: app.doc.fx, timeline: app.doc.timeline, finish: null }, 'stroke', env);
  const sizes = [1500, 2500, 3500, 5500, 6500].map((b) => floorAt(fin, b));
  console.log(`app part: bumps at 1.5 2.5 3.5 5.5 6.5 s = ${sizes}`);
  assert.ok(sizes[1] > 2 * sizes[0] && sizes[3] > 2 * sizes[4], `${sizes}`);
  assert.deepEqual(SF.partsUnder(app, 1000, 9000).map((p) => p.name), ['c2_penis']);
});

/** What the strength of modifier e follows: its drive (paw-bmlb6.5: a pick writes `drive`; an older strengthFrom reads as the same). */
const follows = (e) => driveOf(e).bounce?.src;

test('the picker: its rows and peeks; a pick is one undo step, into the usage log; Flat takes the key away', () => {
  const { app, notes } = mkApp([bump()]);
  const items = MM.driveItems(app, app.doc.fx[0], 'strength');
  const rows = items.filter((x) => x.peek);
  assert.deepEqual(rows.map((x) => x.peek.drive.src), [null, 'thrust', 'size', 'speed', 'progress', 'random', 'part:c2_penis', ...SF.MASK_PARTS.map((p) => `mask:${p}`)]);
  assert.equal(rows[0].checked, true);
  rows[6].run();
  assert.equal(follows(app.doc.fx[0]), 'part:c2_penis', 'a row runs timeline.fx.strength');
  const n = app.history.entries.length;
  SF.setFollow(app, 'b', 'thrust');
  assert.equal(app.history.entries.length, n + 1);
  assert.equal(follows(app.doc.fx[0]), 'thrust');
  assert.match(app.history.undoLabel, /Bumping: strength follows thrust/);
  assert.deepEqual(notes.at(-1), { k: 'timeline:fx.strength', kind: 'bumping', from: 'thrust' });
  SF.setFollow(app, 'b', null);
  assert.equal(follows(app.doc.fx[0]), undefined);
  app.undo();
  assert.equal(follows(app.doc.fx[0]), 'thrust');
});

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test('the picker previews the row under the pointer after it stays; nothing is written; a click is one step', async () => {
  const { app, notes } = mkApp([bump()]);
  const pk = SF.followPeek(app, 'b', 10), rows = MM.driveItems(app, app.doc.fx[0], 'strength').filter((x) => x.peek), n = app.history.entries.length;
  pk.onactive(rows[1]); pk.onactive(rows[6]);   // a sweep over the rows
  await tick(30);
  assert.equal(follows(app.doc.fx[0]), 'part:c2_penis', 'the row it stayed on plays');
  pk.onactive(null); await tick(30);
  assert.equal(follows(app.doc.fx[0]), undefined, 'off the rows: as it was');
  pk.onactive(rows[1]); await tick(30);
  pk.onclose();
  assert.equal(follows(app.doc.fx[0]), undefined, 'closed: as it was');
  assert.equal(app.history.entries.length, n);
  assert.equal(notes.length, 0, 'a preview is not his edit');
  pk.onactive(rows[1]); await tick(30);
  rows[1].run();
  assert.equal(follows(app.doc.fx[0]), 'thrust');
  assert.equal(app.history.entries.length, n + 1);
  app.undo();
  assert.equal(follows(app.doc.fx[0]), undefined);
});
const STRETCH = (req) => { const t = [], v = []; for (let s = req.start_ms; s <= req.end_ms; s += 33) { t.push(s); const b = Math.round((s - 500) / PER); v.push(Math.abs(s - (b * PER + 500)) < 40 && [3, 6].includes(b) ? 8 : 0.5); } return { result: { grow: { seed: 'painted', part: req.params.part, t, trace: t.map((_, i) => (i === 3 ? null : v[i])), frames: t.length, lost: 0 } } }; };

test('the mask job: only for a modifier that follows a mask; seeded with his painting; lands outside the undo steps and plays', async () => {
  const { app, asked, notes } = mkApp([bump(), { id: 'th', kind: 'throbbing', t0: 1000, t1: 5000, params: { beat: 'even' } }, bump({ strengthFrom: 'thrust' }, { id: 'b2' })], STRETCH);
  SF.syncGrows(app, 0); await tick(20);
  assert.equal(asked.length, 0, 'no modifier follows a mask: no job');
  assert.deepEqual(SF.staleGrows([bump({ strengthFrom: 'mask:penis' }, { muted: true }), bump({ strengthFrom: 'mask:penis' }, { t1: 70000 })]), [], 'muted, over 60 s: no job');
  SF.setFollow(app, 'b', 'mask:stomachbulge');
  assert.match(SF.followWhy(app, app.doc.fx[0], strokes), /plays flat until the stomach bulge zone mask is measured/);
  const steps = app.history.entries.length;
  const ans = await SF.runGrow(app, app.doc.fx[0]);
  assert.equal(asked[0].cmd, 'grow');
  assert.deepEqual([asked[0].start_ms, asked[0].end_ms, asked[0].params.part, asked[0].seed.t_ms], [1000, 9000, 'stomachbulge', 3000]);
  assert.deepEqual(app.doc.fx[0].strengthMask, ans);
  assert.equal(ans.v[3], null, 'a lost frame stays a gap');
  assert.equal(app.history.entries.length, steps, 'no undo step');
  assert.equal(notes.at(-1).k, 'timeline:fx.strength.mask');
  assert.deepEqual(SF.staleGrows(app.doc.fx), []);
  assert.equal(SF.followWhy(app, app.doc.fx[0], strokes), '');
  const out = applyFx(strokes, [app.doc.fx[0]]), sizes = [2500, 3500, 5500, 6500].map((b) => floorAt(out, b));
  console.log(`app mask: bumps at 2.5 3.5 5.5 6.5 s = ${sizes}`);
  assert.ok(sizes[1] > 2 * sizes[0] && sizes[3] > 2 * sizes[2], `${sizes}`);
  // saved and opened again (JSON): the gap is null and still a gap
  const re = JSON.parse(JSON.stringify(app.doc.fx[0]));
  assert.deepEqual(applyFx(strokes, [re]), out);
  // he moves an end: stale again, and it plays flat until the re-run
  app.transact('Move Bumping end', () => { app.doc.fx = [{ ...app.doc.fx[0], t1: 8000 }, ...app.doc.fx.slice(1)]; });
  assert.equal(SF.staleGrows(app.doc.fx).length, 1);
  assert.deepEqual(applyFx(strokes, [app.doc.fx[0]]), applyFx(strokes, [bump({}, { t1: 8000 })]));
});

test('the pointer resting on a preset does not hold the mask job back; a drag does; the answer outlives the preview', async () => {
  const { app, asked } = mkApp([bump({ strengthFrom: 'mask:stomachbulge' })], STRETCH), base = app.doc.fx;
  const g = app.begin('Spurts (preview)', { preview: true });
  app.doc.fx = base.map((e) => ({ ...e, params: { ...e.params, bounce: 30, strengthFrom: 'thrust' } }));   // what it shows meanwhile follows no mask
  SF.syncGrows(app, 0); await tick(20);
  assert.equal(asked.length, 1, 'measured while the preview is open');
  g.cancel();
  assert.equal(app.doc.fx[0].params.bounce, 10, 'the preview is gone');
  assert.equal(app.doc.fx[0].strengthMask?.part, 'stomachbulge', 'the answer is not');
  // a preview of a row that follows a mask asks for nothing
  const { app: b, asked: none } = mkApp([bump()], STRETCH), p = b.begin('Modifier (preview)', { preview: true });
  b.doc.fx = b.doc.fx.map((e) => ({ ...e, params: { ...e.params, strengthFrom: 'mask:stomachbulge' } }));
  SF.syncGrows(b, 0); await tick(20);
  assert.equal(none.length, 0);
  p.cancel();
  // a drag: after it
  const { app: c, asked: later } = mkApp([bump({ strengthFrom: 'mask:stomachbulge' })], STRETCH), d = c.begin('Move Bumping end');
  SF.syncGrows(c, 0); await tick(20);
  assert.equal(later.length, 0);
  d.cancel();
});

test('a failed mask job, an untracked part, a source that does not change: flat, and the hover says why', async () => {
  let r = mkApp([bump({ strengthFrom: 'mask:penis' })], { error: 'grow needs a CUDA GPU' });
  assert.equal(await SF.runGrow(r.app, r.app.doc.fx[0]), null);
  assert.match(r.toasts.at(-1), /the penis mask did not run \(grow needs a CUDA GPU\), so its strength is flat/);
  assert.equal(SF.followWhy(r.app, r.app.doc.fx[0], strokes), 'The penis mask did not run (grow needs a CUDA GPU), so it plays flat');
  SF.syncGrows(r.app, 0); await tick(20);
  assert.equal(r.asked.length, 1, 'no CUDA: not asked again on each change');
  r = mkApp([bump({ strengthFrom: 'part:c1_hips' })]);
  assert.equal(SF.followWhy(r.app, r.app.doc.fx[0], strokes), 'Bottom hips is not tracked under this modifier, so it plays flat');
  r = mkApp([bump({ strengthFrom: 'thrust' })]);
  assert.equal(SF.followWhy(r.app, r.app.doc.fx[0], strokes), 'Thrust does not change over this modifier, so it plays flat');
  assert.equal(SF.followWhy(r.app, bump(), strokes), '');
});

test("the parts it can follow: the modifier's own run first ('Run #3 · ...'), then the runs playing there; its own run's motion plays", () => {
  const own = { ...run('r9', [3]), mod: 'b', n: 3 };
  own.channels = { sem_c1_hips_x: own.channels.sem_c2_penis_x, sem_c1_hips_y: own.channels.sem_c2_penis_y, ...own.channels };
  const { app } = mkApp([bump({ strengthFrom: 'part:c1_hips' })], undefined, [run('r1', [2, 5, 7]), own]);
  const parts = SF.partsUnder(app, 1000, 9000, 'b');
  assert.deepEqual(parts.map((p) => [p.name, p.label]).sort(), [['c1_hips', 'Run #3 · Bottom hips'], ['c2_penis', 'Run #3 · Top penis']]);
  assert.deepEqual(SF.partsUnder(app, 1000, 9000).map((p) => p.name), ['c2_penis'], 'no modifier: the runs playing there only');
  const items = MM.driveItems(app, app.doc.fx[0], 'strength'), sec = items.findIndex((x) => x.section === 'Tracked parts');
  assert.match(items[sec + 1].label, /^Run #3 · /, 'its own run first');
  assert.ok(SF.partMotionOf(app).partMotion('c1_hips', 1000, 9000)?.t.length > 100, 'a part only its own run tracked: its motion still plays');
});

test('call 10: a new modifier takes the last pick of its kind (a SAM run as its mask, never the run id)', () => {
  const { app } = mkApp([bump()]);
  app.doc.project = { path: null, extra: {} };
  SF.setFollow(app, 'b', 'thrust');
  assert.deepEqual(app.doc.project.extra.modLast.bumping, { strengthFrom: 'thrust' }, 'kept in the project');
  CA.addModifierOver(app, 'bumping', { t0: 1000, t1: 4000 });
  assert.equal(app.doc.fx.find((e) => e.id !== 'b').params.strengthFrom, 'thrust');
  SF.setFollow(app, 'b', 'sam:run3:c2_penis');
  assert.equal(app.doc.project.extra.modLast.bumping.strengthFrom, 'mask:penis');
  SF.setFollow(app, 'b', null);
  CA.addModifierOver(app, 'bumping', { t0: 5000, t1: 8000 });
  assert.ok(!('strengthFrom' in app.doc.fx.at(-1).params), 'Flat: no key');
});

test('paw-bmlb6.1: two numbers follow two masks: a job each, both answers kept and played; a third reads a SAM run in the final', async () => {
  const part = (req) => { for (const p of SF.MASK_PARTS) if (JSON.stringify(req).includes(`"${p}"`)) return p; return null; };
  const wave = (req) => { const t = [], v = [], f = part(req) === 'knot' ? 700 : 1100; for (let x = 1000; x <= 9000; x += 40) { t.push(x); v.push(1 + Math.sin(x / f)); } return { t, trace: v, frames: 200, lost: 0 }; };
  const drive = { bounce: { src: 'mask:knot', lo: 0, hi: 2 }, short: { src: 'mask:balls', lo: 0, hi: 2 } };
  const { app, asked } = mkApp([bump({ short: 10 }, { drive })], (req) => ({ result: { grow: wave(req) } }));
  assert.equal(SF.staleGrows(app.doc.fx).length, 1);
  await SF.runGrow(app, app.doc.fx[0]);
  assert.equal(app.doc.fx[0].strengthMask.part, 'knot'); assert.equal(SF.staleGrows(app.doc.fx).length, 1);
  await SF.runGrow(app, app.doc.fx[0]);
  assert.equal(app.doc.fx[0].driveMasks.balls.part, 'balls'); assert.equal(SF.staleGrows(app.doc.fx).length, 0); assert.equal(asked.length, 2);
  for (const k of ['bounce', 'short']) assert.equal(SF.followWhy(app, app.doc.fx[0], strokes, k), '', k);
  const plays = applyFx(strokes, app.doc.fx, { maxSpeed: 5000, minGapMs: 1 }), one = applyFx(strokes, app.doc.fx.map(({ driveMasks: _, ...e }) => e), { maxSpeed: 5000, minGapMs: 1 });
  assert.notDeepEqual(plays, one);
  // Flat picked in the menu takes the drive with it
  assert.equal(SF.peekApply(app.doc.fx, 'b', { drive: { key: 'bounce', src: null } })[0].drive.bounce, undefined);
});

test('a strength that follows a SAM run plays in the final too', () => {
  const env = { partMotion: () => null, samStretch: () => ({ t: [1, 2], v: [1, 2] }), partsId: 1 };
  assert.equal(FIN.fxCtxOf(env).samStretch, env.samStretch);
});

// paw-dq7nt: a Winking modifier (a hole clenching), driven the way Throbbing is (throb-mask.test.mjs): a modifier on the Actions
// row found by "wink" / "pucker" / "clench", its job the sidecar's `wink` seeded with his painted anus or vulva, one pulse per
// clench riding on the trace, the even beat when the mask has nothing (and the toast and hover say so), his edits surviving a
// re-run and logged with the mask's proposal, a paw-export ride.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { applyFx, fxParams, throbPulses, EVENT_KINDS, PULSED, PULSE_BAND, FX_KINDS } from '../src/lib/fx.js';
import { KINDS } from '../src/lib/gen/recipes.js';
import { ARM } from '../src/features/timeline/mod-runs.js';
import { handlesOf } from '../src/lib/fx-handles.js';
import { RIDES } from '../src/lib/paw/export.js';
import { Detector } from '../src/app/fixlog.js';
import { NAMED } from '../src/features/timeline/families.js';
import { addEntries } from '../src/features/timeline/add-menu.js';
import { ownedFxFor } from '../src/features/timeline/owned-fx.js';
import { docT } from './timeline-fixtures.mjs';

const flat = [{ at: 0, pos: 100 }, { at: 30000, pos: 100 }];
const CL = [{ at: 1500, size: 9 }, { at: 2400, size: 4.5 }, { at: 3600, size: 6 }];
const wink = (o = {}) => ({ id: 'wk', kind: 'winking', t0: 1000, t1: 5000, mask: { t0: 1000, t1: 5000, twitches: CL, seed: 'painted' }, ...o, params: { beat: 'mask', ...o.params } });

test('Winking is an event modifier on the Actions row; Shift+A finds it by wink, pucker and clench; its mark owns a Winking', () => {
  assert.ok(EVENT_KINDS.includes('winking') && PULSED.has('winking') && PULSED.has('throbbing'));
  assert.equal(NAMED.winking.as, 'mod');
  const mods = addEntries().find((i) => i.label === 'Modifier').items, w = mods.find((i) => i.label === 'Winking');
  assert.deepEqual(w.pick, { type: 'mod', tag: 'winking' });
  for (const word of ['wink', 'pucker', 'clench']) assert.ok(`${w.label} ${w.keywords}`.toLowerCase().includes(word), word);
  assert.ok(!addEntries().find((i) => i.label === 'Action').items.flatMap((f) => f.items ?? []).some((i) => i.label === 'Winking'), 'no longer an action');
  const e = ownedFxFor({ id: 'm1', kind: 'mod', tag: 'winking', t0: 1000, t1: 5000 }, () => 'f1');
  assert.deepEqual([e.kind, e.on, e.t0, e.t1, e.params.beat], ['winking', 'm1', 1000, 5000, 'even'], 'a new Winking plays the even beat (its rhythms score under 0.8)');
  assert.equal(ownedFxFor({ id: 'm2', kind: 'mod', tag: 'throbbing', t0: 1000, t1: 5000 }, () => 'f2').params.beat, 'mask', 'a new Throbbing still plays the mask');
  assert.ok(RIDES.has('winking'), 'the paw export writes it as an offset');
  assert.equal(FX_KINDS.winking.color, KINDS.climax.color, 'its old tag color, no literal');
  assert.notEqual(FX_KINDS.winking.color, FX_KINDS.throbbing.color);
  assert.equal(ARM.winking, undefined, 'no paint / Track of its own: its seed is the shot\'s painted anus or slit');
});

test('one pulse per clench on its frame, riding on the trace, depth = its setting x the clench size, held to the narrow band', () => {
  const P = throbPulses(wink());
  assert.deepEqual(P.map((q) => q.at), [1500, 2400, 3600]);
  assert.deepEqual(P.map((q) => q.amp), [1, PULSE_BAND[0], PULSE_BAND[0]]);
  const ride = [{ at: 0, pos: 60 }, { at: 30000, pos: 60 }];
  const out = applyFx(ride, [wink()]);
  assert.deepEqual([1500, 2400].map((t) => 60 - out.find((a) => a.at === t).pos), [10, 7], '7.5 rounds to a whole position');
  assert.equal(out.filter((a) => a.pos !== 60).length, 3, 'nothing between the clenches');
  const H = handlesOf(wink(), fxParams(wink()), { base: flat, frameMs: 1000 / 30 }).filter((h) => h.pulse);
  assert.deepEqual(H.map((h) => [h.glyph, h.t]), CL.map((x) => ['diamond', x.at]));
  assert.equal(fxParams({ kind: 'winking' }).period, 1000);
  const even = applyFx(flat, [wink({ mask: undefined })]);
  assert.ok(even.filter((a) => a.pos < 100).length >= 3, 'no answer yet: the even beat');
});

test('fix log: his Winking pulse edit and the hole mask answer are their own facts; the step label is not a second one', () => {
  const d = new Detector();
  const [f] = d.see({ t: 1, s: 's', k: 'timeline:wink.pulse', op: 'move', from: 2400, to: 2433, mask: { at: 2400, size: 4.5 }, n: 3, t0: 1000, t1: 5000 });
  assert.deepEqual([f.kind, f.auto, f.manual], ['fix:wink.pulse', { mask: { at: 2400, size: 4.5 }, n: 3 }, { op: 'move', from: 2400, to: 2433 }]);
  assert.equal(d.see({ t: 2, s: 's', k: 'timeline:wink.mask', t0: 1000, t1: 5000, n: 3, seed: 'tagger' })[0].kind, 'auto:wink.mask');
  assert.deepEqual(d.see({ t: 3, s: 's', k: 'edit:commit', label: 'Winking: delete a pulse', paths: 'fx' }), []);
  assert.equal(d.see({ t: 4, s: 's', k: 'edit:commit', label: 'Mark Winking', paths: 'marks' })[0]?.kind, 'fix:fx.add');
});

// ---- the app: the job, the menu, undo ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, TM, CT, ST, MM;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  TM = await server.ssrLoadModule('/src/features/timeline/throb-mask.js');
  CT = await server.ssrLoadModule('/src/features/timeline/commands-throb.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  MM = await server.ssrLoadModule('/src/features/timeline/mod-menu.js');
});
after(() => server?.close());
const S = (a, b, o = {}) => ({ start_ms: a, end_ms: b, ...o });
const P3 = (y) => [[0.4, y], [0.6, y], [0.5, y + 0.1]];
function mkApp(fx, answer) {
  const groups = [{ name: 'c2_penis', who: 'c2', part: 'penis', poly: P3(0.2), t_ms: 2000 }, { name: 'c1_anus', who: 'c1', part: 'anus', poly: P3(0.6), t_ms: 3000 }];
  const app = MA.createMockApp({ doc: { axes: { stroke: flat }, ...docT([S(0, 10000, { tags: ['solo'], groups })]), fx }, commands: CT.default, keys: false });
  const toasts = [], notes = [], asked = [];
  app.toast = (m) => toasts.push(m);
  app.usage = { note: (k, o) => notes.push({ k, ...o }) };
  app.tracking = { videoPath: 'C:/v.mp4', job: async (kind, req, o) => { asked.push({ ...req, title: o?.title }); return typeof answer === 'function' ? answer(req) : answer; } };
  ST.bindApp(app);
  return { app, toasts, notes, asked };
}
const bare = () => ({ id: 'wk', kind: 'winking', t0: 1000, t1: 5000, params: { beat: 'mask' } });
// the Actions row's rows for its own effect (mod-menu.js modMenuItems, A15)
const menuOf = (app, t) => MM.modMenuItems(app, app.doc.fx[0], { t });

test('the wink job: seeded with his painted anus (not the penis), its clenches land as pulses outside the undo steps', async () => {
  const { app, asked, notes } = mkApp([bare()], { result: { wink: { clenches: CL, seed: 'painted', frames: 120, lost: 0 } } });
  assert.deepEqual(TM.staleThrobs(app.doc.fx).map((e) => e.id), ['wk']);
  const steps = app.history.entries.length;
  await TM.runThrob(app, app.doc.fx[0]);
  assert.deepEqual([asked[0].cmd, asked[0].start_ms, asked[0].end_ms, asked[0].seed.t_ms, asked[0].seed.poly, asked[0].title], ['wink', 1000, 5000, 3000, P3(0.6), 'Finding the winks']);
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 2400, 3600]);
  assert.equal(app.history.entries.length, steps, 'no undo step');
  assert.equal(TM.throbText(app, app.doc.fx[0]), '3 pulses from the hole mask');
  assert.equal(notes.at(-1).k, 'timeline:wink.mask');
  const slit = { name: 'c1_slit', who: 'c1', part: 'slit', poly: P3(0.7), t_ms: 4000 };
  assert.equal(TM.seedFor({ ...bare(), seeds: [{ t_ms: 4000, groups: [slit] }] }, app.doc.timeline).t_ms, 4000, 'his painted vulva (slit) on the modifier itself first');
});

test('no clenches: the even beat plays, and the toast, the hover and the menu header say so', async () => {
  const { app, toasts } = mkApp([bare()], { result: { wink: { clenches: [], seed: 'tagger', part: 'anus' } } });
  await TM.runThrob(app, app.doc.fx[0]);
  assert.match(toasts.at(-1), /^Winking 0:01.*the hole mask shows no clenches here, so it plays an even beat$/);
  assert.equal(TM.throbText(app, app.doc.fx[0]), 'even beat: no clenches in the mask');
  assert.ok(applyFx(flat, app.doc.fx).filter((a) => a.pos < 100).length >= 3, 'the even beat plays');
  assert.equal(menuOf(app, 2000).find((i) => i.label === 'Pulses from').tip.split('\n')[1], 'Even beat: no clenches in the mask', 'what plays now, under Pulses from (A15)');
  const r = mkApp([bare()], { error: 'wink needs a CUDA GPU (SAM on the CPU takes minutes)' });
  await TM.runThrob(r.app, r.app.doc.fx[0]);
  assert.match(r.toasts.at(-1), /^Winking .*: the hole mask did not run \(wink needs a CUDA GPU.*\), so it plays an even beat\. Pick Pulses from › The hole to try again$/);
});

test('the menu: hole mask or even beat, add a pulse here, delete the nearest; one undo step each; his edits survive a re-run', async () => {
  const { app, notes } = mkApp([bare()], (req) => ({ result: { wink: { clenches: req.end_ms > 5000 ? [...CL.map((x) => ({ ...x, at: x.at + 33 })), { at: 5600, size: 5 }] : CL, seed: 'painted' } } }));
  await TM.runThrob(app, app.doc.fx[0]);
  const items = menuOf(app, 2400);
  const L = items.filter((i) => i.label).map((i) => i.label);
  assert.ok(['Pulses from', 'Add a pulse here', 'Delete the pulse here'].every((l) => L.includes(l)), L.join(', '));
  assert.deepEqual(MM.driveItems(app, app.doc.fx[0], 'pulses').filter((i) => i.type === 'radio').map((i) => i.label).slice(0, 1), ['Even beat · 60 bpm']);
  assert.ok(items.filter((i) => i.tip).every((i) => i.tip.split('\n').every((l) => l.length <= 60)));
  app.commands.run('timeline.throb.pulse', { id: 'wk', op: 'delete', t: 2450 });
  app.commands.run('timeline.throb.pulse', { id: 'wk', op: 'add', t: 4200 });
  assert.equal(app.history.undoLabel, 'Winking: add a pulse');
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1500, 3600, 4200]);
  assert.deepEqual(notes.filter((n) => n.k === 'timeline:wink.pulse').map((n) => [n.op, n.from, n.to, n.mask?.at ?? null]), [['delete', 2400, null, 2400], ['add', null, 4200, null]]);
  app.transact('Move Winking end', () => { app.doc.fx = [{ ...app.doc.fx[0], t1: 6000 }]; });
  await TM.runThrob(app, app.doc.fx[0]);
  assert.deepEqual(throbPulses(app.doc.fx[0]).map((q) => q.at), [1533, 3633, 4200, 5600], 'his delete held on the shifted clench, his add kept');
  app.commands.run('timeline.throb.beat', { id: 'wk', beat: 'even' });
  assert.equal(app.history.undoLabel, 'Winking: even beat');
  assert.equal(throbPulses(app.doc.fx[0]), null);
});

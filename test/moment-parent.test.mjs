// Moments parented to the modifier that covers them (owner, Dec 18): one table (lib/fx MOMENT_PARENTS) for spurt -> Orgasm,
// throb -> Throbbing, wink -> Winking. A Throbbing / Winking with moments plays those pulses only; a lone one plays one pulse.
// Ctrl+C / Ctrl+V / Shift+D on the Actions row copy, paste and duplicate moments (parenting by coverage where they land).
import { test, before, after } from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { posAt } from '../src/lib/core/script.js';
import { applyFx, orgasmOf, fxParams, MOMENT_PARENTS } from '../src/lib/fx.js';
import { normMarks, addMoment } from '../src/features/timeline/marks.js';
import { ownedFxFor, pasteMarks } from '../src/features/timeline/owned-fx.js';
import { docT } from './timeline-fixtures.mjs';

const free = { maxSpeed: 0, minGapMs: 1 };
const flat = () => { const s = []; for (let t = 0; t <= 20000; t += 100) s.push({ at: t, pos: 50 }); return s; };
const thr = (o = {}, kind = 'throbbing') => ({ id: 'T', kind, t0: 2000, t1: 18000, ...o, params: { amount: 10, beat: 'even', ...o.params } });
const pt = (t, kind = 'throb', params = {}) => ({ id: `${kind}${t}`, kind, t0: t, t1: t, params });

test('the table: each moment kind finds only its own parent', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(MOMENT_PARENTS).map(([k, v]) => [k, v.parent])), { spurt: 'orgasm', throb: 'throbbing', wink: 'winking' });
  const o = { id: 'o', kind: 'orgasm', t0: 0, t1: 9000, params: {} }, T = thr(), W = thr({ id: 'W' }, 'winking');
  assert.equal(orgasmOf([o, T, W], pt(5000)).id, 'T');
  assert.equal(orgasmOf([o, T, W], pt(5000, 'wink')).id, 'W');
  assert.equal(orgasmOf([o, T, W], pt(5000, 'spurt')).id, 'o');
  assert.equal(orgasmOf([o], pt(5000)), null, 'a throb under an Orgasm only is loose');
});

test('a Throbbing with throb moments plays those pulses only, in its shape; without them its beat', () => {
  const S = flat(), T = thr({ params: { amount: 12 } });
  const beat = applyFx(S, [T], free);
  assert.equal(posAt(beat, 2040), 38, 'its even beat dips at t0 + attack');
  const out = applyFx(S, [T, pt(5000, 'throb', { amount: 30 }), pt(9000)], free);
  assert.equal(posAt(out, 2040), 50, 'no beat once he marked throbs');
  assert.equal(posAt(out, 5000), 38, 'its pulse on the moment, the Throbbing\'s depth (not the moment\'s own 30)');
  assert.equal(posAt(out, 9000), 38);
  assert.equal(posAt(out, 7000), 50);
  // the memo: a moved moment plays at once
  const moved = applyFx(S, [T, pt(5000, 'throb', { amount: 30 }), pt(11000)], free);
  assert.equal(posAt(moved, 9000), 50); assert.equal(posAt(moved, 11000), 38);
});

test('a muted Throbbing mutes its throbs; a lone throb plays one pulse of its own shape', () => {
  const S = flat();
  assert.equal(posAt(applyFx(S, [thr({ muted: true }), pt(5000)], free), 5000), 50, 'muted: silent');
  const lone = applyFx(S, [pt(5000)], free), d = fxParams(pt(5000)).amount;
  assert.equal(posAt(lone, 5000), 50 - d, 'one dip of the default depth on its frame');
  assert.equal(posAt(lone, 5000 - 200), 50); assert.equal(posAt(lone, 5000 + 1000), 50);
  assert.equal(posAt(applyFx(S, [pt(5000, 'throb', { amount: 25 })], free), 5000), 25, 'its own shape');
});

test('wink moments under a Winking: the same mechanism', () => {
  const S = flat(), W = thr({ id: 'W', params: { amount: 8 } }, 'winking');
  const out = applyFx(S, [W, pt(6000, 'wink')], free);
  assert.equal(posAt(out, 6000), 42);
  assert.equal(posAt(out, 2080), 50, 'no beat');
});

test('marks: throb and wink are moments (one per frame); an old project\'s marks open as they were', () => {
  let m = addMoment([], { tag: 'throb', t0: 1000 });
  m = addMoment(m, { tag: 'wink', t0: 1000 });
  assert.equal(m.length, 2);
  assert.equal(addMoment(m, { tag: 'throb', t0: 1000 }), null, 'one throb per frame');
  const old = [{ id: 'b', kind: 'mod', tag: 'throbbing', t0: 0, t1: 10, mode: 'blend' }, { id: 'a', kind: 'moment', tag: 'spurt', t0: 5 }];
  assert.equal(normMarks(old), old);
  const e = ownedFxFor(m[0], () => 'f');
  assert.deepEqual([e.kind, e.t0, e.t1, e.on], [m[0].tag, 1000, 1000, m[0].id]);
});

test('pasteMarks: a copy of a Tie that holds nothing (an old project\'s one knot) holds nothing either', () => {
  let n = 0;
  const r = pasteMarks([], [], [{ kind: 'moment', tag: 'tie', dt: 0, free: true }, { kind: 'moment', tag: 'tie', dt: 5000 }], 3000, { fx: () => `f${++n}` });
  assert.deepEqual(r.marks.map((m) => m.free), [true, undefined]);
  assert.equal(r.fx[0].on, r.marks[0].id);
});

test('pasteMarks: relative timing, each its copied params, one on a taken frame skipped', () => {
  const clip = [['spurt', 0, { count: 2 }], ['spurt', 700, { count: 5 }], ['throb', 1500, { amount: 20 }]].map(([tag, dt, params]) => ({ kind: 'moment', tag, dt, fx: { params } }));
  let n = 0;
  const r = pasteMarks([{ id: 'x', kind: 'moment', tag: 'spurt', t0: 3700 }], [], clip, 3000, { fx: () => `f${++n}` });
  assert.deepEqual(r.marks.filter((m) => m.id !== 'x').map((m) => [m.tag, m.t0]), [['spurt', 3000], ['throb', 4500]]);
  assert.deepEqual(r.fx.map((e) => [e.kind, e.t0, e.params]), [['spurt', 3000, { count: 2 }], ['throb', 4500, { amount: 20 }]]);
  assert.equal(r.ids.length, 2);
  assert.equal(pasteMarks([], [], clip, 99000, { fx: () => 'f', dur: 10000 }), null, 'past the end: nothing');
});

// ---- the commands, on the mock app ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, CA, CMK, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  CA = await server.ssrLoadModule('/src/features/timeline/commands-add.js');
  CMK = await server.ssrLoadModule('/src/features/timeline/commands-marks.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
});
after(() => server?.close());
const S = (a, b) => ({ start_ms: a, end_ms: b, tags: ['anal', 'penetration'] });
function mk() {
  const app = MA.createMockApp({ doc: { axes: { stroke: [] }, ...docT([S(0, 10000), S(10000, 30000)]), fx: [] }, commands: [...CA.default, ...CMK.default], keys: false });
  app.toast = () => {}; ST.bindApp(app);
  const spurtAt = (t) => { app.player.seek(t); app.commands.run('timeline.add.spurt'); return app.doc.fx.find((e) => e.kind === 'spurt' && e.t0 === t); };
  const shape = (e, p) => app.transact('shape', () => { app.doc.fx = app.doc.fx.map((x) => (x.id === e.id ? { ...x, params: { ...x.params, ...p } } : x)); });
  return { app, spurtAt, shape };
}
const moments = (app) => app.doc.marks.filter((m) => m.kind === 'moment').map((m) => [m.tag, m.t0]);

test('Ctrl+C / Ctrl+V: a selected moment pastes on the playhead, one undo step, selected; under an Orgasm it takes its shape', () => {
  const { app, spurtAt, shape } = mk();
  const s = spurtAt(2000); shape(s, { count: 7 });
  Object.assign(ST.tl, { focus: 'actions', mark: s.on });
  assert.equal(app.commands.run('timeline.marks.copy'), true);
  app.player.seek(5000);
  assert.equal(app.commands.run('timeline.marks.paste'), true);
  assert.deepEqual(moments(app), [['spurt', 2000], ['spurt', 5000]]);
  const p = app.doc.fx.find((e) => e.kind === 'spurt' && e.t0 === 5000);
  assert.equal(fxParams(p).count, 7, 'outside an Orgasm: its own copied shape');
  assert.equal(ST.tl.mark, p.on, 'the pasted one selected');
  app.undo();
  assert.deepEqual(moments(app), [['spurt', 2000]], 'one undo step');
  // under an Orgasm: its parent's shape plays
  app.player.seek(10000); app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag: 'orgasm', t1: 20000 }, t: 10000 });
  const o = app.doc.fx.find((e) => e.kind === 'orgasm');
  app.player.seek(15000); ST.tl.focus = 'actions'; app.commands.run('timeline.marks.paste');
  const q = app.doc.fx.find((e) => e.kind === 'spurt' && e.t0 === 15000);
  assert.equal(orgasmOf(app.doc.fx, q).id, o.id, 'parented by coverage');
});

// Dec 23: the Orgasm itself is copied too (every modifier can be), so its spurts keep their offsets from its start
test('Ctrl+C on an Orgasm copies it and its spurts with their timing; Ctrl+V lays them at the playhead', () => {
  const { app, spurtAt } = mk();
  app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag: 'orgasm', t1: 8000 }, t: 1000 });
  const om = app.doc.marks.find((m) => m.tag === 'orgasm');
  spurtAt(2000); spurtAt(2600); spurtAt(3500);
  Object.assign(ST.tl, { focus: 'actions', mark: om.id });
  app.commands.run('timeline.marks.copy');
  app.player.seek(12000); app.commands.run('timeline.marks.paste');
  assert.deepEqual(moments(app).filter(([, t]) => t >= 12000), [['spurt', 13000], ['spurt', 13600], ['spurt', 14500]]);
  assert.deepEqual(app.doc.marks.filter((m) => m.tag === 'orgasm').map((m) => [m.t0, m.t1]), [[1000, 8000], [12000, 19000]]);
});

test('the keys: Ctrl+C / Ctrl+V / Shift+D reach the moment commands only while the Actions row has the keyboard', () => {
  const { app, spurtAt } = mk();
  const s = spurtAt(2000);
  const c = (id) => CMK.default.find((x) => x.id === id);
  assert.deepEqual(c('timeline.marks.copy').keys, ['Ctrl+C']);
  assert.deepEqual(c('timeline.marks.paste').keys, ['Ctrl+V']);
  assert.deepEqual(c('timeline.marks.duplicateGrab').keys, ['Shift+D']);
  Object.assign(ST.tl, { focus: 'fx', mark: null });
  assert.equal(!!c('timeline.marks.copy').when(app), false, 'elsewhere: the points\' Ctrl+C');
  ST.tl.mark = s.on; ST.tl.focus = 'lanes';
  assert.equal(!!c('timeline.marks.copy').when(app), false);
  ST.tl.focus = 'actions';
  assert.equal(!!c('timeline.marks.copy').when(app), true);
  assert.equal(app.commands.run('timeline.marks.copy'), true);
  assert.equal(!!c('timeline.marks.paste').when(app), true, 'with moments copied');
  ST.tl.focus = 'fx';
  assert.equal(!!c('timeline.marks.paste').when(app), false, 'elsewhere: the points\' Ctrl+V');
});

/** A window for xform's pointer events (test/drag-live-doc.test.mjs xformWindow). */
function xformWindow(t) {
  const had = { window: globalThis.window, document: globalThis.document }, win = new EventTarget();
  Object.assign(globalThis, { window: win, document: { querySelector: () => null } });
  t.after(() => Object.assign(globalThis, had));
  const fire = (type, o) => win.dispatchEvent(Object.assign(new Event(type), o));
  return { at: (x) => fire('pointermove', { clientX: x, clientY: 0 }), confirm: () => fire('pointerdown', { button: 0 }), esc: () => fire('keydown', { key: 'Escape', code: 'Escape' }) };
}

test('Shift+D: the selected moment duplicated and grabbed, one undo step; Esc leaves nothing', (t) => {
  const { app, spurtAt, shape } = mk();
  app.setView({ start: 0, span: 20000 });
  const s = spurtAt(2000); shape(s, { count: 3 });
  Object.assign(ST.tl, { focus: 'actions', mark: s.on });
  const w = xformWindow(t);
  app.commands.run('timeline.marks.duplicateGrab');
  w.at(100); w.at(150);   // +50 px of 1000 = +1 s
  w.confirm();
  assert.deepEqual(moments(app), [['spurt', 2000], ['spurt', 3000]]);
  assert.equal(fxParams(app.doc.fx.find((e) => e.t0 === 3000)).count, 3, 'its copied shape');
  app.undo();
  assert.deepEqual(moments(app), [['spurt', 2000]], 'one undo step');
  ST.tl.mark = s.on;
  app.commands.run('timeline.marks.duplicateGrab');
  w.at(100); w.at(170); w.esc();
  assert.deepEqual(moments(app), [['spurt', 2000]]);
});

test('a lone throb: Make a Throbbing around it, over its shot with its pulse shape, one undo step; it then parents', () => {
  const { app } = mk();
  app.commands.run('timeline.add.pick', { pick: { type: 'moment', tag: 'throb' }, t: 12000 });
  const s = app.doc.fx.find((e) => e.kind === 'throb');
  app.transact('shape', () => { app.doc.fx = app.doc.fx.map((x) => (x === s ? { ...x, params: { amount: 22, release: 400 } } : x)); });
  assert.equal(app.commands.run('timeline.marks.orgasmAround', { id: s.id }), true);
  const T = app.doc.fx.find((e) => e.kind === 'throbbing');
  assert.deepEqual([T.t0, T.t1, fxParams(T).amount, fxParams(T).release], [10000, 30000, 22, 400]);
  assert.equal(orgasmOf(app.doc.fx, app.doc.fx.find((e) => e.kind === 'throb')).id, T.id);
  app.undo();
  assert.equal(app.doc.fx.filter((e) => e.kind === 'throbbing').length, 0);
});

test('a Throbbing with throb moments asks no mask job: it plays only the moments', async () => {
  const { staleThrobs } = await server.ssrLoadModule('/src/features/timeline/throb-mask.js');
  const T = { id: 'T', kind: 'throbbing', t0: 0, t1: 10000, params: { beat: 'mask', period: 500 } };
  assert.equal(staleThrobs([T]).length, 1, 'no moments: its mask is wanted');
  assert.equal(staleThrobs([T, { id: 'm', kind: 'throb', t0: 4000, t1: 4000 }]).length, 0, 'a throb under it: no job');
  assert.equal(staleThrobs([T, { id: 'm', kind: 'throb', t0: 12000, t1: 12000 }]).length, 1, 'a throb outside it: its mask still wanted');
});

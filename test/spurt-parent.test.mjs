// Spurts parented to the Orgasm that covers their frame (owner, Dec 18): the Orgasm's spurt shape is the "all" control, a spurt
// keeps only its frame and velocity; a spurt under no Orgasm is individual (its own shape). Parenting is by coverage only.
import { test, before, after } from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { posAt } from '../src/lib/core/script.js';
import { applyFx, orgasmOf, fxParams, SPURT_PRESETS, MARKER_KEYS } from '../src/lib/fx.js';
import { handlesOf } from '../src/lib/fx-handles.js';
import { splitMod } from '../src/features/timeline/owned-fx.js';
import { docT } from './timeline-fixtures.mjs';

const free = { maxSpeed: 0, minGapMs: 1 };
const strokes = () => { const s = []; for (let t = 0; t <= 20000; t += 400) s.push({ at: t, pos: (t / 400) % 2 ? 90 : 20 }); return s; };
const org = (params = {}, o = {}) => ({ id: 'o', kind: 'orgasm', t0: 2000, t1: 18000, params: { lo: 10, hi: 40, ...params }, ...o });
const sp = (t, params = {}) => ({ id: `s${t}`, kind: 'spurt', t0: t, t1: t, params });

test('a muted Orgasm still parents its spurts (its band is off, its spurt shape plays on the trace); a baked one does not', () => {
  const S = strokes(), m = 9200, shape = { count: 2, decay: 0.5, swing: 100, amount: 30 };
  assert.equal(orgasmOf([org({}, { muted: true }), sp(m)], sp(m))?.id, 'o');
  assert.equal(orgasmOf([org({}, { baked: true }), sp(m)], sp(m)), null);
  assert.equal(orgasmOf([org(), sp(1000)], sp(1000)), null, 'outside the span: no parent');
  const out = applyFx(S, [org(shape, { muted: true }), sp(m, { count: 9, amount: 80 })], free);
  // paw-mxn5j: on the trace at 90 on the frame, so the kicks go down from it
  const on = (o, d) => Math.round(posAt(S, m + d) + o);
  assert.deepEqual([0, 100, 200, 300, 400].map((d) => posAt(out, m + d)), [0, -30, 0, -15, 0].map((o, k) => on(o, 100 * k)), 'the parent\'s two kicks on the trace, not its own nine');
  assert.equal(posAt(out, m + 600), posAt(S, m + 600), 'the trace after them');
  assert.equal(posAt(out, 5000), posAt(S, 5000), 'the muted band does not squeeze the strokes');
  // the memo: a new shape on the muted parent plays at once (the spurt object is the same)
  const s = sp(m), a = applyFx(S, [org(shape, { muted: true }), s], free), b = applyFx(S, [org({ ...shape, count: 1 }, { muted: true }), s], free);
  assert.equal(posAt(a, m + 300), on(-15, 300));
  assert.equal(posAt(b, m + 300), posAt(S, m + 300), 'one kick now: the trace there');
});

test('item 4: with a tracked run under a live Orgasm (deep end 0), every spurt\'s kicks play on its band, under the device limits', () => {
  const S = []; for (let t = 0; t <= 10000; t += 33) S.push({ at: t, pos: Math.round(50 + 40 * Math.sin((t / 1000) * 2 * Math.PI * 1.5)) });
  const marks = [2000, 2700, 3400, 4100];
  for (const hi of [0, 40]) {
    const o = { id: 'o', kind: 'orgasm', t0: 1000, t1: 6000, params: { lo: 0, hi } }, ctx = { maxSpeed: 400, minGapMs: 50 };
    const out = applyFx(S, [o, ...marks.map((t) => sp(t))], ctx), bed = applyFx(S, [o], ctx);
    for (const t of marks) assert.ok(Math.abs(posAt(out, t + 60) - posAt(bed, t + 60)) >= 15, `its first kick at ${t} (hi ${hi})`);
    for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i].pos - out[i - 1].pos) * 1000 / (out[i].at - out[i - 1].at) <= 400 + 1e-9, `under the cap at ${out[i].at}`);
  }
});

test('presets: named spurt shapes, MARKER_KEYS only', () => {
  assert.ok(SPURT_PRESETS.length >= 3 && SPURT_PRESETS.length <= 5);
  for (const p of SPURT_PRESETS) {
    assert.ok(p.label && p.tip, p.id);
    assert.deepEqual(Object.keys(p.params).sort(), [...MARKER_KEYS].sort(), p.id);
    const q = fxParams({ kind: 'orgasm', params: p.params });
    for (const k of MARKER_KEYS) assert.equal(q[k], p.params[k], `${p.id} ${k} inside the schema`);
  }
});

test('the length pill: at the end of the last kick, left / right sets the kicks (the half-swing kept)', () => {
  const s = sp(9000), p = { ...fxParams(s), swing: 50, count: 4 }, len = handlesOf(s, p, { base: strokes() }).find((h) => h.id === 'len');
  assert.equal(len.glyph, 'vpill');
  assert.equal(len.t, 9000 + 8 * 50, 'the deep end after the last kick');
  const g = { t: len.t, pos: len.pos, p };
  assert.deepEqual(len.set({ t: 9000 + 12 * 50, pos: 0 }, g), { count: 6 });
  assert.deepEqual(len.set({ t: 8000, pos: 0 }, g), { count: 1 }, 'never under one kick');
  assert.deepEqual(len.set({ t: 99000, pos: 0 }, g), { count: 12 }, 'never over twelve');
});

test('splitMod: two halves at t, each with the shape, the right one on a new mark; the spurts go by coverage', () => {
  const marks = [{ id: 'm', kind: 'mod', tag: 'orgasm', t0: 1000, t1: 9000, mode: 'blend' }];
  const o = { id: 'o', kind: 'orgasm', t0: 1000, t1: 9000, on: 'm', muted: true, params: { count: 2, swing: 90 } }, s1 = sp(3000), s2 = sp(7000);
  let n = 0;
  const r = splitMod(marks, [o, s1, s2], 'm', 5000, { mark: () => 'm2', fx: () => `f${++n}` });
  assert.deepEqual(r.marks.map((m) => [m.id, m.t0, m.t1]), [['m', 1000, 5000], ['m2', 5000, 9000]]);
  const L = r.fx, right = L.find((e) => e.id === r.id);
  assert.deepEqual([right.on, right.t0, right.t1, right.muted, right.params], ['m2', 5000, 9000, true, { count: 2, swing: 90 }]);
  assert.deepEqual([orgasmOf(L, s1).id, orgasmOf(L, s2).id], ['o', r.id]);
  assert.equal(splitMod(marks, [o], 'o', 9000, { mark: () => 'x', fx: () => 'y' }), null, 'not at its edge');
});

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

test('Make an Orgasm around a loose spurt: over its shot, its shape, one undo step; Split at the playhead: one undo step', () => {
  const app = MA.createMockApp({ doc: { axes: { stroke: [] }, ...docT([S(0, 10000), S(10000, 20000)]), fx: [] }, commands: [...CA.default, ...CMK.default], keys: false });
  app.toast = () => {}; ST.bindApp(app);
  app.player.seek(12000); app.commands.run('timeline.add.spurt');
  const s = app.doc.fx.find((e) => e.kind === 'spurt');
  app.transact('shape', () => { app.doc.fx = app.doc.fx.map((e) => (e === s ? { ...e, params: { ...e.params, count: 2, swing: 90 } } : e)); });
  assert.equal(app.commands.run('timeline.marks.orgasmAround', { id: s.id }), true);
  const o = app.doc.fx.find((e) => e.kind === 'orgasm');
  assert.deepEqual([o.t0, o.t1, o.params.count, o.params.swing], [10000, 20000, 2, 90], 'over the shot, the spurt\'s shape');
  assert.equal(orgasmOf(app.doc.fx, app.doc.fx.find((e) => e.kind === 'spurt')).id, o.id);
  app.undo();
  assert.equal(app.doc.fx.filter((e) => e.kind === 'orgasm').length, 0, 'one undo step');
  app.redo();
  app.player.seek(15000);
  assert.equal(app.commands.run('timeline.marks.splitOrgasm', { id: o.on }), true);
  assert.deepEqual(app.doc.fx.filter((e) => e.kind === 'orgasm').map((e) => [e.t0, e.t1, e.params.count]), [[10000, 15000, 2], [15000, 20000, 2]]);
  assert.equal(app.doc.marks.filter((m) => m.tag === 'orgasm').length, 2);
  app.undo();
  assert.equal(app.doc.fx.filter((e) => e.kind === 'orgasm').length, 1, 'the split is one undo step');
});

test('paw-dn1ap: a spurt beside an Orgasm: that one is made longer to cover it; one further off: a new one over the free stretch, never over the other', async () => {
  const { railMenu } = await server.ssrLoadModule('/src/features/timeline/marks-menu.js');
  const at = (t) => {   // one shot of 60 s, an Orgasm over 30-34 s, a spurt at t
    const app = MA.createMockApp({ doc: { axes: { stroke: [] }, ...docT([S(0, 60000)]), fx: [] }, commands: [...CA.default, ...CMK.default], keys: false });
    app.toast = () => {}; ST.bindApp(app);
    CA.applyPick(app, { type: 'mod', tag: 'orgasm', t1: 34000 }, 30000); CA.applyPick(app, { type: 'moment', tag: 'spurt' }, t);
    return { app, s: app.doc.fx.find((e) => e.kind === 'spurt'), row: () => railMenu(ST.timelineOf(app), { id: app.doc.fx.find((e) => e.kind === 'spurt').on, part: 'body' }, t, CA.addCtx(app, t)).find((x) => x.cmd === 'timeline.marks.orgasmAround') };
  };
  const spans = (app) => app.doc.fx.filter((e) => e.kind === 'orgasm').map((e) => [e.t0, e.t1]).sort((a, b) => a[0] - b[0]);
  for (const [t, want] of [[28900, [27900, 34000]], [35000, [30000, 36000]]]) {
    const { app, s, row } = at(t);
    assert.equal(row().label, 'Extend the Orgasm to it');
    assert.equal(app.commands.run('timeline.marks.orgasmAround', { id: s.id }), true);
    assert.deepEqual(spans(app), [want], 'the one Orgasm, a second past the spurt');
    assert.equal(orgasmOf(app.doc.fx, app.doc.fx.find((e) => e.kind === 'spurt')).kind, 'orgasm', 'and it is its parent');
    assert.equal(row(), undefined, 'the menu then selects its Orgasm');
    app.undo();
    assert.deepEqual(spans(app), [[30000, 34000]], 'one undo step');
  }
  const { app, s, row } = at(10000);
  assert.equal(row().label, 'Make an Orgasm around it');
  app.commands.run('timeline.marks.orgasmAround', { id: s.id });
  assert.deepEqual(spans(app), [[0, 30000], [30000, 34000]]);
  const far = at(33000 + 4000 + 1100);   // 4.1 s past its end, one over the length of a new range
  far.app.commands.run('timeline.marks.orgasmAround', { id: far.s.id });
  assert.deepEqual(spans(far.app), [[30000, 34000], [34000, 60000]]);
});

test('lane handles with a spurt or its Orgasm selected: every spurt in play, a diamond writes that spurt, a child\'s length its Orgasm', async () => {
  const { spurtsInPlay, spurtHandlesOf, handlePatch } = await import('../src/features/timeline/fx-edit.js');
  const o = org({ count: 2, swing: 100 }), a = sp(5000), b = sp(9000, { vel: 0.5 }), loose = sp(19000), far = sp(25000);
  const L = [o, a, b, loose, far], shots = [{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 30000 }];
  assert.deepEqual(spurtsInPlay(L, shots, o).map((s) => s.id), ['s5000', 's9000'], 'the Orgasm: its children');
  assert.deepEqual(spurtsInPlay(L, shots, a).map((s) => s.id), ['s5000', 's9000', 's19000'], 'a spurt: its shot\'s spurts');
  assert.deepEqual(spurtsInPlay(L, [], a).map((s) => s.id), ['s5000', 's9000'], 'no shots: its Orgasm\'s');
  const H = spurtHandlesOf(L, spurtsInPlay(L, shots, a), { base: strokes() });
  assert.equal(new Set(H.map((h) => h.id)).size, H.length, 'unique ids');
  const at = H.find((h) => h.id === 's9000:at'), len = H.find((h) => h.id === 's9000:len'), own = H.find((h) => h.id === 's19000:len');
  assert.deepEqual([at.fx.id, len.fx.id, own.fx.id], ['s9000', 'o', 's19000']);
  assert.equal(len.t, 9000 + 4 * 100, 'drawn where the parent\'s shape ends');
  const up = at.set({ t: at.t, pos: at.pos + 20 }, { t: at.t, pos: at.pos, p: at.gp });
  assert.equal(handlePatch(L, at.fx.id, up).find((e) => e.id === 's9000').params.vel, 1, 'its own velocity');
  const longer = len.set({ t: 9000 + 6 * 100, pos: 0 }, { t: len.t, pos: len.pos, p: len.gp });
  assert.equal(handlePatch(L, len.fx.id, longer).find((e) => e.id === 'o').params.count, 3, 'the Orgasm\'s kicks: all its spurts');
});

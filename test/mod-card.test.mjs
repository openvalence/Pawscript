// The modifier card's pure half (paw-bmlb6.5; features/timeline/card.js, commands-card.js, lib/fx-handles.js patchFx / smoothPath) and the card itself
// rendered for every kind: one amount each, starting shapes read back, its rows in words, several edited at once, copy / paste / reset.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { FX_KIND_IDS, FX_KINDS, amountOf, withAmount, applyFx, withOnly, withDrive, fxParams, envOf, drawEnv } from '../src/lib/fx.js';
import { handlesOf, smoothPath, pushDots, moveEnvDot, addEnvDot } from '../src/lib/fx-handles.js';
import { spread, labelSpot } from '../src/features/timeline/lane-stack.js';
import { posAt } from '../src/lib/core/script.js';
import { docT } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const strokes = Array.from({ length: 80 }, (_, k) => ({ at: k * 400, pos: k % 2 ? 85 - (k % 7) * 4 : 12 + (k % 5) * 3 }));
let server, MA, C, CC, ST, ED, render;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  C = await server.ssrLoadModule('/src/features/timeline/card.js');
  CC = await server.ssrLoadModule('/src/features/timeline/commands-card.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  ED = (await server.ssrLoadModule('/src/features/timeline/FxEditor.svelte')).default;
  ({ render } = await server.ssrLoadModule('svelte/server'));
});
after(() => server?.close());
const M = (id, kind, t0 = 4000, t1 = 12000, params = {}, o = {}) => ({ id, kind, t0, t1: FX_KINDS[kind].point ? t0 : t1, params, ...o });
function mkApp(fx, commands = [CC.default]) {
  const app = MA.createMockApp({ doc: { axes: { stroke: strokes }, ...docT([{ start_ms: 0, end_ms: 32000, tags: [] }]), fx }, commands, keys: false });
  app.toast = () => {}; ST.bindApp?.(app);
  Object.assign(ST.tl, { fx: fx[0]?.id ?? null, fxSel: [], mark: null, markSel: [] });
  return app;
}

test('every kind but Nudge, a hand edit and a Join has one amount: 0 plays the strokes as they are, its default is full', () => {
  for (const kind of FX_KIND_IDS) {
    const e = M('a', kind), a = C.amountSpec(e);
    if (['nudge', 'patch', 'join'].includes(kind)) { assert.equal(a, null, kind); continue; }
    assert.ok(a && a.tip && a.value === a.dflt, `${kind}: ${JSON.stringify(a)}`);
    assert.equal(C.amountSpec(a.set(e, a.min)).value, a.min, kind);
    if (FX_KINDS[kind].point) continue;   // a moment's amount is its own size, not a share of it
    const z = applyFx(strokes, [a.set(e, 0)]), off = Math.max(...Array.from({ length: 1500 }, (_, k) => Math.abs(posAt(z, k * 20) - posAt(strokes, k * 20))));
    assert.ok(off < (kind === 'timeShift' ? 8 : 3), `${kind} at 0: ${off} off the strokes`);   // (timeShift: its samples, a frame apart)
  }
});

test('Over the span: a starting shape keeps the amount and reads back as itself, an older envelope too; his own dots are no shape', () => {
  for (const kind of ['bumping', 'wriggle', 'shape']) for (const name of Object.keys(C.SHAPES)) {
    const e = C.withShape(withAmount(M('a', kind), 0.6), name);
    assert.equal(C.shapeOf(e), name, `${kind} ${name}`); assert.ok(Math.abs(amountOf(e) - 0.6) < 0.01, `${kind} ${name}: ${amountOf(e)}`);
  }
  assert.equal(C.shapeOf(M('a', 'bumping', 0, 9000, { envIn: 0.8 })), 'build', 'an old build');
  const own = drawEnv(M('a', 'bumping'), [[0, 0.2], [0.3, 1], [0.5, 0.1], [1, 0.9]]);
  assert.equal(C.shapeOf(own), null); assert.deepEqual(C.dotsOver(own), own.env);
  const D = addEnvDot(own.env, 0.8, 0.4);
  assert.equal(D.length, 5); assert.ok(Math.abs(envOf(drawEnv(own, D))(0.8) - 0.4) < 1e-6);
  // the card and the handles on the stroke drag on the dot that is not one of the old ones
  assert.deepEqual(D.filter((d) => !own.env.includes(d)), [[0.8, 0.4]], 'the one new dot; the others are the dots he had');
  assert.equal(addEnvDot(own.env, 0.3, 0.5), own.env, 'a dot is there already: nothing added');
  assert.ok(moveEnvDot(D, 2, 5, 2).every(([u, v]) => u >= 0 && u <= 1 && v >= 0 && v <= 1), 'held inside');
});

test('the rows say their setting in words', () => {
  const e = M('a', 'wriggle');
  assert.equal(C.onlyWords(e), 'all');
  assert.equal(C.onlyWords(withOnly(M('b', 'bumping'), { every: 2, first: 0, size: 'big' })), 'every 2nd, big ones');
  assert.equal(C.onlyWords(withOnly(e, { chance: 0.3, seed: 1 })), '30 % at random');
  assert.equal([1, 2, 3, 4, 11, 12, 21, 22].map(C.ordinal).join(' '), '1st 2nd 3rd 4th 11th 12th 21st 22nd');
  assert.equal(C.stackWords([M('a', 'amplitude'), M('b', 'wriggle')]), '1 Amplitude  2 Wriggle');
  assert.match(C.driveWords(withDrive(e, 'rate', { src: 'speed' }), () => 'Stroke speed'), /: stroke speed$/);
});

test('Smooth takes one dot of a path and keeps the move; two are the least', () => {
  let D = [[0, null], [0.2, 30], [0.3, 32], [0.6, 80], [1, 95]];
  const at = () => 20, f = (P) => (u) => { const i = Math.max(1, P.findIndex((d) => d[0] >= u)), [a, b] = [P[i - 1], P[i]]; return (a[1] ?? 20) + (((b[1] ?? 20) - (a[1] ?? 20)) * (u - a[0])) / (b[0] - a[0]); };
  const was = D;
  for (let n = 4; n >= 2; n--) { D = smoothPath(D, at); assert.equal(D.length, n); assert.equal(D[0][1], null, 'as tracked stays'); if (n === 4) for (const u of [0.1, 0.5, 0.9]) assert.ok(Math.abs(f(D)(u) - f(was)(u)) < 12, `at ${u}`); }
  assert.equal(smoothPath(D, at), D);
  assert.ok(pushDots(M('p', 'pullout'), fxParams(M('p', 'pullout')), strokes).length >= 2);
});

test('several selected: the card names them, the commands edit all of them in one step; a paste keeps the place, a reset the kind', () => {
  const app = mkApp([M('a', 'bumping', 1000, 5000, { bounce: 30 }), M('b', 'bumping', 6000, 9000), M('c', 'smooth', 10000, 12000)]);
  ST.tl.fxSel = ['a', 'b', 'c'];
  assert.deepEqual(C.cardTargets(app, 'a').map((e) => e.id), ['a', 'b', 'c']); assert.equal(C.targetsText(C.cardTargets(app, 'a')), '3 modifiers');
  assert.deepEqual(C.cardTargets(app, 'zz'), []);
  ST.tl.fxSel = ['b', 'c'];
  assert.deepEqual(C.cardTargets(app, 'a').map((e) => e.id), ['a'], 'one that is not selected is its own');
  ST.tl.fxSel = [];
  app.doc.fx = app.doc.fx.map((e) => (e.id === 'a' ? withOnly(withDrive(drawEnv(e, [[0, 0], [1, 0.8]]), 'bounce', { src: 'thrust' }), { every: 2, first: 1 }) : e));
  app.commands.run('timeline.fx.copySettings', { id: 'a' });
  ST.tl.fxSel = ['b', 'c'];
  const n = app.history.entries.length;
  app.commands.run('timeline.fx.pasteSettings', { id: 'b' });
  assert.equal(app.history.entries.length, n + 1, 'one step');
  const [a, b, c] = app.doc.fx;
  assert.deepEqual([b.t0, b.t1, b.params, b.env, b.only, b.drive], [6000, 9000, a.params, a.env, a.only, a.drive]);
  assert.deepEqual([c.kind, c.params, c.env, c.only, c.drive], ['smooth', {}, a.env, a.only, undefined], 'another kind takes what every kind has');
  ST.tl.fxSel = [];
  app.commands.run('timeline.fx.reset', { id: 'b' });
  assert.deepEqual([app.doc.fx[1].env, app.doc.fx[1].only, app.doc.fx[1].drive, app.doc.fx[1].t0], [undefined, undefined, undefined, 6000]);
  app.undo(); app.undo();
  assert.deepEqual(app.doc.fx[1], M('b', 'bumping', 6000, 9000));
});

test('the card draws for every kind: one layout, its amount in the same place, no NaN, the rows it can have', () => {
  for (const kind of FX_KIND_IDS.filter((k) => k !== 'join' && k !== 'patch')) for (const open of [false, true]) {
    const app = mkApp([M('a', kind, 4000, 12000, kind === 'nudge' ? { at: 6000 } : {}), M('z', 'smooth', 3000, 9000)]);
    app.settings.set('timeline.cardOpen', { only: open, drive: open, stack: open, spurts: open });
    const html = render(ED, { props: { app, id: 'a' } }).body;
    assert.doesNotMatch(html, /NaN|undefined|\[object/, kind);
    assert.equal(html.includes('data-testid="fx-amount"'), kind !== 'nudge', `${kind}: amount`);
    assert.equal(html.includes('data-fold="only"'), C.canOnly(app.doc.fx.find((e) => e.id === 'a')), `${kind}: which strokes`);
    assert.equal(html.includes('data-testid="fx-env"'), !FX_KINDS[kind].point && kind !== 'nudge', `${kind}: over the span`);
  }
});

test('the stroke lane: no handle covers another at any zoom or height, a dot keeps its spot, a pill keeps its value and stays in view', () => {
  const R = { dot: [6, 6], hpill: [9, 4], vpill: [4, 9], diamond: [7, 7], tri: [7, 7] };
  for (const kind of FX_KIND_IDS.filter((k) => !FX_KINDS[k].point && !['patch', 'join', 'throbbing', 'winking', 'insertion', 'pullout'].includes(k))) for (const h of [60, 155]) for (const [v0, span] of [[3000, 11000], [6000, 1500], [0, 60000]]) {
    const e = M('a', kind, 4000, 12000, kind === 'nudge' ? { at: 6000 } : {}), w = 1500, X = (t) => ((t - v0) / span) * w, Y = (p) => 10 + (1 - p / 100) * (h - 20), strip = Math.min(24, Math.max(12, Math.round(h * 0.16)));
    const win = { t0: Math.max(e.t0, v0), t1: Math.min(e.t1, v0 + span) }, H = handlesOf(e, fxParams(e), { base: strokes, win }).map((q) => ({ id: q.id, glyph: q.glyph, small: q.small, x: X(q.t), y: q.u != null ? 8 + strip - q.u * strip : Y(q.pos) }));
    const S = spread(H, { left: 18, right: w, h, x0: X(e.t0), x1: X(e.t1) }), seen = H.filter((q) => q.x > 0 && q.x < w), at = `${kind} ${h} px, ${span} ms`;
    for (const q of H) {
      const [x, y] = S.get(q.id);
      if (q.glyph === 'dot') assert.equal(x, q.x, at);
      if (q.glyph === 'hpill') { assert.ok(x > 18 && x < w, `${at}: ${q.id} in view`); }
      for (const o of seen) if (o.id !== q.id && seen.includes(q) && (q.glyph !== 'dot' || o.glyph !== 'dot')) { const [ox, oy] = S.get(o.id), clear = Math.abs(ox - x) >= R[o.glyph][0] + R[q.glyph][0] - 1 || Math.abs(oy - y) >= R[o.glyph][1] + R[q.glyph][1] - 1; assert.ok(clear, `${at}: ${q.id} (${x},${y}) on ${o.id} (${ox},${oy})`); }
    }
  }
});

test('a label goes beside its handle, off what is taken; an optional one stays away when there is no room', () => {
  const area = { left: 18, right: 300, h: 60 };
  assert.deepEqual(labelSpot(100, 30, 40, area, []), { x0: 112, x1: 158, y0: 22, y1: 38 });
  assert.ok(labelSpot(100, 30, 40, area, [{ x0: 110, x1: 160, y0: 0, y1: 60 }]).x1 <= 88, 'to the left');
  assert.equal(labelSpot(100, 30, 40, area, [{ x0: 0, x1: 300, y0: 0, y1: 60 }]), null);
  const forced = labelSpot(290, 5, 200, area, [{ x0: 0, x1: 300, y0: 0, y1: 60 }], true);
  assert.ok(forced.x0 >= 18 && forced.x1 <= 300 && forced.y0 >= 0, JSON.stringify(forced));
});

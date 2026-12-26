// Push in / Pull out (owner Dec 18: "I think we need a pullout and insertion action", named "Push in" / "Pull out"): their own
// kinds 'insertion' / 'pullout' (were knotting mode 'none' since paw-ajvq): the generated push / pull (lib/fx.js pushKeys,
// insertionScript), its curve handles (fx-edit.js), the scenes they sit in are tracked (a bridge generates the push where
// nothing is), Autorange leaving an insertion scene alone, and an old project's knotting push / pull opening as one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TAG } from '../src/features/timeline/acts.js';
import { NAMED } from '../src/features/timeline/families.js';
import { addEntries } from '../src/features/timeline/add-menu.js';
import { ownedFxFor } from '../src/features/timeline/owned-fx.js';
import { planTracks } from '../src/lib/track-plan.js';
import { fromScenes, docT } from './timeline-fixtures.mjs';
import { applyFx, insertionScript, pushKeys, fitInsertion, fxParams, FX_KINDS, EVENT_KINDS, tagIdOf, isPushFx, knotMode } from '../src/lib/fx.js';
import { isValid, posAt } from '../src/lib/core/script.js';
import { rangePlan } from '../src/lib/autorange.js';
import { foldKinds, appDocFrom } from '../src/app/project-logic.js';
import { parse } from '../src/lib/io/index.js';

const S = (t0, t1, tags = []) => ({ start_ms: t0, end_ms: t1, tags });
const mono = (pts, dir = -1) => pts.every((a, i) => !i || Math.sign(a.pos - pts[i - 1].pos) !== -dir);
const PUSH = (id, t0, t1, params = {}) => ({ id, kind: 'insertion', t0, t1, params });
const PULL = (id, t0, t1, params = {}) => ({ id, kind: 'pullout', t0, t1, params });
const strokes = () => { const b = []; for (let t = 0; t <= 30000; t += 400) b.push({ at: t, pos: (t / 400) % 2 ? 90 : 10 }); return b; };

test('Push in / Pull out are their own kinds, labeled so; Knotting has no push mode; the consumers read them as insertion / pullout', () => {
  assert.equal(FX_KINDS.insertion.label, 'Push in'); assert.equal(FX_KINDS.pullout.label, 'Pull out');
  assert.ok(EVENT_KINDS.includes('insertion') && EVENT_KINDS.includes('pullout'));
  assert.equal(fxParams(PUSH('a', 0, 1)).to, 0, 'a Push in ends deep'); assert.equal(fxParams(PULL('a', 0, 1)).to, 100, 'a Pull out ends out');
  assert.ok(isPushFx(PUSH('a', 0, 1)) && isPushFx(PULL('a', 0, 1)) && !isPushFx({ kind: 'knotting', params: { mode: 'none' } }));
  assert.equal(knotMode({ mode: 'none' }), 'cycles', 'a Knotting is cycles: no push mode');
  assert.equal(tagIdOf(PUSH('a', 0, 1)), 'insertion'); assert.equal(tagIdOf(PULL('a', 0, 1)), 'pullout'); assert.equal(tagIdOf({ kind: 'knotting', params: {} }), 'knotting');
  assert.equal(TAG.insertion.cat, 'modifier'); assert.equal(TAG.pullout.cat, 'modifier');
});

test('the Actions row: Push in / Pull out are modifiers in the add menu (no family), each owning its own effect', () => {
  assert.deepEqual([NAMED.insertion, NAMED.pullout].map((n) => [n.label, n.as, n.family]), [['Push in', 'mod', null], ['Pull out', 'mod', null]]);
  const mods = addEntries({}).find((i) => i.label === 'Modifier').items;
  assert.deepEqual(mods.filter((i) => ['Push in', 'Pull out'].includes(i.label)).map((i) => i.pick), [{ type: 'mod', tag: 'insertion' }, { type: 'mod', tag: 'pullout' }]);
  const e = ownedFxFor({ id: 'm', kind: 'mod', tag: 'pullout', t0: 1000, t1: 5000 }, () => 'f');
  assert.deepEqual([e.kind, e.t0, e.t1, e.on, e.params], ['pullout', 1000, 5000, 'm', {}]);
});

test('plan rows: a Push in does not skip its scene: it is tracked (the modifier shapes the run; a bridge generates the push where nothing is)', () => {
  const t = fromScenes([S(0, 1000, ['anal', 'penetration']), S(1000, 2000, ['anal']), S(2000, 3000, ['anal', 'penetration'])], [PUSH('i', 1000, 2000)]);
  const trackers = [{ id: 'tapnext_points', name: 'TAPNext', roi: 'none' }];
  assert.deepEqual(planTracks(t, { trackers, trackerId: 'tapnext_points' }).map((x) => x.action), ['track', 'track', 'track']);
});

test('a Pull out: one monotone pull from where the trace is to out, held; the untracked bridge pulls the same way', () => {
  const flat = [{ at: 0, pos: 10 }, { at: 30000, pos: 10 }];
  const out = applyFx(flat, [PULL('p', 10000, 20000)]);
  assert.ok(isValid(out)); assert.ok(mono(out.filter((a) => a.at >= 10000 && a.at <= 20000), 1), 'monotone out');
  assert.equal(out.find((a) => a.at === 20000).pos, 100);
  const s = insertionScript(10000, 20000, 10000, 20000, { kind: 'pullout', from: 10 });
  assert.ok(mono(s, 1)); assert.equal(s.at(-1).pos, 100);
});

test('the generated push: one monotone move from the level before to the depth, held to the end', () => {
  const s = insertionScript(10000, 20000, 10000, 20000, { kind: 'insertion', from: 100 });
  assert.ok(isValid(s)); assert.ok(s.every((a) => a.at > 10000 && a.at < 20000), 'strictly inside the scene');
  assert.ok(mono(s), 'only ever deeper');
  assert.equal(s[0].pos, 100); assert.equal(s[s.length - 1].pos, 0); assert.equal(s[s.length - 1].at, 19999, 'held to the end');
  const d = fxParams(PUSH('a', 0, 1)), arrive = 10000 + d.popAt * 10000;
  assert.ok(s.filter((a) => a.at >= arrive).every((a) => a.pos === 0), 'flat after it arrives');
  // the ease: slow start, steady, settle -- the first and last fifths of the push move less than the middle one
  const k = pushKeys(d, 100, 0), at = (u) => { const i = k.findIndex(([x]) => x >= u); const [a, pa] = k[i - 1], [b, pb] = k[i]; return pa + ((pb - pa) * (u - a)) / (b - a); };
  const u0 = d.popAt - d.push, w = d.push / 5, step = (j) => at(u0 + (j + 1) * w) - at(u0 + j * w);
  assert.ok(Math.abs(step(0)) < Math.abs(step(2)) && Math.abs(step(4)) < Math.abs(step(2)));
  // the level before is where it starts; a tag span inside the scene holds before and after it
  const p = insertionScript(0, 10000, 3000, 8000, { kind: 'insertion', from: 60, params: { to: 5 } });
  assert.equal(p[0].at, 1); assert.equal(p[0].pos, 60); assert.equal(p.find((a) => a.at >= 8000).pos, 5); assert.equal(p[p.length - 1].pos, 5);
  assert.ok(mono(p));
  // the effect's own start wins over the level before; dragged above the start it is a slow pull
  assert.equal(insertionScript(0, 10000, 0, 10000, { kind: 'insertion', from: 60, params: { from: 90 } })[0].pos, 90);
  const out = insertionScript(0, 10000, 0, 10000, { kind: 'insertion', from: 5, params: { to: 100 } });
  assert.ok(mono(out, 1)); assert.equal(out[0].pos, 5); assert.equal(out[out.length - 1].pos, 100);
  assert.deepEqual(insertionScript(0, 30, 0, 30, { kind: 'insertion' }), [], 'too short');
});

test('knotted insertion: a Tie over an untracked scene is one knot-in (push, pop, settle, the tie); a push under a knot is a layer like any other', () => {
  const k = insertionScript(0, 10000, 0, 10000, { from: 100, params: { mode: 'single' } });
  assert.ok(isValid(k)); assert.equal(k[0].pos, 100);
  assert.ok(k.some((a) => a.pos === 0), 'the pop lands on full depth'); assert.equal(k[k.length - 1].pos, 17, 'held at the tie (no pull-out in an untracked scene)');
  const base = [{ at: 0, pos: 90 }, { at: 5000, pos: 20 }, { at: 9000, pos: 80 }, { at: 21000, pos: 50 }];
  const ins = PUSH('i', 10000, 14000), knot = { id: 'k', kind: 'knotting', t0: 12000, t1: 20000, params: { mode: 'single' } };
  assert.notDeepEqual(applyFx(base, [ins, knot]), applyFx(base, [knot]));
  assert.notDeepEqual(applyFx(base, [ins]), applyFx(base, [knot]));
});

test('a Push in on tracked points: the strokes under it become the push from the level the trace is at; outside nothing changes', () => {
  const base = strokes();
  const out = applyFx(base, [PUSH('i', 10000, 20000, { to: 10 })]), inside = out.filter((a) => a.at >= 10000 && a.at <= 20000);
  assert.ok(isValid(out)); assert.ok(mono(inside), 'no strokes left inside');
  assert.equal(inside[0].pos, base.find((a) => a.at === 10000).pos); assert.equal(inside[inside.length - 1].pos, 10);
  const edge = 1000;   // the edges ease over the base's half-stroke at most
  assert.deepEqual(out.filter((a) => a.at < 10000 - edge || a.at > 20000 + edge), base.filter((a) => a.at < 10000 - edge || a.at > 20000 + edge));
  // defaults: a Push in ends deep, a Pull out out
  assert.equal(posAt(applyFx(base, [PUSH('i', 10000, 20000)]), 19900), 0);
  assert.equal(posAt(applyFx(base, [PULL('p', 10000, 20000)]), 19900), 100);
});

test('Knotting still plays knot cycles over its span (no push mode)', () => {
  const base = strokes(), k = applyFx(base, [{ id: 'k', kind: 'knotting', t0: 10000, t1: 20000, params: {} }]);
  const inside = k.filter((a) => a.at >= 11000 && a.at <= 19000);
  assert.ok(!mono(inside) && !mono(inside, 1), 'cycles: it goes both ways');
  assert.deepEqual(applyFx(base, [{ id: 'k', kind: 'knotting', t0: 10000, t1: 20000, params: { mode: 'none' } }]), k, 'a stray mode none is cycles');
});

test('fitInsertion: the push timing off a tracked slow push; null on strokes', () => {
  const t = [], v = [];
  for (let ms = 0; ms <= 6000; ms += 33.3) { t.push(ms); v.push(ms < 1000 ? 0.9 : ms < 4000 ? 0.9 - (0.7 * (ms - 1000)) / 3000 : 0.2); }
  const f = fitInsertion({ t, v }, 0, 6000);
  assert.deepEqual(Object.keys(f).sort(), ['popAt', 'push'], 'timing only: no knot mode');
  assert.ok(Math.abs(f.popAt - 0.65) <= 0.04, `arrive ${f.popAt}`); assert.ok(Math.abs(f.push - 0.47) <= 0.06, `push ${f.push}`);
  assert.equal(fitInsertion({ t, v: t.map((ms) => 0.5 + 0.4 * Math.sin(ms / 160)) }, 0, 6000), null);
});

test('the levels and times of an older push still play', () => {
  const base = strokes(), a = applyFx(base, [PUSH('i', 10000, 20000)]);
  for (const q of [{ to: 30 }, { push: 0.3 }, { popAt: 0.5 }, { from: 70 }]) assert.notDeepEqual(applyFx(base, [PUSH('i', 10000, 20000, q)]), a, JSON.stringify(q));
});

test('Autorange: a Push in scene gets no band effect, no gap fill, no tease; the next scene continues the run deep', () => {
  const sc = fromScenes([S(0, 10000, ['anal', 'penetration']), S(10000, 20000, ['anal']), S(20000, 30000, ['anal', 'penetration'])], [PUSH('i', 10000, 20000)]);
  const script = [];
  for (let t = 0; t < 30000; t += 500) if (t < 10000 || t >= 20000) script.push({ at: t, pos: t % 1000 ? 90 : 10 });
  script.push({ at: 12000, pos: 100 }, { at: 19000, pos: 10 });   // an accepted push: long point gaps
  const plan = rangePlan(sc, script);
  assert.equal(plan[1].rule, 'insertion'); assert.equal(plan[1].source, 'none'); assert.deepEqual(plan[1].pieces, []); assert.deepEqual(plan[1].tease, []);
  assert.equal(plan[2].run.id, plan[0].run.id, 'same run'); assert.ok(plan[2].lo < plan[0].lo, 'deeper on');
  assert.equal(rangePlan(fromScenes([S(0, 10000, ['anal'])], [PUSH('i', 0, 10000)]), []).at(0).source, 'none', 'no gap fill either');
  assert.equal(rangePlan(fromScenes([S(0, 10000, ['anal'])], [PULL('p', 0, 10000)]), []).at(0).rule, 'pullout');
});

// ---- old projects: a knotting push / pull (mode 'none') plays the same points as a Push in / Pull out ----
// the hashes are the points the code before this change played (applyFx / insertionScript of knotting mode 'none' at cda19dfa)
// paw-bmlb6.4: the ones on strokes taken again on purpose: a hold that ends off the trace is held (it was one long ramp into the next
// stroke). The bridges and a push that ends on the trace (to: null) are the old hashes still
const OLD = [{ to: 0 }, { to: 100 }, {}, { to: 12, from: 80, push: 0.5, popAt: 0.7, envIn: 0.2 }, { to: null }];
const GOLD = [['b11b33687b475063', '5c836f18924a63eb', 'a177da10c73dadb8'], ['308cd1ab417e24a6', 'fdaa196ee3929b60', '6cec8bea93dbb063'],
  ['308cd1ab417e24a6', 'fdaa196ee3929b60', '6cec8bea93dbb063'], ['20d711acddf4b504', '433195c106808b85', '1680d9d25622907e'],
  ['500ed12b293c8759', '73f4d4ae6877b242', 'f9b81e8b98cf126c']];
const h = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);

test('an old knotting push / pull opens as a Push in (to <= 50) / Pull out and plays identical points (stroke, clipped span, bridge)', () => {
  const base = strokes();
  OLD.forEach((p, i) => {
    const [a, b] = foldKinds([{ id: 'k', kind: 'knotting', t0: 10000, t1: 20000, params: { mode: 'none', ...p } }, { id: 'c', kind: 'knotting', t0: 28000, t1: 34000, params: { mode: 'none', ...p } }]).fx;
    assert.equal(a.kind, (p.to ?? 100) > 50 ? 'pullout' : 'insertion', JSON.stringify(p)); assert.ok(!('mode' in a.params));
    assert.deepEqual([h(applyFx(base, [a])), h(applyFx(base, [b])), h(insertionScript(9000, 21000, 10000, 20000, { kind: a.kind, from: 60, params: a.params }))], GOLD[i], JSON.stringify(p));
  });
  const r = foldKinds([{ id: 'k', kind: 'knotting', t0: 0, t1: 1, params: { mode: 'none', to: 0 } }, { id: 'n', kind: 'knotting', t0: 0, t1: 1, params: {} }]);
  assert.equal(r.fx[1].kind, 'knotting', 'a Knotting stays');
  assert.equal(r.note, 'made by an older version: 1 Knotting push or pull is a Push in or Pull out now');
  const same = [PUSH('i', 0, 1, { to: 3 })];
  assert.equal(foldKinds(same).fx, same, 'a Push in saved since: as it is, no note');
});

test('a v5 project: its Knotting mark owning a push becomes a Push in mark, the effect on it; it plays as saved', () => {
  const text = JSON.stringify({ format: 'pawproj', version: 5, media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 40000, fps: 30 }, axes: { stroke: [] }, chapters: [],
    marks: { v: 1, list: [{ id: 'k', kind: 'mod', tag: 'knotting', t0: 10000, t1: 20000, mode: 'blend' }, { id: 'n', kind: 'mod', tag: 'knotting', t0: 22000, t1: 26000, mode: 'blend' }] },
    modifiers: [{ id: 'kn', kind: 'knotting', t0: 10000, t1: 20000, params: { mode: 'none', to: 0 }, on: 'k' }, { id: 'kc', kind: 'knotting', t0: 22000, t1: 26000, params: {}, on: 'n' }], knots: 'cycles' });
  const d = appDocFrom(parse(text), { path: 'C:/x/clip.pawproj' });
  assert.deepEqual(d.marks.filter((m) => m.kind === 'mod').map((m) => [m.id, m.tag]), [['k', 'insertion'], ['n', 'knotting']]);
  assert.deepEqual(d.fx.map((e) => [e.id, e.kind, e.on]), [['kn', 'insertion', 'k'], ['kc', 'knotting', 'n']]);
  assert.equal(h(applyFx(strokes(), d.fx.filter((e) => e.id === 'kn'))), GOLD[0][0]);
});

test('an old v3 Insertion / Pull-out keeps its kind: its depth and arrival kept, the eases dropped', () => {
  const r = foldKinds([{ id: 'i', kind: 'insertion', t0: 1000, t1: 5000, params: { to: 12, arrive: 0.7, easeIn: 0.3 } }, { id: 'p', kind: 'pullout', t0: 6000, t1: 9000 }]);
  assert.deepEqual(r.fx.map((e) => [e.kind, e.params]), [['insertion', { to: 12, popAt: 0.7 }], ['pullout', undefined]]);
  assert.equal(r.note, '');
});

test('a modifier whose params are not an object opens with none: the rest of it, the others and the project stay', () => {
  const kinds = [['insertion', 7], ['knotting', 'x'], ['bumping', true], ['pullout', [1]], ['wriggle', null]], mods = kinds.map(([kind, params], i) => ({ id: `e${i}`, kind, t0: i * 4000, t1: i * 4000 + 3000, params, muted: true }));
  for (const version of [3, 4, 5]) {
    const text = JSON.stringify({ format: 'pawproj', version, media: { path: 'C:/x/clip.mp4', name: 'clip.mp4', durationMs: 40000, fps: 30 }, axes: { stroke: [[0, 10], [500, 90]] }, chapters: [], ...(version === 5 && { marks: { v: 1, list: [] } }),
      modifiers: [...mods, { id: 'ok', kind: 'bumping', t0: 30000, t1: 33000, params: { bounce: 30 } }], knots: 'cycles' });
    const d = appDocFrom(parse(text), { path: 'C:/x/clip.pawproj' }), by = (id) => d.fx.find((e) => e.id === id);
    kinds.forEach(([kind], i) => { const e = by(`e${i}`); assert.deepEqual([e.kind, e.t0, e.t1, e.muted, Object.keys(e.params ?? {})], [kind, i * 4000, i * 4000 + 3000, true, []], `v${version} ${kind}`); });
    assert.equal(by('ok').params.bounce, 30);
    applyFx(strokes(), d.fx.map((e) => ({ ...e, muted: false })));
  }
});

// ---- the add menu on the mock app: one undo step ----
const root = fileURLToPath(new URL('..', import.meta.url));
let server, MA, CA, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  MA = await server.ssrLoadModule('/dev/mock-app.js');
  CA = await server.ssrLoadModule('/src/features/timeline/commands-add.js');
  ST = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
});
after(() => server?.close());

test('Add Push in / Add Pull out from the add menu: one undo step, a mark and its effect, playing one push / pull over its span', () => {
  for (const [tag, label, end] of [['insertion', 'Push in', 0], ['pullout', 'Pull out', 100]]) {
    const app = MA.createMockApp({ doc: { axes: { stroke: strokes() }, ...docT([S(0, 30000, ['anal', 'penetration'])]), fx: [] }, commands: [...CA.default], keys: false });
    const said = []; app.toast = () => {}; ST.bindApp(app);
    const tx = app.transact.bind(app); app.transact = (l, f) => { said.push(l); return tx(l, f); };
    assert.equal(app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag, t1: 20000 }, t: 10000 }), true);
    assert.deepEqual(said, [`Add ${label}`]);
    const m = app.doc.marks.find((x) => x.kind === 'mod'), e = app.doc.fx.find((x) => x.on === m.id);
    assert.deepEqual([m.tag, e.kind, e.t0, e.t1], [tag, tag, 10000, 20000]);
    assert.equal(posAt(applyFx(app.doc.axes.stroke, app.doc.fx), 19900), end);
    app.undo();
    assert.deepEqual([app.doc.marks.filter((x) => x.kind === 'mod'), app.doc.fx], [[], []], 'one undo step');
  }
});

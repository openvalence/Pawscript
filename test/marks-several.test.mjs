// Several things selected on the Actions row (one grammar, 2026-12-22): Shift+click, Ctrl+click and a box pick them, a drag, the
// arrows and Delete take them all in one undo step, and an Orgasm (a Throbbing, a Winking) takes the moments under it along.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { T, shots, base, mod, moment, second } from './timeline-fixtures.mjs';
import { dragPlan, snapPlan, boxMarks, extendMarks, marksWords, railLayout } from '../src/features/timeline/action-rail.js';
import { ownedFxFor, withMoments } from '../src/features/timeline/owned-fx.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, ST, SEL, SH, SC, BOOT, cmds;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const load = (p) => server.ssrLoadModule(p);
  [M, ST, SEL, SH, SC] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/state.svelte.js', '/src/features/timeline/selection.js', '/src/lib/shown.svelte.js', '/src/features/timeline/commands-scenes.js'].map(load));
  BOOT = (await load('/src/features/timeline/boot.js')).default;
  cmds = [(await load('/src/features/timeline/commands.js')).default, (await load('/src/features/lanes/commands.js')).default];
});
after(() => server?.close());

const marks = () => [base('stroking', 0), mod('orgasm', 2000, 6000), moment('spurt', 3000), moment('spurt', 4000), moment('spurt', 8000), base('licking', 10000), second('HA1', 11000, 12000)];
const own = (ms) => { let n = 0; return ms.map((m) => ownedFxFor(m, () => `fx${n++}`)).filter(Boolean); };
const at = (ms) => [...ms].sort((a, b) => a.t0 - b.t0).map((m) => [m.kind + m.tag, m.t0, ...(m.t1 !== undefined ? [m.t1] : [])].join(' '));
const OG = 'modorgasm2000', S3 = 'momentspurt3000', S4 = 'momentspurt4000', S8 = 'momentspurt8000', B0 = 'basestroking0', B1 = 'baselicking10000', H = 'secondHA111000';
const TT = () => T({ shots: shots([20000]), marks: marks(), fx: own(marks()) });

test('an Orgasm takes the moments under it, whatever else is selected; one outside it stays; a baked Orgasm has none', () => {
  const t = TT();
  assert.deepEqual(withMoments(t.marks, t.fx, [OG]), [OG, S3, S4]);
  assert.deepEqual(withMoments(t.marks, t.fx, [S8, B0]), [B0, S8]);
  assert.deepEqual(withMoments(t.marks, t.fx.map((e) => (e.on === OG ? { ...e, baked: true } : e)), [OG]), [OG]);
});
test('a drag moves them all by the same frames, inside the video and between the actions that stay; onto a moment that stays: refused', () => {
  const t = TT(), go = (id, ids, from, to, grid = 40) => dragPlan(t, { id, part: 'body', at: from, ids }, to, grid);
  assert.deepEqual(at(go(OG, [OG, S3, S4], 2500, 3510)), ['basestroking 0', 'modorgasm 3000 7000', 'momentspurt 4000', 'momentspurt 5000', 'momentspurt 8000', 'baselicking 10000', 'secondHA1 11000 12000']);
  assert.deepEqual(at(go(S3, [S3, H], 3000, 99999)).filter((x) => /HA1|spurt/.test(x)), ['momentspurt 4000', 'momentspurt 8000', 'momentspurt 11000', 'secondHA1 19000 20000'], 'the last one stops at the end, the others with it');
  assert.deepEqual(at(go(S4, [S3, S4], 4000, -5000)).filter((x) => /spurt/.test(x)), ['momentspurt 0', 'momentspurt 1000', 'momentspurt 8000']);
  assert.deepEqual(at(go(B1, [B1, H], 10500, 500)).filter((x) => /licking|HA1/.test(x)), ['baselicking 280', 'secondHA1 1280 2280'], 'the action before it keeps 250 ms');
  assert.equal(go(S3, [S3, S4], 3000, 7000), null, 'onto the spurt at 8 s');
  assert.equal(go(S3, [S3, S4], 3000, 3010), null, 'not a frame: nothing to commit');
});
test('on a 30 fps clock every moment stays on the start of its own frame', () => {
  const g = 1000 / 30, f = (n) => Math.round(n * g), t = T({ shots: shots([20000]), marks: [1, 2, 4, 5, 7].map((n) => moment('spurt', f(n))) });
  const r = dragPlan(t, { id: t.marks[0].id, part: 'body', at: f(1), ids: t.marks.map((m) => m.id) }, f(11) + 2, g);
  assert.deepEqual(r.map((m) => m.t0), [11, 12, 14, 15, 17].map(f));
});
test('the snap is the one under the pointer, the others keep their distance', () => {
  const r = snapPlan(TT(), { id: S3, part: 'body', at: 3000, ids: [S3, S4] }, 5090, 40, { targets: [{ t: 5120, label: 'cut' }], tol: 60 });
  assert.deepEqual([r.snap?.label, ...r.marks.filter((m) => m.tag === 'spurt').map((m) => m.t0)], ['cut', 5120, 6120, 8000]);
});
test('a box takes what lies wholly inside it, in the lanes it covers; Ctrl+click everything of the two kinds between', () => {
  const t = TT(), box = (a, b, o = {}) => boxMarks(t, { t0: a, t1: b, ...o });
  assert.deepEqual(box(2500, 5000), [S3, S4], 'the spurts, never the action or the Orgasm they lie in');
  assert.deepEqual(box(5000, 1500), [S3, S4]);
  assert.deepEqual(box(1500, 9000), [OG, S3, S4, S8]);
  assert.deepEqual(box(0, 20000).length, 7);
  assert.deepEqual(box(1500, 9000, { hidden: new Set(['moments']) }), [OG]);
  assert.deepEqual(box(1500, 9000, { expanded: true, y0: 80, y1: 100 }), [OG], 'expanded: the modifiers lane alone');
  assert.deepEqual(extendMarks(t.marks, S3, S8), [S3, S4, S8]);
  assert.deepEqual(extendMarks(t.marks, S8, OG), [OG, S3, S4, S8]);
  assert.deepEqual(extendMarks(t.marks, null, S8), [S8]);
});
test('the row outlines each of them; the words say how many of what', () => {
  const t = TT(), by = (...ids) => t.marks.filter((m) => ids.includes(m.id));
  assert.deepEqual(railLayout(t, { view: { start: 0, span: 20000 }, w: 1000, selected: [S3, B1] }).items.filter((i) => i.selected).map((i) => i.id), [B1, S3]);
  assert.equal(marksWords(by(S3)), 'Spurt');
  assert.equal(marksWords(by(S3, S4)), '2 spurts');
  assert.equal(marksWords(by(B0, B1)), '2 actions');
  assert.equal(marksWords(by(B0, S3)), '2 actions and moments');
  assert.equal(marksWords(by(OG), by(OG, S3, S4)), 'Orgasm and its 2 spurts');
  assert.equal(marksWords(by(OG, B1), by(OG, B1, S3, S4)), '4 actions and moments', 'what goes is counted');
});

function mk() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', loops: [], shots: [{ start_ms: 0, end_ms: 20000 }], marks: marks(), fx: own(marks()) }, commands: cmds, keys: false });
  app.doc.media = { ...app.doc.media, durationMs: 20000 };
  app.toast = () => {};
  SH.shown.app = app;
  BOOT(app);
  ST.tl.focus = 'actions';
  return app;
}
const KEY = { Delete: ['Delete', 'Delete'], ArrowRight: ['ArrowRight', 'ArrowRight'] };
const press = (app, k) => app.commands.handleKey({ code: KEY[k][0], key: KEY[k][1], ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, target: null, timeStamp: Date.now(), preventDefault() {} });

test('the selection is one or several; picking one, or anything else, drops the rest; what is gone or hidden is not in it', () => {
  const app = mk();
  SEL.pickMarks([S3, S4, S8], S8);
  assert.deepEqual([ST.tl.mark, SEL.markIds(app), SEL.selectionSpan(app).label, SEL.selectionSpan(app).t0, SEL.selectionSpan(app).t1], [S8, [S3, S4, S8], '3 spurts', 3000, 8000]);
  ST.tl.mark = S4;
  assert.deepEqual(SEL.markIds(app), [S4], 'one picked');
  SEL.pickMarks([S3, S4]);
  SC.applySel(app, { active: 0, shots: [0] }, 'click');
  assert.deepEqual(SEL.markIds(app), []);
  SEL.pickMarks([S3, B1]);
  app.settings.set('timeline.hiddenKinds', ['moments']);
  assert.deepEqual(SEL.markIds(app), [B1]);
  app.settings.set('timeline.hiddenKinds', []);
  SEL.clearSelection(app);
  assert.deepEqual([SEL.markIds(app), SEL.hasSelection(app)], [[], false]);
});
test('Delete and the arrows take all of them in one step, an Orgasm its spurts; undo brings them back with their effects', () => {
  const app = mk(), was = JSON.stringify([app.doc.marks, app.doc.fx]), n = () => app._history.entries.length, label = () => app._history.entries.at(-1)?.label, n0 = n();
  SEL.pickMarks([S3, S8]);
  press(app, 'Delete');
  assert.deepEqual([n() - n0, label(), app.doc.marks.length, app.doc.fx.some((e) => e.on === S3 || e.on === S8), SEL.hasSelection(app)], [1, 'Delete 2 spurts', 5, false, false]);
  app.undo();
  assert.equal(JSON.stringify([app.doc.marks, app.doc.fx]), was);
  assert.deepEqual(SEL.markIds(app), [S3, S8], 'paw-ij54t: selected again, as a camera move is');
  ST.tl.mark = OG;
  press(app, 'Delete');
  assert.deepEqual([label(), at(app.doc.marks)], ['Delete Orgasm and its 2 spurts', ['basestroking 0', 'momentspurt 8000', 'baselicking 10000', 'secondHA1 11000 12000']]);
  app.undo();
  assert.deepEqual(SEL.markIds(app), [OG]);
  SEL.pickMarks([S3, S4]);
  press(app, 'ArrowRight'); press(app, 'ArrowRight');
  assert.equal(label(), 'Nudge 2 spurts');
  const s = app.doc.marks.filter((m) => m.tag === 'spurt').map((m) => m.t0);
  assert.ok(s[0] > 3030 && s[1] > 4030 && s[2] === 8000, s.join());
});

test('moving a mark whose effect is baked moves it, and says that what plays stays', () => {
  const app = mk(), said = []; app.toast = (m) => said.push(String(m));
  app.doc.fx = app.doc.fx.map((e) => (e.on === OG ? { ...e, baked: true } : e));
  ST.tl.focus = 'actions'; ST.tl.mark = OG;
  press(app, 'ArrowRight');
  assert.ok(app.doc.marks.find((m) => m.id === OG).t0 > 2000);
  assert.match(said.join(), /is baked.*does not change what plays/);
  said.length = 0; ST.tl.mark = S8; press(app, 'ArrowRight');
  assert.deepEqual(said, []);
});

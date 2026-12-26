// What linked, split, copied and pasted modifiers share, and what stays each one's own (fx-edit.js, owned-fx.js, commands-card.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { fxParams, withAmount, amountOf } from '../src/lib/fx.js';
import { editFx, linkFx, setFxParams } from '../src/features/timeline/fx-edit.js';
import { splitMod, clipOf, pasteMarks } from '../src/features/timeline/owned-fx.js';
import { docT } from './timeline-fixtures.mjs';

const M = (id, kind, t0, t1, params = {}, o = {}) => ({ id, kind, t0, t1, params, ...o });
const ids = { mark: () => 'm9', fx: () => 'f9' }, by = (fx, id) => fx.find((e) => e.id === id);

test('linked Throbbings: the pulses he placed and the run they read stay with the one they are on', () => {
  const A = [{ from: null, to: 1500 }], B = [{ from: null, to: 7000 }], own = (fx) => ['a', 'b'].map((id) => by(fx, id).params.edits);
  const two = [M('a', 'throbbing', 1000, 4000, { beat: 'mask', edits: A }), M('b', 'throbbing', 6000, 9000, { beat: 'mask', edits: B, maskFrom: 'run3:c2_penis' })];
  const L = linkFx(two, ['a', 'b'], { primary: 'a', newLink: () => 'L' });
  assert.deepEqual(own(L), [A, B]); assert.equal(by(L, 'b').params.maskFrom, 'run3:c2_penis');
  const E = editFx(L, 'a', (e) => withAmount(e, 0.5));
  assert.deepEqual(own(E), [A, B]); assert.equal(amountOf(by(E, 'b')), amountOf(by(E, 'a')), 'the amount is shared');
  const more = [...A, { from: null, to: 2500 }];
  assert.deepEqual(own(setFxParams(L, 'a', { edits: more })), [more, B]);
});

test('a copied Throbbing leaves the pulses he placed where they are', () => {
  const marks = [{ id: 'm1', kind: 'mod', tag: 'throbbing', t0: 1000, t1: 4000 }], fx = [M('a', 'throbbing', 1000, 4000, { beat: 'mask', amount: 20, edits: [{ from: null, to: 1500 }], maskFrom: 'run3:c2_penis' }, { on: 'm1' })];
  const r = pasteMarks(marks, fx, clipOf(fx, marks), 20000, { fx: ids.fx });
  assert.deepEqual(by(r.fx, 'f9').params, { beat: 'mask', amount: 20 });
});

test('a linked modifier split: a half with its own piece of the curve leaves the link, so an edit of it stays there', () => {
  const build = { envFrom: 0, envIn: 1, envPeak: 1, envOut: 0, envTo: 1 };
  const fx = [M('a', 'bumping', 0, 4000, build, { link: 'L' }), M('b', 'bumping', 6000, 9000, build, { link: 'L' }), M('c', 'bumping', 10000, 12000, build, { link: 'L' })];
  const r = splitMod([], fx, 'a', 2000, ids), next = editFx(r.fx, 'f9', (e) => ({ ...e, only: { every: 2 } }));
  assert.equal(by(r.fx, 'a').link, undefined); assert.equal(by(r.fx, 'f9').link, undefined);
  for (const id of ['a', 'b', 'c']) assert.deepEqual(by(next, id), by(r.fx, id), id);
  const flat = splitMod([], fx.map((e) => ({ ...e, params: { bounce: 30 } })), 'a', 2000, ids).fx;
  assert.deepEqual(flat.map((e) => e.link), ['L', 'L', 'L', 'L'], 'halves that play the same stay linked');
});

// ---- the commands, on the mock app ----
const strokes = Array.from({ length: 80 }, (_, k) => ({ at: k * 400, pos: k % 2 ? 85 : 12 }));
let server, MA, CC, CM, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [MA, CC, CM, ST] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/commands-card.js', '/src/features/timeline/commands-marks.js', '/src/features/timeline/state.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());
function mkApp(fx, doc = {}) {
  const app = MA.createMockApp({ doc: { axes: { stroke: strokes }, ...docT([{ start_ms: 0, end_ms: 32000, tags: [] }]), fx, ...doc }, commands: [CC.default, CM.default], keys: false });
  app.toast = () => {}; Object.assign(ST.tl, { fx: null, fxSel: [], mark: null, markSel: [] });
  return app;
}
/** Command timeline.fx.<cmd> on modifier id, selected as a click does. */
const run = (app, cmd, id) => { ST.tl.fx = id; app.commands.run('timeline.fx.' + cmd, { id }); };

test('Reset puts a Throbbing back to a new one, on the mask, its placed pulses kept', () => {
  const edits = [{ from: null, to: 1500 }], app = mkApp([M('a', 'throbbing', 1000, 4000, { beat: 'mask', amount: 40, edits }), M('w', 'winking', 6000, 9000, { beat: 'mask' })]);
  run(app, 'reset', 'a'); run(app, 'reset', 'w');
  assert.equal(fxParams(by(app.doc.fx, 'a')).beat, 'mask'); assert.deepEqual(by(app.doc.fx, 'a').params.edits, edits);
  assert.equal(fxParams(by(app.doc.fx, 'w')).beat, 'even', 'a new Winking plays the even beat');
});

test('a spurt under an Orgasm: copy takes the shape it plays, paste and Reset go to the Orgasm, whose shape it is', () => {
  const app = mkApp([M('o', 'orgasm', 1000, 9000, { amount: 33 }), M('s', 'spurt', 3000, 3000), M('p', 'spurt', 20000, 20000), M('q', 'spurt', 25000, 25000, { amount: 11 })]);
  run(app, 'copySettings', 's'); run(app, 'pasteSettings', 'p');
  assert.equal(fxParams(by(app.doc.fx, 'p')).amount, 33);
  run(app, 'copySettings', 'q'); run(app, 'pasteSettings', 's');
  assert.equal(by(app.doc.fx, 'o').params.amount, 11);
  run(app, 'reset', 's');
  assert.equal(fxParams(by(app.doc.fx, 'o')).amount, fxParams(M('n', 'spurt', 0, 0)).amount);
});

test('Fit to the stroke finds a stroke a live run plays, not only baked ones', () => {
  const marks = [...docT([{ start_ms: 0, end_ms: 32000, tags: [] }]).marks ?? [], { id: 'm1', kind: 'mod', tag: 'insertion', t0: 8000, t1: 14000 }], fx = [M('a', 'insertion', 8000, 14000, {}, { on: 'm1' })];
  const spanOf = (live) => { const app = mkApp(fx, { marks, ...(live && { axes: { stroke: [] } }) }); if (live) app.liveOf = () => ({ script: strokes, spans: [] }); app.commands.run('timeline.marks.fit', { id: 'm1', t: 10100 }); const m = app.doc.marks.find((x) => x.id === 'm1'); return [m.t0, m.t1]; };
  assert.notDeepEqual(spanOf(false), [8000, 14000]);
  assert.deepEqual(spanOf(true), spanOf(false));
});

// paw-5udyy, owner: Shift+A covers "the whole shot if I do it over the shot, the range if selected by dragging or i/o, the playhead, if I do
// it while scrubbing, because you have to move the playhead after selecting a shot because it takes you to the first clean frame".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

let server, M, ST, CA, MS, SC, TR, AM;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  const load = (p) => server.ssrLoadModule(p);
  M = await load('/dev/mock-app.js'); ST = await load('/src/features/timeline/state.svelte.js'); CA = await load('/src/features/timeline/commands-add.js');
  MS = await load('/src/features/timeline/mod-span.js'); SC = await load('/src/features/timeline/commands-scenes.js'); TR = await load('/src/features/timeline/transitions.svelte.js');
  AM = await load('/src/features/timeline/add-menu.js');
});
after(() => server?.close());

const SHOTS = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 24000 }, { start_ms: 24000, end_ms: 40000 }];
function mk() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), shots: SHOTS.map((s) => ({ ...s })), marks: [], fx: [], range: null }, commands: CA.default, keys: false, backend: M.mockBackend() });
  app.doc.media = { ...app.doc.media, durationMs: 40000 }; app.toast = () => {};
  ST.bindApp(app); ST.setSel(); ST.tl.mark = null; ST.tl.openMark = null; ST.tl.region = null;
  return app;
}
const spot = (app, ms = null) => MS.addSpot(app, CA.addTime(app), ms), span = (s) => s.span && [s.span.by, s.span.t0, s.span.t1];
const click = (app, i) => SC.shotClick(app, {}, app.doc.timeline?.shots ?? app.doc.shots, i);

test('over a shot: that whole shot, wherever the playhead is and whatever was clicked before', () => {
  const app = mk(); app.player.seek(3000);
  assert.deepEqual(span(spot(app, 15000)), ['shot', 10000, 24000]);
  click(app, 1); app.player.seek(17000);
  assert.deepEqual(span(spot(app, 12000)), ['shot', 10000, 24000], 'scrubbed on, but pointing at the shot');
  assert.deepEqual(span(spot(app, 30000)), ['shot', 24000, 40000], 'another shot pointed at');
});

test('a range he set, or shots he dragged over: the range; pointing at a shot outside it means that shot', () => {
  const app = mk(); app.doc.range = { t0: 12000, t1: 15000 }; app.player.seek(15000);
  assert.deepEqual(span(spot(app)), ['range', 12000, 15000], 'O leaves the playhead on its end');
  assert.deepEqual(span(spot(app, 13000)), ['range', 12000, 15000]);
  assert.deepEqual(span(spot(app, 30000)), ['shot', 24000, 40000]);
  app.player.seek(20000);
  assert.equal(span(spot(app)), null, 'scrubbed out of it');
  SC.applySel(app, { shots: [0, 1], active: 1 }, 'box');
  assert.deepEqual(span(spot(app, 5000)), ['range', 0, 24000], 'two shots selected');
});

test('scrubbed: the playhead, after a click on a shot and inside a short action too', () => {
  const app = mk(); click(app, 1);
  assert.deepEqual(span(spot(app)), ['shot', 10000, 24000], 'the pointer moved off, the playhead where the click left it');
  app.player.seek(17000);
  assert.equal(span(spot(app)), null);
  app.doc.range = null; ST.setSel(); app.doc.marks = [{ id: 'a', kind: 'base', tag: 'teasing', t0: 16000, t1: 20000 }];
  const p = CA.placePick({ type: 'mod', tag: 'smooth' }, spot(app));
  CA.applyPick(app, p.pick, p.t);
  const m = app.doc.marks.find((x) => x.tag === 'smooth');
  assert.deepEqual([m.t0, m.t1], [17000, 21000]);
});

test('a click on a shot that fades in puts the playhead on its first clean frame, and the shot still counts there', () => {
  const app = mk();
  app.doc.repeats = { fades: [{ kind: 'dissolve', ts: 9500, tm: 10000, t1: 10800, user: true }] };
  assert.equal(TR.landAt(app, 10000, 24000), 10800, 'the fade is there');
  click(app, 1);
  assert.deepEqual(span(spot(app)), ['shot', 10000, 24000]);
  app.player.seek(12000);
  assert.equal(span(spot(app)), null);
});

test('what each pick covers: lengths take the span, a moment the playhead, a shot type the shot pointed at', () => {
  const app = mk(); app.player.seek(3000);
  const s = spot(app, 15000), put = (pick) => { const p = CA.placePick(pick, s); return CA.applyPick(app, p.pick, p.t); };
  assert.ok(put({ type: 'mod', tag: 'smooth' }) && put({ type: 'second', tag: 'teasing' }) && put({ type: 'base', tag: 'presenting' }) && put({ type: 'moment', tag: 'spurt' }));
  const of = (tag) => { const m = app.doc.marks.find((x) => x.tag === tag); return [m.t0, m.t1 ?? null]; };
  assert.deepEqual([of('smooth'), of('teasing'), of('presenting')], [[10000, 24000], [10000, 24000], [10000, 24000]]);
  assert.equal(of('spurt')[0], 3000);
  put({ type: 'shotType', shotType: 'moving' });
  assert.deepEqual(app.doc.shots.map((x) => x.type ?? null), [null, 'moving', null]);
  assert.equal(ST.tl.openMark, null, 'nothing left open: every span has its end');
});

test('the menu says what it will cover', () => {
  const tip = (ctx, l) => AM.addEntries(ctx).find((i) => i.label === l).tip, over = { span: 'over the shot, 14 s', shot: true };
  assert.deepEqual(['Action', 'Modifier', 'Camera'].map((l) => tip(over, l)), ['Lies over the shot, 14 s', 'Shapes the strokes over the shot, 14 s', 'Sets the camera of the shot under the pointer']);
  assert.deepEqual(['Action', 'Modifier', 'Camera'].map((l) => tip({}, l)), ['Starts here and runs until the next action', 'Shapes the strokes for 4 s from here', 'Sets the camera of the shot at the playhead']);
});

// paw-tldnt, owner: a drag on the Shots row paints a span, as on the Actions row, with "Select these shots" first
test('the Shots row\'s span menu: its shots first, then the Actions row\'s own', async () => {
  const { shotsSpanItems } = await server.ssrLoadModule('/src/features/timeline/interact.js');
  const app = mk(); let picked = 0;
  const M2 = shotsSpanItems(app, AM.addEntries({ span: 'over the range, 20 s' }), 5000, 25000, 3, () => picked++);
  assert.deepEqual(M2.filter((i) => i.search !== 'only').map((i) => (i.separator ? '-' : i.label)), ['Select these 3 shots', '-', 'Action', 'Secondary action', 'Modifier']);
  M2[0].run(); assert.equal(picked, 1);
  assert.equal(shotsSpanItems(app, AM.addEntries({}), 5000, 6000, 1, () => {})[0].label, 'Select this shot');
});

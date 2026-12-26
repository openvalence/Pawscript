// The status chip / history header (publish-state.js) after an undo past the publish or a cleared undo history: the
// document differs from what is published, so it never says "nothing newer". The real project store on the mock backend.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, P, S;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  P = await server.ssrLoadModule('/src/app/project.svelte.js');
  S = await server.ssrLoadModule('/src/features/history/publish-state.js');
});
after(() => server?.close());

const VIDEO = 'C:/clips/gen.mp4', PROJ = 'C:/clips/gen.pawproj';
const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const projectText = () => JSON.stringify({ format: 'pawproj', version: 3, media: { path: VIDEO, name: 'gen.mp4', durationMs: 8000, fps: 30 },
  axes: { stroke: [[500, 0], [1000, 100], [2500, 0], [3000, 100], [5000, 0], [6000, 100]] } }, null, 2);
async function opened() {
  const be = M.mockBackend(); be.files.set(VIDEO, 'v'); be.files.set(PROJ, projectText());
  const app = M.createMockApp({ backend: be, storage: memStorage(), doc: {}, keys: false });
  app.toast = () => {}; app.choose = async () => null; app.confirm = async () => false;
  app.project = P.createProject(app);
  await app.project.openProject(PROJ);
  return app;
}
const add = (app, at, pos = 50) => app.edit('Add point', 'stroke', [...(app.doc.axes.stroke || []), { at, pos }].sort((a, b) => a.at - b.at));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('published, then Ctrl+Z of a step made before it: the chip says the project changed', async () => {
  const app = await opened();
  add(app, 7100); add(app, 7200);
  await wait(5);
  assert.equal(await app.project.publish(), true);
  assert.equal(S.publishState(app).text, 'v1 published');
  app.undo();
  const st = S.publishState(app);
  assert.equal(st.changed, true);
  assert.equal(st.text, 'v1 published · changed since');
  app.redo();
  assert.equal(S.publishState(app).text, 'v1 published', 'back on the published state');
});

test('published, an edit, then Clear history: the chip still says the project changed', async () => {
  const app = await opened();
  add(app, 7100);
  await wait(5);
  assert.equal(await app.project.publish(), true);
  await wait(5);
  add(app, 7300);
  assert.equal(S.publishState(app).text, 'v1 published · 1 edit since');
  app.history.reset();
  assert.equal(S.publishState(app).text, 'v1 published · changed since');
});

test('mid-gesture (a group open) the chip keeps its last answer and computes no finals; the gesture\'s end looks again', async () => {
  const app = await opened();
  add(app, 7100);
  await wait(5);
  assert.equal(await app.project.publish(), true);
  assert.equal(S.publishState(app).text, 'v1 published');
  await wait(5);   // an edit's time is after the publish's
  let looks = 0;
  const env = app.finishEnv;
  app.finishEnv = () => { looks++; return env?.call(app) ?? {}; };
  const g = app.begin('Modifier: Reshape');   // a drag's first frame; every later frame reran the whole compare
  app.doc.axes = { ...app.doc.axes, stroke: app.doc.axes.stroke.map((p) => ({ ...p, pos: 100 - p.pos })) };
  assert.equal(S.publishState(app).text, 'v1 published', 'the answer from before the gesture');
  assert.equal(looks, 0, 'no finals computed mid-gesture');
  g.commit();
  assert.equal(S.publishState(app).text, 'v1 published · 1 edit since');
});

test('a gesture that ends where it began still tells the history watchers (the chip looks again)', async () => {
  const { History } = await server.ssrLoadModule('/src/app/history.js');
  let v = { a: 1 }, changes = 0;
  const h = new History({ read: () => ({ ...v }), write: (k, x) => { v = { ...v, [k]: x }; }, onChange: () => changes++ });
  h.transact('Edit', () => { v = { a: 3 }; });   // a step before it (History.last is 'commit')
  changes = 0;
  const g = h.begin('Drag');
  v = { a: 2 }; v = { a: 3 };
  g.commit();
  assert.equal(h.entries.length, 1, 'nothing recorded');
  assert.equal(changes, 1, 'the end of the gesture is a change for the watchers');
});

test('the chip\'s tooltip: every variant at most 60 characters (docs/copy.md), what players read, and when that changes', () => {
  const tips = [{ version: 0 }];
  for (const version of [1, 12, 123]) for (const adopted of [false, true]) for (const changed of [false, true]) tips.push({ version, adopted, changed, edits: changed ? 3 : 0 });
  for (const s of tips) assert.ok(S.publishTip(s).length <= 60, `${S.publishTip(s).length}: ${S.publishTip(s)}`);
  assert.equal(S.publishTip({ version: 3, changed: true, edits: 2 }), 'Players read v3 until you publish, click for history');
  assert.equal(S.publishTip({ version: 3, changed: false, edits: 0 }), 'Players read v3, same as the project, click for history');
  assert.equal(S.publishTip(null), '');
});

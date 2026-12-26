// Re-normalize markers (doc.renorm, lib/renorm.js): at a marker the tracked signal's range splits, each side normalized on its own
// as if it were a separate run, so a big move no longer makes a smaller one next to it microscopic.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { strokes } from '../src/lib/strokes.js';
import { renormPos, addMark, moveMark, removeMark, normRenorm } from '../src/lib/renorm.js';
import { makeRun, newFrames } from '../src/lib/runs.js';
import { channelPatch } from '../src/lib/runs-channel.js';
import { projectDoc, appDocFrom } from '../src/app/project-logic.js';

const dt = 1000 / 30, T = [], V = [];
for (let t = 0; t < 20000; t += dt) { T.push(Math.round(t)); V.push((t < 10000 ? 1 : 0.1) * Math.sin((2 * Math.PI * t) / 1000)); }   // a big move, then a small one
const spanOf = (pts, a, b) => { const p = pts.filter((x) => x.why === 'turn' && x.at > a && x.at < b).map((x) => x.pos); return Math.max(...p) - Math.min(...p); };

test('strokes: a marker gives the small move its own full range; the big one keeps its own', () => {
  const plain = strokes(T, V).points, split = strokes(T, V, { renorm: [10000] }).points;
  assert.ok(spanOf(plain, 10500, 19500) < 25, `small move squashed without a marker: ${spanOf(plain, 10500, 19500)}`);
  assert.ok(spanOf(split, 10500, 19500) >= 90, `small move full with a marker: ${spanOf(split, 10500, 19500)}`);
  assert.ok(spanOf(split, 500, 9500) >= 90, 'the big move still full');
  assert.deepEqual(strokes(T, V, { renorm: [30000] }).points, plain, 'a marker outside the signal changes nothing');
  for (const r of ['compress', 'ott']) assert.ok(spanOf(strokes(T, V, { range: r, renorm: [10000] }).points, 10500, 19500) >= 80, r);
});

test('renormPos: only the windows a marker bounds, each min..max onto 0..100', () => {
  const at = [100, 600, 1100, 1600, 2100, 2600, 3100, 3600], pos = [10, 90, 10, 90, 45, 55, 45, 55];
  assert.equal(renormPos(at, pos, [], [2000]), pos);
  // marker in the first shot only: the second shot ([2000, ...)) stays as it is
  assert.deepEqual([...renormPos(at, pos, [1000], [2000])], [0, 100, 0, 100, 45, 55, 45, 55]);
  assert.deepEqual([...renormPos(at, pos, [2000], [])], [0, 100, 0, 100, 0, 100, 0, 100]);
});

test('marker list: sorted, one per time, moves and removes', () => {
  let l = addMark([], 2000); l = addMark(l, 1000); l = addMark(l, 2000);
  assert.deepEqual(l, [1000, 2000]);
  assert.deepEqual(moveMark(l, 2000, 500), [500, 1000]);
  assert.deepEqual(removeMark(l, 1000), [2000]);
  assert.deepEqual(normRenorm([3, 'x', null, 1, 3, NaN]), [1, 3]);
  assert.deepEqual(normRenorm(undefined), []);
});

// the composed run: the sidecar's own points and a channel of the run's own both re-normalized
const pairs = [], primary = [];
for (let t = 0; t < 4000; t += dt) pairs.push([Math.round(t), (t < 2000 ? 1 : 0.1) * Math.sin((2 * Math.PI * t) / 500)]);
for (let k = 0; k < 16; k++) primary.push({ at: 125 + k * 250, pos: k < 8 ? (k % 2 ? 0 : 100) : k % 2 ? 45 : 55 });
const run = makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext' }, params: { primary: 'auto' }, range: { start: 0, end: 4000 }, roi: null,
  result: { samples: pairs.map(([t]) => [t, 0.5]), points: primary, scenes: [{ start_ms: 0, end_ms: 4000, sign: 1 }], channels: { g: pairs } }, frames: newFrames(), runs: [] });
const span = (p, a, b) => { const v = [...p.pos].filter((_, i) => p.at[i] > a && p.at[i] < b); return Math.max(...v) - Math.min(...v); };

test('channelPatch: the sidecar\'s points and the run\'s own channel split at the marker', () => {
  assert.ok(span(channelPatch(run, 'primary').points0, 2000, 4000) <= 10);
  assert.ok(span(channelPatch(run, 'primary', {}, [], { renorm: [2000] }).points0, 2000, 4000) >= 99);
  assert.ok(span(channelPatch(run, 'g').points0, 2100, 3900) < 25);
  assert.ok(span(channelPatch(run, 'g', {}, [], { renorm: [2000] }).points0, 2100, 3900) >= 90);
});

test('saved with the project; an old project opens with none', () => {
  const d = { axes: {}, shots: [], marks: [], fx: [], renorm: [1500, 300], project: { path: null, extra: {} } };
  const pd = projectDoc(d);
  assert.deepEqual(pd.extra.renorm, [1500, 300]);
  assert.deepEqual(appDocFrom({ ...pd, meta: { version: 5 } }).renorm, [300, 1500]);
  assert.deepEqual(appDocFrom({ extra: {}, meta: { version: 5 } }).renorm, []);
  assert.equal(projectDoc({ ...d, renorm: [] }).extra.renorm, undefined);
});

// the store: add / drag / remove are one undo step each, and the played script follows
const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, TR, C;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  TR = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  C = (await server.ssrLoadModule('/src/features/tracking/commands.js')).default;
});
after(() => server?.close());

test('store: add, move, remove, undo; the script plays the split range', async () => {
  const { docT } = await import('./timeline-fixtures.mjs');
  const SH = [{ start_ms: 0, end_ms: 4000, tags: ['handjob'] }];
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, ...docT(SH), ghosts: [], project: { path: 'C:/videos/renorm.pawproj' } }, keys: false, commands: C }), tr = TR.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  tr.job = async (label) => (label !== 'track' ? { canceled: true } : { result: { samples: pairs.map(([t]) => [t, 0.5]), points: primary, scenes: [{ start_ms: 0, end_ms: 4000, sign: 1 }], channels: {}, notes: [] } });
  const id = (await tr.runTrack({ id: 'tapnext_points', name: 'TAPNext', params: [] }, { start: 0, end: 4000 }, { axis: 'auto' }, null, [], { replace: true })).run.id;
  const settle = () => { tr.flipPreview = { run: '-', list: [] }; tr.dropPreviews(); };
  const pts = () => { const g = tr.ghost(id).script; return { at: g.map((p) => p.at), pos: g.map((p) => p.pos) }; };
  const before = span(pts(), 2100, 3900);
  assert.ok(before <= 10, `small side before: ${before}`);
  tr.addRenorm(2000); settle();
  assert.deepEqual(app.doc.renorm, [2000]);
  assert.ok(span(pts(), 2100, 3900) >= 90, `small side after: ${span(pts(), 2100, 3900)}`);
  tr.moveRenorm(2000, 2500); settle();
  assert.deepEqual(app.doc.renorm, [2500]);
  tr.removeRenorm(2500); settle();
  assert.deepEqual(app.doc.renorm, []);
  app.undo(); settle();
  assert.deepEqual(app.doc.renorm, [2500]);
  app.undo(); settle();
  assert.deepEqual(app.doc.renorm, [2000]);
  app.undo(); settle();
  assert.deepEqual(app.doc.renorm, []);
  assert.ok(span(pts(), 2100, 3900) <= 10, 'undo plays the old range again');
});

// the strip's marker drag (the real-window walk is dev/runranges-check.mjs's kind; this pins what it rests on)
test('strip: a marker drag is held by the strip, scrubs, Esc puts it back, release is one move', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/features/tracking/RunRangeStrip.svelte', import.meta.url), 'utf8');
  const drag = src.slice(src.indexOf('function rnDown'), src.indexOf('const rnItems'));
  const held = src.slice(src.indexOf('function hold('), src.indexOf('$effect(() => () => holding?.())'));
  assert.ok(drag.length > 0 && held.length > 0);
  assert.match(src, /\{#each rnShown as t, j \(j\)\}/, 'keyed by index: the element stays while its time moves');
  assert.match(drag, /hold\(e, markerDrag\(/, 'the strip holds the pointer (A1: one hold for every strip drag); what the drag does: strip-drags.test.mjs');
  assert.match(held, /el\.setPointerCapture\(/);
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) assert.match(held, new RegExp(`addEventListener\\('${ev}'`), ev);
  assert.match(held, /beginDrag\(cancel\)/, 'Esc cancels (interact.js beginDrag)');
  assert.match(src, /\$effect\(\(\) => \(\) => holding\?\.\(\)\)/, 'the strip going away ends the drag');
  assert.match(src, /contextMenu\(\(\) => \{ tl\.renorm = t; return rnItems\(t\); \}\)/, 'right-click selects it and opens its menu (call 3)');
  assert.match(src.slice(src.indexOf('const rnItems')), /'Remove the marker'[^\n]*tr\.removeRenorm\(t\)/, 'the menu removes it');
  assert.match(src, /renormItem\(tr, t\),/, 'Re-normalize here on a range\'s menu');
});

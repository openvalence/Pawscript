// paw-7p1h: a Flatten over more than one action run: its off piece is dropped as an orphan by the RangeOverlay effect
// (dropOrphans on mount / any shots or marks write) and Autorange ranges the flattened points again.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript } from '../src/lib/finish.js';
import { docT } from './timeline-fixtures.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, R, T, RD;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  R = await server.ssrLoadModule('/src/features/timeline/commands-range.js');
  T = await server.ssrLoadModule('/src/features/timeline/state.svelte.js');
  RD = await server.ssrLoadModule('/src/features/timeline/read.js');
});
after(() => server?.close());

// test/finish.test.mjs's setup: three 20 s anal scenes, each its own base mark (so three action runs)
const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const sc = (a, b, tags) => ({ start_ms: a, end_ms: b, tags });
const PEN = ['anal', 'penetration'];
const scenes = [sc(0, 20000, PEN), sc(20000, 40000, PEN), sc(40000, 60000, PEN)];
const base = strokes(0, 60000);

test('Flatten over scenes 2-3 (two action runs): what plays stays as flattened after the overlay\'s orphan cleanup', () => {
  const app = M.createMockApp({ doc: { axes: { stroke: base }, ...docT(scenes), fx: [], finish: { autorange: true } }, keys: false });
  const toasts = []; app.toast = (m, k) => toasts.push([k, m]);
  T.bindApp(app);
  console.log('action runs', JSON.stringify(RD.actionRuns(app.doc.timeline)));
  const want = finalScript(app.doc, 'stroke', app.finishEnv());
  R.flatten(app, { t0: 25000, t1: 45000 });
  console.log('bands after Flatten', JSON.stringify(app.doc.finish.bands.map((b) => [b.t0, b.t1, !!b.off])));
  const flat = finalScript(app.doc, 'stroke', app.finishEnv());
  const n = app.history.entries.length;
  // RangeOverlay.svelte:181 $effect body (runs on mount and on every shots / marks change)
  const dropped = R.dropOrphans(app);
  const now = finalScript(app.doc, 'stroke', app.finishEnv());
  const at = (s, t) => s.find((p) => p.at === t)?.pos;
  const diffs = now.filter((p) => p.at >= 20000 && p.at < 60000 && at(flat, p.at) !== undefined && at(flat, p.at) !== p.pos);
  console.log('dropped', dropped, '| bands now', JSON.stringify(app.doc.finish.bands), '| toasts', toasts, '| undo steps added', app.history.entries.length - n);
  console.log('points changed in the flattened span:', diffs.length, 'e.g.', diffs.slice(0, 4).map((p) => `${p.at}: ${at(flat, p.at)} -> ${p.pos}`));
  assert.equal(dropped, 0, 'the Flatten piece is not an orphan');
  assert.equal(diffs.length, 0, 'what plays did not change');
});

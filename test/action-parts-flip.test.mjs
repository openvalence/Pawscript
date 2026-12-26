// paw-t09g: F on a shot with two actions, through the real store: the whole shot turns, on both sides of where the action changes; on a
// split run only the piece it was pressed on; and a re-track keeps either.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { base } from './timeline-fixtures.mjs';
import { runOf, N, T as MS, stroke, wander } from './fusion-synth.mjs';
import { normMarks } from '../src/features/timeline/marks.js';
import { pathOfAct } from '../src/features/timeline/paths.js';

let server, M, TR;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  TR = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const CUT = 9000, END = 20000, S = Array.from({ length: N }, (_, i) => stroke(i)), at = (ms) => S[Math.min(N - 1, Math.round((ms * 30) / 1000))];
/** The mouth strokes, then the hips; the tracker's own points say little (sign: which way up its signal and parts come). */
function answer(sign) {
  const [r1, r2, h] = [1, 2, 3].map((k) => wander(200 + k, 1300)), A = (i) => 0.05 * S[i] * (MS[i] < CUT ? 1 : 0.4), B = (i) => 0.05 * S[i] * (MS[i] < CUT ? 0.4 : 1);
  const r = runOf({ c1_head: { at: (i) => [0.45 + 0.01 * r1[i], 0.4 - A(i)] }, c1_hips: { at: (i) => [0.3 + 0.01 * r1[i], 0.62 + 0.006 * h[i]] }, c2_penis: { at: (i) => [0.5 + 0.008 * r2[i], 0.52 + (MS[i] < CUT ? 0 : B(i))] }, c2_hips: { at: (i) => [0.55 + 0.008 * r2[i], 0.72 + B(i)] } }, { pair: (i) => 0.5 + 0.5 * sign * S[i] });
  const points = []; for (let i = 1; i < N - 1; i++) if ((S[i] - S[i - 1]) * (S[i + 1] - S[i]) < 0) points.push({ at: MS[i], pos: 50 + 40 * sign * S[i] });
  return { samples: MS.map((t, i) => [t, 0.5 + 0.4 * sign * S[i]]), points, scenes: [{ start_ms: 0, end_ms: END, sign: 1 }], notes: [], params: { primary: 'who_pair_proj' },
    channels: Object.fromEntries(Object.entries(r.channels).map(([k, c]) => [k, Array.from(c.t, (t, j) => [t, c.v[j]])])) };
}
const act = (id, t0) => base(id, t0, { path: pathOfAct(id) }), TAP = { id: 'tapnext_points', name: 'TAPNext++', params: [] };
function open() {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), shots: [{ start_ms: 0, end_ms: END, derive: { source: 'fused' } }], marks: normMarks([act('MO1', 0), act('AN1', CUT)]), axes: { stroke: [] }, ghosts: [], runRanges: [] }, keys: false }), tr = TR.trackingFor(app), a = { app, tr, next: null };
  app.loadBlocks({}); tr.openVideo(app.doc.media?.path || null); app.toast = () => {};
  tr.job = async (label) => (label === 'track' ? { result: structuredClone(a.next) } : { canceled: true });
  return a;
}
const track = async (a, sign) => { a.next = answer(sign); const r = await a.tr.runTrack(TAP, { start: 0, end: END }, {}, null, [], { replace: true }); a.tr.syncShelf(); return r.run.id; };
const heard = (a, t0, t1) => { const p = a.tr.liveOf('stroke').script.filter((q) => q.at >= t0 && q.at < t1), r = p.reduce((s, q) => s + (q.pos - 50) * at(q.at), 0) / Math.max(1, p.length); return Math.abs(r) < 8 ? 0 : Math.sign(r); };
const both = (a) => [heard(a, 0, CUT - 500), heard(a, CUT + 500, END)];
const F = (a, t) => { a.app.player.seek(t); assert.ok(a.tr.flipAtPlayhead()); };

test('F turns both actions of the shot, wherever in it the playhead is; a re-track keeps it', async () => {
  for (const t of [3000, 15000]) {
    const a = open(), id = await track(a, 1), was = both(a);
    assert.ok(a.tr.run(id).channels.fused, 'the fused signal plays');
    assert.ok(was[0] && was[0] === was[1], `one direction: ${was}`);
    F(a, t); assert.deepEqual(both(a), was.map((x) => -x), `F at ${t}`);
    for (const sign of [1, -1]) { await track(a, sign); assert.deepEqual(both(a), was.map((x) => -x), `tracked again, the signal ${sign}`); }
  }
});

test('a run split where the action changes: F turns only the piece it is pressed on; a re-track keeps it', async () => {
  const a = open(), id = await track(a, 1), [w] = both(a);
  assert.ok(a.tr.splitRun(id, CUT));
  assert.deepEqual(both(a), [w, w], 'a split alone changes nothing');
  F(a, 15000); assert.deepEqual(both(a), [w, -w]);
  await track(a, -1); assert.deepEqual(both(a), [w, -w], 'tracked again');
});

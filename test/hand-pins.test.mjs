// paw-v45s: "points always win". A point the owner placed (a Nudge / Patch, edit.asModifiers) plays and exports where it was
// dropped: Autorange, the joins and the modifiers after it in the finishing chain (lib/finish.js) pass it through unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalScript } from '../src/lib/finish.js';
import { handScript } from '../src/lib/hand.js';
import { fromScenes } from './timeline-fixtures.mjs';

const strokes = (t0, t1, half = 400, lo = 20, hi = 80) => { const s = []; let k = 0; for (let t = t0; t < t1; t += half) s.push({ at: t, pos: k++ % 2 ? hi : lo }); return s; };
const sc = (a, b, tags) => ({ start_ms: a, end_ms: b, tags });
const PEN = ['anal', 'penetration'];
const scenes = [sc(0, 20000, PEN), sc(20000, 40000, PEN), sc(40000, 60000, PEN)];
const raw = strokes(0, 60000);

test('Autorange passes a Patch point and a Nudged turn through unchanged; the rest is ranged', () => {
  const fx = [
    { id: 'p', kind: 'patch', t0: 10000, t1: 10800, params: { pts: [{ at: 10400, pos: 90 }], a0: 20, a1: 20 } },
    { id: 'n', kind: 'nudge', t0: 29000, t1: 31000, params: { at: 30000, dms: 0, dpos: -15 } },
  ];
  const hand = handScript(raw, fx);
  assert.equal(hand.find((p) => p.at === 10400).pos, 90);
  const nudged = hand.find((p) => p.at === 30000).pos;
  assert.equal(nudged, raw.find((p) => p.at === 30000).pos - 15);
  const doc = { axes: { stroke: hand }, scenes, timeline: fromScenes(scenes), fx, finish: { autorange: true } };
  const off = finalScript({ ...doc, finish: { autorange: false } }), on = finalScript(doc);
  assert.notDeepEqual(on.map((p) => p.pos), off.map((p) => p.pos), 'the pass does range the script');
  assert.equal(on.find((p) => p.at === 10400).pos, 90, 'the patched point where it was dropped');
  assert.equal(on.find((p) => p.at === 30000).pos, nudged, 'the nudged turn where it was dropped');
});

test('store: Autorange on, a dragged point exports where it was dropped; Bake keeps it once (the Nudge stays live: Unbake keeps the touch)', async () => {
  const { fileURLToPath } = await import('node:url');
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const M = await server.ssrLoadModule('/dev/mock-app.js'), T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js'), F = await server.ssrLoadModule('/src/lib/finish.js');
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [{ id: 'run1', name: '#1', color: 'red', visible: true, script: raw, source: { kind: 'tracker' } }], shots: scenes.map(({ tags, ...s }) => s), fx: [], plan: [], loops: [], runRanges: [{ id: 'r', run: 'run1', t0: 0, t1: 60000, layer: 0 }], finish: { autorange: true } }, keys: false, backend: M.mockBackend() });   // eslint-disable-line no-unused-vars
    app.toast = () => {};
    const tr = T.trackingFor(app), s = app.script, at = 22000, was = s.find((p) => p.at === at).pos;
    app.edit('Move point', 'stroke', s.map((p) => (p.at === at ? { at, pos: was - 15 } : p)));
    assert.ok(app.doc.fx.some((e) => e.kind === 'nudge' || e.kind === 'patch'), 'a hand modifier');
    const fin = F.finalOf(app), pos = fin.find((p) => p.at === at).pos;
    assert.equal(pos, was - 15, 'exported where it was dropped');
    assert.ok(tr.bake({ shots: [1] }) > 0);
    assert.ok(app.doc.axes.stroke.length, 'baked');
    assert.deepEqual(F.finalOf(app), fin, 'Bake changes nothing that plays (the touch applied once)');
    tr.unbake({ shots: [1] });
    assert.equal(F.finalOf(app).find((p) => p.at === at).pos, was - 15, 'Unbake: the run plays again, the touch on it');
  } finally { await server.close(); }
});

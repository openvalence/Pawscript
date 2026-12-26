// paw-7p1h: Flatten with a range marks the effect on the neighboring shot baked without writing its points.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markBaked } from '../src/lib/fx.js';
import { fileURLToPath } from 'node:url';
const withVite = async (fn) => {
  const { createServer } = await import('vite');
  const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try { return await fn((p) => server.ssrLoadModule(p)); } finally { await server.close(); }
};

test('markBaked: an effect only touching the range edge is not baked', () => {
  const A = { id: 'A', kind: 'offset', t0: 5000, t1: 10000, params: { amount: -18 } };
  const B = { id: 'B', kind: 'offset', t0: 10000, t1: 15000, params: { amount: -18 } };
  const r = markBaked([A, B], { t0: 5000, t1: 10000 });
  console.log(JSON.stringify(r.map((e) => [e.id, !!e.baked])));
  assert.equal(!!r.find((e) => e.id === 'B').baked, false, 'B baked although it is outside the flattened span');
});

test('flatten(app, shot 2 range): shot 3 effect keeps playing', async () => {
  await withVite(async (load) => {
    const M = await load('/dev/mock-app.js'), C = await load('/src/features/timeline/commands-range.js'), F = await load('/src/lib/finish.js');
    const stroke = []; let k = 0; for (let t = 0; t < 20000; t += 400) stroke.push({ at: t, pos: k++ % 2 ? 80 : 20 });
    const shots = [{ start_ms: 0, end_ms: 5000 }, { start_ms: 5000, end_ms: 10000 }, { start_ms: 10000, end_ms: 15000 }, { start_ms: 15000, end_ms: 20000 }];
    const A = { id: 'A', kind: 'offset', t0: 5000, t1: 10000, params: { amount: -18 } };
    const B = { id: 'B', kind: 'offset', t0: 10000, t1: 15000, params: { amount: -18 } };
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), axes: { stroke }, activeAxis: 'stroke', ghosts: [], shots, fx: [A, B], plan: [], loops: [], runRanges: [], finish: { autorange: false } }, keys: false, backend: M.mockBackend() });
    app.toast = (m) => console.log('toast:', m);
    const before = F.finalOf(app);
    const sh3 = (s) => s.filter((p) => p.at > 11000 && p.at < 14000).map((p) => `${p.at}:${p.pos}`).join(' ');
    console.log('shot3 before:', sh3(before));
    C.flatten(app, { t0: 5000, t1: 10000 });
    const after = F.finalOf(app);
    console.log('fx after:', JSON.stringify(app.doc.fx.map((e) => [e.id, !!e.baked])));
    console.log('shot3 after :', sh3(after));
    assert.equal(sh3(after), sh3(before), 'what plays on shot 3 changed after flattening shot 2');
  });
});

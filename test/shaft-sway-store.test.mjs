// paw-wc45: the shaft's sway stored with the run (tracking store withSway): a run that lands or loads gets sem_<name>_sway /
// _sway_conf against each scene's corrected axis, they survive a .pawruns round trip, a run from before gets them on load, a
// correction's commit refreshes them. Synthetic run (the shaft-geom fixture's story); the store through vite's SSR transform.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { channelOf } from '../src/lib/runs.js';
import { encodeRuns, decodeRuns } from '../src/lib/runs-file.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, TS;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  TS = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());


const A = 16 / 9, FPS = 30, N = 120, T = Array.from({ length: N }, (_, i) => Math.round((i * 1000) / FPS));
const ANG = (-40 * Math.PI) / 180, U = [Math.cos(ANG), Math.sin(ANG)], NRM = [-U[1], U[0]], LF = 0.3, W = 0.06;
const E = [0.62 * A, 0.38];   // the entry (square units), fixed
const vis = (t) => 0.6 + 0.3 * Math.cos((2 * Math.PI * t) / 1000);
const baseSq = (t) => [E[0] - vis(t) * LF * U[0], E[1] - vis(t) * LF * U[1]];
const norm = (p) => [p[0] / A, p[1]];
const glitch = (i) => i % 6 === 3;
const deg = (r) => (r * 180) / Math.PI, wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** The run: frames with members (ids), stored channels. o: {noFrames, noOwn, drop: (i) => bool (members hidden),
 *  storedGap: (i) => bool (no stored entry / base), allVis (every member visible: every frame is a reference frame)}. */
function makeRun(o = {}) {
  const pts = T.map((t, i) => {
    const b = baseSq(t), out = [], add = (p, v, id) => out.push([+(p[0] / A).toFixed(4), +p[1].toFixed(4), v ? 1 : 0, -1, 0, id]);   // rounded as the sidecar sends them
    for (const f of [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95]) for (const a of [-0.3, 0.3]) {
      const p = [b[0] + f * LF * U[0] + a * W * NRM[0], b[1] + f * LF * U[1] + a * W * NRM[1]];
      add(p, (o.allVis || f < vis(t)) && !o.drop?.(i), 1);
    }
    if (!o.noOwn) {
      for (const d of [-0.01, 0.01]) add([b[0] - 0.02 * U[0] + d, b[1] - 0.02 * U[1]], true, 2);   // the sheath, at the base
      for (const d of [-0.02, 0, 0.02]) add([b[0] - 0.04 + d, b[1] + 0.045], true, 3);            // the Top's hips: off the base
    }
    for (const d of [-0.01, 0.01]) add([E[0] + 0.03, E[1] + d], true, 4);                          // the Bottom's anus
    return out;
  });
  const ch = (f) => channelOf(T.map((t, i) => { const v = f(t, i); return [t, v === v && v != null ? v : null]; }));
  const sg = o.storedGap || (() => false);
  const ent = (t, i) => { const b = baseSq(t), L = vis(t) * LF, a = glitch(i) ? ANG - Math.PI / 6 : ANG; return norm([b[0] + L * Math.cos(a), b[1] + L * Math.sin(a)]); };
  const channels = {
    sem_c2_penis_len: ch((t, i) => (sg(i) ? NaN : vis(t))), sem_c2_penis_in: ch((t, i) => (sg(i) ? NaN : 1 - vis(t))), sem_c2_penis_in_conf: ch((t, i) => (sg(i) ? 0 : 1)),
    sem_c2_penis_bx: ch((t, i) => (sg(i) ? NaN : norm(baseSq(t))[0])), sem_c2_penis_by: ch((t, i) => (sg(i) ? NaN : baseSq(t)[1])),
    sem_c2_penis_ex: ch((t, i) => (sg(i) ? NaN : ent(t, i)[0])), sem_c2_penis_ey: ch((t, i) => (sg(i) ? NaN : ent(t, i)[1])),
    sem_c2_penis_w: ch((t, i) => (sg(i) ? NaN : W)), sem_c2_penis_knot: ch(() => NaN),
    sem_c1_anus_x: ch(() => E[0] / A + 0.03 / A), sem_c1_anus_y: ch(() => E[1]),
  };
  const groups = { sem_c2_penis: { id: 1 }, ...(o.noOwn ? {} : { sem_c2_sheath: { id: 2 }, sem_c2_hips: { id: 3 } }), sem_c1_anus: { id: 4 } };
  return { id: 'run1', channels, range: { start: 0, end: 4000 }, flips: [],
    scenes: [{ start_ms: 0, end_ms: 4000, sign: 1, groups, shaft: { c2_penis: { source: 'sam', full: 'seen', l_full_w: 5, members: 20 } } }],
    ...(o.noFrames ? {} : { frames: { t: T, v: T.map(() => 0), ov: pts.map((p) => ({ pts: p })) } }) };
}

// + a third receiving point per frame (the sway needs three), and what the runs file stores of any run
function runOf() {
  const r = makeRun();
  r.frames.ov.forEach((o) => o.pts.push([+((E[0] + 0.03) / A).toFixed(4), +(E[1] + 0.02).toFixed(4), 1, -1, 0, 4]));
  return { ...r, samples: { t: [], v: [] }, points: { at: [], pos: [] }, points0: { at: [], pos: [] }, points0Primary: { at: [], pos: [] }, confidence: { t: [], v: [] } };
}
function open() {
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), project: { path: 'C:/v/a.pawproj' }, shots: [{ start_ms: 0, end_ms: 4000 }] }, keys: false });
  app.loadBlocks({});
  return { app, tr: TS.trackingFor(app) };
}

test('a run gets its shaft\'s sway channels; they survive a .pawruns round trip; a run from before gets them; a run without a shaft does not', () => {
  const { tr } = open(), r0 = runOf();
  assert.ok(!r0.channels.sem_c2_penis_sway, 'a run from before sway');
  const r = tr.withSway(r0), v = r.channels.sem_c2_penis_sway, c = r.channels.sem_c2_penis_sway_conf;
  assert.ok(v && c && v.t.length > 100, 'both channels, over the scene');
  const ok = Array.from(v.v).filter(Number.isFinite);
  assert.ok(ok.length > 100 && ok.every((x) => x >= 0 && x <= 1), `0..1 where read (${ok.length})`);
  const back = decodeRuns(encodeRuns([r]))[0];
  assert.ok(back.channels.sem_c2_penis_sway && back.channels.sem_c2_penis_sway.t.length === v.t.length, 'saved and read back');
  assert.ok(Math.abs(back.channels.sem_c2_penis_sway.v[50] - v.v[50]) < 1e-3);
  const plain = runOf(); plain.scenes = [{ ...plain.scenes[0], shaft: {} }];
  assert.equal(tr.withSway(plain), plain, 'no shaft: the run unchanged');
});

test('a correction turns the axis: the sway is measured against the corrected one', () => {
  const { app, tr } = open(), r = runOf();
  const before = tr.withSway(r).channels.sem_c2_penis_sway.v[60];
  app.doc.shots = [{ start_ms: 0, end_ms: 4000, derive: { shaft: { fix: [{ t: 0, da: 0.6 }] } } }];
  const after = tr.withSway(r).channels.sem_c2_penis_sway.v[60];
  assert.ok(Number.isFinite(before) && Number.isFinite(after) && Math.abs(after - before) > 0.01, `${before} -> ${after}`);
});

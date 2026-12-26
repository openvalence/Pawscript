// paw-2lwvl: his edits on a shot that plays flow's timing. A setting flow cannot act on (flow-timing.js PINS) puts the shot on
// Track's timing in the same undo step, with a toast saying why; Undo gives flow back. Picking Flow timing over such a setting
// plays flow and the toast says the setting waits. The Detail he sets dresses flow's turns and keeps flow.
// Dec 17 (the owner's Size chips flipped shot 11 between flow and Track's timing on every click): the move to Track's timing is
// written as the shot's source (what it plays there), so it stays put until he picks Flow or resets the shot; a Flow pick he made
// stays when he edits a setting (the toast said the setting waits for Fused).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun, newFrames } from '../src/lib/runs.js';
import { CASES } from '../experiments/anchors/measure.mjs';
import { docT } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

const run0 = CASES.flipStart();
// its painted groups without their health record (sem_*_n): where Smart fuses groups he painted that Track keeps, the shot plays
// Track's timing (paw-bi9gx), and these tests are about a shot that plays flow
const all = Object.fromEntries(Object.entries(run0.channels).map(([k, c]) => [k, Array.from(c.t, (t, i) => [t, c.v[i] === c.v[i] ? c.v[i] : null])]));
const chans = Object.fromEntries(Object.entries(all).filter(([k]) => !k.endsWith('_n')));
const flow = [];
for (let t = 250, k = 0; t < 19800; t += 500, k++) flow.push({ at: t, pos: k % 2 ? 80 : 20 });

// two: two shots (0-10 s, 10-20 s) on a run of two scenes
function open(two = false) {
  const cut = two ? [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }] : [{ start_ms: 0, end_ms: 20000 }];
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT(cut.map((s) => ({ ...s, tags: ['penetration'] }))), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  const ts = Object.values(chans)[0].map(([t]) => t);
  const run = makeRun({ n: 7, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: { axis: 'auto', box_seed: 'grid' }, range: { start: 0, end: 20000 }, roi: null,
    result: { samples: ts.map((t) => [t, 0.5]), points: [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }], scenes: cut.map((s) => ({ ...s, sign: 1 })), channels: chans, notes: [], flow }, frames: newFrames(), runs: [] });
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id);
  cut.forEach((_, i) => { tr.linkScene(i, run.id, 'primary'); tr.setDerive(i, { smart: true }, { run: run.id }); });
  const toasts = [];
  app.toast = (m) => toasts.push(String(m));
  // effects do not run under vite's SSR transform: the runs recompose as the app's $effect would (dropPreviews, keys cleared)
  const settle = () => { tr.flipPreview = []; tr.dropPreviews(); };   // a preview set: dropPreviews recomposes every run
  const src = () => (settle(), tr.shotSource(tr.run(run.id), 0));
  assert.equal(src(), 'flow', 'a plain Track shot plays flow');
  return { app, tr, id: run.id, toasts, src, settle };
}

const EDITS = {
  strokes: (a) => a.tr.setStrokes(0, { minStroke: 0.1 }, { id: a.id }),
  cam: (a) => a.tr.setSignalCam({ mode: 'off' }),
  axis: (a) => a.tr.setDerive(0, { axis: { mode: 'vertical' } }, { run: a.id }),
  against: (a) => a.tr.setAgainst('sem_c1_head', a.id),
  held: (a) => a.tr.setHeld(0, false),
  shaft: (a) => a.tr.setDerive(0, { shaft: { out: 3000 } }, { run: a.id }),
  fuse: (a) => a.tr.setFuse(0, { pad: { x: 0.5, y: 0 } }, { run: a.id }),
  smart: (a) => a.tr.setSmart(0, false),
};

for (const [kind, edit] of Object.entries(EDITS)) {
  test(`${kind} set on a flow shot: Track's timing in the same undo step, a toast says why, Undo gives flow back`, () => {
    const a = open(), n = a.app.history.index;
    edit(a);
    assert.notEqual(a.src(), 'flow', kind);
    assert.match(a.toasts.join('\n'), kind === 'smart' ? /Fusion's timing now, because Smart stroke is off/ : /Fusion's timing (now|plays here now), because flow timing can't use (its )?/, a.toasts.join('\n'));
    assert.equal(a.app.history.index, n + 1, "one undo step");
    a.app.undo();
    assert.equal(a.src(), 'flow', `${kind}: undo`);
  });
}

test('a Flow timing pick stays when he edits a setting: flow plays, and the toast says the setting waits for Fused', () => {
  const a = open();
  a.tr.setSource('flow', a.id);
  a.settle();
  assert.equal(a.tr.shotDerive(0, a.id).source, 'flow');
  a.toasts.length = 0;
  a.tr.setStrokes(0, { minMs: 200 }, { id: a.id });
  assert.equal(a.tr.shotDerive(0, a.id).source, 'flow');
  assert.equal(a.src(), 'flow');
  assert.match(a.toasts.at(-1), /Flow timing plays here and ignores the shot's stroke settings until you pick Fused/);
  a.tr.setStrokes(0, { minMs: 300 }, { id: a.id });
  assert.equal(a.src(), 'flow', 'every click: still flow');
  assert.match(a.toasts.at(-1), /until you pick Fused/, 'and it says so every time');
});

test("the owner's Size clicks (ott, comp, agc, own range, knots): one move to Track's timing, then it stays", () => {
  const a = open(), size = (range) => a.tr.setStrokes(0, { range }, { id: a.id, label: 'Size' });
  size('ott');
  assert.equal(a.src(), 'fused');
  assert.equal(a.tr.shotDerive(0, a.id).source, 'fused', "written as the shot's source: the source menu shows it");
  assert.match(a.toasts.at(-1), /^Shot 1 plays Fusion's timing now, because flow timing can't use its stroke settings\. It stays on Fusion's timing until you pick Flow timing as its source$/);
  a.toasts.length = 0;
  for (const r of ['compress', 'follow', undefined]) { size(r); assert.equal(a.src(), 'fused', String(r)); }
  a.tr.setStrokes(0, { level: 'off' }, { id: a.id });
  assert.equal(a.src(), 'fused');
  assert.deepEqual(a.toasts, [], 'no toast: the timing did not change');
  a.tr.setSource('flow', a.id);
  assert.equal(a.src(), 'flow', 'Flow in its source brings flow back');
});

test('Smart stroke still switches Fused / the channel once the shot is on Track\'s timing', () => {
  const a = open();
  a.tr.setSmart(0, false);
  assert.equal(a.src(), 'primary', 'Smart off: the link\'s channel, not Fused');
  a.tr.setSmart(0, true);
  assert.equal(a.src(), 'fused', 'Smart on: Fused, still Track\'s timing');
  a.tr.setStrokes(0, { range: 'ott' }, { id: a.id });
  a.tr.setSmart(0, false);
  assert.equal(a.src(), 'primary');
  a.tr.setSource('rel:sem_c1_hips:sem_c2_hips', a.id);
  a.tr.setSmart(0, true);
  assert.equal(a.src(), 'rel:sem_c1_hips:sem_c2_hips', 'a source he picked wins over Smart, as before');
});

test("the written source plays exactly what the setting played on Track's timing before", () => {
  const a = open();
  a.tr.setStrokes(0, { range: 'ott' }, { id: a.id });
  a.settle();
  const pts = () => JSON.stringify(a.tr.run(a.id).points), withSource = pts();
  const { source: _, ...d } = a.tr.shotDerive(0, a.id);   // eslint-disable-line no-unused-vars
  a.app.doc.shots = a.app.doc.shots.map((x) => ({ ...x, derives: { ...x.derives, [a.id]: d } }));
  a.settle();
  assert.equal(a.src(), 'fused', 'the pin alone: Track\'s timing');
  assert.equal(pts(), withSource);
});

test('picking Flow timing over a setting plays flow, and the toast says the setting waits for Fused', () => {
  const a = open();
  a.tr.setStrokes(0, { minMs: 200 }, { id: a.id });
  assert.equal(a.src(), 'fused');
  a.tr.setSource('flow', a.id);
  assert.equal(a.src(), 'flow');
  assert.match(a.toasts.at(-1), /Flow timing plays here and ignores the shot's stroke settings until you pick Fused/);
  a.tr.setSource('fused', a.id);
  assert.equal(a.src(), 'fused');
  assert.equal(a.tr.shotDerive(0, a.id).strokes.minMs, 200, 'kept all along');
});

test('Reset in Adjust drops the settings: flow again', () => {
  const a = open();
  a.tr.setDerive(0, { axis: { mode: 'vertical' } }, { run: a.id });
  assert.notEqual(a.src(), 'flow');
  a.tr.setDerive(0, null, { run: a.id });
  assert.equal(a.src(), 'flow');
});

test('a Detail he sets keeps flow and dresses its points', () => {
  const a = open(), pts = () => [...a.tr.run(a.id).points.at], before = pts();
  a.tr.setDetailAt(0, 'shot', { shape: 'hold', sens: 80 });
  assert.equal(a.src(), 'flow');
  assert.equal(a.toasts.length, 0, 'no toast: nothing changed timing');
  assert.notDeepEqual(pts(), before);
});

// paw-d9t29 (owner 2026-12-24: "anchors don't work on flow timing"): flow's turns go onto them, and the shot stays on flow
test('an anchor on a shot that plays flow: its turn goes onto the frame, flow keeps playing, no toast about Fused', () => {
  for (const picked of [false, true]) {
    const a = open(), P = () => { a.settle(); const p = a.tr.run(a.id).points; return Array.from(p.at, (t, k) => [t, Math.round(p.pos[k])]); };
    if (picked) a.tr.setSource('flow', a.id);
    const P0 = P(), [t, pos] = P0.find(([x, y]) => x > 3000 && y < 50), end = Math.round(t + 130);
    assert.ok(pos > 0);
    a.toasts.length = 0;
    a.tr.anchorAt(0, end);
    assert.equal(a.src(), 'flow', `picked ${picked}`);
    const P1 = P(), hit = P1.find(([x]) => Math.abs(x - a.tr.anchors[0].ms) <= 1);
    assert.equal(hit?.[1], pos, `the turn at ${t} is on ${a.tr.anchors[0].ms}, as deep as it was`);
    assert.ok(!P1.some(([x]) => x === t), 'and no longer where it was');
    assert.doesNotMatch(a.toasts.join('\n'), /Fused|timing/);
    a.tr.anchorAt(0, end);
    assert.deepEqual(P(), P0, 'taken off: as before');
    a.tr.anchorAt(100, t);
    assert.equal(P().find(([x]) => Math.abs(x - t) <= 20)[1], 100 - pos, 'a top on a deep turn: the shot turns over, its depths with it');
    a.tr.anchorAt(100, t);
    // the depth pair says fully in as well
    a.tr.depthAt('hilt', end);
    assert.equal(P().find(([x]) => Math.abs(x - a.tr.anchors[0].ms) <= 1)?.[1], 0);
    a.tr.depthAt('hilt', end);
    assert.deepEqual(P(), P0);
  }
});

test("taking the last pin off keeps Track's timing (no flip back); Reset gives flow back, and a quiet toast says so", () => {
  const OFF = {
    'stroke settings off again': (a) => { a.tr.setStrokes(0, { minStroke: 0.1 }, { id: a.id }); return () => a.tr.setStrokes(0, { minStroke: null }, { id: a.id }); },
    'measured against camera again': (a) => { a.tr.setAgainst('sem_c1_head', a.id); return () => a.tr.setAgainst('camera', a.id); },
  };
  for (const [kind, set] of Object.entries(OFF)) {
    const a = open(), off = set(a);
    assert.notEqual(a.src(), 'flow', kind);
    a.toasts.length = 0;
    off();
    assert.notEqual(a.src(), 'flow', kind);
    assert.doesNotMatch(a.toasts.join('\n'), /flow timing/, `${kind}: ${a.toasts.join(' | ')}`);
  }
  const a = open();
  a.tr.setStrokes(0, { minStroke: 0.1 }, { id: a.id });
  a.toasts.length = 0;
  a.tr.setDerive(0, null, { run: a.id });
  assert.equal(a.src(), 'flow', 'Reset');
  assert.match(a.toasts.join('\n'), /^Shot 1 plays flow timing again$/m);
});

test('paw-7zm: measured against a part is refused, with a toast, where the source is a pair (it keeps its own); a single part takes it', () => {
  const a = open();
  assert.ok(a.tr.setSource('rel:sem_c1_hips:sem_c2_hips', a.id));
  const n = a.app.history.index, before = JSON.stringify(a.tr.shotDerive(0, a.id));
  assert.equal(a.tr.setAgainst('sem_c1_head', a.id), false, 'shot');
  assert.equal(JSON.stringify(a.tr.shotDerive(0, a.id)), before);
  assert.equal(a.app.history.index, n, 'nothing written');
  assert.match(a.toasts.join('\n'), /A pair is measured against its second part/);
  assert.deepEqual(a.tr.againstFixed(a.tr.run(a.id)), { a: 'sem_c1_hips', b: 'sem_c2_hips' });
  assert.ok(a.tr.setAgainst('none', a.id), 'none still applies');
  assert.ok(a.tr.setSource('sem_c1_hips_proj', a.id) && a.tr.setAgainst('sem_c1_head', a.id), 'a single part takes a part');
});

// paw-bi9gx: the Track toast says where his painted parts kept Track's timing, from the compose's own decision (paintKept)
test('a Track where Smart fuses his painted parts that Track keeps: the toast says they keep Track\'s timing; flow elsewhere says nothing', async () => {
  const land = async (ch) => {
    const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT([{ start_ms: 0, end_ms: 20000, tags: ['penetration'] }]), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
    app.loadBlocks({});
    tr.openVideo(app.doc.media?.path || null);
    const ts = Object.values(ch)[0].map(([t]) => t), toasts = [];
    tr.job = async (label) => (label === 'track' ? { result: { samples: ts.map((t) => [t, 0.5]), points: [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 20000, sign: 1 }], channels: ch, notes: [], flow } } : { canceled: true });
    app.toast = (m) => toasts.push(String(m));
    const id = (await tr.runTrack({ id: 'tapnext_points', name: 'TAPNext++', params: [] }, { start: 0, end: 20000 }, { axis: 'auto', box_seed: 'grid' }, null, [])).run.id;
    tr.flipPreview = []; tr.dropPreviews();
    return { src: tr.shotSource(tr.run(id), 0), toast: toasts.find((m) => m.includes('TAPNext')) || '' };
  };
  const kept = await land(all);
  assert.equal(kept.src, 'fused');
  assert.match(kept.toast, /your painted parts keep Fusion's timing/);
  const lost = await land(chans);
  assert.equal(lost.src, 'flow', 'no health record: not kept, flow');
  assert.doesNotMatch(lost.toast, /painted parts/);
});

// paw-bi9gx: a fresh Track that pins groups says which channels are his even when he painted none (an empty list), so its
// channels named with a character never fall to the rule for runs tracked before run.painted
test('a groups Track with nothing painted in range: run.painted is empty and the shot keeps flow', async () => {
  const app = M.createMockApp({ doc: { ...M.sampleDoc(), ...docT([{ start_ms: 0, end_ms: 20000, tags: ['penetration'] }]), ghosts: [] }, keys: false }), tr = T.trackingFor(app);
  app.loadBlocks({});
  tr.openVideo(app.doc.media?.path || null);
  const ts = Object.values(all)[0].map(([t]) => t);
  tr.job = async (label) => (label === 'track' ? { result: { samples: ts.map((t) => [t, 0.5]), points: [{ at: 100, pos: 0 }, { at: 19900, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 20000, sign: 1 }], channels: all, notes: [], flow } } : { canceled: true });
  const run = (await tr.runTrack({ id: 'tapnext_points', name: 'TAPNext++', params: [{ key: 'sem_groups' }] }, { start: 0, end: 20000 }, { axis: 'auto', box_seed: 'grid' }, null, [])).run;
  assert.deepEqual(tr.run(run.id).painted, []);
  tr.flipPreview = []; tr.dropPreviews();
  assert.equal(tr.shotSource(tr.run(run.id), 0), 'flow');
});

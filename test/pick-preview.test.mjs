// paw-t992h, the owner: "apply it when hovering as its more of a see and pick". A picker row the pointer is on (the source chip's,
// measured against's) plays as a preview (tracking previewPick) on the menu's shot only; nothing is written (document, undo);
// gone (the menu closed) the shot plays what it did; a click is setSource as before, one undo step.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { makeRun } from '../src/lib/runs.js';
import { sourceItems, peekOpts } from '../src/features/tracking/run-pickers.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

test('previewPick: the hovered source plays on the menu\'s shot only, writes nothing, and goes on close; a click is one undo step', async () => {
  const SHOTS = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }], TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', shots: SHOTS, fx: [], plan: [], loops: [] }, keys: false });
  app.settings.set('edit.asModifiers', false); app.toast = () => {};
  const tr = T.trackingFor(app);
  await tr.runsLoad;
  const sig = (t) => Math.sin((2 * Math.PI * t) / 900), other = (t) => Math.sin((2 * Math.PI * t) / 500);
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5 + 0.5 * sig(t)]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { sig: TS.map((t) => [t, sig(t)]), other: TS.map((t) => [t, other(t)]) } } });
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id);
  tr.links = SHOTS.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: run.id, channel: 'sig' }));
  tr.setChannel(run.id, 'sig');
  app.player.timeMs = 1000;   // the menu's shot: the first
  assert.equal(tr.sceneOf(tr.run(run.id)), 0);
  const script = () => app.liveOf('stroke').script, part = (a, b) => script().filter((p) => p.at >= a && p.at < b);
  const own0 = part(0, 4000), own1 = part(4000, 8000), shots = app.doc.shots, n = app.history.index;
  assert.ok(own0.length > 8 && own1.length > 8);

  tr.previewPick({ source: 'other' }, run.id);
  tr.setChannel(run.id, 'sig');   // composed with it (no effects under SSR: the app's $effect does this)
  assert.notDeepEqual(part(0, 4000), own0, 'the hovered pick plays on the menu\'s shot');
  assert.deepEqual(part(4000, 8000), own1, 'the other shot is untouched');
  assert.equal(tr.shotSource(tr.run(run.id), 0), 'other', 'the shot reads the hovered pick');
  assert.equal(app.doc.shots, shots, 'nothing written to the document');
  assert.equal(app.history.index, n, 'no undo step');

  tr.previewPick(null);   // the menu closed (or the pointer off the rows)
  tr.setChannel(run.id, 'sig');
  assert.equal(tr.derivePreview, null);
  assert.deepEqual(part(0, 4000), own0, 'closed: what was there plays again');

  // a drag's own preview is never taken away by a menu's null
  tr.setDerive(1, { source: 'other' }, { commit: false, run: run.id });
  tr.previewPick(null);
  assert.ok(tr.derivePreview, 'a drag preview stays');
  tr.cancelDerive();

  // hover then click: the preview goes, the pick is written once
  tr.previewPick({ source: 'other' }, run.id);
  tr.previewPick(null);
  tr.setSource('other', run.id, 'row');
  assert.equal(app.history.index, n + 1, 'one undo step');
  assert.equal(tr.shotDerive(0, run.id).source, 'other');
  app.undo();
  assert.equal(tr.shotDerive(0, run.id)?.source, undefined);

  // measured against, the same way: previewed, nothing written
  tr.previewPick({ against: 'none' }, run.id);
  assert.equal(tr.shotDerive(0, run.id).against, 'none');
  assert.equal(tr.shotDerive(1, run.id)?.against, undefined, 'the other shot keeps its own');
  tr.previewPick({ source: 'other' }, run.id);   // the next row: from what is written, not the last row's preview
  assert.equal(tr.shotDerive(0, run.id).against, undefined);
  tr.previewPick(null);
  assert.equal(app.history.index, n, 'no step from the previews (the click undone)');
});

test('pickedScript: what the source menu draws is what the hover plays, and drawing changes nothing', async () => {
  const SHOTS = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }], TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', shots: SHOTS, fx: [], plan: [], loops: [] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  await tr.runsLoad;
  const wave = (ms) => TS.map((t) => [t, Math.sin((2 * Math.PI * t) / ms)]);
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: TS.map((t) => [t, 0.5]), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { sig: wave(900), other: wave(500), third: wave(1300) } } });
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id); tr.links = SHOTS.map((s) => ({ t0: s.start_ms, t1: s.end_ms, run: run.id, channel: 'sig' }));
  tr.setChannel(run.id, 'sig');
  tr.setDerive(1, { strokes: { range: [20, 80] } }, { run: run.id });   // a setting of the shot's own: kept under every source
  tr.setChannel(run.id, 'sig');
  app.player.timeMs = 5000;   // the second shot
  const notes = [];
  app.usage.note = (...a) => notes.push(a);
  const all = () => JSON.stringify([app.liveOf('stroke').script, app.doc.shots, app.doc.ghosts, app.history.index, app.history.dirty, tr.links, tr.derivePreview, tr.runsDirty]);
  const was = all(), runs = tr.runs, items = sourceItems(tr, tr.run(run.id), 1).flatMap((it) => it.items || [it]).filter((it) => it.draw);
  assert.ok(items.length >= 3);
  for (const it of items) it.draw();
  assert.equal(all(), was, 'the script, the document, the undo steps and the runs are as they were');
  assert.equal(tr.runs, runs);
  assert.deepEqual(notes, [], 'nothing in the usage log');
  const drawn = Object.fromEntries(['sig', 'other', 'third'].map((c) => [c, JSON.stringify(tr.pickedScript(c, run.id, 1))]));
  assert.equal(new Set(Object.values(drawn)).size, 3);
  for (const c of ['sig', 'other', 'third']) {
    tr.previewPick({ source: c }, run.id);
    assert.equal(JSON.stringify(tr.pickedScript('other', run.id, 1)), drawn.other, 'the same while another row is hovered');
    tr.setChannel(run.id, 'sig');   // composed with it (no effects under SSR)
    assert.equal(JSON.stringify(tr.ghost(run.id).script), drawn[c], `${c}: drawn = played on hover`);
  }
  tr.previewPick(null);
});

test('a menu built for another shot than the playhead\'s (a right-click on a piece over several shots) shows, previews and writes that shot', async () => {
  const SHOTS = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }], TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', shots: SHOTS, fx: [], plan: [], loops: [] }, keys: false });
  app.toast = () => {}; app.showPanel = () => {}; app.player.seek = (t) => { app.player.timeMs = t; };
  const tr = T.trackingFor(app), STRIP = await server.ssrLoadModule('/src/features/tracking/RunRangeStrip.svelte');
  await tr.runsLoad;
  const wave = (per) => TS.map((t) => [t, Math.sin((2 * Math.PI * t) / per)]);
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: wave(900), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { proj_cam: wave(900), cam_x: wave(500) } } });
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)];
  app.doc.runRanges = [{ id: 'p', run: run.id, t0: 0, t1: 8000 }];
  const piece = tr.runRanges[0], own = () => tr.scenes.map((_, i) => [tr.shotSource(tr.run(run.id), i), tr.shotDerive(i, run.id)?.against ?? 'camera']);
  const all = (its) => its.flatMap((i) => [i, ...all(i.items || [])]);
  for (const [here, there] of [[0, 1], [1, 0]]) {
    app.player.timeMs = SHOTS[here].start_ms + 1000;
    STRIP.selectPiece(tr, piece);   // the right-click selects the piece first
    assert.equal(tr.sceneOf(tr.run(run.id)), here, 'the row\'s own chips: the playhead\'s shot');
    const menu = (label) => STRIP.rangeItems(tr, piece, SHOTS[there].start_ms + 1000).find((i) => i.label === label).items;
    const was = own(), row = (label, k, v) => all(menu(label)).find((i) => i.peek?.[k] === v && i.run);
    // the preview
    tr.previewPick(row('Source', 'source', 'cam_x').peek, run.id);
    assert.equal(tr.derivePreview.t0, SHOTS[there].start_ms, 'the hover plays on the menu\'s shot');
    tr.previewPick(null);
    // the writes, one undo step each
    for (const [label, k, v, q] of [['Source', 'source', 'cam_x', 0], ['Measured against', 'against', 'none', 1]]) {
      const n = app.history.index;
      row(label, k, v).run();
      assert.equal(own()[there][q], v, `${label}: written on the shot under the pointer`);
      assert.deepEqual(own()[here], was[here], `${label}: the playhead's shot keeps its own`);
      assert.ok(row(label, k, v).checked, 'the menu opened again there shows it');
      assert.equal(app.history.index, n + 1);
      app.undo();
      assert.deepEqual(own(), was);
    }
    assert.equal(app.player.timeMs, SHOTS[here].start_ms + 1000, 'the playhead stays');
    // the row's own run chip: its shot, wherever the time it gives (Split, Re-normalize) is
    STRIP.rangeItems(tr, piece, SHOTS[there].start_ms + 1000, here).find((i) => i.label === 'Source').items.find((i) => i.peek?.source === 'cam_x').run();
    assert.deepEqual([own()[here][0], own()[there]], ['cam_x', was[there]]);
    app.undo();
    // Adjust follows the playhead: the rows that open it go to the shot first
    menu('Measured against').at(-1).run();
    assert.equal(tr.editScene, there, 'Camera removal… opens Adjust on the shot under the pointer');
    app.player.timeMs = SHOTS[here].start_ms + 1000;
    STRIP.rangeItems(tr, piece, SHOTS[there].start_ms + 1000).find((i) => i.label === 'Open controls in the Inspector').run();
    assert.equal(tr.editScene, there, 'Open controls too');
  }
});

test('hover then click on a shot never linked to the run: the click plays what the hover did (the hover\'s compose key does not outlive it)', async () => {
  const SHOTS = [{ start_ms: 0, end_ms: 8000 }], TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', shots: SHOTS, fx: [], plan: [], loops: [] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app);
  await tr.runsLoad;
  const G = await server.ssrLoadModule('/src/features/tracking/signal-store.js');
  const wave = (per) => TS.map((t) => [t, Math.sin((2 * Math.PI * t) / per)]);
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: wave(900), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { sig: wave(900), other: wave(500) } } });
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id); tr.links = [];
  tr.setChannel(run.id, 'sig'); G.rederive(tr);   // (rederive: the app's $effect, which does not run under SSR)
  const script = () => JSON.stringify(tr.ghost(run.id).script), was = script();
  tr.previewPick({ source: 'other' }, run.id); G.rederive(tr);
  const hovered = script();
  assert.notEqual(hovered, was);
  tr.previewPick(null); tr.setSource('other', run.id, 'row'); G.rederive(tr);   // the menu closes and the row runs in one go
  assert.equal(script(), hovered);
});

test('peekOpts: the row it stays on plays, on the run and the shot of its menu; a sweep, a grayed row and a closed menu play nothing', async () => {
  const got = [], pk = peekOpts({ previewPick: (p, id) => got.push([p, id]) }, () => 'r1'), rest = () => new Promise((r) => setTimeout(r, 160));
  const row = (source) => ({ peek: { source, shot: 3 } });
  pk.onactive(row('a')); pk.onactive(row('b')); await rest();
  assert.deepEqual(got.splice(0), [[{ source: 'b', shot: 3 }, 'r1']]);
  pk.onactive({ ...row('c'), disabled: true }); await rest();
  assert.deepEqual(got.splice(0), [[null, 'r1']]);
  pk.onactive(row('d')); pk.onclose(); await rest();
  assert.deepEqual(got.map((g) => g[0]), [null], 'closed before it stayed: only the reset');
});

test('a source pick reaches what Reach says: its shot, or every shot of the action; the hover shows the same', async () => {
  const SHOTS = [{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: 8000 }], TS = Array.from({ length: 240 }, (_, i) => Math.round((i * 1000) / 30));
  const app = M.createMockApp({ backend: M.mockBackend(), doc: { ...M.sampleDoc(), axes: { stroke: [] }, activeAxis: 'stroke', shots: SHOTS, media: { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: 8000, fps: 30, isVfr: false, width: 640, height: 360 }, fx: [], plan: [], loops: [] }, keys: false });
  app.toast = () => {};
  const tr = T.trackingFor(app), { runOf } = await server.ssrLoadModule('/src/features/timeline/read.js');
  await tr.runsLoad;
  const wave = (per) => TS.map((t) => [t, Math.sin((2 * Math.PI * t) / per)]);
  const run = makeRun({ n: 6, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: {}, range: { start: 0, end: 8000 }, roi: null, frames: null, runs: [],
    result: { samples: wave(900), points: [{ at: 0, pos: 50 }, { at: 200, pos: 100 }], scenes: SHOTS, channels: { sig: wave(900), other: wave(500) } } });
  tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id);
  app.doc.marks = [{ id: 'a', kind: 'base', t0: 0, tag: 'VA1' }];
  assert.deepEqual(runOf(app.doc.timeline, 0), [0, 1], 'one action over both shots');
  for (const [reach, want] of [['shot', [undefined, 'other']], ['scene', ['other', 'other']]]) {
    tr.deriveScope = reach;
    const src = () => [0, 1].map((i) => tr.shotDerive(i, run.id)?.source), was = src();
    tr.previewPick({ source: 'other', shot: 1 }, run.id);
    assert.deepEqual(src(), want, `${reach}: hovered`);
    tr.previewPick(null); assert.deepEqual(src(), was);
    tr.setSource('other', run.id, 'row', 1);
    assert.deepEqual(src(), want, `${reach}: picked`);
    app.undo(); assert.deepEqual(src(), was);
  }
});

// paw-s1mb9: the act chip in the real stores (mock app, Vite SSR): a click opens painting with the tagger's proposal for the missing
// part (mocked Suggest), one undo step; T then tracks only the act span (mocked Track) and the chip goes, the group he ended with in
// the usage log; a dismiss is one undo step and rides in the .pawproj.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { takeGroups } from '../src/features/tracking/groups.js';
import { pathOfAct } from '../src/features/timeline/paths.js';

let server, M, T, GS, P;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
  GS = await server.ssrLoadModule('/src/features/tracking/groups.svelte.js');
  P = await server.ssrLoadModule('/src/app/project-logic.js');
});
after(() => server?.close());

const DUR = 20000, HA = [4000, 15000];
const box = (x) => [[x, 0.4], [x + 0.08, 0.4], [x + 0.08, 0.6], [x, 0.6]];
const TAP = { id: 'tapnext_points', name: 'TAPNext++', roi: 'box', params: [] };
function open(groups) {
  const media = { path: 'C:/videos/synthetic.mp4', name: 'synthetic.mp4', durationMs: DUR, fps: 30, isVfr: false, width: 640, height: 360 };
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', ghosts: [], shots: [{ start_ms: 0, end_ms: 9000 }, { start_ms: 9000, end_ms: DUR }], media }, keys: false, backend: M.mockBackend() });
  const tr = app.tracking = T.trackingFor(app), notes = [];
  app.loadBlocks({});
  app.toast = () => {};
  app.usage.note = (k, d) => notes.push([k, d]);
  tr.openVideo(media.path);
  tr.trackers = [TAP];
  app.doc.marks = [{ id: 'i0', kind: 'base', t0: 0, tag: 'idle' }, { id: 'h', kind: 'base', t0: HA[0], tag: 'HA1', path: pathOfAct('HA1') }, { id: 'i1', kind: 'base', t0: HA[1], tag: 'idle' }];
  const reqs = [];
  tr.job = async (label, req) => {
    reqs.push([label, req]);
    if (label === 'groups') return { result: { t_ms: req.t_ms, frame: 'given', frame_wh: [640, 360], groups } };
    if (label !== 'track') return { canceled: true };
    const ts = []; for (let t = req.start_ms; t < req.end_ms; t += 33) ts.push(t);
    const ch = (v) => ts.map((t) => [t, v]);
    return { result: { samples: ts.map((t) => [t, 0.5]), points: ts.filter((_, k) => k % 15 === 0).map((at, k) => ({ at, pos: k % 2 ? 90 : 10 })), scenes: [{ start_ms: req.start_ms, end_ms: req.end_ms, sign: 1 }],
      channels: { sem_c2_hand_l_n: ch(0.1), sem_c2_hand_l_x: ch(0.5), sem_c2_hand_l_y: ch(0.5), sem_c1_penis_n: ch(0.1), sem_c1_penis_x: ch(0.4), sem_c1_penis_y: ch(0.5) }, notes: [], events: [] } };
  };
  return { app, tr, G: GS.groupsFor(app), notes, reqs };
}
const tagger = [['c1', 'head', 0.9], ['c1', 'hand', 0.7], ['c1', 'penis', 0.9]].map(([who, part, score], i) => ({ name: `${who}_${part}${part === 'hand' ? '_l' : ''}`, who, part, side: part === 'hand' ? 'l' : null, poly: box(0.1 + 0.2 * i), score, source: 'tagger', pinned: true }));

test('click: painting on the span with the proposed hand given to the Top, one undo step; T tracks only the span; the chip goes', async () => {
  const { app, tr, G, notes, reqs } = open(tagger);
  assert.deepEqual(tr.actChips.map((c) => [c.t0, c.t1, c.part, c.who]), [[HA[0], HA[1], 'hand', 'c2']]);
  tr.noteChips(tr.actChips);
  assert.equal(notes.filter(([k]) => k === 'tracking:actChipShown').length, 1);
  const n0 = app._history.entries.length;
  const n = await tr.paintChip(tr.actChips[0]);
  assert.equal(n, 1);
  assert.equal(app.mode, 'track');
  assert.equal(G.on, true);
  assert.deepEqual(app.doc.range, { t0: HA[0], t1: HA[1] });
  assert.ok(app.player.timeMs > 9000 && app.player.timeMs < HA[1], 'the middle of the longest shot in the span: ' + app.player.timeMs);
  assert.deepEqual(takeGroups(app.doc.timeline, 1).map((g) => g.name), ['c2_hand_l'], "only the hand, the Top's");
  assert.equal(app._history.entries.length, n0 + 1, 'one undo step');
  assert.equal(reqs.filter(([l]) => l === 'track').length, 0, 'nothing tracked by itself');
  app.undo();
  assert.deepEqual(takeGroups(app.doc.timeline, 1), [], 'undo: the proposal goes');
  app.redo();
  G.accept();
  G.toggle(false);
  await tr.gridFrame();
  const q = reqs.find(([l]) => l === 'track')?.[1];
  assert.ok(q, 'T tracked: ' + JSON.stringify([tr.canGrid, tr.notice, tr.error]));
  assert.ok(q.start_ms >= HA[0] - 34 && q.end_ms <= HA[1] + 1, `only the span: ${q.start_ms}..${q.end_ms}`);
  assert.deepEqual(tr.actChips, [], 'the hand is followed now');
  tr.noteChips(tr.actChips);
  const done = notes.find(([k]) => k === 'tracking:actChipDone')?.[1];
  assert.ok(done && /c2_hand_l/.test(done.groups), JSON.stringify(done));
});

test('the tagger has no hand on that frame: nothing proposed, the hand armed for the Top', async () => {
  const { app, tr, G } = open(tagger.filter((g) => g.part !== 'hand'));
  const toasts = []; app.toast = (s) => toasts.push(s);
  const n0 = app._history.entries.length;
  assert.equal(await tr.paintChip(tr.actChips[0]), 0);
  assert.deepEqual(takeGroups(app.doc.timeline, 1), []);
  assert.equal(app._history.entries.length, n0, 'nothing added: no undo step');
  assert.equal(G.who, 'c2');
  assert.equal(G.nextName, 'c2_hand_l');
  assert.ok(/No proposal for the Top's hand/.test(toasts.at(-1)), toasts.at(-1));
});

test('dismiss: one undo step, kept through save and reopen', () => {
  const { app, tr } = open(tagger);
  const n0 = app._history.entries.length;
  tr.dismissChip(tr.actChips[0]);
  assert.deepEqual(tr.actChips, []);
  assert.equal(app._history.entries.length, n0 + 1);
  const saved = P.projectDoc(app.doc), again = P.appDocFrom(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(again.cleared, [{ kind: 'chip', act: 'base', t0: HA[0], t1: HA[1] }]);
  app.undo();
  assert.equal(tr.actChips.length, 1, 'undo: back');
});

test('a second click with the hand already on the frame: selected, never a second hand (review 1)', async () => {
  const { app, tr, G, reqs } = open(tagger);
  const toasts = []; app.toast = (s) => toasts.push(s);
  const c = tr.actChips[0];
  assert.equal(await tr.paintChip(c), 1);
  const asks = reqs.filter(([l]) => l === 'groups').length, n0 = app._history.entries.length;
  assert.equal(await tr.paintChip(c), 0, 'not accepted yet');
  assert.ok(/Accept or fix the Top's hand/.test(toasts.at(-1)), toasts.at(-1));
  G.accept();
  assert.equal(await tr.paintChip(tr.actChips[0]), 0, 'accepted');
  assert.ok(/tracks this action with the Top's hand painted here/.test(toasts.at(-1)), toasts.at(-1));
  assert.deepEqual(takeGroups(app.doc.timeline, 1).map((g) => g.name), ['c2_hand_l'], 'one hand');
  assert.equal(G.groups[G.active]?.name, 'c2_hand_l', 'selected');
  assert.equal(reqs.filter(([l]) => l === 'groups').length, asks, 'no second Suggest');
  assert.equal(app._history.entries.length, n0 + 1, 'only the accept added a step');
});

test("the paint frame skips a shot a run already follows (review 2): the chip's unfollowed stretch picks the shot", async () => {
  const { app, tr } = open(tagger);
  await tr.paintChip({ ...tr.actChips[0], gaps: [[HA[0], 9000]] });   // as if shot 2 were followed
  assert.ok(app.player.timeMs >= HA[0] && app.player.timeMs < 9000, 'in shot 1: ' + app.player.timeMs);
});

test('a chip clicked then dismissed: no Done note with empty groups', async () => {
  const { tr, notes } = open(tagger);
  const c = tr.actChips[0];
  tr.noteChips(tr.actChips);
  await tr.paintChip(c);
  tr.dismissChip(c);
  tr.noteChips(tr.actChips);
  assert.equal(notes.filter(([k]) => k === 'tracking:actChipDone').length, 0);
});

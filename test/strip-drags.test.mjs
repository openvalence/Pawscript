// The run strip drags as every other row does (one grammar, 2026-12-22): a piece's end, a flipped stretch's end and a re-normalize
// marker go through interact.js draftDrag. A press of under 3 px is a click: it goes there and writes nothing. A drag snaps to the
// same list, the playhead follows, one undo step; Esc puts everything back; what was dragged stays selected.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { shots, appWith } from './timeline-fixtures.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, SD, ST, SEL;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, SD, ST, SEL] = await Promise.all(['/dev/mock-app.js', '/src/features/tracking/strip-drags.js', '/src/features/timeline/state.svelte.js', '/src/features/timeline/selection.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());

// 0..20 s over 1000 px: 20 ms a px, so 7 px of snap = 140 ms
const el = { clientWidth: 1000, getBoundingClientRect: () => ({ left: 0 }) }, px = (ms, o = {}) => ({ clientX: ms / 20, ...o });
const R = { id: 'p1', run: 'run1', t0: 2000, t1: 8000 }, RUN = { id: 'run1' };
function make() {
  const app = appWith(M, { shots: shots([5000, 5000, 10000]), marks: [], fx: [], loops: [] });
  app.setView({ start: 0, span: 20000 });
  app.player.timeMs = 1000;
  app.doc.renorm = [3000, 6000];
  const log = [];
  const tr = app.tracking = { runRanges: [R], rangeDraft: null, flipPreview: null, polSel: null, rangeSel: '', flips: [[4000, 4600]], log,
    editExtent: () => ({ t0: 0, t1: 9000 }), pieceNo: () => '#1', nameOf: () => '#1 Flow', run: () => RUN, moveRangeEnd: (...a) => log.push(a),
    flipsOf() { return this.flipPreview?.list ?? this.flips; },
    setRunFlips(id, list, { commit = true, label } = {}) { if (!commit) this.flipPreview = { run: id, list }; else { this.flipPreview = null; this.flips = list; log.push(label); } },
    get renormMarks() { return app.doc.renorm; }, moveRenorm: (a, b) => { app.doc.renorm = [...app.doc.renorm.filter((x) => x !== a), b].sort((x, y) => x - y); log.push('marker'); } };
  return { app, tr, log };
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) <= 34, `${msg}: ${a}, wanted ${b}`);

test("a run piece's end: a click goes there; a drag snaps to a cut, moves the playhead, stops at what was tracked; Esc puts it back", () => {
  const { app, tr, log } = make();
  let d = SD.pieceEndDrag(app, tr, el, px(8000), R, 1);
  d.move(px(8040)); assert.equal(d.end(px(8040)), false);
  assert.deepEqual([log, app.player.timeMs, app.doc.range ?? null], [[], 8000, null]);
  app.player.timeMs = 1000;
  d = SD.pieceEndDrag(app, tr, el, px(8000), R, 1);
  d.move(px(5080));
  assert.deepEqual([tr.rangeDraft, ST.tl.snap?.label], [{ id: 'p1', t0: 2000, t1: 5000 }, 'cut']);
  tr.rangeSel = 'p1'; assert.equal(SEL.selectionSpan(app).t1, 5000, 'the status bar shows the end where it is dragged'); tr.rangeSel = '';
  near(app.player.timeMs, 5000, 'the playhead');
  d.cancel();
  assert.deepEqual([tr.rangeDraft, ST.tl.snap, app.player.timeMs, log], [null, null, 1000, []]);
  app.doc.marks = [{ id: 'a', kind: 'base', tag: 'act', t0: 7000 }];
  d.move(px(7080)); assert.deepEqual([tr.rangeDraft.t1, ST.tl.snap?.label], [7000, 'action']);
  d.move(px(8080)); assert.equal(ST.tl.snap, null, 'never its own end'); d.cancel();
  d = SD.pieceEndDrag(app, tr, el, px(8000), R, 1);
  d.move(px(12000)); d.end(px(12000));
  assert.deepEqual([tr.rangeDraft, log], [null, [['p1', 1, 9000, { label: 'Resize #1 end' }]]]);
});

test("a flipped stretch's end: the preview plays while it is dragged, and the stretch stays selected with its new end", () => {
  const { app, tr, log } = make(), st = [4000, 4600, 4000, 4600];
  tr.polSel = { rid: 'p1', st };
  let d = SD.flipEdgeDrag(app, tr, el, px(4600), R, RUN, st, 1);
  d.move(px(5080));
  assert.deepEqual([tr.flipPreview.list, SEL.selectionSpan(app)?.t1], [[[4000, 5000]], 5000]);
  d.cancel();
  assert.deepEqual([tr.flipPreview, SEL.selectionSpan(app)?.t1, log], [null, 4600, []]);
  d = SD.flipEdgeDrag(app, tr, el, px(4600), R, RUN, st, 1);
  d.move(px(5080)); d.end(px(5080));
  assert.deepEqual([tr.flips, tr.flipPreview, SEL.selectionSpan(app)?.t1, log], [[[4000, 5000]], null, 5000, ['Resize a flipped stretch']]);
});

test('a re-normalize marker: a press selects it, a click goes there, a drag and the arrows move it and it stays selected; onto another: refused', () => {
  const { app, tr, log } = make(), said = []; app.toast = (m) => said.push(m);
  let d = SD.markerDrag(app, tr, el, px(3000), 3000);
  assert.deepEqual([ST.tl.renorm, SEL.selectionSpan(app)?.label], [3000, 'Re-normalize marker']);
  assert.equal(d.end(px(3000)), false);
  assert.deepEqual([app.player.timeMs, log], [3000, []]);
  d = SD.markerDrag(app, tr, el, px(3000), 3000);
  d.move(px(5080));
  assert.deepEqual([ST.tl.draft.renorm, ST.tl.snap?.label], [{ from: 3000, to: 5000 }, 'cut']);
  assert.equal(SEL.selectionSpan(app).t0, 5000, 'and the marker');
  d.cancel();
  assert.deepEqual([ST.tl.draft.renorm ?? null, app.doc.renorm], [null, [3000, 6000]]);
  d = SD.markerDrag(app, tr, el, px(3000), 3000);
  d.move(px(5080)); d.end(px(5080));
  assert.deepEqual([app.doc.renorm, ST.tl.renorm], [[5000, 6000], 5000]);
  SD.nudgeMarker(app, tr, 1);
  near(app.doc.renorm[0], 5033, 'one frame'); assert.equal(ST.tl.renorm, app.doc.renorm[0]);
  d = SD.markerDrag(app, tr, el, px(6000), 6000);
  d.move(px(app.doc.renorm[0], { shiftKey: true })); d.end(px(app.doc.renorm[0], { shiftKey: true }));
  assert.equal(app.doc.renorm[1], 6000); assert.match(said.join(), /already on that frame/);
});

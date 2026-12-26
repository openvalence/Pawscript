// The Undo history panel's row click (app.history.goto) obeys app.undoBlock like Ctrl+Z / Ctrl+Y (paw-zu4h): while a Track
// runs it is refused, so the re-track's landing step never drops the redo steps it jumped over.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, M, T;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  M = await server.ssrLoadModule('/dev/mock-app.js');
  T = await server.ssrLoadModule('/src/features/tracking/tracking.svelte.js');
});
after(() => server?.close());

test('goto obeys the track-running undo block like undo / redo', () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', shots: [{ start_ms: 0, end_ms: 8000 }], media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
  const toasts = [];
  app.toast = (m) => toasts.push(m);
  const tr = T.trackingFor(app);   // installs app.undoBlock
  try {
    for (let i = 1; i <= 3; i++) app.transact('Bookmark ' + i, () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b' + i, at: i * 1000, name: 'b' + i }]; });
    tr.busy = 'track';
    assert.equal(app.history.undo(), null, 'the panel Undo button is blocked');
    app.history.goto(1);   // HistoryPanel row click: onselect -> h.goto(i)
    assert.equal(app.history.index, 3, 'the row click is refused while the track runs');
    assert.match(toasts.at(-1), /^Undo waits: /);
    app.transact('Re-track replaces the earlier run', () => { app.doc.runRanges = [{ run: 'r2', t0: 0, t1: 8000, layer: 0 }]; });
    tr.busy = '';
    assert.equal(app.history.entries.length, 4, 'no redo step was dropped');
    app.history.goto(1);   // no track: the jump works
    assert.equal(app.history.index, 1);
    app.history.goto(4);
    assert.equal(app.history.index, 4);
  } finally { tr.destroy(); }
});

test('goto: every step it walks is an edit:undo / edit:redo usage event like Ctrl+Z / Ctrl+Y (the fix log sees panel jumps)', () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
  app.toast = () => {};
  const notes = [];
  app.usage.note = (k, d) => { if (/^edit:(undo|redo)$/.test(k)) notes.push([k, d?.label]); };
  for (let i = 1; i <= 3; i++) app.transact('Bookmark ' + i, () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b' + i, at: i * 1000, name: 'b' + i }]; });
  app.history.goto(1);
  app.history.goto(3);
  assert.deepEqual(notes, [['edit:undo', 'Bookmark 3'], ['edit:undo', 'Bookmark 2'], ['edit:redo', 'Bookmark 2'], ['edit:redo', 'Bookmark 3']]);
});

test('goto forward with a group left open ends (the open group is recorded and the redo steps go, as with Ctrl+Y)', () => {
  const app = M.createMockApp({ doc: { axes: { stroke: [] }, activeAxis: 'stroke', media: { path: 'C:/v/t.mp4', name: 't.mp4', durationMs: 8000, fps: 30 } }, keys: false });
  app.toast = () => {};
  for (let i = 1; i <= 3; i++) app.transact('Bookmark ' + i, () => { app.doc.bookmarks = [...app.doc.bookmarks, { id: 'b' + i, at: i * 1000, name: 'b' + i }]; });
  app.history.goto(1);
  app.begin('Modifier: Reshape');   // a group a feature forgot to close
  app.doc.loops = [{ id: 'l1', t0: 0, t1: 1000 }];
  app.history.goto(3);              // walked forever before
  assert.deepEqual(app.history.entries.map((e) => e.label), ['Bookmark 1', 'Modifier: Reshape']);
  assert.equal(app.history.index, 2);
});

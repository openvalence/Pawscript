// A script without a video: its first point must not cut the timeline short (it went from 1:00 to 2 s after the point).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

let server, A;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  A = await server.ssrLoadModule('/src/app/app.svelte.js');
});
after(() => server?.close());

test('no video: an empty script has a minute at least, and always 10 s after the last point; a video keeps its own length', () => {
  const app = A.createApp({ commands: [], backend: {} }), pts = (...at) => at.map((t) => ({ at: t, pos: 0 }));
  const load = (stroke, media = null) => { app.load({ media, activeAxis: 'stroke', axes: { stroke } }); return app.durationMs; };
  const edit = (...at) => { app.edit('Add point', 'stroke', pts(...at)); return app.durationMs; };
  assert.equal(load([]), 60000);
  assert.equal(edit(17033), 60000);
  assert.equal(edit(17033, 58000), 68000);
  app.history.undo(); assert.equal(app.durationMs, 60000);
  assert.equal(load(pts(5000), { path: 'C:/v/a.mp4', name: 'a.mp4', fps: 30, durationMs: 20000 }), 20000);
  assert.equal(load(pts(0, 12000)), 22000, 'a short script opened alone is not squeezed into the first part of a minute');
  assert.equal(edit(), 60000);
});
test('no video: the Inspector counts the script\'s own length, not the room after it', () => {
  assert.match(readFileSync(new URL('../src/features/timeline/InspectorPanel.svelte', import.meta.url), 'utf8'), /overviewOf\(fin, shots, \(!app\.doc\.media && app\.scriptEndMs\) \|\| durOf\(app\), maxSpeed\)/);
});
test('the player follows the timeline as the script grows, so the playhead gets past 1:00 (effects do not run under node)', () => {
  assert.match(readFileSync(new URL('../src/app/app.svelte.js', import.meta.url), 'utf8'), /const ms = this\.doc\.media \? 0 : this\.durationMs; if \(ms\) untrack\(\(\) => \{ if \(this\.player\.durationMs && this\.player\.durationMs !== ms\) this\.player\.setDuration\(ms\); \}\);/);
});

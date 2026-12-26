// The timeline's click rules (one grammar, 2026-12-22): a click on empty space selects nothing and takes the playhead there, on every
// row, and a range he set (I / O) stays; an edge is hit before a button that lies over it; menus name what a double-click really does.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { shots, appWith, base, mod } from './timeline-fixtures.mjs';
import { railMenu } from '../src/features/timeline/marks-menu.js';
import { normMarks } from '../src/features/timeline/marks.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
let server, M, IA, ST;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  [M, IA, ST] = await Promise.all(['/dev/mock-app.js', '/src/features/timeline/interact.js', '/src/features/timeline/state.svelte.js'].map((p) => server.ssrLoadModule(p)));
});
after(() => server?.close());
const el = { clientWidth: 1000, getBoundingClientRect: () => ({ left: 0 }) }, px = (ms) => ({ clientX: ms / 20 });

test('a click on empty space: nothing selected, the playhead there, the range he set stays; a click-made range goes', () => {
  const app = appWith(M, { shots: shots([10000, 10000]), fx: [], loops: [], marks: [] });
  app.setView({ start: 0, span: 20000 });
  const click = (t) => { const g = IA.regionDrag({ app, lane: 'actions', el, e: px(t), snap: (e) => IA.rowSnap(app, 1000, e), items: () => [] }); return g.end(px(t)); };
  ST.setSel({ active: 1, shots: [1] });
  app.doc.range = { t0: 1000, t1: 2000 };
  assert.equal(click(5000), false);
  assert.deepEqual([ST.tl.shots, ST.tl.scene, app.player.timeMs, app.doc.range], [[], -1, 5000, { t0: 1000, t1: 2000 }]);
  IA.clickItem(app, { t0: 3000, t1: 4000 });
  click(6000);
  assert.deepEqual([app.player.timeMs, app.doc.range], [6000, null]);
});
test('every row uses it: Actions, Effects, the run strip through regionDrag; the stroke lane clears the same selection', () => {
  assert.match(src('features/timeline/FxLane.svelte'), /clickEmpty\(app, /);
  assert.match(src('features/lanes/LaneView.svelte'), /if \(d\.mode === 'replace'\) \{ app\.timelineSel\?\.clear\(\); app\.select\(\[\], axis\); \}/);
});
test("a click on the marker at a cut's foot goes to the cut, as a click on its line does", () => {
  assert.match(src('features/timeline/CutLinesLane.svelte'), /if \(j != null\) \{ tl\.fx = null; tl\.cut = j; app\.player\.seek\(j\); return true; \}/);
});
test("a base action's menu does not promise a double-click it does not have", () => {
  const T = { marks: normMarks([base('presenting', 0), mod('wiggle', 2000, 3000)]), dur: 10000, fx: [], shots: [] };
  assert.ok(!railMenu(T, { id: T.marks[0].id, part: 'body' }, 1000).some((x) => x.detail === 'Double-click'));
});
test('a long hint takes the bar up to its right side; the tray button keeps its place and hides only under it', () => {
  const s = src('app/StatusBar.svelte');
  assert.match(s, /const said = \$derived\(xform \|\| app\.note \|\| hint\)/);
  assert.match(s, /if \(!said \|\| !sayEl \|\| !trayEl\) \{ over = false; return; \}/);
  assert.match(s, /over = sayEl\.getBoundingClientRect\(\)\.right > trayEl/);
  assert.match(s, /new ResizeObserver\(look\)/, 'measured again when it moves without its words changing (paw-1x35n)');
  assert.match(s, /\.sb\.said > \.kit-status-bar-middle\) \{ position: absolute; left: 50%/);
});
test('the status bar names the selection beside the row hint, not instead of it', () => {
  const s = src('app/StatusBar.svelte');
  assert.ok(s.indexOf('<SelectionPill') < s.indexOf('data-testid="status-hint"'));
  assert.doesNotMatch(s.slice(s.indexOf('{#if hasDoc && !xform && !hint'), s.indexOf('{#snippet middle()}')), /SelectionPill/);
});
test('a plain click on a stroke point goes there too; Shift, Ctrl and Alt clicks and a drag only select or move, as before', () => {
  const s = src('features/lanes/LaneView.svelte');
  assert.match(s, /after, press: \[at\], go: e\.shiftKey \|\| e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey \? null : at \};/);
  assert.match(s, /if \(!d\.moved\) \{\s+if \(d\.kind === 'move'\) \{ d\.after\?\.\(\); if \(d\.go != null\) seekAt\(d\.go\); \}/, 'only a click: a drag never gets here');
});

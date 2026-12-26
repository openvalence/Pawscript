// paw-k8pe / paw-to4b / paw-9tta: the run's controls. paw-o3o6t: the run piece's controls are one fixed row under the run strip (no tray
// over the points, no band with More). paw-igadz: every control of the piece is in the Inspector (timeline/InspectorPanel.svelte), shown by
// a double-click on a run piece or its menu's "Every control of the shot"; no editor on the video. The behavior is checked in the real
// window (dev/run-strip-check.mjs, dev/inspector-check.mjs) and headless (dev/run-editor-check.mjs); this pins what it rests on (the
// components do not render under node).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../src/features/' + f, import.meta.url), 'utf8');
const lane = read('tracking/TrackingLane.svelte'), editor = read('timeline/InspectorPanel.svelte'), strip = read('tracking/RunRangeStrip.svelte');
const store = read('tracking/tracking.svelte.js'), chips = read('tracking/TrackButtons.svelte'), overlays = read('tracking/overlay.js');

test('the run controls: one fixed row under the run strip, never over the points; the rest in the Inspector', () => {
  assert.ok(!existsSync(new URL('../src/features/tracking/RunBar.svelte', import.meta.url)), 'the tray on the run box is gone');
  assert.doesNotMatch(lane, /RunBar|run-tray|class="lband"|run-editor-open|override-strip/, 'no tray, no band with More, no override row');
  const row = lane.slice(lane.indexOf('data-testid="run-controls"') - 80, lane.indexOf('{/if}', lane.indexOf('data-testid="run-controls-none"')));
  assert.match(row, /\{#each runGroups\.filter\(\(g\) => inRow\(g\.key\)\) as g \(g\.key\)\}<span class="g" data-group=\{g\.key\}>\{@render g\.snip\('row'\)\}/, 'the same groups, in order, less the ones hidden from the row');
  assert.match(row, /data-testid="run-controls-label"[\s\S]*?\{@render runChip\(\)\}/, 'its head is the run chip (menu, click, the run number)');
  assert.match(row, /style:color=\{tr\.ghost\(pickRun\.id\)\?\.color \|\| pickRun\.color\}/, "in the run's color");
  assert.match(row, /<Toolbar label="The run piece's controls"/, 'one tab stop, arrows rove');
  assert.match(row, /No run plays at the playhead/, 'it keeps its height and says so');
  assert.match(lane, /:global\(\.runhome\) \{[^}]*height: calc\(var\(--ctl-h-sm, 22px\) \+ 8px\);/, 'a fixed height at home');
  assert.match(read('../app/DockSlot.svelte'), /\.gb \{[^}]*overflow-x: auto;/, 'narrower, it scrolls (wherever it is docked)');
  assert.doesNotMatch(lane.match(/\.runrow\.pick\) \{[^}]*\}/)[0], /flex-wrap: wrap/, 'never wraps');
  assert.match(lane, /<DockSlot \{app\} at="home" group="run" class="runhome" \/>/, 'its home: under the lane (a movable control group)');
  assert.match(lane, /app\.layout\?\.setBody\?\.\('run', runRow\)/, 'the same row wherever it is docked');
  assert.doesNotMatch(chips + read('lanes/LaneToolbar.svelte'), /RunEditor/, 'not in the Track buttons or the lane toolbar');
  assert.doesNotMatch(overlays, /RunEditor|run-editor/, 'no editor over the video: it keeps its full width');
  assert.match(lane, /if \(embedded\) \{[\s\S]{0,300}tr\.runBar = bar/, 'only the combined (Track tab) lane hands them over');
});

test('the row acts on the selected piece, else the one at the playhead; that piece is outlined', () => {
  assert.match(store, /get piece\(\) \{ return \(this\.rangeSel && this\.runRanges\.find\(\(x\) => x\.id === this\.rangeSel\)\) \|\| rangeAt\(this\.runRanges, this\.ctlTime\) \|\| null; \}/);
  assert.match(lane, /const piece = \$derived\(tr\.piece\), pieceRun|const piece = \$derived\(tr\.piece\);/);
  assert.match(strip, /class:cur=\{r\.id === cur\}/);
  assert.match(strip, /const cur = \$derived\(tr\.piece\?\.id \?\? ''\)/);
});

test('a double-click on a piece or its menu item selects it and shows the Inspector, which draws every control of it', () => {
  assert.doesNotMatch(store, /runEdOpen|openRunEditor/);
  assert.match(strip, /export function openPiece\(tr, r\) \{ selectPiece\(tr, r\); tr\.bandOpen = true; tr\.app\.showPanel\?\.\('timeline\.inspector'\); \}/);
  assert.match(strip, /export function selectPiece\(tr, r\) \{ selectRun\(\); tr\.rangeSel = r\.id; tr\.polSel = null; tr\.select\(r\.run\); \}/);
  assert.match(strip, /ondblclick=\{\(e\) => openAt\(e, r\)\}/);
  // the strip holds the pointer from the press, so a real double-click lands on the strip: it opens the piece last pressed
  assert.match(strip, /ondblclick=\{\(e\) => \{ const r = pressed && ranges\.find\(\(x\) => x\.id === pressed\.id\); if \(r\) openAt\(e, r\); \}\}/);
  assert.match(strip, /const openAt = \(e, r\) => \{ openPiece\(tr, r\); seekInto\(tr, Math\.max\(tr\.scenes\[sceneAt\(tr\.scenes, msAt\(e\)\)\]\?\.start_ms \?\? r\.t0, r\.t0\)\); \};/, 'the shot pointed at, as the menu item');
  assert.match(strip, /\{ label: 'Open controls in the Inspector', [^}]*run: \(\) => \{ openPiece\(tr, r\); goToShot\(tr, r, shot\); \} \}/);
  assert.match(editor, /\{#each bar\.groups as g \(g\.key\)\}<div class="g" data-group=\{g\.key\}>.*\{@render g\.snip\('editor'\)\}/);
  assert.match(editor, /\{@render bar\.band\(\)\}/, 'Adjust, the render line, the shaft note and the orgasm live here');
  assert.match(lane, /\(!!tr\.rangeSel && piece\?\.run === r\.id\)/, 'its controls show for the selected piece wherever the playhead is');
});

test('the Orgasm editor under Adjust gets the whole width: it is a size container, so as a flex item at its own width it is 0 px', () => {
  assert.match(read('timeline/FxEditor.svelte'), /\.fxe \{[^}]*container: fxe \/ inline-size;/);
  assert.match(lane, /\.bandmore \{[^}]*align-items: flex-start;/);
  assert.match(lane, /\.bandorg \{[^}]*align-self: stretch;/);
});

test("a group's popover (Pair, size) opens only where it was pressed: the row's and the editor's never both", () => {
  assert.match(lane, /\{#snippet gPair\(at = 'row'\)\}/);
  assert.match(lane, /<Popover bind:open=\{\(\) => pairOpen === at, \(v\) => \(pairOpen = v \? at : ''\)\}/);
  assert.match(lane, /\{#snippet gFused\(at = 'row'\)\}/);
  assert.match(lane, /<Popover bind:open=\{\(\) => fusedOpen === at && padOn,/);
  for (const k of ['reach', 'src', 'pair', 'vs', 'fused', 'where', 'size']) assert.match(lane, new RegExp(`key: '${k}'`), k);
  for (const k of ['pad', 'pin', 'depth']) assert.doesNotMatch(lane, new RegExp(`key: '${k}'`), `${k}: in the Fused popover now`);
  assert.doesNotMatch(lane, /pinPad|padMoveStart|fusePadPin|padfloat/, 'no pinned floating pad');
});

test('the run strip: taller, sized by ui.density; its ends snap and nudge', () => {
  assert.match(lane, /const RR = \{ compact: 22, default: 26, comfortable: 30 \};/);
  assert.match(lane, /app\.settings\.get\('ui\.density'\)/);
  assert.match(strip, /\{@attach editorItem\(endItem\(r\.id, 0\)\)\}/, 'a clicked end is the editor selection: the arrows nudge it');
  assert.match(strip, /tr\.moveRangeEnd\(id, end, nudgedEnd\(r, end, dx, g\), \{ label: `Nudge \$\{tr\.pieceNo\(id\)\} \$\{end \? 'end' : 'start'\}` \}\)/, 'one undo step a nudge, naming the piece');
  assert.match(strip, /class="words"/);
  assert.match(strip, /label: 'Flip this piece'/);
});

test('the lane buttons stand in a column on the left of the header cell', () => {
  const head = read('lanes/LaneHeader.svelte');
  assert.match(head, /\.bw\.cell \.btns \{[^}]*left: var\(--space-2\);[^}]*flex-direction: column;/);
  assert.match(head, /@container lanehead \(max-height: 96px\) \{ \.bw\.cell \.btns \{ top: auto; flex-direction: row;/, 'a short lane: a row again');
  assert.match(read('lanes/LaneStack.svelte'), /\.lhead \{[^}]*container: lanehead \/ size; overflow: hidden;/, 'the cell clips: never over the next lane');
});

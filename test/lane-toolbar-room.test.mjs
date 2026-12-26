// The lane toolbar keeps Groups, Fusion track and Track part on every screen (lanes/toolbar-room.js): at 1366 px the select modes
// pushed the painting button into the cog's popover. The widths beside the slot are measured in the shell (one axis, Clean joins on).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toolbarRoom, ICONS, WORDS } from '../src/features/lanes/toolbar-room.js';

// px the rest of the bar takes: folded, unfolded, with the select modes
const USED = { compact: [347, 772, 1023], default: [369, 834, 1101], comfortable: [387, 880, 1157] };
const slot = (w, d) => { const r = toolbarRoom(w, d, 65); return w - USED[d][r.modes ? 2 : r.fold ? 0 : 1]; };

test('the Track buttons are in the bar at every window width, with their words on the usual screens', () => {
  for (const d of Object.keys(USED)) for (let w = 900; w <= 3440; w++) assert.ok(slot(w, d) >= ICONS, `${d} ${w}: ${slot(w, d)}`);
  for (const d of Object.keys(USED)) for (let w = 1280; w <= 3440; w++) assert.ok(slot(w, d) >= WORDS, `${d} ${w}: ${slot(w, d)}`);
});
test('more axis chips put the select modes away sooner; an unmeasured bar shows everything', () => {
  assert.equal(toolbarRoom(1480, 'default', 65).modes, true);
  assert.equal(toolbarRoom(1480, 'default', 200).modes, false);
  assert.deepEqual(toolbarRoom(0), { fold: false, modes: true });
});
test('the toolbar and its Track buttons use these widths', () => {
  const read = (f) => readFileSync(new URL('../src/features/' + f, import.meta.url), 'utf8');
  assert.match(read('lanes/LaneToolbar.svelte'), /toolbarRoom\(w, app\.settings\.get\('ui\.density', 'default'\), chipsW\)/);
  assert.match(read('tracking/TrackButtons.svelte'), /fit === 'inline' \|\| w >= ICONS\), worded = \$derived\(!fit && w >= WORDS\)/);
});

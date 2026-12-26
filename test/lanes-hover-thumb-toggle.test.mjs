// paw-wxo1: "Frame thumbnail on hover" (lanes.hoverThumb) did nothing: its reader (lanes/thumbs.js) was deleted in a4b78b5d and
// the timeline's hover tip shows the frame whatever it says. Less, not more: the toggle goes (setting, View command, toolbar
// check, the lane tip's unused thumbnail), the hover tip's frame stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './player-harness.mjs';
const { SCHEMA } = await import('../src/app/settings.svelte.js');
const cmds = (await import('../src/features/lanes/commands.js')).default;

test('no hover-thumbnail toggle that nothing reads', () => {
  assert.equal(SCHEMA['lanes.hoverThumb'], undefined, 'setting');
  assert.equal(cmds.find((c) => c.id === 'lanes.toggleHoverThumb'), undefined, 'View command');
  assert.doesNotMatch(readFileSync(new URL('../src/features/lanes/LaneToolbar.svelte', import.meta.url), 'utf8'), /HoverThumb/, 'toolbar check');
});

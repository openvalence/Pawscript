// Esc mid-drag cancels the drag, whatever is selected (an action, an effect, a run end is an editor selection that takes Esc too)
// and whatever tool is open; the selection stays, and the next Esc drops it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Registry } from '../src/app/commands.js';
import { beginDrag, dragActive } from '../src/lib/drag.js';
import editorCommands from '../src/app/editor-commands.js';
import { holdEditorItem } from '../src/ui/kit/editor-item.svelte.js';

const ESC = () => ({ code: 'Escape', key: 'Escape', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, target: null, timeStamp: 0, preventDefault() {} });

test('Esc: the drag first, then the selection', () => {
  const log = [], app = { settings: { get: (k, d) => d } }, reg = new Registry({ app });
  reg.register(editorCommands, 'app');
  reg.register([{ id: 'tool.close', keys: ['Escape'], run: () => log.push('tool') }], 'f');
  holdEditorItem({ nudge() {}, drop: () => log.push('drop') });
  beginDrag(() => log.push('cancel'));
  reg.handleKey(ESC());
  assert.deepEqual([log, dragActive()], [['cancel'], false]);
  reg.handleKey(ESC());
  assert.deepEqual(log, ['cancel', 'drop']);
  const release = beginDrag(() => log.push('late'));
  release();
  reg.handleKey(ESC());
  assert.deepEqual(log, ['cancel', 'drop', 'tool'], 'a drag released is no drag');
});

test('createApp registers it before every feature; the stroke lane and its layers (effect handles, the Autorange band) use it', () => {
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), app = src('app/app.svelte.js'), lane = src('features/lanes/LaneView.svelte');
  assert.ok(app.indexOf('reg.register(editorCommands') < app.indexOf('reg.register(commands,'));
  assert.equal(editorCommands[0].id, 'timeline.drag.cancel');
  assert.match(lane, /topped = t; escOn\(e\)/);
  assert.match(lane, /claimed = true; escOn\(e\)/);
  assert.match(lane, /function onUp\(e\) \{\s*escOff\(\)/, 'release drops it');
  assert.match(lane, /function onCancel\(\) \{ escOff\(\);/, 'cancel drops it');
  assert.match(lane, /stopEdge\(\); escOff\(\); \}/, 'unmount drops it');
  assert.match(lane, /kind !== 'scrub'\) app\.player\.seek\(from0\)/, 'the playhead goes back to where it was');
});

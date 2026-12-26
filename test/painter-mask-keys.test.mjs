// The mask chain canvas's keys (Blender's node editor, features/labeling/maskkeys.js) and the edits they run: dissolve keeps the
// wire through, Shift+D's duplicate keeps the wires among the copies and their inputs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MASK_KEYS, maskKeyAction, MASK_MENU_KEYS } from '../src/features/labeling/maskkeys.js';
import { createMaskCatalog } from '../src/lib/graph/nodes/map.js';
import { emptyGraph, applyPreset, dissolveNodes, duplicate } from '../src/lib/graph/model.js';

test('the key table: Blender node editor keys; the script graph keeps its own (no keyAction there)', () => {
  const want = { X: 'delete', Delete: 'delete', Backspace: 'delete', 'Ctrl+X': 'dissolve', 'Shift+D': 'duplicate', G: 'grab', 'Shift+A': 'add',
    A: 'toggleAll', 'Ctrl+A': 'selectAll', 'Alt+A': 'selectNone', M: 'mute', H: 'collapse', Home: 'fit', '.': 'frame', 'Ctrl+C': 'copy', 'Ctrl+V': 'paste',
    Enter: 'confirm', Escape: 'escape' };
  for (const [k, v] of Object.entries(want)) assert.equal(maskKeyAction(k), v, k);
  assert.equal(maskKeyAction('Ctrl+D'), '', 'Ctrl+D no longer duplicates here: one way, Shift+D');
  assert.equal(maskKeyAction('B'), '');
  assert.equal(MASK_MENU_KEYS.duplicate, 'Shift+D'); assert.equal(MASK_MENU_KEYS.cut, null, 'Ctrl+X is dissolve here');
  assert.ok(Object.isFrozen(MASK_KEYS));
});

const reg = createMaskCatalog();
function chain() {
  return applyPreset(emptyGraph(), reg, {
    nodes: [{ id: 'h', type: 'src.heat', x: 0, y: 0 }, { id: 's', type: 'map.smooth', x: 300, y: 0 }, { id: 't', type: 'map.threshold', x: 600, y: 0 }, { id: 'o', type: 'map.mask', x: 900, y: 0 }],
    links: [{ from: 'h', out: 'map', to: 's', in: 'map' }, { from: 's', out: 'map', to: 't', in: 'map' }, { from: 't', out: 'map', to: 'o', in: 'mask' }],
  }, { x: 0, y: 0 });
}

test('Ctrl+X dissolve on a three-node chain: the wire runs through', () => {
  const { graph, map } = chain();
  const g = dissolveNodes(graph, reg, [map.s]);
  assert.ok(!g.nodes.some((n) => n.id === map.s));
  assert.ok(g.links.some((l) => l.from === map.h && l.to === map.t && l.in === 'map'), 'heat now feeds threshold');
  assert.equal(g.links.length, 2);
});

test('Shift+D duplicate: wires among the copies kept, their inputs from outside kept, outputs to outside not', () => {
  const { graph, map } = chain();
  const r = duplicate(graph, [map.s, map.t], { dx: 0, dy: 0, keepInputs: true });
  const cs = r.map[map.s], ct = r.map[map.t];
  assert.ok(r.graph.links.some((l) => l.from === cs && l.to === ct), 'internal wire');
  assert.ok(r.graph.links.some((l) => l.from === map.h && l.to === cs), 'the input from heat');
  assert.ok(!r.graph.links.some((l) => l.from === ct && l.to === map.o), 'the Mask keeps its own feed');
  assert.equal(r.graph.links.length, 3 + 2);
  const plain = duplicate(graph, [map.s, map.t]);
  assert.equal(plain.graph.links.length, 3 + 1, 'the script graph default: internal wires only');
});

// QA walk: dragging an action's end was the undo step "Move vaginal penetration"; an edge drag says resize and which edge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dragLabel } from '../src/features/timeline/action-rail.js';
import { pathOfAct } from '../src/features/timeline/paths.js';

test('an action drag is named by what it does', () => {
  const m = { id: 'a', kind: 'base', tag: 'VA1', path: pathOfAct('VA1'), t0: 0 };
  assert.deepEqual(['body', 't0', 't1'].map((p) => dragLabel(m, p)), ['Move Vaginal penetration', 'Resize Vaginal penetration start', 'Resize Vaginal penetration end']);
  assert.equal(dragLabel({ kind: 'base', tag: 'act' }, 't1'), 'Resize action end', 'a "?" has no name');
});

// paw-mw4x: the script node graph is gone; a project saved with its `graphs` block opens and the block is dropped (never saved again).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, serialize } from '../src/lib/io/index.js';
import { appDocFrom, projectDoc } from '../src/app/project-logic.js';

test('an old graphs block loads without a crash and is not written back', () => {
  const text = JSON.stringify({ format: 'pawproj', version: 5, axes: { stroke: [[0, 10], [500, 90]] }, activeAxis: 'stroke',
    graphs: { v: 1, items: [{ v: 1, id: 'g1', name: 'Graph 1', rate: 50, nodes: [{ id: 'n', type: 'src.axis', x: 0, y: 0 }], links: [] }] }, other: 7 });
  const d = appDocFrom(parse(text));
  assert.equal(d.graphs, undefined);
  assert.equal(d.project.extra.graphs, undefined);
  assert.equal(d.project.extra.other, 7, 'other unknown keys still ride along');
  const back = JSON.parse(serialize(projectDoc(d)));
  assert.equal(back.graphs, undefined);
  assert.equal(back.other, 7);
});

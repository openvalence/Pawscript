// paw-a1vb (bug hunt #4): an X-ray view Describe saw on a shot that is not one: the shot menu shows it, and turning it off sticks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shotView } from '../src/features/timeline/read.js';
import { setShotTag, normShots } from '../src/features/timeline/shotlist.js';
import { shotMenu } from '../src/features/timeline/scenes-menu.js';

const T = (shots) => ({ shots, marks: [], detail: { spans: [] }, signal: { spans: [] }, fx: [], dur: shots.at(-1).end_ms });
const xrayShot = (o = {}) => ({ start_ms: 0, end_ms: 10000, describe: { summary: { acts: [], positions: [], views: ['x-ray_view'] }, tags: [] }, ...o });
const xray = (shots) => shotMenu(shots, 0, {}, {}).find((it) => it.id === 'xray');

test('Describe-detected X-ray: the menu shows it checked, X-ray off sticks, on again undoes the off', () => {
  const shots = normShots([xrayShot()]);
  assert.equal(shotView(T(shots), 0), 'internal', 'the readers treat it as x-ray');
  assert.equal(xray(shots).checked, true, 'the menu shows the view the readers use');
  const off = setShotTag(shots, 0, 'internal', false);
  assert.ok(off, 'turning it off is an edit');
  assert.notEqual(shotView(T(off), 0), 'internal');
  assert.equal(xray(off).checked, false);
  assert.deepEqual(normShots(off), off, 'the off survives a save and load');
  const on = setShotTag(off, 0, 'internal', true);
  assert.equal(shotView(T(on), 0), 'internal');
  assert.equal(setShotTag(on, 0, 'internal', true), null, 'already on');
});

test('a shot Describe saw no X-ray on: on and off as before, no stored override', () => {
  const plain = normShots([{ start_ms: 0, end_ms: 10000 }]);
  assert.equal(xray(plain).checked, false);
  assert.equal(setShotTag(plain, 0, 'internal', false), null, 'already off');
  const on = setShotTag(plain, 0, 'internal', true);
  assert.deepEqual(on[0].tags, ['internal']);
  assert.equal(setShotTag(on, 0, 'internal', false)[0].tags, undefined, 'off: nothing stored');
});

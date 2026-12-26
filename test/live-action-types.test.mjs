// paw-a1vb (bug hunt #117): Live action on then off gives each shot back the type it had before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setLive, setCamera } from '../src/features/tracking/live-action.js';
import { setShotType, normShots } from '../src/features/timeline/shotlist.js';
import { applyDetected } from '../src/features/timeline/shots.js';

const types = (app) => app.doc.shots.map((s) => s.type ?? null);
const mk = () => {
  const shots = [0, 1, 2, 3, 4].map((i) => ({ start_ms: i * 1000, end_ms: (i + 1) * 1000 }));
  shots[2] = { ...shots[2], type: 'handheld' };   // his, by hand (an old project: Moving on load)
  shots[4] = { ...shots[4], type: 'povBottom' };  // his, by hand
  return { doc: { shots: normShots(shots), liveAction: null }, transact: (_n, f) => f() };
};
const noLive = (app) => app.doc.shots.every((s) => !('typeBeforeLive' in s));

test('live action on -> off: the types he set before come back', () => {
  const app = mk(), before = types(app);
  setLive(app, true);
  assert.deepEqual(before, [null, null, 'moving', null, 'povBottom']);
  assert.deepEqual(types(app), Array(5).fill('moving'), 'on: Moving on every shot');
  setCamera(app, 'static');
  assert.deepEqual(types(app), Array(5).fill('static'));
  setLive(app, false);
  assert.deepEqual(types(app), before);
  assert.ok(noLive(app), 'nothing left behind');
});

test('a type he picks while live stays when live action goes off', () => {
  const app = mk();
  setLive(app, true);
  app.doc.shots = setShotType(app.doc.shots, 1, 'reciprocal');
  setLive(app, false);
  assert.deepEqual(types(app), [null, 'reciprocal', 'moving', null, 'povBottom']);
  assert.ok(noLive(app));
});

test('a type he picks while live stays when the camera kind changes', () => {
  const app = mk();
  setLive(app, true);
  app.doc.shots = setShotType(app.doc.shots, 1, 'reciprocal');
  setCamera(app, 'static');
  assert.deepEqual(types(app), ['static', 'reciprocal', 'static', 'static', 'static']);
  setCamera(app, 'handheld');
  assert.deepEqual(types(app), ['moving', 'reciprocal', 'moving', 'moving', 'moving']);
  setLive(app, false);
  assert.deepEqual(types(app), [null, 'reciprocal', 'moving', null, 'povBottom']);
  assert.ok(noLive(app));
});

test('a re-Detect while live keeps a cut whose shots had different types before live', () => {
  const app = mk();
  app.doc.shots = app.doc.shots.map((s) => ({ ...s, cutAuto: s.start_ms }));   // every cut Detect's, untouched
  setLive(app, true);
  const det = [{ start_ms: 0, end_ms: 5000 }];   // Detect sees no cut now
  const after = applyDetected(app.doc.shots, det).map((s) => [s.start_ms, s.typeBeforeLive]);
  assert.deepEqual(after, [[0, null], [2000, 'moving'], [3000, null], [4000, 'povBottom']]);
});

test('the switch says that Detect and Flow track must run again, when one of them has been here', () => {
  const said = [], app = { ...mk(), toast: (m) => said.push(m) };
  setLive(app, true); setLive(app, true); setLive(app, false);
  assert.deepEqual(said, ['Live action on: run Detect and Flow track again to use it', 'Live action off: run Detect and Flow track again']);
  said.length = 0;
  app.doc = { shots: normShots([{ start_ms: 0, end_ms: 5000 }]), liveAction: null };
  setLive(app, true);
  assert.deepEqual(said, [], 'a new video: nothing to run again');
  setLive(app, false);
  app.doc.ghosts = [{ id: 'run1', source: { kind: 'tracker', tracker: 'flow_field' } }];
  setLive(app, true);
  assert.equal(said.length, 1, 'one shot with a Flow run');
});

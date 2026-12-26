// The movable control groups (src/app/control-groups.js): where a group may go, where a drop puts it, and its place kept per
// mode in the layout (src/app/layout.svelte.js, compiled for the server as in app-layout.test.mjs), put back home.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileModule } from 'svelte/compiler';
import { GROUPS, HOME, placeOf, dropPlace, takes } from '../src/app/control-groups.js';

const code = compileModule(readFileSync(new URL('../src/app/layout.svelte.js', import.meta.url), 'utf8'), { filename: 'layout.svelte.js', generate: 'server' }).js.code
  .replace(/from 'svelte\/internal\/server'/, `from '${import.meta.resolve('svelte/internal/server')}'`)
  .replace(/from '\.\/([\w-]+\.js)'/g, (_, f) => `from '${new URL('../src/app/' + f, import.meta.url)}'`);
const { Layout, LAYOUT_V } = await import('data:text/javascript,' + encodeURIComponent(code));
const mockApp = (values = {}, mode = 'track') => {
  const v = { 'layout.v': LAYOUT_V, ...values };
  return { v, mode, panels: [], settings: { get: (k, d) => (v[k] ?? d), set: (k, x) => { v[k] = x; } } };
};

test('only the run controls move for now: home, the toolbar rail, floating', () => {
  assert.deepEqual(Object.keys(GROUPS), ['run']);
  assert.ok(['home', 'rail', 'float'].every((d) => takes('run', d)));
  assert.equal(takes('run', 'left'), false);
  assert.equal(takes('nope', 'home'), false);
});

test('a stored place made safe: unknown, a dock the group does not take, a float without numbers: home', () => {
  assert.deepEqual(placeOf(undefined, 'run'), HOME);
  assert.deepEqual(placeOf({ at: 'rail' }, 'run'), { at: 'rail' });
  assert.deepEqual(placeOf({ at: 'float', x: 40, y: 50 }, 'run'), { at: 'float', x: 40, y: 50 });
  assert.deepEqual(placeOf({ at: 'float', x: 'a' }, 'run'), HOME);
  assert.deepEqual(placeOf({ at: 'left' }, 'run'), HOME);
  assert.deepEqual(placeOf({ at: 'rail' }, 'nope'), HOME);
  assert.deepEqual(placeOf('rail', 'run'), HOME);
});

test('a drop: on a slot that takes the group it docks there, anywhere else it floats where dropped', () => {
  assert.deepEqual(dropPlace('run', 'rail', 10, 10), { at: 'rail' });
  assert.deepEqual(dropPlace('run', 'home', 10, 10), { at: 'home' });
  assert.deepEqual(dropPlace('run', null, 120.4, 300.6), { at: 'float', x: 120, y: 301 });
  assert.deepEqual(dropPlace('run', 'left', 5, 6), { at: 'float', x: 5, y: 6 }, 'a slot that does not take it: floats');
  assert.equal(dropPlace('nope', 'rail', 0, 0), null);
});

test('the place is kept per mode in the layout setting, and survives a restart', () => {
  const app = mockApp();
  const L = new Layout(app);
  assert.deepEqual(L.group('run'), HOME);
  L.placeGroup('run', { at: 'rail' });
  assert.deepEqual(L.group('run'), { at: 'rail' });
  assert.deepEqual(app.v.layout.track.groups, { run: { at: 'rail' } });
  assert.deepEqual(new Layout(app).group('run'), { at: 'rail' }, 'read back from the settings');
  app.mode = 'refine';
  assert.deepEqual(L.group('run'), HOME, 'another mode keeps its own');
  app.mode = 'track';
  L.placeGroup('run', { at: 'float', x: 200, y: 90 });
  assert.deepEqual(L.group('run'), { at: 'float', x: 200, y: 90 });
});

test('Put back: home again, nothing stored; a bad place stores nothing either', () => {
  const app = mockApp();
  const L = new Layout(app);
  L.placeGroup('run', { at: 'rail' });
  L.putBack('run');
  assert.deepEqual(L.group('run'), HOME);
  assert.deepEqual(app.v.layout.track.groups, {});
  L.placeGroup('run', { at: 'nowhere' });
  assert.deepEqual(app.v.layout.track.groups, {});
});

test('Reset layout puts the groups back too', () => {
  const app = mockApp();
  const L = new Layout(app);
  L.placeGroup('run', { at: 'rail' });
  L.reset();
  assert.deepEqual(L.group('run'), HOME);
});

test('the groups at a place: only those whose owner drew their controls (a body)', () => {
  const L = new Layout(mockApp());
  L.placeGroup('run', { at: 'rail' });
  assert.deepEqual(L.groupsAt('rail'), []);
  const off = L.setBody('run', () => {});
  assert.deepEqual(L.groupsAt('rail'), ['run']);
  assert.deepEqual(L.groupsAt('home'), []);
  off();
  assert.deepEqual(L.groupsAt('rail'), []);
});

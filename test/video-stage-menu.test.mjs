// paw-j5tlo: the video stage. An overlay's cleanup removes its own drawer, never the one a remount added under the same id; the
// shaft bar's appearance is one global setting a video's own record only overrides; the stage's menu names the frame and lists
// every overlay with its state.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, O, PB, MENU;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  O = await server.ssrLoadModule('/src/features/video/overlays.svelte.js');
  PB = await server.ssrLoadModule('/src/features/video/posbar.js');
  MENU = await server.ssrLoadModule('/src/features/video/menu.js');
});
after(() => server?.close());

test('an overlay removed by its own token: the cleanup of the old mount leaves its successor', () => {
  const L = new O.Overlays();
  const off1 = L.add({ id: 'hydra.view', draw() {} });
  const second = { id: 'hydra.view', draw() {} };
  L.add(second);                     // the new mount adds first ...
  off1();                            // ... then the old one cleans up
  assert.deepEqual(L.drawers, [second]);
  const off2 = L.add({ id: 'x', draw() {} });
  off2(); off2();
  assert.equal(L.drawers.length, 1);
});

test('the bar look: appearance from the global setting, the video\'s own record wins while it has one', () => {
  const g = { width: 20, opacity: 0.9, color: 'white', labels: false };
  assert.deepEqual([PB.lookOf(null, g).width, PB.lookOf(null, g).color, PB.lookOf(null, g).labels], [20, 'white', false]);
  assert.equal(PB.lookOf({ on: true, width: 8, color: 'warn' }, g).width, 8, 'an older per-video value keeps working');
  assert.equal(PB.lookOf({ on: true, width: 8 }, g).color, 'white', 'a field the video has no value for falls back to the global');
  assert.equal(PB.lookOf({ on: true, along: 0.2 }).width, 0, 'no global: the defaults');
  assert.equal(PB.lookOf({ on: true, along: 0.2 }, g).along, 0.2, 'what depends on the footage stays per video');
});

test('the stage menu: the frame as time and number, then every overlay with its state, then the frame out', () => {
  const cmds = new Map([['video.hud', { checked: () => true }], ['video.posBar', { checked: () => false }], ['video.copyFrame', {}], ['video.saveFrame', {}]]);
  const app = { mode: 'refine', player: { displayMs: 12345, clock: { frameAt: () => 369 }, ui: {} }, settings: { get: () => 'blobs', set() {} },
    commands: { get: (id) => cmds.get(id), enabled: () => true, whyNot: () => '', keysFor: () => [], run() {} } };
  const items = MENU.stageItems(app);
  assert.equal(items[0].section, '0:12.3 · f369');
  const overlays = items.find((x) => x.label === 'Overlays').items;
  assert.deepEqual(overlays.filter((x) => x.label && x.type === 'checkbox').map((x) => [x.label, x.checked]), [['Readouts', true], ['Position bar', false]]);
  assert.ok(overlays.some((x) => x.label === 'Run overlay' && x.items.some((o) => o.label === 'Points only')));
  assert.deepEqual(items.filter((x) => x.command).map((x) => x.command), ['video.copyFrame', 'video.saveFrame']);
  assert.ok(!items.some((x) => x.label === 'Open in Groups'), 'only in the Track tab');
});

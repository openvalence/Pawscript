// paw-wra0: a clean quit within STABLE_MS of a start-up reopen is not a crash: the "opening" mark goes with the close, so
// the next start reopens the document.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { openGuarded, wasOpening } from '../src/app/open-guard.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let server, W;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  W = await server.ssrLoadModule('/src/app/writing.svelte.js');
});
after(() => server?.close());

const memStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('quitting 1 s after a start-up reopen clears its mark; a close held by unwritten work keeps it', async () => {
  const st = memStorage(), P = 'C:/clips/gen.pawproj';
  assert.equal(await openGuarded(st, P, async () => true, { stableMs: 60000 }), true);
  assert.equal(wasOpening(st, P), true, 'held for STABLE_MS');
  let all = false, closed = 0;
  const app = { settings: { storage: st }, backend: { windowCloseNow: async () => { closed++; } }, tabs: { apps: [], closeAll: async () => all } };
  await W.closeApp(app);   // a document could not be written: the app stays, nothing is cleared
  assert.equal(closed, 0);
  assert.equal(wasOpening(st, P), true);
  all = true;
  await W.closeApp(app);
  assert.equal(closed, 1);
  assert.equal(wasOpening(st, P), false, 'the next start reopens it');
});

// paw-x1gb: the Tauri settings adapter (start.js nativeStorage) has getItem / setItem only, so a removeItem clear threw (swallowed)
// and the marks stayed; and a setting changed just before the quit sat in the 200 ms debounce when the window went
test('a clean quit on a getItem/setItem-only storage clears the marks and writes a just-changed setting', async () => {
  const m = new Map(), st = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }, P = 'C:/clips/gen.pawproj';
  const { Settings } = await server.ssrLoadModule('/src/app/settings.svelte.js');
  const settings = new Settings(st);
  assert.equal(await openGuarded(st, P, async () => true, { stableMs: 60000 }), true);
  settings.set('player.rate', 1.5);
  let atFinish;
  const app = { settings, backend: {}, tabs: { apps: [], closeAll: async () => true } };
  await W.closeApp(app, () => { atFinish = JSON.parse(m.get('pawscript.settings') || '{}')['player.rate']; });
  assert.equal(wasOpening(st, P), false, 'the next start reopens it');
  assert.equal(atFinish, 1.5, 'in the settings file when the window goes');
});

test('closing the app turns the device off before anything is written (paw-wjpsx)', async () => {
  const log = [];
  const app = { settings: { storage: memStorage() }, backend: {}, tabs: { apps: [{ doc: {} }, { doc: {}, playback: { setEnabled: (on) => log.push('device ' + on) } }], closeAll: async () => { log.push('write'); return true; } } };
  await W.closeApp(app, () => { log.push('closed'); });
  assert.deepEqual(log, ['device false', 'write', 'closed']);
});

// paw-wra0 follow-up: a reload or close (a dev merge burst's reload included) fires pagehide and clears the marks; a renderer
// crash fires nothing, so the crash guard still holds
test('a pagehide after a start-up reopen clears its mark', async () => {
  const { clearOnHide } = await import('../src/app/open-guard.js');
  const st = memStorage(), P = 'C:/clips/gen.pawproj', win = new EventTarget();
  clearOnHide(win, st);
  assert.equal(await openGuarded(st, P, async () => true, { stableMs: 60000 }), true);
  assert.equal(wasOpening(st, P), true);
  win.dispatchEvent(new Event('pagehide'));
  assert.equal(wasOpening(st, P), false, 'the next start reopens it');
});

// the app wires it: its window's pagehide clears the marks until destroy() removes the listener with the usage ones. t.after:
// a failed assert still stops the app (its usage heartbeat keeps node alive) and puts the window back
const withApp = async (t) => {
  const win = Object.assign(new EventTarget(), { document: Object.assign(new EventTarget(), { visibilityState: 'visible' }) });
  const had = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = win;
  const { createApp } = await server.ssrLoadModule('/src/app/app.svelte.js');
  const st = memStorage(), app = createApp({ storage: st });
  t.after(() => { app.usage.stop(); if (had) Object.defineProperty(globalThis, 'window', had); else delete globalThis.window; });
  const P = 'C:/clips/gen.pawproj', hide = async () => { await openGuarded(st, P, async () => true, { stableMs: 60000 }); win.dispatchEvent(new Event('pagehide')); return wasOpening(st, P); };
  return { app, hide };
};

test('an app clears the marks on its window pagehide until it is destroyed', async (t) => {
  const { app, hide } = await withApp(t);
  assert.equal(await hide(), false, 'cleared by the app');
  app.destroy();
  assert.equal(await hide(), true, 'removed with the app');
});

// the first tab's app owns the usage log: closed while another tab lives, its usage listeners stay (destroy) and so does the guard
test('the usage-owning app destroyed while another tab lives keeps the pagehide guard', async (t) => {
  const { app, hide } = await withApp(t), { createApp } = await server.ssrLoadModule('/src/app/app.svelte.js');
  const other = createApp({ settings: app.settings, usage: app.usage, tabs: app.tabs });
  t.after(() => other.destroy());
  app.tabs.apps = [...app.tabs.apps, other];
  app.destroy();
  assert.equal(await hide(), false, 'still cleared: the window lives on');
});

// paw-mwqm2: "Check for updates at start": on by default in the installed app only, there once a day at most, and it only tells.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const KEY = 'updates.checkAtStart', DAY = 24 * 3600e3, NOW = 1.8e12;
let server, S, B, U;
before(async () => {
  const { createServer } = await import('vite');
  server = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  S = await server.ssrLoadModule('/src/app/settings.svelte.js');
  B = await server.ssrLoadModule('/src/features/updates/boot.js');
  U = await server.ssrLoadModule('/src/features/updates/store.svelte.js');
});
after(() => server?.close());

function appOf(packaged, stored = {}) {
  S.installedDefaults(packaged);
  const settings = new S.Settings(null), calls = [], toasts = [];
  settings.setMany(stored);
  return { settings, calls, toasts, toast: (t) => toasts.push(t), backend: {
    updateCheck: async () => { calls.push('check'); return { configured: true, current: '0.3.0', version: '0.3.1', packaged }; },
    updateDownload: async () => { calls.push('download'); } } };
}

test('the default per kind: on in the installed app, off in the portable one; a stored choice wins in both', () => {
  assert.deepEqual([true, false].map((p) => appOf(p).settings.get(KEY)), [true, false]);
  assert.deepEqual([true, false].map((p) => appOf(p, { [KEY]: !p }).settings.get(KEY)), [false, true]);
});

test('the installed app asks once a day at most, and only tells', async () => {
  const app = appOf(true);
  assert.equal(await B.startCheck(app, true, NOW), true);
  assert.equal(await B.startCheck(app, true, NOW + DAY - 1), false);
  assert.deepEqual([app.calls, app.toasts], [['check'], ['Pawscript 0.3.1 is out (you have 0.3.0)']]);
  assert.deepEqual([U.upd.phase, U.upd.found.version], ['idle', '0.3.1']);   // offered in Settings > Updates, nothing fetched
  assert.equal(await B.startCheck(app, true, NOW + DAY), true);
  assert.equal(await B.startCheck(app, true, NOW - 30 * DAY), true, 'a clock set back does not stop it for a month');
});

test('a failed ask counts as the day\'s; off asks nothing; the portable build, when on, asks at each start', async () => {
  const bad = appOf(true);
  bad.backend.updateCheck = async () => { bad.calls.push('check'); throw new Error('offline'); };
  await B.startCheck(bad, true, NOW);
  await B.startCheck(bad, true, NOW + 1000);
  assert.deepEqual([bad.calls, bad.toasts], [['check'], []]);
  const off = appOf(true, { [KEY]: false }), zip = appOf(false), zipOn = appOf(false, { [KEY]: true });
  assert.deepEqual([await B.startCheck(off, true, NOW), await B.startCheck(zip, false, NOW)], [false, false]);
  await B.startCheck(zipOn, false, NOW);
  await B.startCheck(zipOn, false, NOW + 1);
  assert.deepEqual([off.calls, zip.calls, zipOn.calls], [[], [], ['check', 'check']]);
});

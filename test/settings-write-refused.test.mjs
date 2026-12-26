// A settings file that cannot be written (a read-only file, a full disk): the native write fails after the call returned, so
// start.js only wrote it to the console, the status bar's "Settings not saved" never showed, and the changes were gone at the
// next start. Settings.flush waits for the write and says it; Retry (flush again) writes everything.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules') || !url.endsWith('.svelte.js')) return next(url, ctx);
    const file = fileURLToPath(url);
    return { format: 'module', shortCircuit: true, source: compileModule(readFileSync(file, 'utf8'), { filename: file, generate: 'server' }).js.code };
  },
});
const { Settings } = await import('../src/app/settings.svelte.js');
// start.js mounts the app when imported: its adapter alone is run here
const src = readFileSync(new URL('../src/start.js', import.meta.url), 'utf8').replace(/\r/g, '');
const nativeStorage = new Function('localStorage', src.match(/async function nativeStorage[\s\S]*?\n}\n/)[0] + 'return nativeStorage;')({ getItem: () => null, setItem() {} });
const tick = () => new Promise((r) => setTimeout(r, 5));

test('a refused write of settings.json is said, and Retry writes the change', async () => {
  let refuse = true, disk = {};
  const { storage } = await nativeStorage({ settingsGet: async () => ({ value: {}, warning: null }), settingsSet: async (v) => { if (refuse) throw { code: 'io', message: 'access is denied' }; disk = v; } });
  const s = new Settings(storage), warn = console.warn;
  console.warn = () => {};
  try {
    s.set('ui.theme', 'light'); s.flush(); await tick();
    assert.equal(s.writeError, 'access is denied');
    s.set('ui.density', 'compact'); s.flush(); await tick();
    assert.equal(s.writeError, 'access is denied', 'still refused: still said');
    refuse = false; s.flush(); await tick();
    assert.equal(s.writeError, '');
    assert.deepEqual(disk, { 'ui.theme': 'light', 'ui.density': 'compact' });
  } finally { console.warn = warn; }
});

test('a settings file that cannot be read at the start (another program holds it) is said: the defaults are not a reset', async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const { warning } = await nativeStorage({ settingsGet: async () => { throw { code: 'io', message: 'the file is in use' }; } });
    assert.match(warning || '', /the file is in use/);
    assert.match(warning, /start Pawscript again/i);
  } finally { console.warn = warn; }
});

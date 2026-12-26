// settings_set writes land in call order (src-tauri/js/backend.js settingsSet): each invoke is its own blocking-pool write
// in the shell (temp file, fsync, rename), so two sent together could finish the wrong way round and leave the older
// settings on disk (a debounced flush and a reset() 5 ms later; FirstStart's settingsSet racing a flush).
import { test } from 'node:test';
import assert from 'node:assert/strict';

let disk = null, inFlight = 0, maxInFlight = 0;
const delays = [];
globalThis.window = globalThis;
globalThis.__TAURI_INTERNALS__ = {
  transformCallback: () => 0,
  async invoke(cmd, args) {
    assert.equal(cmd, 'settings_set');
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, delays.shift() ?? 0));   // the first write is slow (fsync, a refused rename retried)
    disk = args.value; inFlight--;
  },
};
const { settingsSet } = await import('../src-tauri/js/backend.js');

test('two settings writes sent together: the newer one ends on disk, one write at a time', async () => {
  delays.push(40, 0);
  const older = settingsSet({ 'ui.theme': 'light', 'ui.density': 'compact' });
  const newer = settingsSet({ 'ui.density': 'compact' });   // reset('ui.theme') flushes at once
  await Promise.all([older, newer]);
  assert.deepEqual(disk, { 'ui.density': 'compact' });
  assert.equal(maxInFlight, 1);
});

test('a failed write does not stop the next one', async () => {
  const was = globalThis.__TAURI_INTERNALS__.invoke;
  let n = 0;
  globalThis.__TAURI_INTERNALS__.invoke = async (cmd, args) => { if (n++ === 0) throw { code: 'io', message: 'disk gone' }; disk = args.value; };
  try {
    await assert.rejects(settingsSet({ a: 1 }), { code: 'io' });
    await settingsSet({ a: 2 });
    assert.deepEqual(disk, { a: 2 });
  } finally { globalThis.__TAURI_INTERNALS__.invoke = was; }
});

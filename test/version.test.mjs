// Every build says which version it is: one version in the three places a build reads it from (and the two lock files), and the
// commit from PAWSCRIPT_COMMIT when the packaging sets it (its source copy has no git), else from git.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLine } from '../src/app/bug-report.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('package.json, Cargo.toml and tauri.conf.json name one version, their lock files too', () => {
  const v = JSON.parse(read('package.json')).version, lock = JSON.parse(read('package-lock.json'));
  assert.match(v, /^\d+\.\d+\.\d+$/);
  assert.deepEqual({
    tauri: JSON.parse(read('src-tauri/tauri.conf.json')).version,
    cargo: /^\[package\][^[]*?^version = "([^"]+)"/ms.exec(read('src-tauri/Cargo.toml'))?.[1],
    cargoLock: /name = "pawscript"\r?\nversion = "([^"]+)"/.exec(read('src-tauri/Cargo.lock'))?.[1],
    npmLock: lock.version, npmLockRoot: lock.packages[''].version,
  }, { tauri: v, cargo: v, cargoLock: v, npmLock: v, npmLockRoot: v });
});

test('the build names the commit it was given, else the one git says; About and the bug report show both', async () => {
  const was = process.env.PAWSCRIPT_COMMIT, build = async (c) => {
    if (c == null) delete process.env.PAWSCRIPT_COMMIT; else process.env.PAWSCRIPT_COMMIT = c;
    const d = (await import(`../vite.config.js?commit=${c}`)).default.define;
    return { v: JSON.parse(d.__PAWSCRIPT_VERSION__), b: JSON.parse(d.__PAWSCRIPT_BUILD__) };
  };
  try {
    const { v, b } = await build('0a38ef538ff724802fcfebfa16548523481f33e3');
    assert.equal(b.commit, '0a38ef53');
    assert.equal(buildLine(b, v), `Pawscript ${JSON.parse(read('package.json')).version}, build 0a38ef53 (${b.date})`);
    assert.match((await build(null)).b.commit, /^([0-9a-f]{7,}|unknown)$/);
    assert.match((await build('')).b.commit, /^([0-9a-f]{7,}|unknown)$/);
  } finally { if (was == null) delete process.env.PAWSCRIPT_COMMIT; else process.env.PAWSCRIPT_COMMIT = was; }
});

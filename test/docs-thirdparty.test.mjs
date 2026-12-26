// Root docs stay in sync with the manifests and the About dialog (README "Privacy", THIRD-PARTY.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lockStamp, NPM, pick } from '../dev/share/make-notices.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');

test('THIRD-PARTY.md names every package.json dependency', () => {
  const pkg = JSON.parse(read('package.json'));
  const doc = read('THIRD-PARTY.md');
  const names = [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})];
  assert.ok(names.length > 0);
  for (const n of names) assert.ok(doc.includes('`' + n + '`'), `THIRD-PARTY.md is missing npm package ${n}`);
});

test('THIRD-PARTY.md names every dependency of src-tauri/Cargo.toml and the device crate it uses', () => {
  // the device crate (packages/device/buttplug, shared with PawPlayer) carries the buttplug deps since paw-78til
  const toml = read('src-tauri/Cargo.toml') + '\n' + read('packages/device/buttplug/Cargo.toml');
  const doc = read('THIRD-PARTY.md');
  // crate names at the start of a line inside [dependencies] / [build-dependencies] tables
  const names = [];
  let inDeps = false;
  for (const line of toml.split('\n')) {
    const sec = line.match(/^\[([^\]]+)\]/);
    if (sec) { inDeps = /dependencies$/.test(sec[1]); continue; }
    const m = inDeps && line.match(/^([A-Za-z0-9_-]+)\s*=/);
    if (m) names.push(m[1]);
  }
  assert.ok(names.includes('tauri') && names.includes('tauri-build'));
  for (const n of names) assert.ok(doc.includes('`' + n + '`'), `THIRD-PARTY.md is missing crate ${n}`);
});

test('THIRD-PARTY.md gives the versions of the lock files', () => {
  const have = {};
  for (const m of read('src-tauri/Cargo.lock').matchAll(/^name = "([^"]+)"\r?\nversion = "([^"]+)"/gm)) (have[m[1]] ??= []).push(m[2]);
  for (const [k, v] of Object.entries(JSON.parse(read('package-lock.json')).packages)) if (k) (have[k.replace(/^node_modules\//, '')] ??= []).push(v.version);
  const rows = [...read('THIRD-PARTY.md').matchAll(/^\| `([^`]+)`[^|]*\| (\d+\.\d+[.\d]*) \|/gm)].filter((m) => have[m[1]]);
  assert.ok(rows.length > 20, 'the tables changed shape');
  for (const [, name, version] of rows) assert.ok(have[name].includes(version), `THIRD-PARTY.md: ${name} ${version}, locked: ${have[name]}`);
});

test('the notices of what is compiled into the exe are of today\'s lock files', () => {
  const notices = read('dev/share/LICENSES/LICENSE-app-libraries.txt');
  assert.ok(notices.includes(`Lock files: ${lockStamp()}`), 'a dependency changed: run node dev/share/make-notices.mjs');
  for (const n of ['buttplug_server', 'btleplug', 'hidapi', 'evalexpr', 'serialport', ...NPM]) assert.match(notices, new RegExp(`^${n} \\d`, 'm'), n);
});

test('of a free choice the MIT text is taken, of an AND every text', () => {
  const mit = 'Permission is hereby granted, free of charge, to any person', apache = 'Apache License';
  assert.deepEqual(pick('MIT OR Apache-2.0', [apache, mit]), [mit]);
  assert.deepEqual(pick('(MIT OR Apache-2.0) AND Unicode-3.0', [apache, mit]), [apache, mit]);
  assert.deepEqual(pick('Apache-2.0', [apache]), [apache]);
});

test('every license file the summary names is there', () => {
  for (const [, f] of read('dev/share/LICENSES-SUMMARY.txt').matchAll(/LICENSES\\((?:models\\)?[\w.+-]+\.txt)/g)) {
    // these two are copied from src/ by build-nas.ps1
    if (!/^(?:human-body-ATTRIBUTION|valence-vendor-LICENSE)\.txt$/.test(f)) assert.ok(existsSync(root + 'dev/share/LICENSES/' + f.replace('\\', '/')), f);
  }
});

test('README privacy section matches the About dialog', () => {
  const about = read('src/app/core-commands.js').match(/No telemetry: online only to download the runtime and models, check for an update \(Settings > Updates\) or reach your own Stash server or Valence hub\./);
  assert.ok(about, 'About dialog sentence moved: update this test and README.md');
  const readme = read('README.md');
  const privacy = readme.slice(readme.indexOf('## Privacy'));
  assert.ok(privacy.includes(about[0]), 'README "Privacy" must quote the About dialog sentence');
  // The "Where the app writes" table in API.md is the source of truth; README must carry every row of it.
  const api = read('src-tauri/API.md');
  const table = api.slice(api.indexOf('## Where the app writes'));
  const rows = table.split('\n').filter((l) => /^\| .* \| `/.test(l) && !l.startsWith('| What'));
  assert.ok(rows.length >= 8, 'API.md table shape changed');
  for (const r of rows) {
    const what = r.split('|')[1].trim();
    assert.ok(privacy.includes('| ' + what + ' |'), `README is missing the "${what}" row from API.md`);
  }
});

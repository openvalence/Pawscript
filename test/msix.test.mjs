// paw-mwqm2: the installed app's package (tools/msix), what the updater reads of it, and the release build's order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { manifest, appinstaller, icoPngs, msixName, msixUrl, NAME, SELF, UNSIGNED } from '../tools/msix/pack.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8').replaceAll('\r\n', '\n');
const publisher = 'CN=Ann "A" Example & Co, C=US';
const attr = (xml, tag, name) => xml.match(new RegExp(`<${tag}\\b[^>]*?\\s${name}="([^"]*)"`))?.[1];

test('the manifest: version a.b.c.0, the publisher from the setting, nothing left to fill', () => {
  const m = manifest({ version: '0.3.0', publisher });
  assert.equal(attr(m, 'Identity', 'Version'), '0.3.0.0');
  assert.equal(attr(m, 'Identity', 'Publisher'), 'CN=Ann &quot;A&quot; Example &amp; Co, C=US');
  assert.equal(attr(m, 'Identity', 'Name'), NAME);
  assert.doesNotMatch(m, /\{\{/);
  assert.equal(attr(manifest({ version: '0.3.0' }), 'Identity', 'Publisher'), UNSIGNED);
  for (const v of ['0.3', '0.3.0.0', '0.3.0-beta', undefined]) assert.throws(() => manifest({ version: v }), /a\.b\.c/);
  assert.equal(attr(manifest({ version: '0.3.0', build: '1' }), 'Identity', 'Version'), '0.3.0.1', 'a test of 0.3.1: over 0.3.0, under 0.3.1');
  assert.throws(() => manifest({ version: '0.3.0', build: '1a' }), /a\.b\.c/);
});

test('the manifest: full trust, real AppData folders, the files the app opens', () => {
  const m = manifest({ version: '0.3.0' });
  assert.match(m, /<desktop6:FileSystemWriteVirtualization>disabled</, 'else an uninstall deletes the library');
  const caps = [...m.matchAll(/Capability Name="(\w+)"/g)].map((x) => x[1]).sort();
  assert.deepEqual(caps, ['bluetooth', 'internetClient', 'privateNetworkClientServer', 'runFullTrust', 'unvirtualizedResources']);
  assert.deepEqual([...m.matchAll(/<uap:FileType\b[^>]*>([^<]+)</g)].map((x) => x[1]), ['.pawproj', '.paw']);
  assert.equal(attr(m, 'Application', 'Executable'), 'Pawscript.exe');
});

test('the .appinstaller names the same package, at the release and at the address the app asks', () => {
  const a = appinstaller({ version: '0.3.0', publisher }), m = manifest({ version: '0.3.0', publisher });
  for (const k of ['Name', 'Publisher', 'Version']) assert.equal(attr(a, 'MainPackage', k), attr(m, 'Identity', k), k);
  assert.equal(attr(a, 'MainPackage', 'Uri'), msixUrl('0.3.0'));
  assert.equal(attr(a, 'AppInstaller', 'Uri'), SELF);
  assert.doesNotMatch(a, /<UpdateSettings|<OnLaunch|AutomaticBackgroundTask/, 'Windows would update a desktop app without asking; the app checks (features/updates/boot.js)');
  assert.ok(read('src-tauri/src/msix.rs').includes(`APPINSTALLER: &str = "${SELF}"`));
  assert.ok(msixUrl('0.3.0').endsWith('/v0.3.0/' + msixName('0.3.0')));
  // publish-release.ps1 uploads under that name
  assert.ok(read('dev/share/publish-release.ps1').includes('Pawscript-$v-windows-x64.msix'));
});

test('the taskbar icon sizes come out of icon.ico', () => {
  assert.deepEqual(Object.keys(icoPngs(readFileSync(root + 'src-tauri/icons/icon.ico'))).map(Number), [16, 24, 32, 48, 64, 256]);
});

test('build-nas -Release: version check, gate, privacy gate, sign, then every zip and the MSIX, which is signed last', () => {
  const ps = read('dev/share/build-nas.ps1');
  const order = ['$versions[$_] -ne $Release', 'Native node dev/rig.mjs --test', "Step 'vite build'", 'Native cargo test', "tauri.js') build --no-bundle",
    "Stop-OnLeak 'code.zip, Guide", "Invoke-Signing $sign (Join-Path $Out 'Pawscript.exe')", '$one.part" -C', '-C $Out Pawscript.exe code.zip', 'tools\\msix\\pack.mjs', 'Invoke-Signing $sign $msix'];
  const at = order.map((s) => ps.indexOf(s));
  assert.ok(at.every((i) => i > 0), order.filter((_, i) => at[i] < 0).join('; '));
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  assert.match(ps, /\$env:PAWSCRIPT_COMMIT = \$commit/);
  for (const p of ['dev/share/build-nas.ps1', 'src/app/pack.js']) assert.doesNotMatch(read(p), /VITE_PAWSCRIPT_COMMIT/, p);   // one variable; packs read APP_BUILD as About does
  // a trial says so in a file, and publishing refuses it
  assert.match(ps, /-SkipGate\)'/);
  assert.match(read('dev/share/publish-release.ps1'), /NOT-FOR-RELEASE\.txt/);
});

test('the signing account and the publisher are not in the repo', () => {
  const s = read('dev/share/sign.ps1');
  assert.match(s, /pawscript-signing\.json/);
  assert.doesNotMatch(s, /codesigning\.azure\.net\/|CN=/);
});

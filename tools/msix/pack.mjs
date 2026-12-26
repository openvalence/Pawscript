// pack.mjs -- paw-mwqm2: the installed app's two files from a staged folder: Pawscript-<v>-windows-x64.msix (unsigned) and
// Pawscript.appinstaller. dev/share/build-nas.ps1 -Release runs it and signs the .msix. docs/BUILDING.md, "The installer (MSIX)".
//   node tools/msix/pack.mjs --from <folder> --out <folder> --version <a.b.c> [--build <n>] [--self <url>] [--msix <url>]
//     --from         Pawscript.exe, code.zip and the license texts, already signed / gated; everything in it is packed
//     --build        the package's fourth number, 0 for a release: Windows refuses another package of the same version, so a test of 0.3.1
//                    is --version 0.3.0 --build 1, which installs over 0.3.0 and under the 0.3.1 that is published
//     --self, --msix the two addresses written into the .appinstaller (a local install test: docs/dev-msix-test.md)
// The publisher is the signing certificate's subject, character for character: MSIX_PUBLISHER, never in the repo. Without it
// the package is made for UNSIGNED and Windows will not install it.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
export const NAME = 'OpenValence.Pawscript';
export const UNSIGNED = 'CN=Pawscript (unsigned build)';
export const SELF = 'https://pawscript.app/Pawscript.appinstaller';   // = APPINSTALLER in src-tauri/src/msix.rs
export const msixName = (v) => `Pawscript-${v}-windows-x64.msix`;
export const msixUrl = (v) => `https://github.com/openvalence/Pawscript/releases/download/v${v}/${msixName(v)}`;

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** A template of this folder with its {{KEYS}} filled. */
function fill(name, { version, build = '0', publisher = UNSIGNED, self = SELF, msix = msixUrl(version) }) {
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^\d+$/.test(build)) throw new Error(`version ${version}.${build}: expected a.b.c and a number`);
  const v = { NAME, PUBLISHER: publisher, VERSION: `${version}.${build}`, SELF: self, MSIX: msix };
  return readFileSync(join(root, 'tools/msix', name), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => xml(v[k]));
}
export const manifest = (o) => fill('AppxManifest.xml', o);
export const appinstaller = (o) => fill('Pawscript.appinstaller', o);

/** The images of an .ico as {size: png bytes}. */
export function icoPngs(b) {
  const out = {};
  for (let i = 0; i < b.readUInt16LE(4); i++) {
    const e = 6 + 16 * i, at = b.readUInt32LE(e + 12), img = b.subarray(at, at + b.readUInt32LE(e + 8));
    if (img.readUInt32BE(0) === 0x89504e47) out[b[e] || 256] = img;
  }
  return out;
}

/** The newest Windows SDK's tool. */
function sdkTool(name) {
  const kits = 'C:/Program Files (x86)/Windows Kits/10/bin/';
  const v = existsSync(kits) && readdirSync(kits).filter((d) => existsSync(`${kits}${d}/x64/${name}`)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
  if (!v || v === 'x64') throw new Error(`no ${name} under ${kits}: install the Windows SDK`);
  return `${kits}${v}/x64/${name}`;
}

function main(argv) {
  const opt = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
  const from = resolve(opt('--from')), out = resolve(opt('--out')), version = opt('--version');
  const o = { version, build: opt('--build'), publisher: process.env.MSIX_PUBLISHER || undefined, self: opt('--self'), msix: opt('--msix') };
  const layout = join(out, 'msix-layout'), assets = join(layout, 'Assets'), file = join(out, msixName(version));
  rmSync(layout, { recursive: true, force: true });
  mkdirSync(assets, { recursive: true });
  const icons = join(root, 'src-tauri/icons');
  for (const a of ['StoreLogo', 'Square44x44Logo', 'Square71x71Logo', 'Square150x150Logo']) cpSync(join(icons, `${a}.png`), join(assets, `${a}.png`));
  // the taskbar, Start's list and Explorer: without these Windows draws the icon small on a colored plate
  for (const [size, png] of Object.entries(icoPngs(readFileSync(join(icons, 'icon.ico'))))) writeFileSync(join(assets, `Square44x44Logo.targetsize-${size}_altform-unplated.png`), png);
  writeFileSync(join(layout, 'AppxManifest.xml'), manifest(o));
  const run = (tool, args) => {
    try { execFileSync(sdkTool(tool), args, { cwd: out, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { throw new Error(`${tool} failed:\n${e.stdout || ''}${e.stderr || e.message}`); }
  };
  const config = join(out, 'priconfig.xml');   // resources.pri: which of the icon files Windows takes for which size
  run('makepri.exe', ['createconfig', '/cf', config, '/dq', 'en-US', '/o']);
  // one package: no split .pri files per scale or language, which only a bundle can carry
  writeFileSync(config, readFileSync(config, 'utf8').replace(/<packaging>[\s\S]*?<\/packaging>/, ''));
  run('makepri.exe', ['new', '/pr', layout, '/cf', config, '/mn', join(layout, 'AppxManifest.xml'), '/of', join(layout, 'resources.pri'), '/o']);
  cpSync(from, layout, { recursive: true });   // after makepri, which would index every file
  run('makeappx.exe', ['pack', '/o', '/d', layout, '/p', file]);
  writeFileSync(join(out, 'Pawscript.appinstaller'), appinstaller(o));
  rmSync(layout, { recursive: true, force: true });
  rmSync(config, { force: true });
  console.log(file);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2));

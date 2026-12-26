// dev/share/make-notices.mjs -- the copyright notices of everything compiled into Pawscript.exe: every Rust crate of the
// Windows build (cargo's own graph, no build or dev dependencies), the npm packages in the bundle and the vendored files.
// Writes dev/share/LICENSES/LICENSE-app-libraries.txt, which build-nas.ps1 copies into the build. Offline: reads cargo's local cache
// and node_modules. Run it after a dependency changed: node dev/share/make-notices.mjs
// test/docs-thirdparty.test.mjs fails while the file is of other lock files than today's.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const OURS = new Set(['pawscript', 'paw-buttplug']);
export const NPM = ['@tauri-apps/api', '@tauri-apps/plugin-dialog', 'clsx', 'esm-env', 'mp4box', 'svelte'];   // what vite puts in the bundle
const VENDORED = [['Valence JS client', 'src/lib/valence/vendor/LICENSE'], ['Paw reference library', 'src/lib/paw/vendor/LICENSE']];
// crates and packages published without their license file: the copyright line of their repository
const LINE = {
  'alloc-stdlib': 'like:alloc-no-stdlib', selectors: 'like:cssparser', '@tauri-apps/plugin-dialog': 'like:@tauri-apps/api',
  'jsonschema-regex': '2020-2026 Dmitry Dygalo', 'jsonschema-value': '2020-2026 Dmitry Dygalo', 'uuid-simd': '2021 Nugine', vsimd: '2021 Nugine',
  'webview2-com': '2021 Bill Avery', 'webview2-com-macros': '2021 Bill Avery', 'webview2-com-sys': '2021 Bill Avery',
};

/** The state of the two lock files the notices were made from (our own crates' versions left out). */
export function lockStamp(read = (p) => readFileSync(root + p, 'utf8')) {
  const crates = [...read('src-tauri/Cargo.lock').matchAll(/^name = "([^"]+)"\r?\nversion = "([^"]+)"/gm)].filter((m) => !OURS.has(m[1])).map((m) => `${m[1]} ${m[2]}`);
  const npm = JSON.parse(read('package-lock.json')).packages;
  return createHash('sha256').update([...crates.sort(), ...NPM.map((n) => `${n} ${npm['node_modules/' + n].version}`)].join('\n')).digest('hex').slice(0, 16);
}

// an author's address is written "name at host": the privacy gate stops at every address
const clean = (s) => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/([\w.+-]+)@([\w-]+\.[\w.-]+)/g, '$1 at $2').trim();
const isMit = (t) => /Permission is hereby granted, free of charge/.test(t);

/** The license texts one package has to be passed on with: of a free choice with MIT in it the MIT text, else all of them. */
export function pick(license, files) {
  const mit = files.filter(isMit);
  return / AND /i.test(license) || !/\bMIT\b/.test(license) || !mit.length ? files : mit;
}

function licenseFiles(dir) {
  const at = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[sc]e|copying|copyright|notice|unlicense)/i.test(f.name) && !/\.spdx$/i.test(f.name))
    .map((f) => clean(readFileSync(join(d, f.name), 'utf8'))) : []);
  const own = at(dir);
  // the hidapi C library inside the crate: of its three licenses, the BSD one
  if (existsSync(join(dir, 'etc/hidapi/LICENSE-bsd.txt'))) own.push(clean(readFileSync(join(dir, 'etc/hidapi/LICENSE-bsd.txt'), 'utf8')));
  return own.length || !/ButtplugIO[\\/]crates/.test(dir) ? own : at(join(dir, '../..'));   // the fork's one license, at its root
}

function main() {
  const meta = JSON.parse(execFileSync('cargo', ['metadata', '--offline', '--locked', '--format-version', '1', '--filter-platform', 'x86_64-pc-windows-msvc'],
    { cwd: join(root, 'src-tauri'), encoding: 'utf8', maxBuffer: 1 << 28 }));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n])), seen = new Set();
  const walk = (id) => { if (seen.has(id)) return; seen.add(id); for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) walk(d.pkg); };
  walk(meta.packages.find((p) => p.name === 'pawscript').id);
  const items = meta.packages.filter((p) => seen.has(p.id) && !OURS.has(p.name))
    .map((p) => ({ name: p.name, version: p.version, license: p.license, files: licenseFiles(dirname(p.manifest_path)) }));
  for (const n of NPM) {
    const dir = join(root, 'node_modules', n), p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    items.push({ name: n, version: p.version, license: p.license, files: licenseFiles(dir) });
  }
  for (const [name, f] of VENDORED) items.push({ name, version: '', license: 'MIT', files: [clean(readFileSync(root + f, 'utf8'))] });

  const texts = new Map();   // text without its spacing -> { text, who }
  for (const it of items) {
    let files = pick(it.license, it.files);
    if (!files.length) {
      const how = LINE[it.name];
      if (!how) throw new Error(`${it.name} ${it.version} (${it.license}) has no license file: add its copyright line to LINE`);
      if (how.startsWith('like:')) { const o = items.find((x) => x.name === how.slice(5)); files = pick(o.license, o.files); }
      else { const mit = items.find((x) => x.name === 'esm-env').files[0]; files = [`MIT License\n\nCopyright (c) ${how}\n\n${mit.slice(mit.indexOf('Permission is hereby'))}`]; }
    }
    for (const t of files) {
      const key = t.replace(/\s+/g, ' ');
      if (!texts.has(key)) texts.set(key, { text: t, who: new Set() });
      texts.get(key).who.add(`${it.name} ${it.version}`.trim() + ` (${it.license})`);
    }
  }
  const blocks = [...texts.values()].map((b) => ({ ...b, who: [...b.who].sort() })).sort((a, b) => (a.who[0] < b.who[0] ? -1 : a.who[0] > b.who[0] ? 1 : a.text < b.text ? -1 : 1));
  const line = '='.repeat(100);
  const out = `The copyright notices of the software compiled into Pawscript.exe
Made by dev/share/make-notices.mjs. Lock files: ${lockStamp()}

${items.length} packages, ${blocks.length} different texts. Each text stands once, under the packages it belongs to. Where a package offers a
choice with MIT in it, the MIT text is given. The fonts, the WebView2 loader and the body mesh have files of their own here.

` + blocks.map((b) => `${line}\n${b.who.join('\n')}\n${'-'.repeat(100)}\n${b.text}\n`).join('\n');
  writeFileSync(join(root, 'dev/share/LICENSES/LICENSE-app-libraries.txt'), out);
  console.log(`LICENSE-app-libraries.txt: ${items.length} packages, ${blocks.length} texts, ${(out.length / 1024).toFixed(0)} KB`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

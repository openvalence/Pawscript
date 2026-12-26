// dev/rename-us/run.mjs -- the British -> American codemod for names: identifiers, ids, keys, CSS classes, test ids,
// file and folder names, in every tracked text file. Re-runnable: a second run changes nothing.
//   node dev/rename-us/run.mjs [--area ids|folder|datakeys|protocol|manifest|identifiers|all] [--dry]
// The word map is src/lib/us-spelling.js (shared with the load-time migrations). Untouched: the SKIP paths, URLs, any
// line holding the marker us-spelling:keep, and aria-labelledby (the DOM's spelling). After the rewrite every changed
// JS / Svelte / JSON / Python file must still parse (acorn, svelte/compiler, JSON.parse, ast.parse); Rust is left to cargo.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, readdirSync, rmdirSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import * as acorn from 'acorn';
import { parse as svelteParse } from 'svelte/compiler';
import { usWord } from '../../src/lib/us-spelling.js';

// Word families per area, tested on the British lowercase word part. 'identifiers' is everything the others leave.
const AREAS = {
  ids: (w) => /is(e|ed|es|ing|ation|ations|er|ers|able)$/.test(w),
  folder: (w) => /label/.test(w),
  datakeys: (w) => /centr/.test(w),
  protocol: (w) => /cancel/.test(w),
  manifest: (w) => /licen/.test(w),
};
AREAS.identifiers = (w) => !Object.entries(AREAS).some(([k, f]) => k !== 'identifiers' && f(w));
const SKIP = [/^LICENSES\//, /^dev\/share\/LICENSES\//, /^trackers\/experiments\//, /^experiments\//, /^test\/fixtures\//,
  /^\.beads\//, /(^|\/)package-lock\.json$/, /(^|\/)Cargo\.lock$/, /\/vendor\//, /(^|\/)gen\/schemas\//,
  /^src\/lib\/us-spelling\.js$/, /^dev\/rename-us\//, /^test\/american-spelling\./];
const BIN = /\.(png|jpe?g|webp|gif|ico|icns|mp4|webm|bin|onnx|pt|npz|npy|gz|zip|woff2?|ttf|otf|pdf|exe|dll)$/i;
const KEEP = 'us-spelling:keep';
const URL = /\bhttps?:\/\/[^\s'"`)<>\]]+/g;

const args = process.argv.slice(2);
const area = args.includes('--area') ? args[args.indexOf('--area') + 1] : 'all';
const dry = args.includes('--dry');
if (area !== 'all' && !AREAS[area]) throw new Error(`unknown area ${area}: ${Object.keys(AREAS).join(' ')} all`);
const inArea = (w) => area === 'all' || AREAS[area](w);

const PART = /(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;
const shape = (src, us) => (src.length > 1 && src === src.toUpperCase() ? us.toUpperCase()
  : src[0] === src[0].toUpperCase() ? us[0].toUpperCase() + us.slice(1) : us);
const changed = new Map();   // British word -> count
function name(s) {
  return s.replace(/[A-Za-z]+/g, (run) => (/labelledby/i.test(run) ? run : run.split(PART).map((p) => {
    const w = p.toLowerCase(), us = usWord(w);
    if (!us || !inArea(w)) return p;
    changed.set(w, (changed.get(w) || 0) + 1);
    return shape(p, us);
  }).join('')));
}
function text(src) {
  return src.split('\n').map((line) => {
    if (line.includes(KEEP)) return line;
    let out = '', at = 0;
    for (const m of line.matchAll(URL)) { out += name(line.slice(at, m.index)) + m[0]; at = m.index + m[0].length; }
    return out + name(line.slice(at));
  }).join('\n');
}

function parses(file, src) {
  const ext = extname(file);
  try {
    if (ext === '.js' || ext === '.mjs') {
      try { acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true }); }
      catch { acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true, allowReturnOutsideFunction: true }); }
    } else if (ext === '.svelte') svelteParse(src, { modern: true });
    else if (ext === '.json') JSON.parse(src);
    return true;
  } catch { return false; }
}

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0')
  .filter((f) => f && !BIN.test(f) && !SKIP.some((r) => r.test(f)) && existsSync(f));
const edits = [], broke = [], py = [];
for (const f of files) {
  const buf = readFileSync(f);
  if (buf.subarray(0, 8192).includes(0)) continue;
  const src = buf.toString('utf8'), out = text(src);
  if (out === src) continue;
  if (parses(f, src) && !parses(f, out)) broke.push(f);
  if (extname(f) === '.py') py.push(f);
  edits.push([f, out]);
}
// Collisions: an identifier whose American name is already another identifier in the same file (JS and Svelte scripts).
function idents(file, src) {
  const ext = extname(file), code = ext === '.svelte' ? [...src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join(';\n')
    : ext === '.js' || ext === '.mjs' ? src : null;
  if (code == null) return null;
  const out = new Set();
  try { for (const t of acorn.tokenizer(code, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true })) if (t.type.label === 'name' || t.type.label === 'privateId') out.add(t.value); }
  catch { return null; }
  return out;
}
const collide = [];
for (const [f] of edits) {
  const ids = idents(f, readFileSync(f, 'utf8'));
  if (ids) for (const r of ids) { const n = name(r); if (n !== r && ids.has(n)) collide.push(`${f}: ${r} -> ${n}`); }
}
const moves = files.map((f) => [f, f.split('/').map(name).join('/')]).filter(([a, b]) => a !== b);

if (!dry) {
  for (const [f, out] of edits) writeFileSync(f, out);
  for (const [a, b] of moves) { mkdirSync(dirname(b), { recursive: true }); renameSync(a, b); }
  for (const [a] of moves) for (let d = dirname(a); d !== '.' && existsSync(d) && !readdirSync(d).length; d = dirname(d)) rmdirSync(d);
  if (py.length) {
    const pyExe = process.env.PAWSCRIPT_PY || 'python';
    try { execFileSync(pyExe, ['-c', 'import ast,sys\nfor f in sys.argv[1:]: ast.parse(open(f,encoding="utf-8").read(), f)', ...py.map((f) => moves.find(([a]) => a === f)?.[1] || f)], { stdio: 'inherit' }); }
    catch { broke.push('(python: see above)'); }
  }
}
console.log(`area ${area}${dry ? ' (dry run)' : ''}: ${edits.length} files rewritten, ${moves.length} paths moved`);
for (const [a, b] of moves) console.log(`  mv ${a} -> ${b}`);
console.log(`words: ${[...changed].sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w} ${n}`).join(', ')}`);
if (collide.length) console.log(`collisions (the American name was already in the file; check by hand):\n  ${[...new Set(collide)].join('\n  ')}`);
if (broke.length) { console.log(`no longer parse:\n  ${broke.join('\n  ')}`); process.exitCode = 1; }

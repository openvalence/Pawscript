// The help's map from the window to the guide (src/features/help/topics-*.js), the tips and every data-help: each names a place the
// guide has. After a page changes its headings this says which entries have to follow. GUIDE=<folder>: check against another guide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Guide } from '../src/features/help/index.js';
import { merge } from '../src/features/help/merge.js';

const dir = process.env.GUIDE ? pathToFileURL(process.env.GUIDE.replace(/[\\/]?$/, '/')) : new URL('../docs/guide/', import.meta.url);
const help = new URL('../src/features/help/', import.meta.url), src = new URL('../src/', import.meta.url);
const guide = new Guide();
for (const f of readdirSync(dir).filter((f) => f.endsWith('.md'))) guide.add(f.slice(0, -3), readFileSync(new URL(f, dir), 'utf8'));
const files = readdirSync(help).filter((f) => /^topics-.*\.js$/.test(f));
const maps = await Promise.all(files.map(async (f) => [f, (await import(new URL(f, help))).default]));
const map = merge(maps.map(([, m]) => m));

/** 'page', 'page#section' or a term / row; the last label of a missing one, where it may have gone */
const missing = (ref) => {
  if (guide.get(ref)) return null;
  const last = String(ref).split(/[#/]/).at(-1), like = [...guide.topics.keys()].filter((k) => k.endsWith('/' + last) || k.endsWith('#' + last)).slice(0, 3);
  return `${ref}${like.length ? ` (now ${like.join(' or ')}?)` : ''}`;
};

test('every place a topics file names is in the guide', () => {
  const bad = maps.flatMap(([f, m]) => [
    ...(m.areas || []).flatMap((a) => [a.topic, ...(a.in || [])]),
    ...Object.values(m.things || {}), ...Object.values(m.hits || {}).flatMap((h) => (typeof h === 'string' ? [h] : [h.to, ...(h.in || [])])), ...Object.values(m.commands || {}),
  ].map(missing).filter(Boolean).map((x) => `${f}: ${x}`));
  assert.deepEqual([...new Set(bad)], []);
});

test('every topics file has the parts README.md names, and no selector or hit twice', () => {
  for (const [f, m] of maps) {
    assert.deepEqual(Object.keys(m).filter((k) => !['areas', 'things', 'hits', 'commands'].includes(k)), [], f);
    for (const a of m.areas || []) assert.ok(a.at && a.title && a.topic, `${f}: an area has at, title and topic: ${JSON.stringify(a)}`);
  }
  for (const k of ['things', 'hits', 'commands']) {
    const all = maps.flatMap(([, m]) => Object.keys(m[k] || {}));
    assert.deepEqual(all.filter((x, i) => all.indexOf(x) !== i), [], `${k} named in two files`);
  }
});

const sources = readdirSync(src, { recursive: true }).filter((f) => /\.(svelte|js)$/.test(f)).map((f) => [f.replaceAll('\\', '/'), readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8')]);

test('every data-help names a place of the guide', () => {
  const bad = sources.filter(([f]) => !f.startsWith('features/help/')).flatMap(([f, s]) => [...s.matchAll(/data-help="([^"{]+)"/g)].map((m) => missing(m[1])).filter(Boolean).map((x) => `${f}: ${x}`));
  assert.deepEqual(bad, []);
});

test("every help of a menu's row names a place of the guide", () => {   // `help: 'page#..'`, also put together from the constants of its file (`help: STRIP + 'run-piece'`)
  const bad = sources.filter(([f]) => !f.startsWith('features/help/')).flatMap(([f, s]) => {
    const known = new Map([...s.matchAll(/\b([A-Z]+) = (?:([A-Z]+) \+ )?'([\w#/-]*)'/g)].map((m) => [m[1], m]));
    const text = (name) => { const m = known.get(name); return m ? (m[2] ? text(m[2]) : '') + m[3] : ''; };
    const refs = [...s.matchAll(/\bhelp: '([\w-]+#[^']+)'/g)].map((m) => m[1]).concat([...s.matchAll(/\bhelp: ([A-Z]+)(?: \+ '([^']+)')?/g)].map((m) => text(m[1]) + (m[2] || '')));
    return refs.filter((r) => r.includes('#') && !r.endsWith('/')).map(missing).filter(Boolean).map((x) => `${f}: ${x}`);
  });
  assert.deepEqual([...new Set(bad)], []);
});

test('every hit a canvas can answer has a topic', () => {
  const lines = sources.flatMap(([, x]) => x.split('\n').filter((l) => /\bhit: |export const help = |return hit\(|^      .*return .*'(runs|shots)\./.test(l)));
  const said = new Set(lines.flatMap((l) => [...l.matchAll(/'((?:shots|frames|actions|edits|ruler|overview|strokes|range|runs)\.[a-z]+)'/g)].map((m) => m[1])));
  assert.ok(said.size > 20, `read the hits (${said.size})`);
  assert.deepEqual([...said].filter((h) => !map.hits[h]), []);
});

test('every place a tip is for is in the guide, or a command or a setting', () => {
  const tips = [...guide.topics.values()].filter((t) => t.id.startsWith('tips#') && t.kind === 'term');
  const bad = tips.flatMap((t) => t.for.filter((f) => f.includes('#') || f.endsWith('.md')).map(missing).filter(Boolean).map((x) => `${t.title}: ${x}`));
  assert.deepEqual(bad, []);
});

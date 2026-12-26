// The pictures of the guide: every name a page shows is a file in docs/guide/img, no picture stays hidden in a comment, and the
// numbers of a hover picture (img/<name>.json) are the rows of the table or list right after it. The films are made apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const guide = new URL('../docs/guide/', import.meta.url), img = new URL('img/', guide);
const pages = readdirSync(guide).filter((f) => f.endsWith('.md')).map((f) => [f, readFileSync(new URL(f, guide), 'utf8').replace(/\r/g, '')]);

/** How many numbered rows follow line i: a table, a numbered list or terms with their number behind them, whichever comes first before the next heading or picture. */
function rowsAfter(lines, i) {
  for (let k = i + 1; k < lines.length && !/^#|^\[?!\[/.test(lines[k]); k++) {
    if (/^\*\*.+\*\* \(1\)$/.test(lines[k])) { let n = 0; for (; k < lines.length && !/^#|^\[?!\[/.test(lines[k]); k++) if (new RegExp(`^\\*\\*.+\\*\\* \\(${n + 1}\\)$`).test(lines[k])) n++; return n; }
    if (/^\|[\s|:-]+$/.test(lines[k])) { let n = 0; while (/^\|/.test(lines[k + 1 + n] ?? '')) n++; return n; }
    if (/^1\. /.test(lines[k])) { let n = 0; for (; k < lines.length && (/^\d+\. |^ {2,}\S/.test(lines[k]) || (!lines[k] && /^\d+\. |^ {2,}\S/.test(lines[k + 1] ?? ''))); k++) n += /^\d+\. /.test(lines[k]); return n; }
  }
  return 0;
}

test('every picture of the guide is there', () => {
  const lost = pages.flatMap(([f, s]) => [...s.matchAll(/\(img\/([\w-]+)\.(png|webp|mp4)\)/g)].filter(([, n, x]) => !(n.startsWith('loop-') && x !== 'png') && !existsSync(new URL(`${n}.${x}`, img))).map(([, n, x]) => `${f}: ${n}.${x}`));
  assert.deepEqual(lost, []);
});
test('no picture is hidden in a comment', () => {
  assert.deepEqual(pages.flatMap(([f, s]) => [...s.matchAll(/<!--(?:(?!-->)[^])*?(?:picture:|img\/)(?:(?!-->)[^])*-->/g)].map((m) => `${f}: ${m[0].slice(0, 80)}`)), []);
});
test('a hover picture has one row for each number', () => {
  const off = [];
  for (const [f, s] of pages) s.split('\n').forEach((l, i, all) => {
    for (const [, n] of l.matchAll(/^!\[[^\]]*\]\(img\/([\w-]+)\.png\)/g)) {
      const js = new URL(`${n}.json`, img); if (!existsSync(js)) continue;
      const want = JSON.parse(readFileSync(js, 'utf8')).regions.length, got = rowsAfter(all, i);
      if (want !== got) off.push(`${f}: ${n} has ${want} numbers, ${got} rows follow`);
    }
  });
  assert.deepEqual(off, []);
});

// The guide on the site (dev/guide-site.mjs): every page of docs/guide as HTML, checked as a reader's browser would find it.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build, GONE } from '../dev/guide-site.mjs';
import { entries, find } from '../dev/guide-site/find.js';

const root = fileURLToPath(new URL('..', import.meta.url)), GUIDE = process.env.GUIDE_DIR || join(root, 'docs/guide');
const parser = process.env.GUIDE_PARSER || join(root, 'src/features/help/md.js'), skip = !existsSync(parser) && `no parser at ${parser}`;
let tmp, made;
const read = (f) => readFileSync(join(tmp, 'site/guide', f), 'utf8');
const pages = () => readdirSync(join(tmp, 'site/guide')).filter((f) => f.endsWith('.html') && f[0] !== '_');
const isMoved = (f) => read(f).includes('http-equiv="refresh"');

before(async () => {
  if (skip) return;
  tmp = mkdtempSync(join(tmpdir(), 'guide-site-'));
  mkdirSync(join(tmp, 'site/guide'), { recursive: true });
  writeFileSync(join(tmp, 'site/guide/old-page.html'), '<p>an old page</p>');
  writeFileSync(join(tmp, 'site/sitemap.xml'), '<urlset>\n  <url><loc>https://pawscript.app/</loc></url>\n  <url><loc>https://pawscript.app/guide/graph.html</loc></url>\n</urlset>\n');
  made = await build({ guide: GUIDE, out: join(tmp, 'site/guide'), parser, webp: false });
});
after(() => { if (tmp) rmSync(tmp, { recursive: true, force: true }); });

const VOID = new Set(['meta', 'link', 'img', 'input', 'br', 'hr', 'source', 'wbr']);
const BLOCK = /^(p|div|ul|ol|dl|table|figure|h[1-6]|pre|blockquote|nav|main)$/;
/** what is wrong with the nesting of a page; ids = every id in it */
function lint(html) {
  const open = [], bad = [], ids = [];
  for (const m of html.replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<!doctype[^>]*>/gi, '').matchAll(/<(\/?)([a-z][a-z0-9]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g)) {
    const [, end, tag, attrs] = m, id = attrs.match(/\sid="([^"]*)"/)?.[1];
    if (id != null) { if (ids.includes(id)) bad.push(`the id ${id} twice`); ids.push(id); }
    if (end) { const top = open.pop(); if (top !== tag) { bad.push(`</${tag}> closes <${top}>`); return { bad, ids }; } continue; }
    if (BLOCK.test(tag) && open.includes('p')) bad.push(`<${tag}> in a <p>`);
    if (tag === 'a' && open.includes('a')) bad.push('a link in a link');
    if (tag === 'li' && !/^[uo]l$/.test(open.at(-1))) bad.push('<li> outside a list');
    if (/^(dt|dd)$/.test(tag) && !['dl', 'div'].includes(open.at(-1))) bad.push(`<${tag}> outside a <dl>`);
    if (tag === 'img' && !/\salt="/.test(attrs)) bad.push(`no alt:${attrs}`);
    if (tag === 'img' && open.includes('main') && (/\salt=""/.test(attrs) || !/\swidth="\d+" height="\d+"/.test(attrs))) bad.push(`no alt text or no size:${attrs}`);
    if (tag === 'video' && !/\sposter="[^"]+".*\saria-label="[^"]+"/.test(attrs)) bad.push(`a film without a picture or words:${attrs}`);
    if (!VOID.has(tag)) open.push(tag);
  }
  if (open.length) bad.push(`left open: ${open.join(' ')}`);
  return { bad, ids };
}
const plain = (html) => html.match(/<main[\s\S]*<\/main>/)[0].replace(/<pre>[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>|<kbd>.*?<\/kbd>/g, '').replace(/<[^>]+>/g, ' ');

test('the checker sees a fault', () => {
  assert.deepEqual(lint('<main id="a"><p>x<div id="a"></div></p><img src="x"></main>').bad, ['the id a twice', '<div> in a <p>', 'no alt: src="x"', 'no alt text or no size: src="x"']);
  assert.deepEqual(lint('<p><b>x</p></b>').bad, ['</p> closes <b>']);
});

test('every page of the guide is there, whole and well formed', { skip }, () => {
  const wrong = [];
  for (const f of readdirSync(GUIDE).filter((x) => x.endsWith('.md'))) {
    const html = read(f === 'README.md' ? 'index.html' : f.replace('.md', '.html'));
    wrong.push(...lint(html).bad.map((b) => `${f}: ${b}`));
    const raw = plain(html).match(/\*\*|\]\(|\{\{|\bundefined\b|\bNaN\b|\[object|^\s*[|>#]\s.*$|&lt;!--/m);
    if (raw) wrong.push(`${f}: raw markup: ${raw[0]}`);
    if (!/<title>[^<{]+<\/title>/.test(html) || !/<meta name="description" content="[^"{]{20,175}">/.test(html) || !/<link rel="canonical" href="https:\/\/pawscript\.app\/guide\/[\w-]*(\.html)?">/.test(html)) wrong.push(`${f}: title, description or address`);
    if (html.match(/<h1[ >]/g)?.length !== 1) wrong.push(`${f}: not one h1`);
  }
  assert.deepEqual(wrong, []);
});

test('every link inside the guide leads to a page and an anchor that exist, every picture and film to a file', { skip }, () => {
  const ids = Object.fromEntries(pages().map((f) => [f, new Set(lint(read(f)).ids)])), wrong = [];
  for (const f of pages().filter((x) => !isMoved(x))) for (const [, what, to] of read(f).replace(/<head>[\s\S]*<\/head>/, '').matchAll(/\s(href|src|poster)="([^"]*)"/g)) {
    if (/^(https?:|\/)/.test(to)) continue;
    const [file, anchor] = to.split('#'), page = file === './' ? 'index.html' : file || f;
    if (what !== 'href' || page.startsWith('img/')) { if (!existsSync(join(tmp, 'site/guide', page))) wrong.push(`${f}: no ${page}`); } else if (!ids[page] || isMoved(page)) wrong.push(`${f}: no page ${page}`);
    else if (anchor && !ids[page].has(anchor)) wrong.push(`${f}: no ${page}#${anchor}`);
  }
  assert.deepEqual(wrong, []);
  assert.deepEqual(made.warnings.filter((w) => w.includes('no page')), []);
});

test('the page list has every page once, and previous and next go through it', { skip }, () => {
  const count = readdirSync(GUIDE).filter((x) => x.endsWith('.md')).length, html = read('index.html');
  assert.equal(made.pages.length, count);
  assert.equal(new Set(html.match(/<nav class="gd-nav"[\s\S]*?<\/nav>/)[0].match(/href="[^"]+"/g)).size, count);
  let at = 'index.html', seen = 1;
  for (let next; (next = read(at).match(/<a class="next" href="([^"]+)"/)?.[1]); at = next) seen++;
  assert.equal(seen, count);
});

test('old addresses lead on, and the site map has the pages of today', { skip }, () => {
  for (const [old, now] of Object.entries(GONE)) assert.match(read(`${old}.html`), new RegExp(`url=https://pawscript\\.app/guide/${now}\\.html"`));
  assert.match(read('old-page.html'), /url=https:\/\/pawscript\.app\/guide\/"/);
  const map = readFileSync(join(tmp, 'site/sitemap.xml'), 'utf8');
  assert.equal(map.match(/\/guide\//g).length, made.pages.length);
  assert.match(map, /<loc>https:\/\/pawscript\.app\/<\/loc>/);
  assert.doesNotMatch(map, /graph\.html/);
});

test('the search: small, every entry leads somewhere, and the plain name of a thing finds it', { skip }, () => {
  const file = read('search.json'), items = entries(JSON.parse(file)), ids = {};
  assert.ok(gzipSync(file).length < 300_000, `${gzipSync(file).length} bytes`);
  const lost = items.filter((i) => { const [f, a] = i.href.split('#'); return a && !(ids[f] ??= new Set(lint(read(f)).ids)).has(a); });
  assert.deepEqual(lost.map((i) => i.href), []);
  assert.match(find(items, 'flip')[0].title, /^Flip/);
  assert.equal(find(items, 'auto range')[0].title, 'Autorange');
  assert.equal(find(items, 'Ctrl+T')[0].href.split('#')[0], 'keys.html');
  assert.ok(find(items, 'anchor depth').length);
  assert.deepEqual(find(items, 'xyzzy'), []);
  assert.deepEqual(find(items, '  '), []);
});

test('pictures: numbers with their rows, films, two beside each other, the picture and the tracker, and one that is missing', { skip }, async () => {
  const src = join(tmp, 'src'), out = join(tmp, 'small');
  mkdirSync(join(src, 'img'), { recursive: true });
  const png = Buffer.alloc(24); png.writeUInt32BE(0x89504e47); png.writeUInt32BE(1600, 16); png.writeUInt32BE(1000, 20);
  for (const n of ['a.png', 'b.png']) writeFileSync(join(src, 'img', n), png);
  writeFileSync(join(src, 'img/a.mp4'), 'film');
  const box = [0.1, 0.2, 0.3, 0.4];
  writeFileSync(join(src, 'img/a.json'), JSON.stringify({ size: [1600, 1000], regions: [{ n: 1, label: 'Menus', box }, { n: 2, label: 'Tabs', box }] }));
  writeFileSync(join(src, 'README.md'), `# T
First.

## Table
![Numbers](img/a.png)

| | Part | What |
|---|---|---|
| 1 | **Menus** | All |
| 2 | **Tabs** | Four |

## Keys
| Keys | What |
|---|---|
| Delete, Ctrl+← | Out |
| V (OFS: ,) | In |
| Number row | Any |

## List
![Numbers again](img/a.png)

*Caption*

1. One
2. Two

## Others
[![A film](img/a.png)](img/a.mp4)

![Wrong: bad](img/a.png) ![Right: good](img/b.png)

[![Picture: seen](img/a.png)](img/a.mp4) [![Tracker: shapes](img/b.png)](img/a.mp4)

![Gone](img/gone.png)
`);
  writeFileSync(join(src, 'img/gone.txt'), '');
  const r = await build({ guide: src, out, parser, webp: false }), html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.deepEqual(lint(html).bad, []);
  assert.match(html, /<a class="gd-hot-r" id="pic\/a\/2" href="#table\/tabs" data-n="2" aria-label="2, Tabs" style="left:10%;top:20%;width:30%;height:40%;/);
  assert.match(html, /<tr id="table\/tabs" class="gd-hot-row"><td><a class="gd-hot-n" href="#pic\/a\/2"/);
  assert.match(html, /<li id="row\/a-1\/2" class="gd-hot-row"><a class="gd-hot-n" href="#pic\/a-1\/2"/);
  const k = (s) => `<kbd><kbd>${s}</kbd></kbd>`;
  assert.ok(html.includes(`${k('Delete')}, <kbd><kbd>Ctrl</kbd>+<kbd>←</kbd></kbd><a`) && html.includes(`${k('V')} (OFS: ${k(',')})<a`) && html.includes('>Number row<a'));
  assert.match(html, /<video src="img\/a\.mp4" poster="img\/a\.png" width="1600" height="1000" muted loop playsinline controls preload="none" loading="lazy" aria-label="A film">/);
  assert.match(html, /<figure class="gd-pair"><figure class="gd-wrong">.*?<b>Wrong:<\/b> bad.*?<figure class="gd-right">/);
  assert.match(html, /<figure class="gd-flip">.*?aria-label="seen".*?aria-label="shapes".*?<span>Picture<\/span>.*?<span>Tracker<\/span>/);
  assert.ok(!html.includes('gone.png') && r.warnings.includes('missing: img/gone.png'));
  await assert.rejects(build({ guide: src, out: src, parser }), /source folder/);
});

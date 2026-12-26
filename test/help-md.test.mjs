// The guide's parser (src/features/help/md.js): each construct of the guide's format, then every real page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parseMd, parsePage, inline, textOf, linksOf, topicsOf, isKey, slug } from '../src/features/help/md.js';

const one = (s) => { const b = parseMd(s, 'here'); assert.equal(b.length, 1, JSON.stringify(b)); return b[0]; };
const t = (s) => [{ t: s }];
const p = (s) => ({ type: 'p', text: t(s) });

test('spans: code, bold, italic, links, escapes, one inside the other', () => {
  assert.deepEqual(inline('a `T` **b `x*`** *c* 2 * 3 * 4 \\*d\\*'), [{ t: 'a ' }, { code: 'T' }, { t: ' ' }, { b: [{ t: 'b ' }, { code: 'x*' }] }, { t: ' ' }, { i: t('c') }, { t: ' 2 * 3 * 4 *d*' }]);
  assert.deepEqual(inline('**[Fix `T`](fix.md#a-b)**, [up](#top) [all](tips.md)', 'here'), [
    { b: [{ a: [{ t: 'Fix ' }, { code: 'T' }], page: 'fix', anchor: 'a-b' }] }, { t: ', ' }, { a: t('up'), page: 'here', anchor: 'top' }, { t: ' ' }, { a: t('all'), page: 'tips', anchor: '' }]);
  assert.deepEqual(inline('[x](https://a.org/b_(c)#d)'), [{ a: t('x'), href: 'https://a.org/b_(c)#d' }]);
  assert.deepEqual(inline('[y](../formats/paw.md)'), [{ a: t('y'), href: '../formats/paw.md' }]);
  assert.deepEqual(inline('`[`, `]`, `\\`'), [{ code: '[' }, { t: ', ' }, { code: ']' }, { t: ', ' }, { code: '\\' }]);
  assert.deepEqual(inline('`` ` `` or ` (backtick)'), [{ code: '`' }, { t: ' or ` (backtick)' }]);
  assert.deepEqual(inline('*see **T***'), [{ i: [{ t: 'see ' }, { b: t('T') }] }]);
  assert.ok(['T', 'Ctrl+Shift+O', '[', '\\', 'F1', 'Esc', 'Shift+/', 'Alt+0'].every(isKey) && !['.paw', 'C:\\Pawscript', 'dp', 'track.flip'].some(isKey));
});

test('headings: GitHub anchors, doubles numbered', () => {
  const b = parseMd('# File > Frame\n## Range\n### Range\n## **Bold** & `code`, too?\n## Range 1\n## Range');
  assert.deepEqual(b.map((x) => x.anchor), ['file--frame', 'range', 'range-1', 'bold--code-too', 'range-1-1', 'range-2']);
  assert.deepEqual(b.map((x) => x.level), [1, 2, 3, 2, 2, 2]);
  assert.equal(slug('What “T” does… (2D)'), 'what-t-does-2d');
});

test('paragraphs and lists: wrapped lines, nesting, blank lines between items, a start number', () => {
  assert.deepEqual(parseMd('a\nb\n\nc'), [p('a b'), p('c')]);
  assert.deepEqual(one('- a\n  more\n  - in\n    - deep\n- b'), { type: 'ul', items: [
    [p('a more'), { type: 'ul', items: [[p('in'), { type: 'ul', items: [[p('deep')]] }]] }], [p('b')]] });
  assert.deepEqual(one('3. a\n\n   second\n\n4. b\n   - x'), { type: 'ol', start: 3, items: [[p('a'), p('second')], [p('b'), { type: 'ul', items: [[p('x')]] }]] });
  assert.deepEqual(parseMd('- a\n- b\n1. c\n\ntext').map((x) => x.type), ['ul', 'ol', 'p']);
});

test('tables: spans in cells, escaped bars, empty cells, alignment, an anchor for each row', () => {
  const b = parseMd('# P\n## S\n| A | B |\n|:--|--:|\n| **Open…** (`O`) | `a\\|b` |\n| **Open** |\n| \\ | |')[2];
  assert.deepEqual(b.align, ['left', 'right']);
  assert.deepEqual(b.head, [t('A'), t('B')]);
  assert.deepEqual(b.rows.map((r) => r.anchor), ['s/open', 's/open-1', 's/row']);
  assert.deepEqual(b.rows[0].cells[1], [{ code: 'a|b' }]);
  assert.deepEqual(b.rows[1].cells, [[{ b: t('Open') }], []]);
  assert.deepEqual(b.rows[2].cells, [t('\\'), []]);
});

test('terms: several paragraphs, lists and notes in the definition, what they are for', () => {
  const src = '## S\n**Flip** (`F`)\n: One.\n: Two.\n  - **a** x\n  - b\n: > **Note:** n\n<!-- for: track.flip page#x -->\n\n**Next**, **More**\n: - i\n: - j\n\n- outside';
  const [, a, b, c] = parseMd(src);
  assert.deepEqual([a.type, a.anchor, a.for], ['term', 's/flip', ['track.flip', 'page#x']]);
  assert.deepEqual(a.blocks, [p('One.'), p('Two.'), { type: 'ul', items: [[{ type: 'p', text: [{ b: t('a') }, { t: ' x' }] }], [p('b')]] }, { type: 'callout', kind: 'note', blocks: [p('n')] }]);
  assert.deepEqual([b.anchor, b.blocks], ['s/next-more', [{ type: 'ul', items: [[p('i')], [p('j')]] }]]);
  assert.equal(b.for, undefined);
  assert.equal(c.type, 'ul', 'a list at the margin is not the term\'s');
  assert.deepEqual(one('**T** <!-- for: a.b -->\n: d').for, ['a.b'], 'also beside the label');
});

test('callouts, the Reference box and plain quotes', () => {
  assert.deepEqual(parseMd('> **Tip:** a\n> b\n>\n> - c\n>\n> **See also:** [x](x.md), [y](y.md#z)\n\n> plain').map((x) => [x.type, x.kind, x.blocks.length]), [['callout', 'tip', 2], ['callout', 'see', 1], ['quote', undefined, 1]]);
  assert.deepEqual(one('> **Reference**  \n> Tab: **Track**  \n> Menu: **Track > Fusion track**  \n> Key: `T`  '), { type: 'reference', items: [
    { name: 'tab', label: 'Tab', value: [{ b: t('Track') }] }, { name: 'menu', label: 'Menu', value: [{ b: t('Track > Fusion track') }] }, { name: 'key', label: 'Key', value: [{ code: 'T' }] }] });
});

test('pictures, animations, captions, side by side', () => {
  assert.deepEqual(one('![A cat](img/a.png)\n*See **1***'), { type: 'figure', pictures: [{ src: 'img/a.png', alt: 'A cat', film: null }], caption: [{ t: 'See ' }, { b: t('1') }] });
  assert.deepEqual(one('[![It moves](img/a.webp)](img/a.mp4)\n\n*Caption*'), { type: 'figure', pictures: [{ src: 'img/a.webp', alt: 'It moves', film: 'img/a.mp4' }], caption: t('Caption') });
  for (const gap of [' ', '\n']) assert.deepEqual(one(`![Wrong: x](a.png)${gap}![Right: y](b.png)`).pictures.map((x) => x.alt), ['Wrong: x', 'Right: y']);
  assert.deepEqual(parseMd('![a](a.png)\n\n![b](b.png)\n\ntext').map((x) => x.type), ['figure', 'figure', 'p']);
  assert.deepEqual(one('Press ![eye](img/eye.png) once').text[1], { img: 'img/eye.png', alt: 'eye' });
});

test('code blocks keep their text; comments are dropped, not those inside code', () => {
  assert.deepEqual(one('```json\n{ "a": "**b**" }\n\n<!-- x -->\n```'), { type: 'code', lang: 'json', text: '{ "a": "**b**" }\n\n<!-- x -->' });
  assert.deepEqual(parseMd('a <!-- for\n\nlater --> b\n\n`<!-- c -->`'), [p('a  b'), { type: 'p', text: [{ code: '<!-- c -->' }] }]);
});

test('topics: headings, terms and rows, each with its parent, labels and text', () => {
  const page = parsePage('x', '# X\n\nOpens.\n\n## S\n\nintro\n\n**Fade in**, **Fade out** (`F`)\n: d\n  - e\n\n### Sub\n\n| # | What |\n|---|---|\n| 1 | **Menus** here |\n\n## End');
  const list = topicsOf(page);
  assert.deepEqual(list.map((x) => [x.id, x.kind, x.level, x.parent]), [
    ['x#x', 'heading', 1, null], ['x#s', 'heading', 2, 'x#x'], ['x#s/fade-in-fade-out', 'term', 2, 'x#s'], ['x#sub', 'heading', 3, 'x#s'], ['x#sub/menus-here', 'row', 3, 'x#sub'], ['x#end', 'heading', 2, 'x#x']]);
  assert.equal(page.title, 'X');
  assert.deepEqual(list[2].names, ['Fade in', 'Fade out']);
  assert.equal(textOf(list[0].blocks), 'Opens.');
  assert.equal(textOf(list[2].blocks), 'd\ne');
  assert.equal(textOf(list[4].blocks), '#\nWhat\n1\nMenus here');
  assert.deepEqual(list[5].blocks, []);
  const rows = (s) => topicsOf(parsePage('x', `# X\n| G | N |\n|---|---|\n${s}`)).slice(1).map((x) => x.title);
  assert.deepEqual(rows('| Out | **A** |\n| | **B** |'), ['A', 'B'], 'a first column that groups the rows');
  assert.deepEqual(rows('| `1` | **A** |'), ['1'], 'a key that is a number is a name');
});

const DIR = new URL('../docs/guide/', import.meta.url);
const sources = Object.fromEntries(readdirSync(DIR).filter((f) => f.endsWith('.md')).map((f) => [f.slice(0, -3), readFileSync(new URL(f, DIR), 'utf8')]));
const pages = Object.entries(sources).map(([id, src]) => parsePage(id, src));

test('the guide: no page leaves markup in its text, and no word is lost', () => {
  const bad = [];
  const walk = (x, id) => {
    if (x == null || typeof x !== 'object') return;
    if (typeof x.t === 'string' && /\*\*|\]\(|\||`.*`|<!--|\u0000/.test(x.t)) bad.push(`${id}: ${x.t}`);
    if (x.type === 'p' && /^([:>] |#+ |[-+*] |\d+\. )/.test(textOf(x))) bad.push(`${id}: ${textOf(x)}`);
    Object.values(x).forEach((y) => walk(y, id));
  };
  // the words of a page in order, from its source by dropping the markup, and from its blocks
  const words = (s) => s.match(/[\p{L}\p{N}]+/gu) || [];
  const LABEL = /^> \*\*(Tip|Note|Warning|See also|Reference):?\*\*/gm;
  for (const page of pages) {
    walk(page.blocks, page.id);
    const src = sources[page.id].replace(/<!--[\s\S]*?-->/g, '').replace(LABEL, '').replace(/^```.*$/gm, '').replace(/\]\([^)\s]+\)/g, ']').replace(/^\s*\d+\. /gm, '');
    assert.deepEqual(words(textOf(page.blocks)), words(src), page.id);
  }
  assert.deepEqual(bad, []);
});

test('the guide: every topic has an id of its own and a title', () => {
  for (const page of pages) {
    const list = topicsOf(page), ids = new Set(list.map((x) => x.id));
    assert.equal(ids.size, list.length, page.id);
    for (const x of list) assert.ok(x.title.trim() && (x.parent === null || ids.has(x.parent)), x.id);
    assert.equal(list.filter((x) => x.parent === null).length, 1, `${page.id}: one title, at the top`);
  }
});

test('the guide: every link and anchor leads somewhere', () => {
  const at = new Map(pages.map((page) => [page.id, new Set(topicsOf(page).map((x) => x.id))]));
  const bad = [];
  for (const page of pages) for (const l of linksOf(page.blocks)) {
    if (l.href != null) { if (!/^https?:\/\/\S+$/.test(l.href)) bad.push(`${page.id}: ${l.href}`); }
    else if (!at.has(l.page)) bad.push(`${page.id}: no page ${l.page}`);
    else if (l.anchor && !at.get(l.page).has(`${l.page}#${l.anchor}`)) bad.push(`${page.id}: no ${l.page}#${l.anchor}`);
  }
  assert.deepEqual(bad, []);
});

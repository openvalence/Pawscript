// dev/guide-site.mjs -- the pages of pawscript.app/guide, from docs/guide/*.md:
//   node dev/guide-site.mjs --out <site folder>/guide [--guide docs/guide] [--parser <md.js>] [--no-webp]
// One static page for each guide page. Everything is in the HTML; guide.js only adds to it. What is written to <out>:
//   <page>.html (README.md is index.html), a small redirect page for each address that is gone (GONE below, and every
//   other page that lies there already and has no successor), img/ (the pictures and films the pages use, PNG as
//   lossless WebP), search.json, guide.css, guide.js and find.js (from dev/guide-site/), and the guide's lines in <site>/sitemap.xml.
// The header, the footer and the <head> are <out>/_shell.html. It belongs to the site: it is written once, from
// dev/guide-site/_shell.html, and never again. {{title}} {{description}} {{canonical}} {{guide}} are filled in for each page.
// The page list and its groups come from README.md: every table there whose first column is only links to pages.
// Two pictures in one paragraph stand side by side by their labels (Wrong: / Right:, Before: / After:). The labels
// Picture: / Tracker: lay the two on each other with a switch between them; as films they run in step.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { anchorOf } from './guide-site/find.js';

const PARSER = '../src/features/help/md.js';   // beside this file; --parser takes another one
const HERE = dirname(fileURLToPath(import.meta.url)), ASSETS = join(HERE, 'guide-site');
const SITE = 'https://pawscript.app/guide/', REPO = 'https://github.com/openvalence/Pawscript/blob/main/';
/** addresses that were pages once, and the page that took over */
export const GONE = {
  'getting-started': 'quick-start', workflows: 'tracking', generators: 'modifiers', graph: 'transforms',
  'quick-start-setup': 'requirements', 'quick-start-animation': 'animation', 'quick-start-live-action': 'live-action', 'quick-start-acts': 'acts',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fileOf = (id) => (id === 'README' ? 'index.html' : `${id}.html`);
const LABEL = /^(Wrong|Right|Before|After|Picture|Tracker): (.+)$/s;

// the column that names a table's rows, as in the parser: the second when the first only numbers or groups them
const labelCol = (b, textOf) => +b.rows.some(({ cells: [a, c] }) => c?.length && (!a.length || /^\d+$/.test(textOf(a))));

/** [width, height] of a PNG or WebP file */
export function sizeOf(file) {
  const b = readFileSync(file), at = b.toString('latin1', 12, 16);
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (at === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (at === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  if (at === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  throw new Error(`not a PNG or WebP picture: ${file}`);
}

export async function build({ guide, out, parser = join(HERE, PARSER), webp = true }) {
  guide = resolve(guide); out = resolve(out);
  if (existsSync(out) && readdirSync(out).some((f) => f.endsWith('.md'))) throw new Error(`${out} has .md files in it: that is a source folder`);
  const { parsePage, textOf, isKey, CALLOUTS } = await import(pathToFileURL(resolve(parser)));
  const warnings = [], warn = (s) => { if (!warnings.includes(s)) warnings.push(s); };
  const pages = readdirSync(guide).filter((f) => f.endsWith('.md')).map((f) => parsePage(f.slice(0, -3), readFileSync(join(guide, f), 'utf8')));
  const byId = new Map(pages.map((p) => [p.id, p]));
  mkdirSync(join(out, 'img'), { recursive: true });

  // ---- pictures: copied when a page uses one, and measured
  const media = new Map();
  const newer = (from, to) => !existsSync(to) || statSync(to).mtimeMs < statSync(from).mtimeMs;
  function take(src) {   // 'img/x.png' -> { src: 'img/x.webp', w, h }, or null when there is no such file
    if (media.has(src)) return media.get(src);
    const from = join(guide, src);
    if (!existsSync(from)) { warn(`missing: ${src}`); media.set(src, null); return null; }
    let to = `img/${basename(src)}`;
    const film = /\.(mp4|webm)$/i.test(src);
    if (webp && to.endsWith('.png')) {
      const as = to.replace(/\.png$/, '.webp');
      if (!newer(from, join(out, as)) || spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', from, '-c:v', 'libwebp', '-lossless', '1', '-compression_level', '6', join(out, as)], { windowsHide: true }).status === 0) to = as;
      else warn('ffmpeg could not write WebP: the PNG files are used');
    }
    if (!to.endsWith('.webp') || src.endsWith('.webp')) if (newer(from, join(out, to))) copyFileSync(from, join(out, to));
    const [w, h] = film ? [] : sizeOf(from), it = { src: to, w, h };
    media.set(src, it);
    return it;
  }

  // ---- the page list
  const isPage = (cell) => cell.length === 1 && cell[0].page && !cell[0].anchor;
  const isPageList = (b) => b.type === 'table' && b.head.length === 2 && b.rows.every((r) => isPage(r.cells[0]));
  const groups = [];
  for (const b of byId.get('README')?.blocks || []) {
    if (b.type === 'h') groups.push({ title: textOf(b.text), pages: [] });
    else if (isPageList(b)) for (const r of b.rows) if (byId.has(r.cells[0][0].page) && !groups.some((g) => g.pages.some((p) => p.id === r.cells[0][0].page))) groups.at(-1).pages.push({ id: r.cells[0][0].page, title: textOf(r.cells[0]) });
  }
  const nav = groups.filter((g) => g.pages.length);
  for (const p of pages) if (p.id !== 'README' && !nav.some((g) => g.pages.some((q) => q.id === p.id))) {
    warn(`not in a table of README.md: ${p.id}.md`);
    if (!nav.length) nav.push({ title: 'Pages', pages: [] });
    nav.at(-1).pages.push({ id: p.id, title: p.title });
  }
  const order = [{ id: 'README', title: 'Start' }, ...nav.flatMap((g) => g.pages)];

  // ---- one page
  function render(page) {
    const hrefOf = (s) => {
      if (s.href) return /^[a-z]+:/i.test(s.href) ? s.href : REPO + posix.normalize(`docs/guide/${s.href}`);
      if (!byId.has(s.page)) warn(`${page.id}.md: no page ${s.page}.md`);
      return `${s.page === page.id ? '' : s.page === 'README' ? './' : fileOf(s.page)}${s.anchor ? `#${s.anchor}` : s.page === page.id ? '#content' : ''}`;
    };
    const keys = (s) => { const m = s.match(/^((?:(?:Ctrl|Alt|Shift|Win)\+)*)(.+)$/); return `<kbd>${[...m[1].split('+').slice(0, -1), m[2]].map((k) => `<kbd>${esc(k)}</kbd>`).join('+')}</kbd>`; };
    const cap = (s) => isKey(s) || /^((Ctrl|Alt|Shift|Win)\+)*(Pause|PgUp|PgDn|[←↑→↓])$/.test(s);
    // a cell of a column that is headed Keys holds them as plain text: 'Delete, Backspace', 'V (OFS: R)'
    const keyCell = (cell) => {
      const [, own, ofs] = textOf(cell).match(/^(.*?)(?: \(OFS: (.*)\))?$/s), all = (t) => t.split(', ').map((k) => (cap(k) ? keys(k) : esc(k))).join(', ');
      return cell.length === 1 && (cell[0].t || cell[0].b) && own.split(', ').every((k) => cap(k) || k === '—') ? all(own) + (ofs ? ` (OFS: ${all(ofs)})` : '') : spans(cell);
    };
    const spans = (list) => list.map((s) => {
      if (s.t != null) return esc(s.t).replace(/(\d) (?=(%|GB|MB|ms|fps|px|s)(?!\w))/g, '$1&nbsp;');   // a number stays with its unit
      if (s.code != null) return cap(s.code) || /^(Ctrl|Alt|Shift|Win)(\+\S.*)?$/.test(s.code) ? keys(s.code) : `<code>${s.code.length > 24 ? esc(s.code).replace(/[\\/]/g, '$&<wbr>') : esc(s.code)}</code>`;   // a long path breaks after a slash
      if (s.b) return `<strong>${spans(s.b).replace(/ &gt; /g, ' <span class="gd-to">›</span> ')}</strong>`;
      if (s.i) return `<em>${spans(s.i)}</em>`;
      if (s.a) return `<a href="${esc(hrefOf(s))}">${spans(s.a)}</a>`;
      const p = take(s.img);
      return p ? `<img src="${esc(p.src)}" width="${p.w}" height="${p.h}" alt="${esc(s.alt)}" loading="lazy">` : esc(s.alt);
    }).join('');
    const copy = (anchor) => `<a class="gd-a" href="#${esc(anchor)}" aria-label="Link to this place">#</a>`;
    const caption = (b) => (b.caption ? `<figcaption>${spans(b.caption)}</figcaption>` : '');
    let seen = 0;
    const img = (p, alt) => `<img src="${esc(p.src)}" width="${p.w}" height="${p.h}" alt="${esc(alt)}"${seen++ ? ' loading="lazy"' : ' fetchpriority="high"'} decoding="async">`;
    const film = (p, f, alt) => `<div class="gd-film"><video src="${esc(f.src)}" poster="${esc(p.src)}" width="${p.w}" height="${p.h}" muted loop playsinline controls preload="none" loading="lazy" aria-label="${esc(alt)}"></video></div>`;

    function show({ src, alt, film: f }, text = alt) {
      const p = take(src), v = f && take(f);
      if (!p) return '';
      return `<div class="gd-pic" style="--w:${p.w}px;--ar:${(p.w / p.h).toFixed(4)}">${v ? film(p, v, text) : `<a class="gd-pic-a" href="${esc(p.src)}">${img(p, text)}</a>`}</div>`;
    }

    function figure(b) {
      const side = b.pictures.map((p) => ({ ...p, m: p.alt.match(LABEL) }));
      if (side.length === 1) { const h = show(side[0]); return h && `<figure>${h}${caption(b)}</figure>`; }
      const html = side.map((p) => show(p, p.m?.[2] ?? p.alt));
      if (html.some((h) => !h)) return html.some(Boolean) ? `<figure>${html.find(Boolean)}${caption(b)}</figure>` : '';
      if (side[0].m?.[1] === 'Picture' && side[1].m?.[1] === 'Tracker') {
        const name = `flip-${basename(side[0].src).replace(/\W+/g, '-')}`;
        return `<figure class="gd-flip"><div class="gd-flip-view">${html.join('')}</div><div class="gd-flip-b" role="radiogroup" aria-label="View">${side.map((p, k) => `<label><input type="radio" name="${name}"${k ? '' : ' checked'}><span>${p.m[1]}</span></label>`).join('')}</div>${caption(b)}</figure>`;
      }
      return `<figure class="gd-pair">${side.map((p, k) => `<figure class="gd-${(p.m?.[1] || 'side').toLowerCase()}">${html[k]}<figcaption aria-hidden="true">${p.m ? `<b>${p.m[1]}:</b> ` : ''}${esc(p.m?.[2] ?? p.alt)}</figcaption></figure>`).join('')}${caption(b)}</figure>`;
    }

    // a picture with numbers: its regions are links to the rows, the numbers of the rows links to the regions
    const hots = new Set();
    function hot(b, list) {
      if (b.pictures.length !== 1 || b.pictures[0].film) return null;
      const src = b.pictures[0].src, file = join(guide, src.replace(/\.\w+$/, '.json'));
      if (!existsSync(file) || !existsSync(join(guide, src))) return null;
      const end = list.findIndex((x) => ['table', 'ol', 'h', 'figure'].includes(x.type)), t = list[end];
      if (!t || (t.type !== 'table' && t.type !== 'ol')) { warn(`${page.id}.md: ${src} has regions, and no table or list follows it`); return null; }
      const base = basename(src).replace(/\.\w+$/, ''), name = hots.has(base) ? `${base}-${hots.size}` : base, p = take(src), regions = JSON.parse(readFileSync(file, 'utf8')).regions;
      hots.add(name);
      const ns = t.type === 'ol' ? t.items.map((_, k) => t.start + k) : t.rows.map((r, k) => +textOf(r.cells[0]) || k + 1);
      const mark = Object.fromEntries(regions.filter((r) => ns.includes(r.n)).map((r) => [r.n, `pic/${name}/${r.n}`]));
      if (regions.length !== ns.length) warn(`${page.id}.md: ${src} has ${regions.length} regions for ${ns.length} rows`);
      const rowId = (n) => (t.type === 'ol' ? `row/${name}/${n}` : t.rows[ns.indexOf(n)].anchor), pct = (v) => `${+(v * 100).toFixed(2)}%`;
      const area = ({ n, label, box: [x, y, w, h] }) => `<a class="gd-hot-r" id="${mark[n]}" href="#${esc(rowId(n))}" data-n="${n}" aria-label="${n}, ${esc(label)}" style="left:${pct(x)};top:${pct(y)};width:${pct(w)};height:${pct(h)};z-index:${2 + Math.round((1 - w * h) * 40)}"></a>`;
      return {
        skip: end + 1,
        html: `<div class="gd-hot" style="--w:${p.w}px;--ar:${(p.w / p.h).toFixed(4)}"><figure><div class="gd-hot-pic"><div class="gd-hot-view">${img(p, b.pictures[0].alt)}${regions.filter((r) => mark[r.n]).map(area).join('')}</div><a class="gd-hot-big" href="${esc(p.src)}" aria-label="Enlarge"></a></div>${caption(b)}</figure>${
          blocks(list.slice(0, end))}${t.type === 'ol' ? ordered(t, (n) => mark[n] && { id: rowId(n), to: mark[n] }) : table(t, (k) => mark[ns[k]] && { n: ns[k], to: mark[ns[k]] })}</div>`,
      };
    }

    const item = (bs) => (bs[0]?.type === 'p' ? spans(bs[0].text) + (bs.length > 1 ? blocks(bs.slice(1)) : '') : blocks(bs));
    const pin = (n, to) => `<a class="gd-hot-n" href="#${to}" aria-label="Show ${n} in the picture">${n}</a>`;
    const ordered = (b, at = () => null) => `<ol${b.start !== 1 ? ` start="${b.start}"` : ''}>${b.items.map((it, k) => { const m = at(b.start + k); return m ? `<li id="${m.id}" class="gd-hot-row">${pin(b.start + k, m.to)}${item(it)}</li>` : `<li>${item(it)}</li>`; }).join('')}</ol>`;

    // On a phone a table of text is read row by row (class gd-rows: each cell on its own line, with its heading unless it is
    // the name or the longest text); a table of short values scrolls inside itself
    function table(b, at = () => null) {
      const name = labelCol(b, textOf), long = b.head.map((_, j) => b.rows.reduce((n, r) => n + textOf(r.cells[j]).length, 0) / b.rows.length), text = long.indexOf(Math.max(...long));
      const st = b.align.map((a) => (a && a !== 'left' ? ` style="text-align:${a}"` : '')), rows = b.head.length > 2 && long[text] > 22;
      const row = (r, k) => {
        const m = at(k);
        return `<tr id="${esc(r.anchor)}"${m ? ' class="gd-hot-row"' : ''}>${r.cells.map((c, j) => {
          let h = /^Keys?$/.test(textOf(b.head[j])) ? keyCell(c) : spans(c);
          if (m && !j) h = name ? pin(m.n, m.to) : `${pin(m.n, m.to)} ${h}`;
          if (j === name) return `<th scope="row"${st[j] || ''}>${h}${copy(r.anchor)}</th>`;
          return `<td${st[j] || ''}${rows && c.length && j !== text && b.head[j]?.length ? ` data-h="${esc(textOf(b.head[j]))}"` : ''}>${h}</td>`;
        }).join('')}</tr>`;
      };
      const cls = ['gd-tbl', `c${Math.min(b.head.length, 5)}`, ...(rows ? ['gd-rows'] : []), ...(rows && name && b.rows.every((r) => /^\d+$/.test(textOf(r.cells[0]))) ? ['gd-nums'] : [])];
      return `<div class="${cls.join(' ')}"><table>${b.head.some((h) => h.length) ? `<thead><tr>${b.head.map((h, j) => (h.length ? `<th scope="col"${st[j] || ''}>${spans(h)}</th>` : '<td></td>')).join('')}</tr></thead>` : ''}<tbody>${b.rows.map(row).join('')}</tbody></table></div>`;
    }

    function blocks(list) {
      let h = '';
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b.type === 'h') h += `<h${b.level} id="${esc(b.anchor)}">${spans(b.text)}${b.level > 1 ? copy(b.anchor) : ''}</h${b.level}>`;
        else if (b.type === 'p') h += `<p>${spans(b.text)}</p>`;
        else if (b.type === 'ul') h += `<ul>${b.items.map((it) => `<li>${item(it)}</li>`).join('')}</ul>`;
        else if (b.type === 'ol') h += ordered(b);
        else if (isPageList(b)) h += `<ul class="gd-list">${b.rows.map((r) => `<li id="${esc(r.anchor)}">${spans(r.cells[0])}<span>${spans(r.cells[1])}</span></li>`).join('')}</ul>`;
        else if (b.type === 'table') h += table(b);
        else if (b.type === 'term') {
          h += '<dl class="gd-terms">';
          for (; list[i]?.type === 'term'; i++) h += `<div id="${esc(list[i].anchor)}"><dt>${spans(list[i].title)}${copy(list[i].anchor)}</dt><dd>${blocks(list[i].blocks)}</dd></div>`;
          i--;
          h += '</dl>';
        } else if (b.type === 'reference') h += `<dl class="gd-ref">${b.items.map((r) => `<div><dt>${esc(r.label)}</dt><dd>${spans(r.value)}</dd></div>`).join('')}</dl>`;
        else if (b.type === 'callout') h += `<div class="gd-note gd-${b.kind}" role="note"><p class="gd-note-t">${CALLOUTS[b.kind]}</p>${blocks(b.blocks)}</div>`;
        else if (b.type === 'quote') h += `<blockquote>${blocks(b.blocks)}</blockquote>`;
        else if (b.type === 'code') h += `<pre><code>${esc(b.text)}</code></pre>`;
        else if (b.type === 'figure') { const x = hot(b, list.slice(i + 1)); if (x) { h += x.html; i += x.skip; } else h += figure(b); }
      }
      return h;
    }

    const at = order.findIndex((o) => o.id === page.id), home = page.id === 'README';
    const link = (o, word, cls) => (o ? `<a class="${cls}" href="${o.id === 'README' ? './' : fileOf(o.id)}"><span>${word}</span>${esc(o.title)}</a>` : '');
    const heads = page.blocks.filter((b) => b.type === 'h' && (b.level === 2 || b.level === 3));
    let toc = '', open = false;
    for (const [k, b] of heads.entries()) {
      const a = `<a href="#${esc(b.anchor)}">${esc(textOf(b.text))}</a>`;
      if (b.level === 3 && k) { toc += open ? `<li>${a}</li>` : `<ul><li>${a}</li>`; open = true; } else { toc += `${open ? '</ul>' : ''}${k ? '</li>' : ''}<li>${a}`; open = false; }
    }
    if (heads.length) toc += `${open ? '</ul>' : ''}</li>`;
    const [h1, ...rest] = page.blocks, lede = rest[0]?.type === 'p' ? rest.shift() : null;
    const first = textOf(lede?.text || page.blocks.find((b) => b.type === 'p')?.text || []);
    const description = first.length <= 170 ? first : (first.slice(0, 170).match(/^.*[.](?= )/)?.[0] || first.slice(0, 160).replace(/\s+\S*$/, ''));
    const group = nav.find((g) => g.pages.some((p) => p.id === page.id));

    const body = `<div class="gd-bar"><button type="button" popovertarget="gd-nav">Guide pages</button>${heads.length ? '<button type="button" popovertarget="gd-toc">On this page</button>' : ''}<button type="button" class="gd-find" aria-label="Search the guide"></button></div>
<div class="gd">
<nav class="gd-nav" id="gd-nav" popover aria-label="Guide pages">
<button type="button" class="gd-find">Search the guide<kbd aria-hidden="true">/</kbd></button>
<a href="./"${home ? ' aria-current="page"' : ''}>Start</a>
${nav.map((g, k) => `<p id="gd-g${k}">${esc(g.title)}</p>\n<ul aria-labelledby="gd-g${k}">${g.pages.map((p) => `<li><a href="${fileOf(p.id)}"${p.id === page.id ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`).join('')}</ul>`).join('\n')}
</nav>
<main class="gd-main" id="content">
${home ? '' : `<p class="gd-crumb"><a href="./">Guide</a>${group ? ` <span class="gd-to">›</span> ${esc(group.title)}` : ''}</p>`}
<h1 id="${esc(h1.anchor)}">${spans(h1.text)}</h1>
${lede ? `<p class="gd-lede">${spans(lede.text)}</p>` : ''}
${blocks(rest)}
<nav class="gd-pager" aria-label="Previous and next page">${link(order[at - 1], 'Previous', 'prev')}${link(order[at + 1], 'Next', 'next')}</nav>
<p class="gd-src"><a href="${REPO}docs/guide/${page.id}.md">This page on GitHub</a> <a href="https://github.com/openvalence/Pawscript/issues">Report a mistake</a></p>
</main>
${heads.length ? `<nav class="gd-toc" id="gd-toc" popover aria-label="On this page"><p>On this page</p><ul>${toc}</ul></nav>` : ''}
</div>`;
    const fill = { title: esc(home ? page.title : `${page.title}: Pawscript guide`), description: esc(description), canonical: SITE + (home ? '' : fileOf(page.id)), guide: body };
    return shell.replace(/\{\{(\w+)\}\}/g, (all, k) => fill[k] ?? all);
  }

  if (!existsSync(join(out, '_shell.html'))) copyFileSync(join(ASSETS, '_shell.html'), join(out, '_shell.html'));
  const shell = readFileSync(join(out, '_shell.html'), 'utf8').replace(/^\s*<!--[\s\S]*?-->\s*/, '');
  for (const f of ['guide.css', 'guide.js', 'find.js']) copyFileSync(join(ASSETS, f), join(out, f));
  for (const p of pages) writeFileSync(join(out, fileOf(p.id)), render(p));

  // ---- the search: every heading, term and row with its own text: [page, anchor, title, the entry it is under or -1, text].
  // The anchor is 1 or 2 when find.js can make it from the title (anchorOf there)
  const search = { pages: order.map((o) => [fileOf(o.id), o.id === 'README' ? 'Pawscript guide' : o.title]), items: [] };
  const flat = (x) => textOf(x).split(/\s*\n\s*/).join(' '), said = (x) => textOf(x).split(/\s*\n\s*/).map((l) => (/[.:;,?!]$|^$/.test(l) ? l : `${l}.`)).join(' '), anchors = [];
  for (const [k, o] of order.entries()) {
    let h2 = -1, head = -1;
    const add = (anchor, title, under, text = '') => {
      anchors.push(anchor);
      return search.items.push([k, [1, 2].find((n) => anchorOf(n, title, anchors[under]) === anchor) ?? anchor, title, under, text]) - 1;
    };
    const walk = (list, at) => {   // text goes to the last heading; a term or a row is an entry of its own
      for (const b of list) {
        if (b.type === 'h') {
          at = add(b.level === 1 ? '' : b.anchor, flat(b.text), b.level > 2 ? h2 : -1);
          if (b.level > 1) head = at;
          if (b.level === 2) h2 = at;
        } else if (b.type === 'term') walk(b.blocks, add(b.anchor, flat(b.title), head));
        else if (b.type === 'table') {
          if (isPageList(b)) continue;   // the pages answer for themselves
          const name = labelCol(b, textOf);
          for (const r of b.rows) add(r.anchor, flat(r.cells[name]), head, r.cells.filter((c, j) => j > name && c.length).map(flat).join('. '));
        } else if (at >= 0) search.items[at][4] += (search.items[at][4] ? ' ' : '') + said(b.type === 'figure' ? b.caption || [] : b);
      }
    };
    walk(byId.get(o.id)?.blocks || [], -1);
  }
  writeFileSync(join(out, 'search.json'), JSON.stringify(search));

  // ---- what was here before: old addresses, pictures no page uses any more, the site map
  const made = new Set(pages.map((p) => fileOf(p.id))), gone = { ...GONE };
  for (const f of readdirSync(out)) if (f.endsWith('.html') && f[0] !== '_' && !made.has(f)) gone[f.slice(0, -5)] ??= 'README';
  for (const [old, now] of Object.entries(gone)) {
    if (byId.has(old)) continue;
    const to = SITE + (byId.has(now) && now !== 'README' ? fileOf(now) : '');
    writeFileSync(join(out, `${old}.html`), `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>This page has moved</title>\n<meta http-equiv="refresh" content="0; url=${to}">\n<link rel="canonical" href="${to}">\n<meta name="robots" content="noindex">\n</head>\n<body><p>This page has moved to <a href="${to}">${to}</a>.</p></body>\n</html>\n`);
  }
  const used = new Set([...media.values()].filter(Boolean).map((m) => basename(m.src)));
  for (const f of readdirSync(join(out, 'img'))) if (!used.has(f) && /\.(png|webp|mp4|webm)$/.test(f)) unlinkSync(join(out, 'img', f));
  const map = join(out, '..', 'sitemap.xml');
  if (existsSync(map)) {
    const day = (id) => spawnSync('git', ['log', '-1', '--format=%cs', '--', `${id}.md`], { cwd: guide, encoding: 'utf8', windowsHide: true }).stdout?.trim() || new Date().toISOString().slice(0, 10);
    const rest = readFileSync(map, 'utf8').replace(/[ \t]*<url><loc>https:\/\/pawscript\.app\/guide\/[\s\S]*?<\/url>\r?\n?/g, '');
    writeFileSync(map, rest.replace('</urlset>', `${order.map((o) => `  <url><loc>${SITE}${o.id === 'README' ? '' : fileOf(o.id)}</loc><lastmod>${day(o.id)}</lastmod></url>\n`).join('')}</urlset>`));
  } else warn(`no ${map}: the site map is not updated`);
  return { pages: order, warnings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), opt = (n) => { const k = a.indexOf(`--${n}`); return k < 0 ? undefined : a[k + 1]; };
  const out = opt('out');
  if (!out) { console.error('usage: node dev/guide-site.mjs --out <site folder>/guide [--guide docs/guide] [--parser <md.js>] [--no-webp]'); process.exit(2); }
  const r = await build({ guide: opt('guide') || join(HERE, '../docs/guide'), out, ...(opt('parser') && { parser: opt('parser') }), webp: !a.includes('--no-webp') });
  for (const w of r.warnings) console.log(w);
  console.log(`${r.pages.length} pages in ${resolve(out)}`);
}

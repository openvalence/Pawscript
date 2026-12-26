// md.js -- a guide page (docs/guide/*.md) as data. Pure: no Svelte, no DOM, no HTML strings, nothing fetched. Read by
// the help inside the app (Svelte) and by the site builder (HTML). What a writer may use: the guide's format, below.
//
//   parsePage('tracking', source) -> { id: 'tracking', title: 'Tracking', blocks: [block] }
//   parseMd(source, 'tracking')   -> [block]          inline('a **b**', 'tracking') -> [span]
//   topicsOf(page) -> [topic]     textOf(blocks | spans | page) -> plain text     linksOf(blocks | page) -> [link span]
//
// SPANS, the text inside a block, in reading order. b, i and a hold spans again.
//   { t: 'text' }  { code: 'Ctrl+T' }  { b: [span] }  { i: [span] }  { img: 'img/x.png', alt }
//   { a: [span], page: 'painting', anchor: 'name-a-part' }   a place in the guide. anchor '' is the top of the page; a
//                                                            link inside the page has the page's own id
//   { a: [span], href: 'https://..' }                        anything else, as written
//   A key is a code span like any other: isKey('Ctrl+T') tells it from a file name.
//
// BLOCKS. Every block may also have `for: ['track.gridFrame', ..]`, from the <!-- for: .. --> line after it (tips.md).
//   { type: 'h', level: 1..6, text: [span], anchor }
//   { type: 'p', text: [span] }
//   { type: 'ul', items: [[block]] }      { type: 'ol', start: 1, items: [[block]] }     an item is blocks: a p, a list ..
//   { type: 'table', head: [[span]], align: ['left' | 'right' | 'center' | null], rows: [{ anchor, cells: [[span]] }] }
//   { type: 'term', title: [span], anchor, blocks: [block] }     **Label** / ': definition': a p for each ': ' line, and
//                                                                the lists, notes or tables that belong to it
//   { type: 'reference', items: [{ name: 'tab' | 'panel' | 'menu' | 'key', label: 'Tab', value: [span] }] }
//   { type: 'callout', kind: 'tip' | 'note' | 'warning' | 'see', blocks: [block] }  without its label: CALLOUTS[kind]
//   { type: 'quote', blocks: [block] }
//   { type: 'figure', pictures: [{ src: 'img/x.png', alt, film: 'img/x.mp4' | null }], caption: [span] | null }
//                    src and film are as written, so relative to docs/guide. film: src is its first frame. Two pictures
//                    stand side by side, each with its alt as its caption. The points to hover are in img/x.json, if
//                    there is one: region n is row or item n of the table or ol that is the next block.
//   { type: 'code', lang, text }
//
// ANCHORS are ids to put on the element, unique in the page. A heading's is GitHub's (a second 'Range' is range-1). A
// term's and a row's is its section's anchor, '/', and its own slug: 'live-controls/flip'. Without the '/' part it is
// always a heading. What stands in brackets after a label is not in the slug: **Flip** (`F`) is .../flip.
//
// TOPICS, in page order: { id: 'tracking#live-controls/flip', kind: 'heading' | 'term' | 'row', title: 'Flip (F)',
//   names: ['Flip'], level, blocks, parent, for: [..] }
//   names    its exact labels as the app shows them: the bold parts (**Fade in**, **Fade out** has two), else the title
//   level    of the heading, or of the heading it is under
//   blocks   heading: what follows it up to the next heading of any level (terms and tables included). term: its
//            definition. row: a table with that row alone, with the head
//   parent   id of the heading above it (a term's row or inner term: of the term), null for the page's title
//   A row is named by its first cell, or by its second in a table whose first column only numbers the rows (the points of
//   a picture) or groups them (empty cells).
// HTML comments are dropped, but for the `for:` ones.

export const CALLOUTS = { tip: 'Tip', note: 'Note', warning: 'Warning', see: 'See also' };
const KINDS = Object.fromEntries(Object.entries(CALLOUTS).map(([k, w]) => [w.toLowerCase(), k]));

/** true for a code span that is a key or a chord, to draw as key caps */
export const isKey = (s) => /^((Ctrl|Alt|Shift|Win)\+)*([A-Z0-9]|F\d{1,2}|Num\d|Space|Esc|Escape|Enter|Tab|Delete|Backspace|Insert|Home|End|PageUp|PageDown|Page (Up|Down)|Left|Right|Up|Down|[[\]\\,./;'=`+*-])$/.test(s);

const CODE = '`[^`]+`';
const PIC = String.raw`!\[([^\]]*)\]\(([^)\s]+)\)`;
const SPAN = new RegExp([
  String.raw`\\([\\\x60*_{}[\]()#+\-.!|<>])`,                                             // 1 an escaped character
  '`([^`]+)`',                                                                            // 2 code
  PIC,                                                                                    // 3 alt, 4 src
  String.raw`\[((?:${CODE}|!\[[^\]]*\]\([^)]*\)|[^[\]])+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)`, // 5 text, 6 target
  String.raw`\*\*(?![\s*])((?:${CODE}|[^*]|\*(?!\*))+?)\*\*(?!\*)`,                        // 7 bold
  String.raw`\*(?![\s*])((?:${CODE}|\*\*[^*]+\*\*|[^*])*?[^\s*]|(?:[^*]*\*\*[^*]+\*\*))\*(?!\*)`, // 8 italic
  '``\\s?(.+?)\\s?``(?!`)',                                                                 // 9 code with a backtick in it
].join('|'), 'g');

function target(to, id) {
  const m = to.match(/^(?:([\w-]+)\.md)?(?:#(.*))?$/);
  return m ? { page: m[1] || id, anchor: decodeURIComponent(m[2] || '') } : { href: to };
}

/** 'a `T` **b**' -> [{t: 'a '}, {code: 'T'}, {t: ' '}, {b: [{t: 'b'}]}]; id = the page, for links inside it */
export function inline(s, id = '') {
  const out = [];
  const text = (t) => { if (!t) return; if (out.at(-1)?.t != null) out.at(-1).t += t; else out.push({ t }); };
  let at = 0;
  for (const m of s.matchAll(SPAN)) {
    text(s.slice(at, m.index));
    if (m[1] != null) text(m[1]);
    else if (m[2] ?? m[9]) out.push({ code: m[2] ?? m[9] });
    else if (m[4] != null) out.push({ img: m[4], alt: m[3] });
    else if (m[6] != null) out.push({ a: inline(m[5], id), ...target(m[6], id) });
    else if (m[7] != null) out.push({ b: inline(m[7], id) });
    else out.push({ i: inline(m[8], id) });
    at = m.index + m[0].length;
  }
  text(s.slice(at));
  return out;
}

/** plain text of spans, blocks, a page or any list of them; blocks and cells are on lines of their own */
export function textOf(x) {
  if (x == null) return '';
  if (Array.isArray(x)) return x.map(textOf).filter(Boolean).join(x.some((y) => y.type || Array.isArray(y) || y.cells) ? '\n' : '');
  if (x.t != null) return x.t;
  if (x.code != null) return x.code;
  if (x.img != null) return x.alt;
  if (x.b || x.i || x.a) return textOf(x.b || x.i || x.a);
  if (x.type === 'code') return x.text;
  if (x.type === 'reference') return x.items.map((r) => `${r.label}: ${textOf(r.value)}`).join('\n');
  if (x.type === 'figure') return [...x.pictures.map((p) => p.alt), textOf(x.caption)].filter(Boolean).join('\n');
  return [x.title && typeof x.title !== 'string' ? textOf(x.title) : '', textOf(x.text), textOf(x.head), textOf(x.cells), textOf(x.rows), textOf(x.items), textOf(x.blocks)].filter(Boolean).join('\n');
}

/** every link span in spans, blocks or a page, in reading order */
export function linksOf(x) {
  if (x == null || typeof x !== 'object') return [];
  if (Array.isArray(x)) return x.flatMap(linksOf);
  return [...(x.a ? [x] : []), ...Object.values(x).flatMap(linksOf)];
}

/** GitHub's anchor of a heading's plain text */
export const slug = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');

// a label without what follows it in brackets: **Flip** (`F`)
const label = (spans) => { const k = spans.findIndex((x, i) => i && /^\s*\(/.test(x.t || '')); return k < 0 ? spans : spans.slice(0, k); };

const ITEM = /^( *)(?:[-*+]|(\d+)[.)])( +)(\S.*)$/;
const FIGURE = new RegExp(String.raw`^(?:(?:\[${PIC}\]\([^)\s]+\)|${PIC})\s*)+$`);
const PICTURE = new RegExp(String.raw`\[${PIC}\]\(([^)\s]+)\)|${PIC}`, 'g');
const FOR = '\u0000for ';
const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

/** Markdown -> [block] (see the top); id = the page's name, for links inside it */
export function parseMd(src = '', id = '') {
  const used = new Set();
  let section = '';
  const unique = (base) => { let a = base; for (let n = 1; used.has(a); n++) a = `${base}-${n}`; used.add(a); return a; };
  const under = (spans) => unique(`${section}/${slug(textOf(label(spans))) || slug(textOf(spans)) || 'row'}`);
  const span = (s) => inline(s, id);

  function parse(lines) {
    const blocks = [];
    let para = [], pend = null;
    const add = (b) => { if (pend) { b.for = pend; pend = null; } blocks.push(b); return b; };
    const flush = () => {
      if (!para.length) return;
      const s = para.join(' '), last = blocks.at(-1);
      para = [];
      if (last?.type === 'figure' && !last.caption && /^\*(?!\*).+\*$/.test(s)) last.caption = span(s.slice(1, -1));
      else add({ type: 'p', text: span(s) });
    };
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i], line = raw.trim();
      let m;
      if (!line) { if (!pend) flush(); continue; }
      if (line.startsWith(FOR)) {
        const ids = line.slice(FOR.length).split(/[\s,]+/).filter(Boolean);
        if (para.length && /^: /.test(lines.slice(i + 1).find((l) => l.trim()) || '')) { pend = ids; continue; } // between a label and its definition
        flush();
        const last = blocks.at(-1);
        if (last) last.for = [...(last.for || []), ...ids];
        continue;
      }
      if ((m = line.match(/^(`{3,}|~{3,})\s*(\S*)/))) {
        flush();
        const text = [];
        while (++i < lines.length && !lines[i].trim().startsWith(m[1])) text.push(lines[i]);
        add({ type: 'code', lang: m[2], text: text.join('\n') });
        continue;
      }
      if ((m = line.match(/^(#{1,6})\s+(.*?)(?:\s+#+)?$/))) {
        flush();
        const text = span(m[2]);
        section = unique(slug(textOf(text)));
        add({ type: 'h', level: m[1].length, text, anchor: section });
        continue;
      }
      if (line[0] === '>') {
        flush();
        const inner = [];
        for (; i < lines.length && lines[i].trim()[0] === '>'; i++) inner.push(lines[i].trim().replace(/^> ?/, ''));
        i--;
        quote(inner).forEach(add);
        continue;
      }
      if (/^:\s/.test(line) && para.length) {
        const title = span(para.pop());
        flush();
        const anchor = under(title), body = [];
        for (; i < lines.length; i++) {
          const l = lines[i], d = l.match(/^\s*:\s(.*)$/);
          if (d) { if (!/^\s*([-*+] |\d+[.)] |[|>])/.test(d[1])) body.push(''); body.push(d[1]); continue; } // a ': ' line of text is a paragraph
          if (/^\s+\S/.test(l)) { body.push(l.replace(/^ {1,2}/, '')); continue; }
          const next = l.trim() ? null : lines.slice(i).find((x) => x.trim());
          if (next && /^(\s+\S|:\s)/.test(next)) { body.push(''); continue; }
          break;
        }
        i--;
        add({ type: 'term', title, anchor, blocks: parse(body) });
        continue;
      }
      if ((m = raw.match(ITEM))) {
        flush();
        const list = add(m[2] ? { type: 'ol', start: +m[2], items: [] } : { type: 'ul', items: [] });
        const base = m[1].length;
        while (m && m[1].length <= base && !!m[2] === (list.type === 'ol')) {
          const body = [m[4]], width = m[0].length - m[4].length;
          for (i++; i < lines.length; i++) {
            const l = lines[i], deep = l.match(/^ */)[0].length;
            if (!l.trim()) { const next = lines.slice(i).find((x) => x.trim()); if (next && next.match(/^ */)[0].length > base) { body.push(''); continue; } break; }
            if (deep > base) body.push(l.slice(Math.min(deep, width)));
            else if (body.at(-1) && !ITEM.test(l) && !/^\s*([#>|`:]|\u0000)/.test(l)) body.push(l.trim()); // a wrapped line
            else break;
          }
          list.items.push(parse(body));
          const next = lines.findIndex((l, k) => k >= i && l.trim());
          m = next < 0 ? null : lines[next].match(ITEM);
          if (m && m[1].length <= base && !!m[2] === (list.type === 'ol')) i = next;
        }
        i--;
        continue;
      }
      if (line.includes('|') && RULE.test(lines[i + 1] || '') && lines[i + 1].includes('|')) {
        flush();
        const head = cellsOf(line).map(span);
        const align = cellsOf(lines[++i]).map((c) => (c.endsWith(':') ? (c[0] === ':' ? 'center' : 'right') : c[0] === ':' ? 'left' : null));
        const rows = [];
        while (lines[i + 1]?.trim() && lines[i + 1].includes('|')) {
          const cells = cellsOf(lines[++i]).map(span);
          while (cells.length < head.length) cells.push([]);
          rows.push({ anchor: '', cells });
        }
        for (const r of rows) r.anchor = under(r.cells[labelCol(rows)]);
        add({ type: 'table', head, align, rows });
        continue;
      }
      if (FIGURE.test(line)) {
        flush();
        const pictures = [...line.matchAll(PICTURE)].map((p) => ({ src: p[2] || p[5], alt: p[1] ?? p[4], film: p[3] && /\.(mp4|webm)$/i.test(p[3]) ? p[3] : null }));
        if (blocks.at(-1)?.type === 'figure' && FIGURE.test((lines[i - 1] || '').trim())) blocks.at(-1).pictures.push(...pictures);
        else add({ type: 'figure', pictures, caption: null });
        continue;
      }
      para.push(line);
    }
    flush();
    return blocks;
  }

  // one run of '>' lines: a Reference box, one or more callouts, or a plain quote
  function quote(lines) {
    const parts = [];
    let fresh = null;
    for (const l of lines) {
      const m = l.match(/^\*\*(Reference|Tip|Note|Warning|See also):?\*\*:?\s*(.*)$/i);
      if (m) parts.push((fresh = { kind: m[1].toLowerCase(), lines: [m[2]] }));
      else if (fresh) fresh.lines.push(l);
      else parts.push((fresh = { kind: '', lines: [l] }));
    }
    return parts.map((p) => {
      if (p.kind !== 'reference') return p.kind ? { type: 'callout', kind: KINDS[p.kind], blocks: parse(p.lines) } : { type: 'quote', blocks: parse(p.lines) };
      const items = p.lines.map((l) => l.trim().match(/^([^:`*]+):\s*(.+)$/)).filter(Boolean);
      return { type: 'reference', items: items.map(([, l, v]) => ({ name: l.toLowerCase(), label: l, value: span(v) })) };
    });
  }

  // comments go, but not what looks like one inside code; a `for:` one becomes a line of its own
  const clean = String(src).replace(/\r\n?/g, '\n').replace(/^(```|~~~)[\s\S]*?^\1|`[^`\n]+`|<!--([\s\S]*?)-->/gm, (all, fence, c) => {
    if (c == null) return all;
    const f = c.match(/^\s*for:\s*([\s\S]*?)\s*$/);
    return f ? `\n${FOR}${f[1].replace(/\s+/g, ' ')}\n` : '';
  });
  return parse(clean.split('\n').map((l) => l.replace(/\t/g, '    ')));
}

// the column that names the rows: the first, or the second if the first only numbers or groups them
const labelCol = (rows) => +rows.some(({ cells: [a, b] }) => b?.length && (!a.length || (a.length === 1 && /^\d+$/.test(a[0].t))));

export function parsePage(id, src) {
  const blocks = parseMd(src, id);
  return { id, title: textOf(blocks.find((b) => b.type === 'h')?.text) || id, blocks };
}

/** every heading, term and table row of a page, flat, in page order (see TOPICS above) */
export function topicsOf(page) {
  const out = [], open = [];
  const idOf = (anchor) => `${page.id}#${anchor}`;
  const names = (spans) => { const l = label(spans).filter((x) => x.b).map((x) => textOf(x.b)); return l.length ? l : [textOf(spans)]; };
  const put = (kind, spans, b, blocks, parent) => {
    const t = { id: idOf(b.anchor), kind, title: textOf(spans), names: names(spans), level: open.at(-1)?.level ?? 1, blocks, parent, for: b.for || [] };
    out.push(t);
    return t;
  };
  const walk = (blocks, parent) => blocks.forEach((b, k) => {
    if (b.type === 'h') {
      while (open.length && open.at(-1).level >= b.level) open.pop();
      const end = blocks.findIndex((x, j) => j > k && x.type === 'h');
      const t = put('heading', b.text, b, blocks.slice(k + 1, end < 0 ? undefined : end), open.at(-1)?.id ?? null);
      t.names = [t.title];
      t.level = b.level;
      open.push(t);
      parent = t.id;
    } else if (b.type === 'term') walk(b.blocks, put('term', b.title, b, b.blocks, parent).id);
    else if (b.type === 'table') for (const r of b.rows) put('row', r.cells[labelCol(b.rows)], r, [{ ...b, rows: [r] }], parent);
    else if (b.items && b.type !== 'reference') b.items.forEach((it) => walk(it, parent));
    else if (b.blocks) walk(b.blocks, parent);
  });
  walk(page.blocks, null);
  return out;
}

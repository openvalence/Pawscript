// index.js -- what the guide knows, looked up: a topic by its place, a label, a command or a setting; its tips; the search; the
// page list. Pure (test/help-index.test.mjs); md.js parses the pages and says what a topic is.
import { parsePage, topicsOf, textOf, linksOf, slug } from './md.js';

const plain = (s) => String(s ?? '').toLowerCase().replace(/[…↻]|\.{3}$/g, '').replace(/\s+/g, ' ').trim();
/** a label as it is compared: 'Tracker settings…' and 'Flow width (px) ↻' are 'tracker settings', 'flow width' */
export const norm = (s) => plain(s).replace(/\s*\([^)]*\)$/, '');
/** 'painting.md#name-a-part' and 'painting#name-a-part' are one place; without an anchor it is the page */
const placeId = (ref) => String(ref).replace(/\.md(?=#|$)/, '').replace(/#$/, '');

export class Guide {
  #pages = new Map();    // id -> page
  #topics = new Map();   // 'page#anchor' -> topic
  #order = new Map();   // id -> its number, whatever page was asked for first
  #src = new Map();      // id -> the text of a page that nobody has asked for: a card needs five or six of the forty
  #names = new Map();    // norm(label) -> [topic]
  #for = new Map();      // what a tip is for -> [tip]
  #kids = new Map();     // topic id -> [topic] directly under it
  #text = null;

  add(id, src) { this.#src.set(id, src); this.#order.set(id, this.#order.size); this.#text = null; }
  /** all of them, every page parsed */
  get pages() { for (const id of [...this.#src.keys()]) this.#read(id); return this.#pages; }
  get topics() { void this.pages; return this.#topics; }
  /** parses the page of a place, at its first use */
  #read(ref) {
    const id = ref.split('#')[0], src = this.#src.get(id);
    if (src == null) return;
    this.#src.delete(id);
    const page = parsePage(id, src);
    this.#pages.set(id, page);
    for (const t of topicsOf(page)) {
      this.#topics.set(t.id, t);
      for (const n of new Set([...t.names, ...t.names.map((x) => x.split(' > ').at(-1))].map(norm))) put(this.#names, n, t);   // 'File > Frame' is the Frame menu
      if (t.parent) put(this.#kids, t.parent, t);
      if (id === 'tips' && t.kind === 'term') for (const f of t.for || []) put(this.#for, placeId(f), t);
    }
  }

  /** 'tracking#direction' | 'tracking' (the page's title) -> topic, or null */
  get(ref) {
    const id = placeId(ref);
    this.#read(id);
    if (this.#topics.has(id)) return this.#topics.get(id);
    const p = !id.includes('#') && this.#pages.get(id), h = p && p.blocks.find((b) => b.type === 'h');
    return (h && this.#topics.get(`${id}#${h.anchor}`)) || null;
  }
  /** the heading a topic stands under (itself when it is one) */
  section(t) { while (t && t.kind !== 'heading') t = this.#topics.get(t.parent); return t ?? null; }
  /** the topics directly under a heading, in page order: its entries, not its sub-sections */
  entries(t) { return (this.#kids.get(t.id) || []).filter((k) => k.kind !== 'heading'); }
  #under(t, id) { for (let k = t; k; k = this.#topics.get(k.parent)) if (k.id === id) return true; return false; }

  /** The entry named by one of `labels` in one of `places` (a page, or a section with all that is under it), the first place
   *  first, the first label first; the very name ('Paste (merge)') before one that differs in its brackets, then a term before a
   *  heading before a row. sections: only the places that are sections. */
  find(labels, places, { sections = false } = {}) {
    const names = [labels].flat().filter((l) => norm(l)), rank = { term: 0, heading: 1, row: 2 };
    for (const ref of places) {
      const id = placeId(ref), whole = !id.includes('#');
      if (sections && whole) continue;
      this.#read(id);
      for (const l of names) {
        const far = (t) => (t.names.some((n) => plain(n).split(' > ').at(-1) === plain(l)) ? 0 : 3) + rank[t.kind];
        const hit = (this.#names.get(norm(l)) || []).filter((t) => (whole ? t.id.startsWith(id + '#') : this.#under(t, id))).sort((a, b) => far(a) - far(b))[0];
        if (hit) return hit;
      }
    }
    return null;
  }
  /** a command's row in the list of commands, by its title */
  command(title) { return this.find(title.replace(/^Back to .*/, 'Back to …'), ['commands']); }
  /** a setting's entry in the list of settings, by its label and group */
  setting(label, group) { return this.get(`settings-reference#${slug(group || '')}/${slug(label)}`) ?? this.find(label, ['settings-reference']); }

  /** { own, area }: the tips made for one of ids (a command, a setting, a place in the guide), and those of the area: made for
   *  one of its places, or in the section of tips.md that has its name */
  tips(ids, area = null) {
    this.#read('tips');
    const own = [...new Set(ids.filter(Boolean).flatMap((i) => this.#for.get(placeId(i)) || []))];
    const name = area && slug(area.tips || area.title), h = name && this.get(`tips#${name}`);
    const near = area ? [...(area.topic ? this.#for.get(placeId(area.topic)) || [] : []), ...(h ? this.entries(h) : [])] : [];
    return { own, area: [...new Set(near)].filter((t) => !own.includes(t)) };
  }
  /** the places its See also line names, as link spans */
  seeAlso(t) {
    const of = (x) => (x?.blocks || []).filter((b) => b.type === 'callout' && b.kind === 'see').flatMap(linksOf).filter((l) => l.page);
    return of(t).length ? of(t) : of(this.section(t));
  }

  /** the pages in the order README.md lists them: [{ title, pages: [{ id, title }] }]; a page it does not list is last */
  toc() {
    if (this.#toc?.size === this.pages.size) return this.#toc.list;
    const first = { title: '', pages: [] }, list = [first], seen = new Set(['README']), named = (id) => ({ id, title: this.pages.get(id).title });
    const lead = [];   // the table above the first heading: pages for a start, most of them listed again under a heading
    for (const b of this.pages.get('README')?.blocks || []) {
      if (b.type === 'h' && b.level === 2) list.push({ title: textOf(b.text), pages: [] });
      if (b.type !== 'table') continue;
      const to = b.rows.flatMap((r) => linksOf(r.cells)).map((l) => l.page).filter((p) => p && this.pages.has(p));
      if (list.length === 1) { first.title ||= textOf(b.head[0]); lead.push(...to); }
      else for (const p of to) if (!seen.has(p)) { seen.add(p); list.at(-1).pages.push(named(p)); }
    }
    for (const p of lead) if (!seen.has(p)) { seen.add(p); first.pages.push(named(p)); }
    const rest = [...this.pages.keys()].filter((id) => !seen.has(id)).map(named);
    if (rest.length) list.push({ title: 'More', pages: rest });
    this.#toc = { size: this.pages.size, list: list.filter((g) => g.pages.length) };
    return this.#toc.list;
  }
  #toc = null;

  /** Topics for what was typed, a word or a sentence ('script is upside down'): its words in the name, the page or the text; a name
   *  before a text, a whole word before a part of one, a short name before a long one. At most half of the words may be missing, and
   *  the small ones ('is', 'my') hardly count. -> [{ topic, page, text: what it says around the first word }] */
  search(query, limit = 40) {
    const flat = (s) => s.replace(/['’]/g, ''), all = flat(norm(query)).split(/[\s?!,]+/).filter(Boolean), main = all.filter((w) => !SMALL.test(w)), words = main.length ? main : all, small = main.length ? all.filter((w) => SMALL.test(w)) : [];
    if (!words.length) return [];
    this.#text ??= [...this.topics.values()].filter((t) => !t.id.startsWith('README#') && t.names.join('').length > (t.kind === 'heading' ? 1 : 0)).map((t) => ({ t, name: flat(norm(t.names.join(' '))), file: t.level === 1 && t.kind === 'heading' ? t.id.split('#')[0] : '',   // 'offline' is the page What goes online
       page: norm(this.pages.get(t.id.split('#')[0]).title), text: textOf(t.blocks).replace(/\s+/g, ' '), at: this.#order.get(t.id.split('#')[0]) })).map((x) => ({ ...x, low: flat(x.text.toLowerCase()) })).sort((a, b) => a.at - b.at);
    const out = [];
    for (const x of this.#text) {
      const low = x.low;
      let s = 0, missing = 0, named = false;
      for (const w of words) {
        const i = wordAt(x.name, w);
        if (i >= 0) named = true;
        if (i >= 0 && !LETTER.test(x.name[i - 1] || ' ')) s += LETTER.test(x.name[i + w.length] || ' ') ? 45 : 65;
        else if (i > 0) s += 20;
        else if (low.includes(w)) s += wordAt(low, w, true) >= 0 ? 10 : 6;
        else if (x.page.includes(w)) s += 5;
        else if (x.file !== w) missing++;
      }
      if (missing * 2 > words.length || missing === words.length) continue;
      s -= missing * 50;
      for (const w of small) if (wordAt(x.name, w, true) >= 0) s += 6;
      if ([x.name, x.file].some((n) => n === all.join(' ') || n === words.join(' '))) s += x.file && x.name.startsWith(x.file) ? 105 : 100;   // the page of that name first
      if (all.length === 1 && all[0].length === 1 && x.t.id.startsWith('keys#')) s += 5;   // one letter is a key
      s += { heading: named ? 12 : 0, term: 8, row: 0 }[x.t.kind]   // a section has its entries' words: the entry itself is the better answer
         - Math.min(12, x.name.length / 6);
      out.push({ s, x, at: Math.max(0, ...words.map((w) => low.indexOf(w)).filter((i) => i >= 0).slice(0, 1)) });
    }
    return out.sort((a, b) => b.s - a.s).slice(0, limit).map(({ x, at }) => {
      const from = at > 60 ? x.text.indexOf(' ', at - 40) + 1 : 0;
      return { topic: x.t, page: this.pages.get(x.t.id.split('#')[0]).title, text: (from ? '… ' : '') + x.text.slice(from, from + 130) };
    });
  }
}
const SMALL = /^(an?|the|is|are|was|it|its|my|i|me|you|do|does|to|of|in|on|for|and|or|what|where|why|how|when|which|can|this|that|be|with|wont|cant|dont|doesnt)$/, LETTER = /[\p{L}\p{N}]/u;
/** where `w` stands in `s`: as a whole word, else (not `whole`) at the start of one, else inside one; -1 */
function wordAt(s, w, whole = false) {
  let start = -1, in_ = -1;
  for (let i = s.indexOf(w); i >= 0; i = s.indexOf(w, i + 1)) {
    if (LETTER.test(s[i - 1] || ' ')) { if (in_ < 0) in_ = i; continue; }
    if (!LETTER.test(s[i + w.length] || ' ')) return i;
    if (start < 0) start = i;
  }
  return whole ? -1 : start >= 0 ? start : in_;
}
const put = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };

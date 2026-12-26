// ref-beans.js -- the scripts a project keeps beside its own as beans of their own in a .paw (paw-tghb8, library mode spec
// "Existing funscripts become beans"): each kept reference, and the file opened for editing as it was opened. A bean's label
// comes from the file name after the video stem (X.OG.funscript -> "OG", X.funscript -> "original"), its author from the
// funscript's metadata, its fingerprint is the pack's own. A multi-axis reference (X.OG.roll.funscript) is a channel of its
// stroke file's bean. Pure.
import { parseAxisFile } from '../io/axes.js';
import { keysOf, beanText } from './export.js';
import { BEAN_CAPS, VERSION } from './vendor/paw.js';

const CAP = BEAN_CAPS.label, CHANNEL = /^[a-z][a-z0-9_]{0,31}$/;
const fileOf = (p) => String(p || '').split(/[\\/]/).pop();
const dirKey = (p) => { const s = String(p || '').replace(/\\/g, '/').toLowerCase(), i = s.lastIndexOf('/'); return i < 0 ? '' : s.slice(0, i); };

/** A funscript's file name -> its bean label: the name after `<videoStem>.`, a trailing axis and .funscript dropped. */
export function beanLabel(name, videoStem) {
  const s = String(videoStem || ''), f = fileOf(name), a = parseAxisFile(f, s + '.x'), base = a ? a.base + (a.alt ? '.pawscript' : '') : f;
  const low = base.toLowerCase(), st = s.toLowerCase();
  const label = s && low === st ? '' : s && low.startsWith(st + '.') ? base.slice(s.length + 1) : base;
  return (label || 'original').slice(0, CAP);
}

/** An author as a bean may carry it: links removed (a bean holds no URL), empty brackets and spaces collapsed, at most 64
 *  characters. -> {author, note} (note: what was left out, else null). */
export function cleanAuthor(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { author: null, note: null };
  const unlinked = raw.replace(/\S*:\/\/\S*/g, ''), linked = unlinked !== raw;
  let s = unlinked;
  for (let prev; prev !== s;) { prev = s; s = s.replace(/\(\s*\)|\[\s*\]|\{\s*\}|<\s*>/g, ''); }
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) return { author: null, note: 'author left out, it was only a link' };
  const cut = s.length > CAP;
  if (cut) s = s.slice(0, CAP).trimEnd();
  return { author: s, note: linked ? "link left out of the author" : cut ? `author cut to ${CAP} characters` : null };
}

// a script as [{at, pos}] or [[at, pos]] -> paw keys
const keysFrom = (script) => keysOf((script || []).map((p) => (Array.isArray(p) ? { at: p[0], pos: p[1] } : p)));
const ENTRY_BAD = /[\\/:<>"|?*\x00-\x1f\x7f]/g;   // what safeName refuses inside an entry name

/**
 * The project's other scripts as beans: the files opened for editing as they were opened (opened: {axis: [[at, pos]]},
 * openedMeta: {axis: {name, author}}) first, then the references among ghosts in their order. Compare rows are never
 * references of his. One bean per label and folder, a channel per axis; a label already used gets " 2", " 3". stem: the
 * video's; fp: the pack's fingerprint; taken: entry names the pack already holds (lowercase). -> {beans: [{name, role,
 * text}], notes: [what was left out]}
 */
export function referenceBeans({ ghosts = [], opened = {}, openedMeta = {}, stem, fp, now = new Date(), taken = new Set() }) {
  const groups = [], notes = [];
  const add = (key, name, author, axis, script) => {
    if (!CHANNEL.test(axis)) { notes.push(`${name}: axis "${axis}" left out, not a channel name`); return; }
    const keys = keysFrom(script);
    if (!keys.length) return;
    let g = groups.find((x) => x.key === key && !(axis in x.channels));
    if (!g) groups.push(g = { key, name, label: beanLabel(name, stem), author: null, channels: {} });
    g.channels[axis] = keys;
    if (author && !g.author) {
      const c = cleanAuthor(author);
      g.author = c.author;
      if (c.note) notes.push(`${name}: ${c.note}`);
    }
  };
  for (const [axis, script] of Object.entries(opened || {})) {
    const m = openedMeta?.[axis], name = m?.name || `${stem}.funscript`;
    add(`opened|${beanLabel(name, stem)}`, name, m?.author, axis, script);
  }
  for (const g of ghosts || []) {
    if (g?.source?.kind !== 'reference' || g.source.compare) continue;
    const name = fileOf(g.source.path);
    add(`${dirKey(g.source.path)}|${beanLabel(name, stem)}`, name, g.source.author, g.source.axis || 'stroke', g.script);
  }
  const used = new Set([...taken].map((x) => x.toLowerCase())), beans = [];
  for (const g of groups) {
    let label = g.label, entry;
    for (let n = 1; ; n++) {
      const tail = n > 1 ? ` ${n}` : '';
      label = g.label.slice(0, CAP - tail.length) + tail;
      entry = `${stem}.${label}.bean`.replace(ENTRY_BAD, '_');
      if (!used.has(entry.toLowerCase())) break;
    }
    used.add(entry.toLowerCase());
    const doc = { format: 'paw', version: VERSION, channels: g.channels };
    beans.push({ name: entry, role: 'bean', text: beanText(doc, fp, now, { label, author: g.author }) });
  }
  return { beans, notes };
}

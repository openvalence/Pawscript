// find.js: what the search of the guide finds in search.json, best first. Pure; guide.js loads both when the search opens.
/** an anchor that is not written out: 1 = the title's own (a heading), 2 = under that of the entry above (a term, a row) */
export function anchorOf(a, title, up) {
  if (a !== 1 && a !== 2) return a;
  const slug = title.replace(/\s+\(.*$/, '').trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');
  return a === 1 ? slug : `${up}/${slug}`;
}

/** search.json -> [{ href, page, title, under, text, t, all }]; t and all are what is searched */
export function entries({ pages, items }) {
  const anchors = [];
  return items.map(([p, a, title, up, text], k) => {
    const anchor = anchors[k] = anchorOf(a, title, anchors[up]), under = items[up]?.[2] || '';
    return { href: pages[p][0] + (anchor ? `#${anchor}` : ''), page: pages[p][1], title, under, text, t: title.toLowerCase(), all: `${title}\n${text}\n${under}\n${pages[p][1]}`.toLowerCase() };
  });
}

const quote = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const atStart = (w) => (/^[\p{L}\p{N}]/u.test(w) ? '(?<![\\p{L}\\p{N}])' : '') + quote(w);
/** the words in a text, to mark them */
export const matcher = (words) => new RegExp(`(${words.map(atStart).join('|')})`, 'giu');

/** Every word has to be there, at the start of a word; else anywhere in one; else any of them. Titles count most. */
export function find(items, query) {
  const words = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))], whole = words.join(' ');
  if (!words.length) return [];
  const score = (res, need) => {
    const out = [];
    for (const it of items) {
      const hits = res.filter((r) => r.test(it.all)).length;
      if (hits < need) continue;
      const inTitle = res.filter((r) => r.test(it.t)).length;
      const named = it.t === whole || it.t.replace(/[\s-]/g, '') === whole.replace(/[\s-]/g, '') ? 60 : it.t.startsWith(whole) ? 30 : it.t.includes(whole) ? 18 : it.all.includes(whole) ? 8 : 0;
      const kind = !it.href.includes('#') ? 14 : it.href.includes('/') ? 0 : 7;   // a page, a heading, a term or a row
      out.push([hits * 40 + named + inTitle * 14 + kind - Math.min(it.t.length / 12, 8) - Math.min(it.text.length / 900, 4), it]);
    }
    return out.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  };
  const starts = words.map((w) => new RegExp(atStart(w), 'u')), inside = words.map((w) => new RegExp(quote(w), 'u'));
  for (const [res, need] of [[starts, words.length], [inside, words.length], [starts, 1]]) { const r = score(res, need); if (r.length) return r; }
  return [];
}

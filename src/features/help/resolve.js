// resolve.js -- what is under the pointer, as a topic of the guide.
//
// From the element up to its area, the first that says something: data-help, a canvas's own hit (at.js), the map (topics-*.js
// `things`), a command, a setting, its label found in the guide's entries for its area. Then the area's own topic, with the
// element's label and tooltip as they are. So there is always an answer; `how` says which it was.
import { map } from './topics.js';
import { hitAt } from './at.js';
import { tipOf } from '../../ui/kit/tooltip.js';
import { metaOf } from '../../app/settings.svelte.js';
import { slug } from './md.js';
import { norm } from './index.js';

const CONTROL = 'button, a[href], input, select, textarea, label, summary, legend, h2, h3, th, dt, [role=button], [role=slider], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=option], [role=combobox], [role=spinbutton], [role^=menuitem], [data-command], [data-prop], [data-testid=setting]';
const ROW = '.k-field, .kit-pf-row, [role=radiogroup]';   // one value with its label: an option or a field in it is that value
const ASIDE = '.k-num, .k-sr, kbd, svg, select, .pk, .k-item-keys, .k-item-chev, [aria-hidden=true]';   // what a control prints beside its name: a count, its key
const TABS = { scenes: 'Shots tab', track: 'Track tab', refine: 'Refine tab', review: 'Review tab' };

/** el, window px x, y (a canvas asks its own hit test there) -> {
 *    topic     the guide's topic, or null (only its own words are known)
 *    how       'data-help' | 'hit' | 'thing' | 'command' | 'setting' | 'label' | 'area' | 'none'
 *    title     the thing's name as the app shows it      own: its tooltip, for what the guide has no entry of
 *    command, setting   their ids                        keys: [binding]
 *    place     where it sits: 'Track tab, lane toolbar'  area: its entry of the map
 *    el, hit   what the card stands beside: the element, or a point of a canvas (hit true) } */
export function resolve(app, guide, el, x = NaN, y = NaN) {
  const areas = areasOf(app, guide, el), places = areas.flatMap((a) => a.in || [a.topic]).filter(Boolean);
  const base = { area: areas[0] || null, place: placeOf(app, el, areas), el, hit: false, keys: [], own: '', topic: null };
  const stop = areas[0]?.node;
  let control = null;
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    const own = says(app, guide, n, x, y, places);
    if (own?.topic) return done({ ...base, el: n, ...own });
    if (own && !control) control = { ...base, el: n, ...own };   // a command or a setting the guide has no entry of
    else if (!control && (n.matches(CONTROL) || tipOf(n))) control = { ...base, el: n, title: labelsOf(n)[0] };
    if (n === stop) break;
  }
  if (control && !control.own) control.own = tipOf(control.el)?.text || '';
  const topic = guide.get(areas.find((a) => guide.get(a.topic))?.topic || 'interface');
  if (control?.title) return { ...control, topic, how: 'area' };
  return { ...base, el: stop || el, topic, how: areas.length ? 'area' : 'none', title: sentence(areas[0]?.title || '') || topic?.title, own: '' };

  // the title: the thing's own label, as the guide writes it; a value ('1×', 'm:s', 'slip 12') or a sentence ('Current time: type a
  // time ..') is no name, and neither is another word for an entry of one thing: the entry's name then
  function done(r) {
    const same = r.command ? [] : Object.keys(map.commands).filter((id) => map.commands[id] === r.topic.id && app.commands.get(id));   // a button of its own that is one command's: its key and tips
    if (same.length === 1) r = { ...r, command: same[0], keys: app.commands.keysFor(same[0]) };
    if (r.said) return { ...r, title: r.said };
    const { names, kind } = r.topic, said = [r.title, ...(r.hit ? [] : labelsOf(r.el))].filter(Boolean);
    const known = (l) => names.find((n) => n.toLowerCase() === l.toLowerCase()) || names.find((n) => norm(n) === norm(l));
    const aName = r.title && r.title.length <= 40 && /^\p{L}[\p{L} ]/u.test(r.title) && !/: |\d$/.test(r.title);
    if (r.command && !(nameText(r.el) && r.el.matches('button, [role^=menuitem]'))) return { ...r, title: said.map(known).find(Boolean) || (r.how === 'thing' && kind !== 'heading' && !/^commands#/.test(r.topic.id) ? names[0] : app.commands.get(r.command).title) };
    return { ...r, title: known(r.title || '') || (aName && (kind === 'heading' || r.command || r.hit) ? r.title : said.map(known).find(Boolean) || names[0]) };
  }
}

/** What one element says of itself: { topic, how, title, .. }, a { command | setting } without a topic, or null. */
function says(app, guide, n, x, y, places) {
  const ref = n.dataset?.help;
  if (ref && guide.get(ref)) return { topic: guide.get(ref), how: 'data-help', title: labelsOf(n)[0] };
  const h = hitAt(n, x, y);
  if (h) {
    const m = map.hits[h.hit], q = typeof m === 'string' ? { to: m } : m || {}, topic = (h.name && guide.find(h.name, q.in || [])) || guide.get(q.to || '-');
    if (topic) return { topic, how: 'hit', hit: true, said: h.said, title: h.name || q.title || topic.names[0] };
  }
  const cmd = commandOf(app, n), key = n.dataset?.prop || (n.dataset?.testid === 'setting' ? n.dataset.key : ''), labels = n.matches(`${CONTROL}, ${ROW}`) || tipOf(n) ? labelsOf(n) : [];
  const more = { ...(cmd && { command: cmd.id, keys: app.commands.keysFor(cmd.id), title: nameText(n) ? labels[0] : cmd.title }), ...(key && metaOf(key) && { setting: key, title: metaOf(key).label }) };
  for (const [sel, to] of map.things) if (n.matches(sel) && guide.get(to)) return { ...more, topic: guide.get(to), how: 'thing', title: more.title || labels[0] };
  if (cmd) {
    const topic = guide.get(map.commands[cmd.id] || '-') || guide.find([...labels, cmd.title], places, { sections: true }) || guide.command(cmd.title) || guide.find([...labels, cmd.title], places);
    return { ...more, topic, how: 'command' };
  }
  if (more.setting) {
    const m = metaOf(key), topic = guide.find([...labels, m.label], places, { sections: true }) || guide.setting(m.label, m.group);
    return { ...more, topic, how: 'setting' };
  }
  const panel = n.matches('.dtabs *, .rtab') && (app.panels || []).find((p) => labels.includes(p.title));   // a panel's tab is the panel
  const topic = (panel && guide.get(`interface#${slug(panel.title)}`)) || (labels.length ? guide.find(labels, places) : null);
  return topic ? { topic, how: 'label', title: labels[0] } : null;
}

const commandOf = (app, n) => (n.dataset?.command ? app.commands.get(n.dataset.command) : null);

/** The names a control goes by, the one it shows first: its text, its aria-label, its tooltip's first line, its field's label; each also
 *  up to a colon; last what it acts on: 'More for Tongue' is about Tongue. */
export function labelsOf(n) {
  const text = n.matches('input, select, textarea, canvas') ? '' : n.matches(ROW) ? clean(n.querySelector('.kit-field-label-text, .kit-pf-label')?.textContent) : nameText(n);
  const field = n.closest('label') || (n.id && document.querySelector(`label[for="${CSS.escape(n.id)}"]`)), by = document.getElementById(n.getAttribute('aria-labelledby') || '');
  const all = [text.length <= 48 && !/^\W*$/.test(text) ? text : '', n.getAttribute('aria-label'), tipOf(n)?.text.split('\n')[0], ...[field, by].map((x) => x && clean(x.textContent))].filter(Boolean);
  const names = all.flatMap((s) => s.split(/(: | · )/).map((_, i, p) => p.slice(0, p.length - i).join('')).filter((_, i) => i % 2 === 0));   // 'Part look: dot size: 100 %' is also 'Part look: dot size' and 'Part look'
  return [...new Set([...names, ...names.map((s) => s.replace(/^(?:Hide|Show|Pin|Unpin|Remove|Collapse|Expand|Close|Menu for|More for) (?=\S)/, ''))])];
}
/** an element's text without what it prints beside its name */
const nameText = (n) => clean([...n.childNodes].map((k) => (k.nodeType === 3 ? k.data : k.nodeType === 1 && !k.matches(ASIDE) ? nameText(k) : '')).join(' '));
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const sentence = (s) => s && s[0].toUpperCase() + s.slice(1);

/** The areas el is in, the innermost first: entries of the map, and by their titles every panel and dialog. */
function areasOf(app, guide, el) {
  const out = [], over = 'interface#windows-that-open-on-top';
  for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
    const a = map.areas.find((q) => n.matches(q.at));
    const p = !a && n.dataset?.panel && (app.panels || []).find((q) => q.id === n.dataset.panel);
    const d = !a && n.matches('dialog') && clean((n.querySelector('h1, h2') || n).textContent).slice(0, 48);
    if (a) out.push({ ...a, node: n });
    else if (p) out.push({ title: `${p.title} panel`, topic: `interface#${slug(p.title)}`, node: n });
    else if (d) { const t = guide.find([d, d.split(' · ')[0]], [over, 'messages']);   // a question's entry is with the messages
      out.push({ title: `${d} window`, topic: t?.id ?? over, in: [...new Set([t?.id ?? over, over])], node: n }); }
  }
  return out;
}
/** 'Track tab, lane toolbar' */
function placeOf(app, el, areas) {
  const names = [...new Set(areas.map((a) => a.title).filter(Boolean))].reverse();
  const tab = !app.tabs?.home && el?.closest?.('[data-testid=editor]') ? TABS[app.mode] : '';
  return sentence([tab, ...names.slice(-1)].filter(Boolean).join(', '));
}

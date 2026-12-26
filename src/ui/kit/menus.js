/**
 * menus.js -- the pure parts of the menus family (Select, ComboBox, Menu, MenuBar): option lists, the
 * ComboBox filter and its match emphasis, and which way a menu aligns so it stays beside its anchor.
 */

/** Option[] or groups { label, options } -> the selectable options, in order. */
export const flatOptions = (options = []) => options.flatMap((o) => (o && Array.isArray(o.options) ? o.options : [o]));

/** The default ComboBox filter: case-insensitive substring of the label. */
export const defaultFilter = (o, q) => String(o.label).toLowerCase().includes(q.toLowerCase());

/**
 * Options matching `query`, those whose label starts with it first (then the rest, each in list order).
 * An empty query keeps every option.
 */
export function filterOptions(options, query, filter = defaultFilter) {
  const q = String(query ?? '').trim();
  if (!q) return options.slice();
  const hits = options.filter((o) => filter(o, q));
  const lq = q.toLowerCase(), starts = (o) => String(o.label).toLowerCase().startsWith(lq);
  return [...hits.filter(starts), ...hits.filter((o) => !starts(o))];
}

/** Split `label` around the first case-insensitive occurrence of `query`: [before, match, after]. */
export function splitMatch(label, query) {
  const s = String(label ?? ''), q = String(query ?? '').trim();
  const i = q ? s.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return i < 0 ? [s, '', ''] : [s.slice(0, i), s.slice(i, i + q.length), s.slice(i + q.length)];
}

/** A menu row (not a separator or a section title). */
export const isRow = (it) => !!it && !it.separator && it.section == null;

/**
 * Which columns a menu panel needs. gutters: 0 = no row of this panel has a check or an icon, so its words start at the left
 * edge; 1 = one column for both; 2 = a check and an icon column, because some row can have both. A checkable row counts while
 * it is off too (checking it moves nothing). subs: a chevron column.
 */
export function menuColumns(items = []) {
  const rows = items.filter(isRow);
  const lead = (r) => (r.checked !== undefined || r.type === 'checkbox' || r.type === 'radio' ? 1 : 0) + (r.icon || r.color ? 1 : 0);
  return { gutters: Math.max(0, ...rows.map(lead)), subs: rows.some((r) => r.items) };
}

/**
 * Is a pointer that went from `a` to `b` ({x, y}) heading for `box` (an open submenu's rect)? True while b stays inside the
 * triangle between a and the box's near edge, so the rows it crosses on the way do not take over.
 */
export function headsFor(a, b, box, slack = 8) {
  const right = box.left >= a.x, edge = right ? box.left : box.right;
  const span = edge - a.x, dx = b.x - a.x;
  if (!span || dx * Math.sign(span) <= 0) return false;
  const f = dx / span;
  if (f >= 1) return b.y >= box.top - slack && b.y <= box.bottom + slack;
  return b.y >= a.y + (box.top - slack - a.y) * f && b.y <= a.y + (box.bottom + slack - a.y) * f;
}

const TURN_PX = 10;   // whole pixels say no direction in less
/**
 * Which way the pointer goes, over its last TURN_PX of travel (not its last few events: at a slow hand those are one pixel apart, so
 * a steep diagonal reads as straight up or down). trail: its places since it came onto the opener row, the newest last (cut here to
 * what the next call needs). -> true: heading for box (headsFor), false: not, null: it has not gone far enough to tell
 */
export function trailHeads(trail, box) {
  const b = trail.at(-1), i = trail.findLastIndex((p) => Math.hypot(p.x - b.x, p.y - b.y) >= TURN_PX);
  if (i < 0) return null;
  trail.splice(0, i);
  return headsFor(trail[0], b, box);
}

/**
 * Every leaf (an item with run or command, at any depth) whose label, path or `keywords` (other words for it, never shown)
 * matches q, ranked by filterOptions (label starts with q first), then those with q as a whole comma-separated keyword, each a copy
 * whose `detail` is its parents' labels joined by ' › '. Empty q -> [].
 */
export function searchItems(items, q, { max = 20 } = {}) {
  if (!String(q ?? '').trim()) return [];
  const leaves = [];
  const walk = (list, path) => list.forEach((it) => {
    if (!isRow(it)) return;
    if (Array.isArray(it.items)) walk(it.items, [...path, it.label]);
    else if ((it.run || it.command) && it.search !== false) leaves.push({ ...it, detail: path.join(' › ') });   // search: false, a twin row (add-menu.js): each act once
  });
  walk(items, []);
  const f = (o, s) => defaultFilter(o, s) || `${o.detail} ${o.keywords ?? ''}`.toLowerCase().includes(s.toLowerCase());
  const s = String(q).trim().toLowerCase(), starts = (o) => String(o.label).toLowerCase().startsWith(s);
  const tier = (o) => (starts(o) ? 0 : String(o.keywords ?? '').toLowerCase().split(', ').includes(s) ? 1 : 2);
  return filterOptions(leaves, q, f).sort((a, b) => tier(a) - tier(b)).slice(0, max);
}

/**
 * The search query after `key`, or null when the key is not the search's (so the menu handles it: Enter, arrows,
 * a space or Escape with no query, any modified key).
 */
export function searchKey(query, key, plain) {
  if (!plain) return null;
  if (key.length === 1) return key === ' ' && !query ? null : query + key;
  if (key === 'Backspace' && query) return query.slice(0, -1);
  if (key === 'Escape' && query) return '';
  return null;
}

// ---- a row's drawing (MenuItem.draw) ----
const jobs = [];
let ticking = false;
const afterPaint = (fn) => requestAnimationFrame(() => setTimeout(fn));
/** Runs `run` later, one job per painted frame: the deepest open submenu's rows first, there the checked row (first), then in
 *  the order asked. -> cancel() */
export function drawLater(run, { level = 0, first = false, frame = afterPaint } = {}) {
  const job = { run, rank: 2 * level + (first ? 1 : 0) }, drop = (j) => { const k = jobs.indexOf(j); if (k >= 0) jobs.splice(k, 1); };
  const tick = () => {
    if (!(ticking = jobs.length > 0)) return;
    const next = jobs.reduce((a, b) => (b.rank > a.rank ? b : a));
    drop(next);
    let p;   // (a job that gives a promise: the next one after it; one that throws does not stop the rest)
    try { p = next.run(); } finally { if (p?.then) p.then(() => frame(tick), () => frame(tick)); else frame(tick); }
  };
  jobs.push(job);
  if (!ticking) { ticking = true; frame(tick); }
  return () => drop(job);
}

// ---- DOM bits (not node-tested) ----

/** Attachment: a native listener (not Svelte's delegated one), so stopPropagation keeps Escape from enclosing dialogs. */
export const on = (type, fn) => (node) => {
  node.addEventListener(type, fn);
  return () => node.removeEventListener(type, fn);
};

/** Scroll `list` so `row` is visible: just enough, or centered (a listbox opening on its selected option). */
export function reveal(list, row, center = false) {
  if (!list || !row) return;
  const pad = parseFloat(getComputedStyle(list).paddingTop) || 0;
  const top = row.offsetTop, h = row.offsetHeight, view = list.clientHeight;
  if (center) list.scrollTop = top - (view - h) / 2;
  else if (top - pad < list.scrollTop) list.scrollTop = top - pad;
  else if (top + h + pad > list.scrollTop + view) list.scrollTop = top + h + pad - view;
}

/**
 * A vertical placement's alignment flipped when the box would run past the viewport on that side but fits
 * on the other (a menu at the right edge opens leftwards from its anchor, as native menus do).
 * place() only shifts; this keeps the menu's edge on the anchor's.
 */
export function autoAlign(placement, anchor, width, viewportWidth, padding = 8) {
  const [side, align] = placement.split('-');
  if (side !== 'top' && side !== 'bottom') return placement;
  const startFits = anchor.x + width <= viewportWidth - padding;
  const endFits = anchor.x + anchor.width - width >= padding;
  if (align === 'start' && !startFits && endFits) return side + '-end';
  if (align === 'end' && !endFits && startFits) return side + '-start';
  return placement;
}

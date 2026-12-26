/**
 * position.js -- placing a floating box (popover, menu, listbox, tooltip) next to an anchor.
 *
 * place() is pure (node-tested): side + alignment, flip to the other side when the preferred one is short
 * and the other has more room, then shift along the cross axis to stay `padding` inside the viewport, and
 * report the room left on the chosen side so the caller can cap the height (a long list scrolls).
 *
 * float() is the DOM half: shows `el` in the top layer (popover="manual", so no portal and no z-index war)
 * and keeps it placed while the page scrolls, resizes, or the box itself changes size.
 */

/** @typedef {{x:number,y:number,width:number,height:number}} Rect */
const SIDES = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

/**
 * @param {{anchor: Rect, float: {width:number,height:number}, viewport: {width:number,height:number},
 *   placement?: string, offset?: number, padding?: number, flip?: boolean}} o
 *   placement: 'bottom' | 'bottom-start' | 'bottom-end' | 'top…' | 'left…' | 'right…'
 * @returns {{x:number, y:number, placement:string, side:string, maxWidth:number, maxHeight:number}}
 */
export function place({ anchor: a, float: f, viewport: v, placement = 'bottom-start', offset = 4, padding = 8, flip = true }) {
  let [side, align = 'center'] = placement.split('-');
  if (!(side in SIDES)) throw new Error('placement side: ' + side);
  const room = {
    top: a.y - offset - padding,
    bottom: v.height - (a.y + a.height) - offset - padding,
    left: a.x - offset - padding,
    right: v.width - (a.x + a.width) - offset - padding,
  };
  const vertical = side === 'top' || side === 'bottom';
  const need = vertical ? f.height : f.width;
  if (flip && room[side] < need && room[SIDES[side]] > room[side]) side = SIDES[side];

  let x, y;
  if (vertical) {
    y = side === 'bottom' ? a.y + a.height + offset : a.y - offset - f.height;
    x = align === 'start' ? a.x : align === 'end' ? a.x + a.width - f.width : a.x + (a.width - f.width) / 2;
    x = shift(x, f.width, v.width, padding);
    if (side === 'top') y = Math.max(padding, y);
  } else {
    x = side === 'right' ? a.x + a.width + offset : a.x - offset - f.width;
    y = align === 'start' ? a.y : align === 'end' ? a.y + a.height - f.height : a.y + (a.height - f.height) / 2;
    y = shift(y, f.height, v.height, padding);
    if (side === 'left') x = Math.max(padding, x);
  }
  return {
    x: Math.round(x), y: Math.round(y),
    placement: align === 'center' ? side : `${side}-${align}`, side,
    maxWidth: Math.max(0, vertical ? v.width - 2 * padding : room[side]),
    maxHeight: Math.max(0, vertical ? room[side] : v.height - 2 * padding),
  };
}

/**
 * place() for a tip that must not cover a control: the asked side, the opposite one, both again lined up with the trigger's start or
 * end, then the two others (right / bottom first): the first that fits the window and covers nothing. None does: the one of the asked
 * and the opposite side that covers less (beside a control in a row of them it would lie on its neighbors).
 * covers(rect) -> how much of rect lies on controls (0: none). -> place()'s result
 */
export function placeClear({ covers, ...o }) {
  const { float: f } = o, [side, align] = (o.placement || 'bottom').split('-'), across = side === 'top' || side === 'bottom' ? ['right', 'left'] : ['bottom', 'top'];
  const al = align ? '-' + align : '', two = [side + al, SIDES[side] + al];
  let best = null, least = Infinity;
  for (const placement of [...two, ...two.flatMap((s) => ['start', 'end'].map((a) => `${s.split('-')[0]}-${a}`)), ...across]) {
    const p = place({ ...o, placement, flip: false });
    if (f.width > p.maxWidth || f.height > p.maxHeight) continue;   // no room there
    const n = covers({ x: p.x, y: p.y, width: f.width, height: f.height });
    if (!n) return p;
    if (n < least && two.includes(placement)) { best = p; least = n; }
  }
  return best ?? place(o);
}

/**
 * Which of a strip's tabs show in `room` px: the run [first, last] of whole tabs, in their order. It moves from the run that
 * started at `from` only as far as `keep` (the active tab; -1: none) needs, and never leaves room a tab before it would fill.
 */
export function tabRun(widths, room, keep = -1, from = 0) {
  const n = widths.length, sum = (a, b) => widths.slice(a, b + 1).reduce((s, w) => s + w, 0), fits = (a, b) => sum(a, b) <= room + 0.5;
  let first = Math.max(0, Math.min(from, n - 1));
  if (keep >= 0) {
    if (keep < first) first = keep;
    while (first < keep && !fits(first, keep)) first++;
  }
  while (first > 0 && fits(first - 1, n - 1)) first--;
  let last = first;
  while (last < n - 1 && fits(first, last + 1)) last++;
  return [first, last];
}

/**
 * Where the toast stack goes, client px: { right, bottom, room, width } from the window's edges, room / width = what it may take; null = its
 * default corner. Over the picture (the video stage's lower right) while that is large enough (a narrow one gets a narrower stack), where it covers no panel. Else above
 * the timeline, and above the transport when the stack's column reaches over it (paw-ky2g, paw-p8o2).
 * keep: rects of buttons on the picture that the stack stays clear of. Rects are DOMRects or null. gap: the space to an edge, width: the stack's.
 */
export function toastSpot({ W, H, stage, timeline, transport, keep = [] }, { width = 360, min = 240, gap = 16, one = 72 } = {}) {
  if (stage && stage.width >= min + 2 * gap && stage.height >= 160) {
    const w = Math.min(width, Math.floor(stage.width - 2 * gap)), x1 = stage.right - gap;
    let top = stage.top + gap, bottom = stage.bottom - gap;
    // keep: buttons on the picture the stack never covers, lowest first: under one while a toast still fits there (one), else over it
    for (const k of keep.filter((r) => r.right > x1 - w && r.left < x1).sort((a, b) => b.bottom - a.bottom)) {
      if (bottom - (k.bottom + 8) >= one) { top = Math.max(top, k.bottom + 8); break; }
      bottom = Math.min(bottom, k.top - 8);
    }
    if (bottom - top >= one) return { right: Math.round(W - x1), bottom: Math.round(H - bottom), room: Math.round(bottom - top), width: w };
  }
  if (!timeline?.height) return null;
  const left = W - gap - Math.min(width, W - 2 * gap);
  const top = transport?.height && transport.right > left && transport.top < timeline.top && transport.top > 160 ? transport.top : timeline.top;
  return timeline.bottom > H - 120 && top > 160 ? { right: gap, bottom: Math.round(H - top + 8), room: Math.round(top - 56), width } : null;
}

/** Keep [p, p+size] inside [pad, total-pad]; when it cannot fit, pin it to the start. */
function shift(p, size, total, pad) {
  return Math.max(pad, Math.min(p, total - size - pad));
}

/** place()'s result with the edges a held box opened on (float's hold), and the room from those edges. */
export function withEdges(p, held, width, viewport, padding = 8) {
  if (!held) return p;
  const [side, align] = held.placement.split('-');
  if (side === 'left' || side === 'right') return { ...p, y: held.y, maxHeight: viewport.height - padding - held.y };
  if (align === 'start') return { ...p, x: held.x, maxWidth: viewport.width - padding - held.x };
  if (align === 'end') return { ...p, x: Math.round(held.right - width), maxWidth: held.right - padding };
  return p;
}

const rectOf = (r) => ({ x: r.x ?? r.left, y: r.y ?? r.top, width: r.width ?? 0, height: r.height ?? 0 });

/**
 * Show `el` as a top-layer popover next to `anchor` (an Element, a {x,y,width?,height?} point/rect, or a
 * function returning either) and keep it there. Sets `data-side` on el (for an arrow or the rise
 * direction) and caps its max-height to the room on that side. opts.hold: for a box whose content changes under the reader (a list
 * that is typed into): the side and the edges it opened on stay until the anchor or the window moves, and it scrolls in the room there
 * is; the number is how tall it may get at least (px), so it opens on a side with that much room. -> { update(), destroy() }
 */
export function float(el, anchor, opts = {}) {
  if (!el.hasAttribute('popover')) el.setAttribute('popover', 'manual');
  if (!el.matches(':popover-open')) el.showPopover();
  const minHeight = opts.hold != null ? 0 : opts.minHeight ?? 120;
  let raf = 0, held = null;   // held (opts.hold): where it opened, {key: the anchor and the window then, placement, x, y, right}
  const update = () => {
    raf = 0;
    if (!el.isConnected) return;
    const src = typeof anchor === 'function' ? anchor() : anchor;
    if (!src) return;
    const a = rectOf(src instanceof Element ? src.getBoundingClientRect() : src);
    const vv = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight };
    if (opts.matchWidth && src instanceof Element) el.style.minWidth = a.width + 'px';
    const scrolled = el.scrollTop;   // lifting the cap below lets the box grow, which clamps its scroll to 0
    el.style.maxHeight = '';
    if (opts.hold != null) el.style.maxWidth = '';
    let r = el.getBoundingClientRect();
    const key = [a.x, a.y, a.width, a.height, vv.width, vv.height].join(), keep = held?.key === key ? held : null;
    const placement = keep?.placement ?? place({ ...opts, anchor: a, float: { width: r.width, height: Math.max(r.height, opts.hold ?? 0) }, viewport: vv }).placement;
    const at = () => withEdges(place({ ...opts, flip: false, placement, anchor: a, float: { width: r.width, height: r.height }, viewport: vv }), keep, r.width, vv, opts.padding);
    let p = at();
    if (keep && r.width > p.maxWidth) { el.style.maxWidth = p.maxWidth + 'px'; r = el.getBoundingClientRect(); p = at(); }
    if (r.height > p.maxHeight) {
      // Too tall for its side: cap it (it scrolls), then place the capped box.
      el.style.maxHeight = Math.max(minHeight, p.maxHeight) + 'px';
      r = el.getBoundingClientRect();
      p = at();
    }
    if (opts.hold != null) held = keep ?? { key, placement, x: p.x, y: p.y, right: p.x + r.width };
    el.scrollTop = scrolled;
    el.style.left = p.x + 'px';
    el.style.top = p.y + 'px';
    el.dataset.side = p.side;
    el.style.setProperty('--k-dy', p.side === 'top' ? '1' : '-1');
  };
  // a scroll inside the box itself (a long menu) moves nothing the placement depends on
  const schedule = (e) => { if (e?.type === 'scroll' && e.target instanceof Node && el.contains(e.target)) return; if (!raf) raf = requestAnimationFrame(update); };
  update();
  const ro = new ResizeObserver(schedule);
  ro.observe(el);
  if (anchor instanceof Element) ro.observe(anchor);
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, true);
  return {
    update,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      if (el.isConnected && el.matches(':popover-open')) el.hidePopover();
    },
  };
}

/**
 * Close-on-outside and close-on-Escape for a floating box. `inside` elements (the anchor, submenus) do
 * not count as outside. Escape is stopped here so an enclosing dialog stays open. escOutside(target) -> true: Escape from
 * there (outside the box, where focus went while it stays open) closes it too, unless something closer handled it. -> off()
 */
export function dismiss(el, onDismiss, inside = [], escOutside = null) {
  const isIn = (t) => t instanceof Node && (el.contains(t) || inside.some((n) => n && (typeof n === 'function' ? n(t) : n.contains(t))));
  const down = (e) => { if (!isIn(e.target)) onDismiss(e); };
  const key = (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); onDismiss(e); }
  };
  const away = (e) => { if (escOutside && e.target instanceof Node && !el.contains(e.target) && escOutside(e.target)) key(e); };
  const blur = (e) => { if (e.target === window) onDismiss(e); };
  document.addEventListener('pointerdown', down, true);
  el.addEventListener('keydown', key);
  document.addEventListener('keydown', away);
  window.addEventListener('blur', blur);
  return () => {
    document.removeEventListener('pointerdown', down, true);
    el.removeEventListener('keydown', key);
    document.removeEventListener('keydown', away);
    window.removeEventListener('blur', blur);
  };
}

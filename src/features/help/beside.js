// beside.js -- where the help card stands: on a free side of the thing it explains, never over it, inside the window. rect rules are
// pure (test/help-index.test.mjs); standBeside puts the two boxes there.
import { place } from '../../ui/kit/position.js';

const NEAR = 18, WIDE = 420, TALL = 180;   // half a point's box; a thing wider / taller than this stands for the part at the pointer

/** The box the card keeps clear of. r: the element's rect; x, y: the pointer; hit: a thing on a canvas (its height, a point wide). */
export function subjectRect(r, x, y, hit = false) {
  const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  const cx = inside ? x : r.left + r.width / 2, cy = inside ? y : r.top + r.height / 2;
  const w = hit || r.width > WIDE ? NEAR * 2 : r.width, h = r.height > TALL ? NEAR * 2 : r.height;
  return { x: w === r.width ? r.left : Math.max(r.left, cx - NEAR), y: h === r.height ? r.top : Math.max(r.top, cy - NEAR), width: w, height: h };
}
/** The box to stand the card beside: the whole element where the card fits next to it (at the height or the place of the pointer), so
 *  that no part of a wide row or a tall view is covered; else the part at the pointer. a hit has only its point. */
export function besideWhat(r, x, y, hit, float, viewport) {
  const a = subjectRect(r, x, y, hit);
  if (!hit && (a.width < r.width || a.height < r.height)) {
    const upright = { ...a, y: r.top, height: r.height }, level = { ...a, x: r.left, width: r.width };
    for (const [box, sides] of [[upright, ['bottom-start', 'top-start']], [level, ['right-start', 'left-start']]]) for (const s of sides) if (cardSpot(box, float, viewport, s).whole) return { box, side: s };
  }
  return { box: a, side: '' };
}
/** -> { x, y, height, side, whole } of a card w x h (its height is cut to the room): the first side it fits on whole, else the one with
 *  the most room for it. side: the one it was put on before, kept while its content changes. */
export function cardSpot(anchor, float, viewport, side = '') {
  const o = { anchor, float, viewport, offset: 10, padding: 8, flip: false };
  const tries = ['bottom-start', 'top-start', 'right-start', 'left-start', 'bottom-end', 'top-end'].filter((p) => !side || p === side).map((placement) => {
    const p = place({ ...o, placement }), upright = p.side === 'bottom' || p.side === 'top';
    return { ...p, share: Math.min(upright ? p.maxHeight / float.height : p.maxWidth / float.width, (viewport.height - 16) / float.height) };
  });
  const p = tries.find((q) => q.share >= 1) ?? tries.reduce((a, b) => (b.share > a.share ? b : a));
  const height = Math.min(float.height, p.maxHeight);
  const y = p.side === 'top' ? anchor.y - 10 - height : p.side === 'bottom' ? p.y : Math.max(8, Math.min(anchor.y, viewport.height - 8 - height));
  return { x: p.x, y: Math.round(y), height, side: p.placement, whole: p.share >= 1 };
}

/** Show card and ring for r (resolve.js). The card is placed again when its content or the window changes size. -> off() */
export function standBeside(el, ring, r, x, y) {
  const whole = r.el.getBoundingClientRect(), MAX = 600;
  ring.showPopover(); el.showPopover();
  // an area as a whole gets no ring: it would be a frame around half the window
  const own = !r.hit && whole.width <= innerWidth * 0.8 && whole.height <= innerHeight * 0.4;
  // the ring goes along when a list scrolls, and goes when its thing does (a menu that closed, another tab)
  let seen = true;
  const mark = () => {
    const q = r.el.getBoundingClientRect(), on = own && seen && q.width > 0;
    ring.style.display = on ? 'block' : 'none';
    if (on) Object.assign(ring.style, { left: q.left - 2 + 'px', top: q.top - 2 + 'px', width: q.width + 4 + 'px', height: q.height + 4 + 'px' });
  };
  mark();
  const io = new IntersectionObserver((es) => { seen = es.at(-1).isIntersecting; mark(); });
  io.observe(r.el);
  window.addEventListener('scroll', mark, { capture: true, passive: true });
  let side = '', at = null;
  const put = () => {
    el.style.maxHeight = MAX + 'px';
    const float = { width: el.offsetWidth, height: el.offsetHeight }, view = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight };
    if (!at) ({ box: at, side } = besideWhat(whole, x, y, r.hit, float, view));
    const s = cardSpot(at, float, view, side);
    Object.assign(el.style, { left: s.x + 'px', top: s.y + 'px', maxHeight: s.height + 'px' });
    el.dataset.side = side = s.side;
  };
  put();
  const ro = new ResizeObserver(put);   // more tips, a film's real size
  for (const n of el.querySelector('.body').children) ro.observe(n);
  const again = () => { at = null; mark(); put(); };
  window.addEventListener('resize', again);
  return () => { ro.disconnect(); io.disconnect(); window.removeEventListener('resize', again); window.removeEventListener('scroll', mark, true); };
}

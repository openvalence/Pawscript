// pad-drag.js -- the fusion pad by its small face (the Fused chip in the run controls): a drag that starts on it moves the handle, a
// click still opens the pad (owner 2026-12-24: "I miss just being able to drag right on the pad without opening it"). The face is
// 24 px, so the drag counts from where it starts: as far as on the open pad (SIDE px from edge to edge), Shift = a quarter of it.
export const SIDE = 120, FINE = 0.25, SLOP = 3;
const c1 = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100;

/** from {x, y} (-1..1, y up) moved by dx, dy px. Pure. */
export const padMoved = (from, dx, dy, fine = false) => { const k = (2 / SIDE) * (fine ? FINE : 1); return { x: c1(from.x + dx * k), y: c1(from.y - dy * k) }; };

/** p on (or a hair off) the place where the automatic mix sits: the pad is not set. */
export const padRests = (p, auto) => Math.hypot(p.x - (auto?.x || 0), p.y - (auto?.y || 0)) < 0.05;

/** An attachment for the face. of() -> null (no pad now) | {value {x, y}, live(v), commit(v), cancel()}: live per animation frame
 *  while dragging, then commit (the release) or cancel (Esc, a canceled pointer). A press that does not move is the click it was. */
export const padDrag = (of) => (el) => {
  let d = null, raf = 0;
  const live = () => { raf ||= requestAnimationFrame(() => { raf = 0; if (d?.moved) d.to.live(d.cur); }); };
  const stop = (keep) => {
    const q = d;
    d = null; cancelAnimationFrame(raf); raf = 0;
    removeEventListener('keydown', key, true);
    if (q?.moved) { if (keep) q.to.commit(q.cur); else q.to.cancel(); }
    return !!q?.moved;
  };
  const key = (e) => { if (e.key === 'Escape' && d?.moved) { e.preventDefault(); e.stopPropagation(); stop(false); } };
  const down = (e) => {
    const to = e.button === 0 ? of() : null;
    if (!to) return;
    d = { to, from: { ...to.value }, cur: { ...to.value }, x: e.clientX, y: e.clientY, fine: e.shiftKey, moved: false };
    addEventListener('keydown', key, true);
  };
  const move = (e) => {
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < SLOP) return;
      d.moved = true; d.x = e.clientX; d.y = e.clientY;   // the slop is no part of the way
      el.setPointerCapture(e.pointerId);
    }
    if (e.shiftKey !== d.fine) { d.from = { ...d.cur }; d.x = e.clientX; d.y = e.clientY; d.fine = e.shiftKey; }   // no jump when the gain changes
    d.cur = padMoved(d.from, e.clientX - d.x, e.clientY - d.y, d.fine);
    live();
  };
  const up = () => {
    if (!stop(true)) return;
    const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };   // the click a drag ends with opens nothing
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, true));
  };
  const lost = () => { if (d) stop(false); };
  const on = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: lost };
  for (const [k, f] of Object.entries(on)) el.addEventListener(k, f);
  el.style.touchAction = 'none';
  return () => { lost(); for (const [k, f] of Object.entries(on)) el.removeEventListener(k, f); };
};

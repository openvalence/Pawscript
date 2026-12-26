// The films of a page: one observer for all of them. A film plays while it is on screen and `wants()` says so. No `autoplay` on them:
// a film is read after it is laid out, and a new source starts by that attribute wherever it is, also after a pause().
const films = new WeakMap();   // film -> what to do when it comes into view or leaves
let io;

export function inView(el, wants) {
  let on = false;
  const go = () => { if (on && wants()) el.play().catch(() => {}); else el.pause(); };
  films.set(el, (seen) => { on = seen; go(); });
  el.addEventListener('loadedmetadata', go);   // a new source stands still until it is told
  io ??= new IntersectionObserver((es) => { for (const e of es) films.get(e.target)?.(e.isIntersecting); });
  io.observe(el);
  return () => { io.unobserve(el); el.removeEventListener('loadedmetadata', go); };
}

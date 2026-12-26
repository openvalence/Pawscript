// card-pace.js -- the strip under a card's still (paw-ikaqq): the script's speed over the video (home.js paceOf) in dither cells. A
// background image and no canvas on the page: every canvas is a compositor layer of its own, and 400 cards of them took a scroll
// frame from 13 to 40 ms. One shared canvas draws a strip once, when its card first comes near the view; again only when its size,
// the script, the theme or the Dither fills setting changes. A drawn strip is not watched, so scrolling past it costs nothing.
//   <div class="pace" {@attach paceStrip(pace)}></div>      background: ... 0 0 / 100% 100% no-repeat; image-rendering: pixelated
import { ditherRect, colorAt, watchLook } from '../ui/kit/dither-fx.js';
import { paceRead, paceCov } from './home.js';

const strips = new Map();   // element -> {pace, w, h (device px)}
let cv, ro, io, ink = '';

const ask = (el) => { io.unobserve(el); io.observe(el); };   // draw it when it is near the view (now, if it is)
function draw(el) {
  const s = strips.get(el);
  if (!(s?.w > 0)) return;   // no size yet, or hidden: its size asks again
  io.unobserve(el);
  ink ||= colorAt(el, 'var(--accent)');
  const dpr = window.devicePixelRatio || 1, w = s.w / dpr, h = s.h / dpr, v = paceRead(s.pace), g = cv.getContext('2d', { willReadFrequently: true });
  cv.width = s.w; cv.height = s.h;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  // the grid starts at the foot: a band of 25 device px has its part row at the top, never a stray line under a rest
  el.style.backgroundImage = s.pace && ditherRect(g, 0, 0, w, h, (x, y) => paceCov(x, y, w, h, v), ink, 0, h) ? `url(${cv.toDataURL()})` : '';
}
function start() {
  cv = document.createElement('canvas');
  io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) draw(e.target); }, { scrollMargin: '300px' });
  ro = new ResizeObserver((es) => {
    for (const e of es) {
      const b = e.devicePixelContentBoxSize[0], s = strips.get(e.target);
      if (s && (s.w !== b.inlineSize || s.h !== b.blockSize)) { s.w = b.inlineSize; s.h = b.blockSize; ask(e.target); }
    }
  });
  watchLook(() => { ink = ''; for (const el of strips.keys()) ask(el); });
}
export const paceStrip = (pace) => (el) => {
  if (!ro) start();
  strips.set(el, { pace, w: 0, h: 0 });
  ro.observe(el, { box: 'device-pixel-content-box' });
  return () => { strips.delete(el); ro.unobserve(el); io.unobserve(el); };
};

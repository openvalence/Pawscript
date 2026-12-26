// film.js: every <figure class="film"> of the page. The film is fetched when it comes near, plays only while it is on screen,
// and stops at a click. Reduced motion and data saver: the still, until Play is pressed.
import { $, $$, calm, later, saver } from '/js/core.js';
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="ii" d="M8 5v14M16 5v14"/><path class="tri" d="M7 4l13 8-13 8z"/></svg>';
const films = new Map();
const go = (F) => { if (F.want && F.seen && !document.hidden) { load(F); F.v.play().catch(() => {}); } else F.v?.pause(); F.b.classList.toggle('stopped', !F.want); F.b.setAttribute('aria-label', `${F.want ? 'Pause' : 'Play'} the film: ${F.alt}`); };
function load(F) {
  if (F.v) return;
  F.v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto', src: F.src, tabIndex: -1 });
  F.v.setAttribute('aria-hidden', 'true'); F.v.addEventListener('playing', () => F.el.classList.add('live'), { once: true });
  F.b.before(F.v);
}
const near = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { const F = films.get(e.target); if (F.want) load(F); near.unobserve(e.target); } }, { rootMargin: matchMedia('(max-width: 860px)').matches ? '10% 0px' : '50% 0px' });
const seen = new IntersectionObserver((es) => { for (const e of es) { const F = films.get(e.target); F.seen = e.isIntersecting; go(F); } }, { threshold: .3 });
// the clip of the first screen comes first: the others wait for it, or for the first scroll
const clip = $('[data-clip]'), first = new Promise((go) => { clip?.addEventListener('canplaythrough', go, { once: true }); addEventListener('scroll', go, { once: true, passive: true }); if (!clip || calm.matches || saver()) later().then(go); });
for (const el of $$('.film:not(.soon)')) {
  const a = el.querySelector('a.film-v'); if (!a) continue;
  const box = document.createElement('div'), b = Object.assign(document.createElement('button'), { type: 'button', className: 'film-b', innerHTML: ICON });
  box.className = 'film-v'; box.style.cssText = a.style.cssText; box.append(...a.childNodes, b); a.replaceWith(box);
  const F = { el, b, src: a.getAttribute('href'), alt: box.querySelector('img').alt, want: !calm.matches && !saver(), seen: false, v: null };
  films.set(el, F); go(F);
  b.addEventListener('click', () => { F.want = !F.want; F.seen = true; go(F); });
  first.then(() => { near.observe(el); seen.observe(el); });
}
addEventListener('visibilitychange', () => films.forEach(go));

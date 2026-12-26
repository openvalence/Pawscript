// 95-help.js: F1 on the picture of the window. The cards are the program's own (media/f1.json); here they are only shown, beside the picture or on a phone under it.
import { $, $$, calm, load } from '/js/core.js';
const win = $('[data-win]'), view = $('.hp-v', win), card = $('[data-card]', win), key = $('[data-f1]'), small = matchMedia('(max-width: 700px)');
let spots = $$('.spot', win), C, on = null, over = null;
const shown = () => spots.filter((b) => b.offsetParent);   // the small window hides some of them

const make = (tag, p = {}, ...kids) => { const e = Object.assign(document.createElement(tag), p); e.append(...kids); return e; };
function fill(b) {
  const c = C[b.dataset.spot], body = make('div', { innerHTML: c.html });
  if (c.tip) body.append(make('section', { innerHTML: c.tip }));
  card.replaceChildren(make('header', {}, make('h3', { textContent: c.title }), ...c.keys.map((k) => make('kbd', { textContent: k })), make('p', { textContent: c.place })), body, make('a', { href: c.more, textContent: 'Read more in the guide' }));
}
function open(b) {
  if (!C || !b) return;
  if (on !== b) { on?.classList.remove('on'); on = b; b.classList.add('on'); fill(b); }
  card.classList.add('open');
  if (small.matches) view.scrollTo({ left: b.offsetLeft + Math.min(b.offsetWidth, 300) / 2 - view.clientWidth / 2, behavior: calm.matches ? 'auto' : 'smooth' });
}
let up; const press = () => { key.classList.add('down'); clearTimeout(up); up = setTimeout(() => key.classList.remove('down'), 160); };
spots.forEach((b) => { b.addEventListener('pointerenter', () => { over = b; }); b.addEventListener('pointerleave', () => { if (over === b) over = null; }); b.addEventListener('click', () => { press(); open(b); }); });
key.addEventListener('click', () => { const s = shown(); press(); open(s[(s.indexOf(on) + 1) % s.length]); });
addEventListener('keydown', (e) => {
  if (e.key !== 'F1' || e.repeat) return;
  const b = over || (spots.includes(document.activeElement) ? document.activeElement : null);
  if (b) { e.preventDefault(); press(); open(b); }   // anywhere else F1 is the browser's
});
const fit = () => { spots.forEach((b) => b.classList.toggle('far', small.matches && parseFloat(b.style.top) < 46)); if (!on || !on.offsetParent) open(shown()[0]); };
new IntersectionObserver(async ([e], io) => {
  if (!e.isIntersecting) return; io.disconnect();
  try { C = await load('/media/f1.json'); } catch { return; }
  fit(); open(on || shown()[0]); small.addEventListener('change', () => { fit(); }); new ResizeObserver(fit).observe(view);
}, { rootMargin: '500px' }).observe(win);

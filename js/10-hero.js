// 10-hero.js: the first screen is js/view.js. Here: the strip under the menu, a row with a shot for each section and the page's playhead on it.
import '/js/view.js';
import { $, $$ } from '/js/core.js';
const here = $('.here'), main = $('main'), links = $$('.bar nav a[href^="/#"]').map((a) => [a, document.getElementById(a.hash.slice(1))]), shots = $$('main > section'), wide = matchMedia('(min-width: 1101px)');
let span = 1, raf = 0;
const move = () => { raf = 0; const y = scrollY; here.style.setProperty('--at', Math.min(1, y / span)); const at = shots.findLast((s) => s.offsetTop <= y + innerHeight * .4); for (const [a, el] of links) el === at ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'); };
const measure = () => { if (!wide.matches) return; span = Math.max(1, document.documentElement.scrollHeight - innerHeight); here.replaceChildren(...shots.slice(1).map((s) => { const i = document.createElement('i'); i.style.left = `${Math.min(99.7, (s.offsetTop - 76) / span * 100).toFixed(2)}%`; return i; }), document.createElement('b')); move(); };
new ResizeObserver(measure).observe(main); wide.addEventListener('change', measure);
addEventListener('scroll', () => { if (wide.matches) raf ||= requestAnimationFrame(move); }, { passive: true });

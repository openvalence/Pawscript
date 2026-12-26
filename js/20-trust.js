// 20-trust.js: the wall of the PC. The cable can be pulled (button, or the plug by hand): what needs the network goes gray, the film
// and the stroke go on. A day of use passes every three seconds: the one download, the one question a day, and nothing else.
// The week moves only while the clip plays, so its one pause and reduced motion hold here too; else the whole week stands there.
import { $, $$, cl, calm, later } from '/js/core.js';
const root = document.documentElement, net = $('[data-net]'), plug = $('[data-plug]'), cable = $('[data-cable]'), say = $('[data-cable-say]'), ask = $('[data-ask]');
const tall = matchMedia('(max-width: 1000px)');
let out = false, seen = false;
const tell = () => { say.textContent = out ? 'No connection. The tracker, the player and the editor keep working.' : ask.checked ? '' : 'Now it goes online only when you press a button for it.'; };
function pull(v) { out = v; root.classList.toggle('pulled', v); cable.textContent = v ? 'Plug it back in' : 'Pull the cable'; tell(); }
cable.addEventListener('click', () => pull(!out));
ask.checked = true; ask.addEventListener('change', () => { net.classList.toggle('n-noask', !ask.checked); tell(); });

// ---- the plug by hand: away from the wall is out, back to it is in; a tap turns it over
let from = null, d = 0;
plug.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); plug.setPointerCapture(e.pointerId); from = { p: tall.matches ? e.clientY : e.clientX, at: out ? (tall.matches ? 22 : 36) : 0, moved: false }; d = from.at; plug.style.setProperty('--hand', `${d}px`); plug.classList.add('n-held'); });
plug.addEventListener('pointermove', (e) => { if (!from) return; const by = (tall.matches ? e.clientY : e.clientX) - from.p; from.moved ||= Math.abs(by) > 4; d = cl(from.at + by, 0, tall.matches ? 26 : 48); plug.style.setProperty('--hand', `${d}px`); const o = d > (tall.matches ? 11 : 18); if (o !== out) pull(o); });
for (const k of ['pointerup', 'pointercancel']) plug.addEventListener(k, () => { if (!from) return; if (!from.moved && k === 'pointerup') pull(!out); from = null; plug.classList.remove('n-held'); });

// ---- the packets, on the wire as it is drawn
function send(to, back, wait = 0) {
  const n = net.getBoundingClientRect(), css = getComputedStyle(net), Y = parseFloat(css.getPropertyValue('--y')), end = (q) => { const r = $(q).getBoundingClientRect(); return [r.left - n.left - 19, r.top - n.top + Y]; };
  const [px, y1] = end('[data-get-end]'), y = end(to)[1], fx = $('.n-sock').offsetLeft + 20, F = tall.matches ? fx : parseFloat(css.paddingLeft) - 41;
  let P = tall.matches ? [[F, 6], [F, y], [px, y]] : y === y1 ? [[6, y1], [px, y1]] : [[6, y1], [F, y1], [F, y], [px, y]];
  if (back) P = P.reverse();
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const el = net.appendChild(Object.assign(document.createElement('i'), { className: 'n-pk' }));
  el.animate(P.map(([x, v], i) => ({ transform: `translate(${x}px, ${v}px)`, opacity: 1, offset: L[i] / L.at(-1) })), { duration: L.at(-1) * 4.5, delay: wait }).finished.then(() => el.remove(), () => el.remove());
}

// ---- the week
const DAY = 3000, week = $('[data-week]'), days = $$('li', week), clip = $('[data-clip]');
let t = 0, w = 0, last = 0, raf = 0;
const mark = (k, c) => $(c, days[k])?.classList.add('on');
function tick(ms) {
  raf = 0; if (!seen || clip.paused || calm.matches) return;
  const dt = Math.min(100, ms - last) / DAY; last = ms; week.classList.add('n-live'); const a = t; t += dt;
  const at = (v) => a < v && t >= v, k = Math.min(6, a | 0);
  if (at(k + .12) && !out && ask.checked) { mark(k, '.n-asked'); send('[data-ask-end]'); send('[data-ask-end]', true, 1100); }
  if (!w && t > .45 && t < .85 && !out) { mark(0, '.n-got'); if ((a * 24 | 0) !== (t * 24 | 0)) send('[data-get-end]', true); }
  if (t >= 7) { t = 0; w++; days.forEach((li, i) => { $('span', li).textContent = `${i ? '' : 'Day '}${w * 7 + i + 1}`; $$('i', li).forEach((m) => m.classList.remove('on')); }); }
  week.style.setProperty('--now', (t / 7).toFixed(4)); go();
}
const go = () => { raf ||= requestAnimationFrame(tick); };
clip.addEventListener('play', () => { last = performance.now(); go(); });
later().then(() => new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = performance.now(); if (seen) go(); else if (out) pull(false); }).observe($('[data-wall]')));   // out of sight it is plugged in again, so no download button stays gray

// ---- the command, and the receipt
const copy = $('[data-copy]');
copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText($('[data-cmd]').textContent); copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy the command'; }, 2000); } catch { getSelection().selectAllChildren($('[data-cmd]')); } });
const till = $('[data-till]'), paper = new IntersectionObserver(([e]) => { if (e.isIntersecting) { till.classList.replace('wait', 'print'); paper.disconnect(); } }, { threshold: .35 });
till.classList.add('wait'); paper.observe(till);

// 70-features.js: the bench. The lines come from media/looks.json (see _looks.mjs); here they are only drawn, and a machine follows them.
import { $, $$, cl, mix, calm, color as c, speed, onTheme, load, slider, slopes, bend, along } from '/js/core.js';
const el = $('[data-bench]'), cv = $('canvas', el), g = cv.getContext('2d'), stopB = $('[data-stop]', el), say = $('[data-say]', el), amt = $('[data-amount]', el), pct = $('[data-percent]', el), tiles = $$('[data-look]', el);
let D, m = 20, look = 'slap/hips', run = !calm.matches, seen = false, t = 0, from, to, u = 1, W, H, raf = 0, last = 0;

/** the slopes of a line, worked out once; the position on it at ms, 0 <= ms <= D.ms */
const known = new WeakMap(), rise = (P) => known.get(P) || (known.set(P, slopes(P, true)), known.get(P)), at = (P, ms) => along(P, rise(P), ms);
/** the line on its way from one look to the next */
const now = () => { if (u >= 1) return to; const e = 1 - (1 - u) ** 3; return [...new Set([...from, ...to].map((p) => p[0]))].sort((a, b) => a - b).map((ms) => [ms, mix(at(from, ms), at(to, ms), e)]); };
const goal = () => (look ? D.looks[look][+amt.value] : D.plain);

function draw() {
  const small = W < 700, rail = m + (small ? 26 : 38), x0 = m + (small ? 50 : 76), pps = small ? 75 : 130, top = H * .136, Y = (p) => top + (1 - p / 100) * (H - 2 * top), X = (ms) => x0 + (ms - t) / 1000 * pps, P = now();
  g.clearRect(0, 0, W, H);
  g.strokeStyle = c('--line-1'); g.lineWidth = 1; g.beginPath(); for (const p of [0, 50, 100]) { const y = Math.round(Y(p)) + .5; g.moveTo(x0, y); g.lineTo(W, y); } g.stroke();
  g.lineJoin = g.lineCap = 'round';
  g.save(); g.beginPath(); g.rect(x0, 0, W, H); g.clip();
  const end = t + (W - x0) / pps * 1000;
  for (let k = 0; k * D.ms < end; k++) {
    const o = k * D.ms;
    if (look) { g.strokeStyle = c('--tx-mut'); g.lineWidth = 1.3; g.setLineDash([4, 5]); g.beginPath(); D.plain.forEach(([a, p], i) => (i ? bend(g, D.plain, rise(D.plain), i, (ms) => X(ms + o), Y) : g.moveTo(X(a + o), Y(p)))); g.stroke(); g.setLineDash([]); }
    g.lineWidth = 2.6;
    for (let i = 1; i < P.length; i++) { const [a, p] = P[i - 1], [b, q] = P[i]; if (b + o < t || a + o > end) continue; g.strokeStyle = speed(Math.abs(q - p) / (b - a || 1) * 1000); g.beginPath(); g.moveTo(X(a + o), Y(p)); bend(g, P, rise(P), i, (ms) => X(ms + o), Y); g.stroke(); }
    if (u >= 1) { g.lineWidth = 1.5; g.strokeStyle = c('--tx-hi'); g.fillStyle = c('--bg'); P.forEach(([a, p], i) => { if (i < P.length - 1 && (P[i + 1][0] - (P[i - 1]?.[0] ?? P.at(-2)[0] - D.ms)) * pps > 34000) { g.beginPath(); g.arc(X(a + o), Y(p), 3, 0, 7); g.fill(); g.stroke(); } }); }
  }
  g.restore();
  // the machine: a rail, its two ends, and the carriage at the position the line has here
  const y = Y(at(P, t)), w = small ? 15 : 21, h = small ? 8 : 11;
  g.fillStyle = c('--line-3'); g.fillRect(rail - 5, Y(100) - h - 3, 2, Y(0) - Y(100) + 2 * h + 6); g.fillRect(rail + 3, Y(100) - h - 3, 2, Y(0) - Y(100) + 2 * h + 6);
  g.fillRect(rail - w, Y(100) - h - 7, 2 * w, 4); g.fillRect(rail - w, Y(0) + h + 3, 2 * w, 4);
  g.fillStyle = c('--tx-hi'); g.beginPath(); g.roundRect(rail - w, y - h, 2 * w, 2 * h, 2); g.fill();
  g.strokeStyle = g.fillStyle = c('--highlight'); g.lineWidth = 2; g.beginPath(); g.moveTo(rail + w, y); g.lineTo(x0, y); g.stroke(); g.beginPath(); g.arc(x0, y, 5, 0, 7); g.fill();
}
const frame = (ms) => { raf = 0; const dt = Math.min(60, ms - last); last = ms; if (run) t = (t + dt) % D.ms; if (u < 1) u = calm.matches ? 1 : Math.min(1, u + dt / 380); draw(); if (seen && !document.hidden && (run || u < 1)) wake(); };
const wake = () => { if (D && !raf) raf = requestAnimationFrame(frame); };
const words = () => { const b = tiles.find((x) => x.dataset.look === look); if (run) say.replaceChildren(Object.assign(document.createElement('b'), { textContent: $('b', b).textContent }), ` ${b.dataset.tip}`); else say.replaceChildren(Object.assign(document.createElement('b'), { textContent: 'Paused' }), ' The slider holds where it is.'); };
const state = () => { stopB.classList.toggle('stopped', !run); stopB.setAttribute('aria-label', run ? 'Pause the slider' : 'Play the slider'); };
const change = () => { from = now(); to = goal(); u = 0; const v = `${D.amounts[amt.value] * 100} %`; pct.textContent = v; amt.setAttribute('aria-valuetext', v); amt.disabled = !look; amt.parentElement.classList.toggle('idle', !look); wake(); };

stopB.addEventListener('click', () => { run = !run; state(); words(); wake(); });
tiles.forEach((b) => b.addEventListener('click', () => { if (!D) return; look = b.dataset.look; tiles.forEach((x) => x.setAttribute('aria-pressed', x === b)); if (!run && !calm.matches) { run = true; state(); } change(); const r = run; run = true; words(); run = r; }));
slider(amt, () => D && change());
onTheme(wake); addEventListener('visibilitychange', wake);
state();
new IntersectionObserver(async ([e], io) => {
  if (!e.isIntersecting) return; io.disconnect();
  try { D = await load('/media/looks.json'); } catch { return; }
  from = to = goal();
  new ResizeObserver(() => { const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; m = parseFloat(getComputedStyle($('.b-ctl', el)).paddingLeft); cv.width = Math.round(W * d); cv.height = Math.round(H * d); g.setTransform(d, 0, 0, d, 0, 0); draw(); el.classList.add('on'); }).observe(cv);
  new IntersectionObserver(([x]) => { seen = x.isIntersecting; last = performance.now(); wake(); }).observe(cv);
}, { rootMargin: '600px' }).observe(el);

// ---- the stage: beside the film one entry stays open; on a phone it folds like any other list
const wide = matchMedia('(min-width: 861px)');
if (!wide.matches) for (const d of $$('[data-stage] details')) d.removeAttribute('name');   // on a phone an entry that closes above would move the one that was tapped
for (const s of $$('[data-stage] summary')) s.addEventListener('click', (e) => { if (wide.matches && s.parentElement.open) e.preventDefault(); });

// 50-speed.js: a real clock. It starts when the page is opened, and Flow track's place in the video goes 37 times as fast.
// The picture is a slider: drag it, or use the arrow keys, and the clock is yours. Numbers: FACTS (Flow 37x, finding the shots 10x: RTX 4090, 58 minutes of live action video; an RX 9070 XT does 15x and 6x).
import { $ as find, BAYER, calm, cl, color, onTheme, slider } from '/js/core.js';
const FLOW = 37, SHOTS = 10, C = 4;
const $ = (q, el = find('#speed')) => find(q, el), box = $('[data-hour]'), cv = $('canvas', box), g = cv.getContext('2d'), at = $('[data-when]'), len = $('#len'), run = $('[data-run]'), grab = $('[data-grab]'), one = $('[data-one]'), fast = $('[data-fast]'), T = { watch: $('[data-t=watch]'), flow: $('[data-t=flow]') };
const two = (v) => String(v).padStart(2, '0'), clock = (m) => { const s = Math.floor(m * 60 + 1e-6), h = Math.floor(s / 3600); return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`; };
const short = (m) => { const s = Math.round(m * 60), h = Math.floor(s / 3600), a = Math.floor(s / 60) % 60; return [h && `${h} h`, a && `${a} min`, !h && s % 60 && `${s % 60} s`].filter(Boolean).join(' '); };
const put = (el, s) => { if (el.textContent !== s) el.textContent = s; };

let L = +len.value, page = !calm.matches, base = 0, held = page ? null : L / FLOW, finger = null;   // held: the minute the clock stands at; page: it still counts the visit
let show = page ? null : -1;   // the video runs once, 30 times faster, when it is first seen: null before it, -1 after it, between them the time it began
const minute = () => held ?? (show > 0 ? Math.min(L / FLOW, (performance.now() - show) / 2000) : (performance.now() - base) / 6e4);

// an example of strokes a minute, 0 to 1: passages that build up, and rests
const n = (x) => .5 + .5 * Math.sin(x), strokes = (m) => (n(m * .83 + .6) < .1 ? .04 : cl(.14 + .62 * n(m * .31 + 5) * n(m * 1.13 + .2) + .26 * n(m * .19 + 3.6) + .14 * n(m * 5.3)));
let W = 0, H = 0, D = 1, lit, dim;
function paint(done) {   // the whole video once, read or not yet read
  const k = Object.assign(document.createElement('canvas'), { width: W * D, height: H * D }), q = k.getContext('2d'); q.scale(D, D);
  for (let i = 0; i * C < W; i++) {
    const v = strokes(i * C / W * L), h = v * (H - 34); q.fillStyle = color(`--spd-${Math.min(8, Math.round(v * 8))}`); q.globalAlpha = done ? 1 : .34;
    for (let j = 0; j * C < h; j++) if ((done ? 1.02 : .42) * (1 - .62 * j * C / h) > BAYER[(j & 3) * 4 + (i & 3)]) q.fillRect(i * C, H - 18 - (j + 1) * C, C, C);
  }
  return k;
}
function size() { const r = box.getBoundingClientRect(); if (!r.width) return; W = r.width; H = box.clientHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = W * D; cv.height = H * D; lit = paint(true); dim = paint(false); draw(); }
function draw() {
  if (!W) return; if (show > 0 && performance.now() - show > L / FLOW * 2000 + 600) show = -1;
  const end = L / FLOW, m = page ? minute() : Math.min(minute(), end), u = Math.min(1, m / end), x = u * W, over = u >= 1;
  g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); g.drawImage(dim, 0, 0, W, H);
  g.save(); g.beginPath(); g.rect(0, 0, x, H); g.clip(); g.clearRect(0, 0, x, H); g.drawImage(lit, 0, 0, W, H); g.restore();
  if (!over) {   // the beam of the place that is being read
    g.fillStyle = color('--reality'); const e = Math.floor(x / C), B = cl(Math.round(W / 72), 7, 18); for (let k = 0; k < B && e - k >= 0; k++) for (let j = 0; j * C < H - 18; j++) if (.62 * (1 - k / B) > BAYER[(j & 3) * 4 + ((e - k) & 3)]) g.fillRect((e - k) * C, j * C, Math.min(C, x - (e - k) * C), C);
    g.fillRect(x - 1, 0, 3, H);
  }
  grab.style.transform = `translateX(${cl(x, 22, Math.max(22, W - 22)).toFixed(1)}px)`; one.style.width = `${Math.min(100, m / L * 100)}%`;
  put(T.watch, clock(m)); put(T.flow, clock(Math.min(L, m * FLOW))); fast.hidden = !(show > 0 && held === null);
  put(run, over && !(show > 0) ? 'Run it again' : held === null ? 'Stop the clock' : 'Go on');
  if (!finger && held === null) at.value = m * 60; at.setAttribute('aria-valuetext', `${clock(m)} on the clock, ${clock(Math.min(L, m * FLOW))} of video read`);
}
let seen = false, busy = false;
const loop = () => { if (!seen || held !== null) { busy = false; return; } draw(); requestAnimationFrame(loop); }, go = () => { draw(); if (!busy && held === null) { busy = true; requestAnimationFrame(loop); } };

// a finger first shows where it is going: sideways or a tap moves the clock, up or down scrolls the page and leaves it alone
const take = () => { page = false; show = -1; held = at.value / 60; draw(); }, free = (e) => { if (e.pointerType === 'touch') { finger = null; at.value = minute() * 60; } };
at.addEventListener('input', () => { if (!finger) take(); });
at.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') finger = e; });
at.addEventListener('pointermove', (e) => { if (finger && Math.abs(e.clientX - finger.clientX) > 8) { finger = null; take(); } });
at.addEventListener('pointerup', () => { if (finger) { finger = null; take(); } }); at.addEventListener('pointercancel', free);
run.addEventListener('click', () => {
  const m = minute(); show = -1;
  if (m >= L / FLOW) { base = performance.now(); held = null; page = false; } else if (held === null) { held = m; page = false; } else { base = performance.now() - held * 6e4; held = null; }
  go();
});
const setLen = () => {
  const full = !page && minute() >= L / FLOW; L = +len.value; if (full) held = L / FLOW; at.max = L / FLOW * 60; at.value = minute() * 60;
  put($('[data-min]'), `${L} minutes`); put($('[data-shots]'), short(L / SHOTS)); put($('[data-flow]'), short(L / FLOW)); put($('[data-draft]'), short(L / SHOTS + L / FLOW));
  $('[data-ticks]').querySelectorAll('span').forEach((t, i) => put(t, `${+(L * i / 4).toFixed(1)}${i === 4 ? ' min' : ''}`));
  size();
};
slider(len, setLen);
addEventListener('beforeprint', () => { page = false; show = -1; held = L / FLOW; draw(); });
new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) { if (show === null) show = performance.now(); go(); } }, { threshold: .5 }).observe(box); new ResizeObserver(size).observe(box); onTheme(size);

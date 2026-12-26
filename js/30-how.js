// 30-how.js: the six steps.
// /media/job.json {cuts, flow, fusion}: what Flow track made of the sample, untouched, and the sample's line before its modifiers. The last line is the published
// script of the sample, /media/script.json.
import { $, $$, cl, mix, calm, saver, color, speed, onTheme, getScript, later, load, slopes, bend, along } from '/js/core.js';
import { figs, wake as redraw, rewind, playing } from '/js/view.js';
const near = (el, fn, margin = '0px') => new IntersectionObserver((e) => fn(e.at(-1).isIntersecting), { rootMargin: margin }).observe(el);
/** a canvas as sharp as the screen: [context, width, height] in CSS pixels */
const fit = (cv) => { const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); return [g, w, h]; };
const ease = (u) => (u < .5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2);
const data = later().then(() => Promise.all([load('/media/job.json'), getScript()]));

{ // ---- the job
  const job = $('[data-job]'), li = $$('li', job), tabs = $$('[role=tab]', job), cv = $('[data-line]', job), note = $('[data-note]', job), END = 46000;
  let step = 0, J = null, inView = false, auto = !calm.matches && !saver() && !matchMedia('(max-width: 860px)').matches;   // on a phone the reader goes on by hand
  let u = 1, from = 0, raf = 0;            // the step's own motion on the line, 0 to 1
  const on = [true, true, true, false, true, true];   // step 4: is the shot turned the right way; step 5: Autorange and modifiers
  const NOTE = [
    () => (u < 1 ? 'Finding the cuts' : 'Three shots in 46 seconds. There are no strokes yet.'),
    () => 'Flow track, with nothing corrected.',
    () => 'Points, outlines and stroke come from a real Fusion track of this clip.',   // its line is the one in the picture: css/30-how.css hides the sample's
    () => (on[3] ? 'The second shot runs the right way now.' : 'The second shot is flipped here on purpose.'),
    () => (on[4] ? 'The sample project with its five modifiers.' : 'Without the modifiers.'),
    () => 'Each ring is a point in the file.'];
  li.forEach((l, i) => { l.setAttribute('role', 'tabpanel'); l.setAttribute('aria-labelledby', `tab-${i + 1}`); }); $('ol', job).setAttribute('role', 'presentation');

  const union = (A, B) => [...new Set([...A, ...B].map((p) => p[0]))].sort((a, b) => a - b);
  function draw() {
    if (!J) return;
    const [g, W, H] = fit(cv), m = Math.max(12, H * .13), X = (t) => t / END * W, Y = (p) => m + (1 - p / 100) * (H - 2 * m), e = ease(u), x = e * W;
    g.clearRect(0, 0, W, H); g.lineJoin = g.lineCap = 'round';
    const shots = [0, ...J.cuts, END];
    if (step === 3) { g.fillStyle = color('--bg-hover'); g.fillRect(X(J.cuts[0]), 0, X(J.cuts[1]) - X(J.cuts[0]), H); }
    g.strokeStyle = color('--line-1'); g.lineWidth = 1; g.beginPath(); for (const p of [0, 50, 100]) { const y = Math.round(Y(p)) + .5; g.moveTo(0, y); g.lineTo(W, y); } g.stroke();
    g.strokeStyle = color('--ctl'); g.fillStyle = color('--tx-mut'); g.font = "500 11px 'Martian Mono', monospace";
    const cutTo = step ? W : x;
    for (const t of J.cuts) if (X(t) <= cutTo) { const X0 = Math.round(X(t)) + .5; g.beginPath(); g.moveTo(X0, 0); g.lineTo(X0, H); g.stroke(); }
    if (!step && u >= 1) shots.slice(0, -1).forEach((t, i) => { g.textAlign = 'center'; g.fillStyle = color('--tx-hi'); g.fillText(`Shot ${i + 1}`, (X(t) + X(shots[i + 1])) / 2, H / 2 - 6); });
    const line = (P, to = W) => {   // [ms, position][], colored by speed
      const m = slopes(P);
      g.save(); g.beginPath(); g.rect(0, 0, to, H); g.clip(); g.lineWidth = 2;
      for (let i = 1; i < P.length; i++) { const [a, p] = P[i - 1], [b, q] = P[i]; if (X(a) > to) break; g.strokeStyle = speed(Math.abs(q - p) / (b - a || 1) * 1000); g.beginPath(); g.moveTo(X(a), Y(p)); bend(g, P, m, i, X, Y); g.stroke(); }
      g.restore();
    };
    if (step === 1) line(J.flow, x);
    if (step === 2) line(J.fusion, x);
    if (step === 3) { const s = Math.cos(Math.PI * (on[3] ? 1 - e : e)), [a, b] = J.cuts; line(J.fusion.map(([t, p]) => [t, t > a && t < b ? 50 + (p - 50) * s : p])); }
    if (step === 4) { const k = on[4] ? e : 1 - e; line(k === 0 ? J.fusion : k === 1 ? J.end : J.both.map(([t, p, q]) => [t, mix(p, q, k)])); }
    if (step === 5) { line(J.end); g.fillStyle = color('--bg-sunken'); g.strokeStyle = color('--tx-hi'); const small = W < 600, r = small ? 1.1 : 3; g.lineWidth = small ? .9 : 1.3; for (const [t, p] of J.end) if (X(t) <= x) { g.beginPath(); g.arc(X(t), Y(p), r, 0, 7); g.fill(); g.stroke(); } }
    if (u < 1 && step !== 3 && step !== 4) { g.fillStyle = color('--highlight'); g.fillRect(x - 1, 0, 2, H); }
  }
  // step 3: the tracker's view, one layer more every four seconds, until a layer is chosen
  const LAYER = 4000, walk = figs.find((F) => F.kind === 'walk'), layers = $$('[data-at]', job); let turn = !calm.matches, since = 0;
  const layer = (n) => {
    if (n === 1) walk.brush = 0; else if (walk.step === 1) rewind();   // the track starts on the frame that was painted
    walk.step = n; walk.to = n > 1 ? 1 : 0; layers.forEach((b) => b.setAttribute('aria-pressed', +b.dataset.at === n)); redraw();
  };
  layers.forEach((b) => b.addEventListener('click', () => { his(); turn = false; layer(+b.dataset.at); }));
  const say = () => { const s = NOTE[step](); if (note.textContent !== s) note.textContent = s; };
  const film = () => (step === 2 ? null : $('video', li[step]));
  const frame = (now) => {
    raf = 0; const dur = step === 3 || step === 4 ? 700 : 2200; if (u < 1) { from ||= now; u = cl((now - from) / dur); draw(); if (u >= 1) say(); }
    const v = film(); tabs[step].style.setProperty('--u', auto && v?.duration ? v.currentTime / v.duration : 1);
    if (v) v.loop = !auto;
    if (auto && v?.ended) show(step + 1);
    if (step === 2 && turn && playing() && inView) {
      since ||= now; const at = (now - since) / LAYER; if (auto) tabs[2].style.setProperty('--u', cl(at / 4));
      if (at >= 4) { if (auto) return show(3); since = now; layer(1); } else if (walk.step !== Math.min(4, 1 + (at | 0))) layer(1 + (at | 0));
    }
    if (inView && !document.hidden && (u < 1 || (step === 2 && turn) || (auto && !$('.soon', li[step])))) wake();
  };
  const wake = () => { raf ||= requestAnimationFrame(frame); };
  const run = () => { u = calm.matches ? 1 : 0; from = 0; draw(); say(); wake(); };
  /** the button of the step, and its key: the step happens on the line */
  const act = () => {
    if (step === 3 || step === 4) { if (u < 1) return; on[step] = !on[step]; } if (step === 4) $('[data-do]', li[4]).setAttribute('aria-pressed', on[4]);
    if (step === 2) { since = performance.now() - LAYER; turn = !calm.matches; layer(2); }
    run();
  };
  function show(i) {
    film()?.pause(); step = (i + 6) % 6; on[3] = false; on[4] = true; $('[data-do]', li[4]).setAttribute('aria-pressed', true);
    li.forEach((l, k) => l.classList.toggle('on', k === step)); tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === step); t.tabIndex = k === step ? 0 : -1; t.style.removeProperty('--u'); });
    const v = film(); if (v) v.currentTime = 0;
    if (step === 2) { since = 0; layer(calm.matches ? 4 : 1); }
    if (step === 3) { u = 1; draw(); say(); if (auto) setTimeout(() => step === 3 && auto && !on[3] && act(), 2500); wake(); } else run();
  }
  // on a phone the film of step 2 shows the button first, and then the line it draws
  job.addEventListener('timeupdate', (e) => { if (li[1].contains(e.target)) li[1].classList.toggle('press', e.target.currentTime < 1.7); }, true);
  const his = () => { auto = false; note.setAttribute('aria-live', 'polite'); };     // a person has taken over: the steps no longer go on by themselves
  tabs.forEach((t, i) => t.addEventListener('click', () => { his(); show(i); }));
  $('[role=tablist]', job).addEventListener('keydown', (e) => { const n = { ArrowRight: step + 1, ArrowLeft: step + 5, Home: 0, End: 5 }[e.key]; if (n === undefined) return; e.preventDefault(); his(); show(n); tabs[step].focus(); });
  $$('[data-do]', job).forEach((b) => b.addEventListener('click', () => { his(); act(); }));
  li.slice(0, 5).forEach((l, i) => {   // on a phone the steps are above the film: the way on stands under the text
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn next', textContent: `Next: ${tabs[i + 1].lastChild.data.trim()}` });
    $('.step', l).append(b); b.addEventListener('click', () => { his(); show(i + 1); tabs[i + 1].focus({ preventScroll: true }); $('.steps', job).scrollIntoView(); });
  });
  addEventListener('keydown', (e) => { const b = $('[data-do]', li[step]); if (!inView || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== b.dataset.key || e.target.closest('input, textarea, select')) return; his(); act(); });
  const start = data.then(([d, s]) => { J = d; J.end = s; const m = slopes(J.fusion), n = slopes(s); J.both = union(J.fusion, s).map((t) => [t, along(J.fusion, m, t), along(s, n, t)]); new ResizeObserver(draw).observe(cv); onTheme(draw); say(); });
  near(job, (y) => y && $$('.film img', job).forEach((i) => { i.loading = 'eager'; }), '600px');   // so that no step begins with an empty frame
  let first = true; near(cv, async (y) => { inView = y; await start; if (y && first) { first = false; run(); } else if (y) wake(); });
}

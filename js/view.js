// view.js: "see what the tracker sees". One clip, drawn as the picture or as the tracker's view, with a pink line between the two
// that is also the playhead of the stroke below. Every <figure data-see> draws from the one <video data-clip>, while it is on screen.
//   data-see    hero: the pink line can be moved; wall: only the tracker's view, small; walk: the layers by data-step (1 to 4)
//   data-split  how much of the frame is the tracker's view, 0 to 1; data-pps  pixels a second of the lane
// media/demo.json is a real track of the clip, written by dev/demo-rod.mjs in the program's repository; _demo.mjs brings a new one in.
// {fps, frames, unit, height, corners, still, shots: [{from, to, axis, outline, measure, points}], read, stroke}: positions are in
// 1 / unit of the picture's width, a series holds the first frame and then the steps. The clip is a loop of `frames`.
// The data is fetched after the page has loaded. Until then, and without it, the pictures of the figure stay.
import { $, $$, cl, mix, calm, saver, color as c, speed, onTheme, later, load, BAYER, slopes, bend, along } from '/js/core.js';

const video = $('[data-clip]'), poster = $('.hero [data-frame] img'), TAU = Math.PI * 2;
let D = null, S0 = [], S1, M1, now = 0, stamp = 0, live = false, begun = false, want = !calm.matches && !saver();
const series = (flat, n) => { const o = Float32Array.from(flat); for (let i = n; i < o.length; i++) o[i] += o[i - n]; return o; };
const loop = (t) => ((t % D.ms) + D.ms) % D.ms;
/** the position of the stroke at ms, and the ms of the point before; the last point leads to the first */
const pos = (t) => { t = loop(t); let i = S1.length - 1; while (S1[i][0] > t) i--; return [along(S1, M1, t), t - S1[i][0]]; };
const tell = (t) => { now = t; stamp = performance.now(); };
/** now, carried on between two pictures of the film, so that the stroke runs smoothly on a fast screen */
const smooth = () => (video.paused ? now : now + Math.min(34, performance.now() - stamp));
if (video.requestVideoFrameCallback) { const cb = (_, m) => { if (!video.paused) live = true; if (live) { tell(m.mediaTime * 1000); wake(); } video.requestVideoFrameCallback(cb); }; video.requestVideoFrameCallback(cb); }

// ---- the figures. PARTS: their colors
const PARTS = ['--rod', '--sleeve'];
export const figs = $$('[data-see]').map((el) => {
  const F = { el, cv: $('canvas', el), frame: $('[data-frame]', el), lane: $('[data-lane]', el), split: +el.dataset.split, to: +el.dataset.split, step: +(el.dataset.step || 9), pps: +el.dataset.pps, on: false, kind: el.dataset.see, brush: 0 };
  F.g = F.cv.getContext('2d'); return F;
});
export const hero = figs.find((F) => F.kind === 'hero');
const newCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) });
const lit = (i, j) => BAYER[(j & 3) * 4 + (i & 3)];

function size(F) {
  const b = F.cv.getBoundingClientRect(), r = F.frame.getBoundingClientRect(), l = F.lane.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = D.unit, H = D.height, wall = F.kind === 'wall';
  F.W = b.width; F.H = b.height; F.dpr = dpr; F.cv.width = Math.round(b.width * dpr); F.cv.height = Math.round(b.height * dpr);
  F.r = { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height }; F.l = { y: l.top - b.top, h: l.height };
  // step 3 in a low window: no closer than the parts stay whole
  const fit = Math.min(r.width / W, r.height / H); F.s = wall ? fit : Math.min(Math.max(r.width / W, r.height / H), F.kind === 'walk' ? fit * 1.45 : 9); F.ox = F.r.x + (r.width - W * F.s) * (wall ? .75 : .5); F.oy = F.r.y + (r.height - H * F.s) / 2;
  F.k = cl(Math.min(r.width / 900, r.height / 480), .62, 1.25);   // the size of a dot and a line, in CSS pixels
  // where the picture's left and right edge lie inside the canvas, the shapes that run past them dissolve
  F.fade = new Path2D(); const q = r.width < 600 ? 5 : 7, n = wall ? 9 : 16;
  for (const [x, d] of [[F.ox, 1], [F.ox + W * F.s, -1]]) if (x > 1 && x < F.W - 1) {
    F.fade.rect(d > 0 ? -1 : x, F.r.y, d > 0 ? x + 1 : F.W - x, r.height);
    for (let i = 0; i < n; i++) for (let j = 0; j * q < r.height; j++) if (lit(i, j) > (i + .5) / n) F.fade.rect(d > 0 ? x + i * q : x - (i + 1) * q, F.r.y + j * q, q, q);
  }
  strips(F);
}
/** the loop of the stroke and of the reading, drawn once: a frame only moves them */
function strips(F) {
  F.dots = thin(F);
  const { dpr } = F, q = Math.max(2, Math.round(2 * dpr)), w = Math.round((F.W < 600 ? F.pps * .62 : F.pps) * D.ms / 1000 * dpr / (4 * q)) * 4 * q, h = Math.round(F.l.h * dpr), pad = Math.max(12, F.l.h * .14) * dpr;
  F.loop = w / dpr; F.Y = (p) => pad + (1 - cl(p, 0, 100) / 100) * (h - 2 * pad);
  const X = (ms) => ms / D.ms * w, draw = (g, P, ink, m = slopes(P, true)) => { for (const o of [-w, 0, w]) for (let i = 1; i < P.length; i++) { g.strokeStyle = ink(P[i - 1], P[i]); g.beginPath(); g.moveTo(X(P[i - 1][0]) + o, F.Y(P[i - 1][1])); bend(g, P, m, i, (t) => X(t) + o, F.Y); g.stroke(); } };
  const P = [...S0, [S0[0][0] + D.ms, S0[0][1]]], fast = (a, b) => speed(Math.abs(b[1] - a[1]) / (b[0] - a[0]) * 1000);
  F.stroke = newCanvas(w, h); let g = F.stroke.getContext('2d'); g.lineJoin = g.lineCap = 'round';
  for (let i = 0, k = 1; i * q < w; i++) {   // under the line, the app's dither in the color of the speed
    const ms = (i + .5) * q / w * D.ms, y = F.Y(pos(ms)[0]); while (k < P.length - 1 && P[k][0] < ms) k++;
    g.fillStyle = fast(P[k - 1], P[k]);
    for (let j = Math.ceil(y / q); j * q < h; j++) if (.62 * (1 - (j * q - y) / (h - y * .6)) > lit(i, j)) g.fillRect(i * q, j * q, q, q);
  }
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  g.lineWidth = 2.5 * dpr; draw(g, P, fast);
  g.lineWidth = 1.5 * dpr; g.strokeStyle = c('--tx-hi'); g.fillStyle = c('--bg'); for (const o of [-w, 0, w]) for (const [t, p] of S0) { g.beginPath(); g.arc(X(t) + o, F.Y(p), 3 * dpr, 0, TAU); g.fill(); g.stroke(); }
  if (F.kind !== 'walk') return;
  F.paths = newCanvas(w, h); g = F.paths.getContext('2d'); g.lineWidth = 1.2 * dpr; g.globalAlpha = .8; g.lineJoin = 'round';   // every point of the parts along the axis, a line each
  for (const s of D.shots) {
    const n = s.points.group.length, N = s.to - s.from, own = s.points.group.flatMap((q, j) => (q === 1 || q === 2 ? [j] : [])), on = (i, j) => s.xy[(i * n + j) * 2] * s.axis[0] + s.xy[(i * n + j) * 2 + 1] * s.axis[1];
    let lo = 1e9, hi = -1e9; for (const j of own) for (let i = 0; i < N; i++) if (!s.gone[i * n + j]) { lo = Math.min(lo, on(i, j)); hi = Math.max(hi, on(i, j)); }
    for (const j of own) { g.strokeStyle = c(PARTS[s.points.group[j] - 1]); g.beginPath(); let up = true; for (let i = 0; i < N; i++) { if (s.gone[i * n + j]) { up = true; continue; } g[up ? 'moveTo' : 'lineTo'](X((s.from + i) / D.fps * 1000), F.Y((on(i, j) - lo) / (hi - lo) * 100)); up = false; } g.stroke(); }
  }
  F.reading = newCanvas(w, h); g = F.reading.getContext('2d'); g.lineCap = 'round'; g.lineWidth = 2 * dpr; draw(g, [...D.read, D.read[0]].map((p, i) => [i / D.fps * 1000, p]), () => c('--axis'));
}

const outline = (F, v, o, n) => {   // a smooth closed line through the corners of an outline
  const X = (i) => F.ox + v[o + ((i + n) % n) * 2] * F.s, Y = (i) => F.oy + v[o + ((i + n) % n) * 2 + 1] * F.s, p = new Path2D(); p.moveTo(X(0), Y(0));
  for (let i = 0; i < n; i++) p.bezierCurveTo(X(i) + (X(i + 1) - X(i - 1)) / 6, Y(i) + (Y(i + 1) - Y(i - 1)) / 6, X(i + 1) - (X(i + 2) - X(i)) / 6, Y(i + 1) - (Y(i + 2) - Y(i)) / 6, X(i + 1), Y(i + 1));
  return p;
};
const inFrame = (F, fn) => { const { g } = F; g.save(); g.beginPath(); g.rect(0, F.r.y, F.W, F.r.h); g.clip(); fn(g); g.restore(); };
const seen = (F, f) => inFrame(F, (g) => {   // the tracker's view of frame f
  const s = D.shots.find((q) => f < q.to), i = f - s.from, k = F.k, P = s.xy, n = s.points.group.length, o = i * n * 2, X = (v) => F.ox + v * F.s, Y = (v) => F.oy + v * F.s;
  const dots = (group, lost, r) => { g.beginPath(); for (let j = 0; j < n; j++) if (s.points.group[j] === group && s.gone[i * n + j] === lost) { const x = X(P[o + j * 2]), y = Y(P[o + j * 2 + 1]); g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } };
  // the two masks: the sleeve as an outline over a thin dither, the part of the rod that still shows as a solid shape
  const [rod, sleeve] = s.shapes.map((v) => outline(F, v, i * D.corners * 2, D.corners));
  g.fillStyle = F.dots; g.fill(sleeve); g.lineJoin = 'round'; g.lineWidth = 2 * k; g.strokeStyle = c(PARTS[1]); g.stroke(sleeve); g.fillStyle = c(PARTS[0]); g.fill(rod);
  g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fill(F.fade); g.restore();
  if (F.step < 2) return;
  g.fillStyle = c('--still'); dots(0, 0, 1.6 * k); g.fill(); g.fillStyle = c('--tx-mut'); dots(3, 0, 1.6 * k); g.fill();
  g.lineCap = 'round';
  for (const [q, ink] of [[2, '--sleeve'], [1, '--rod-dot']]) {   // where each point was, where it is, and a ring where the tracker lost it
    const back = Math.min(i, 3); g.strokeStyle = g.fillStyle = c(ink);
    g.beginPath(); for (let j = 0; j < n; j++) if (s.points.group[j] === q && !s.gone[i * n + j]) for (let b = back; b >= 0; b--) g[b < back ? 'lineTo' : 'moveTo'](X(P[o - b * n * 2 + j * 2]), Y(P[o - b * n * 2 + j * 2 + 1]));
    g.lineWidth = 1.4 * k; g.globalAlpha = .45; g.stroke(); g.globalAlpha = 1; dots(q, 0, 2.9 * k); g.fill(); dots(q, 1, 2.4 * k); g.lineWidth = k; g.globalAlpha = .55; g.stroke(); g.globalAlpha = 1;
  }
  if (F.step < 3 || F.kind === 'wall') return;
  // the measure, on the rod: from its outer end to where the mask ends at the sleeve
  const M = s.measure.subarray(i * 4, i * 4 + 4), a = [X(M[0]), Y(M[1])], b = [X(M[2]), Y(M[3])], [ax, ay] = s.axis;
  const seg = (a, b) => { g.beginPath(); g.moveTo(...a); g.lineTo(...b); }, two = (w) => { g.lineWidth = (w + 2.5) * k; g.strokeStyle = c('--bg'); g.stroke(); g.lineWidth = w * k; g.strokeStyle = c('--axis'); g.stroke(); };
  seg(a, b); two(2.8); for (const [x, y] of [a, b]) { seg([x + ay * 14 * k, y - ax * 14 * k], [x - ay * 14 * k, y + ax * 14 * k]); two(2.8); }
  if (F.kind !== 'walk') return;
  const t = String(Math.round(F.step > 3 ? pos(now)[0] : cl(D.read[f], 0, 100))), z = 19 * k, w = z * 2.5, x = b[0] - ay * 34 * k - w / 2, y = b[1] + ax * 34 * k;
  g.fillStyle = c('--bg'); g.fillRect(x, y - z * .85, w, z * 1.7); g.fillStyle = c('--tx-hi'); g.font = `500 ${z}px 'Martian Mono', monospace`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + w / 2, y + 1);
});
/** the thin dither of the sleeve's mask, in the screen's pixels */
function thin(F) { const n = Math.max(2, Math.round(1.6 * F.dpr)), cv = newCanvas(4 * n, 4 * n), g = cv.getContext('2d'); g.fillStyle = c(PARTS[1]); g.globalAlpha = .55; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (lit(i, j) < .15) g.fillRect(i * n, j * n, n, n); const p = F.g.createPattern(cv, 'repeat'); p.setTransform(new DOMMatrix([1 / F.dpr, 0, 0, 1 / F.dpr, 0, 0])); return p; }

function picture(F, x, img) {   // from x to the right, its edge dissolved in dither cells
  const { g, r } = F, q = r.w < 600 ? 5 : 7, left = r.x + r.w - x, band = Math.min(r.w < 600 ? 7 : 11, Math.round(left / q)); if (left <= .5) return;
  g.save(); g.beginPath();
  const x0 = Math.round(x);
  g.rect(x0, r.y, r.x + r.w - x0, r.h);
  if (x > r.x + 1) for (let i = 1; i <= band; i++) for (let j = 0; j * q < r.h; j++) if (lit(i, j) > (i / band) ** .7) { const X = x0 - i * q; if (X >= r.x) g.rect(X, r.y + j * q, q, Math.min(q, r.h - j * q)); }
  g.clip(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
  g.drawImage(img, F.ox, F.oy, D.unit * F.s, D.height * F.s); g.restore();
}
/** the first step: a brush goes over the rod, then over the sleeve, on the frame that was painted. F.brush: 0 to 1 */
const painted = (F) => inFrame(F, (g) => {
  const f = D.still, s = D.shots.find((q) => f < q.to), i = (f - s.from) * D.corners * 2;
  [0, 1].forEach((q) => {
    const u = cl(F.brush * 2.1 - q * 1.1); if (!u) return;
    const v = s.shapes[q], box = [1e9, 1e9, -1e9, -1e9]; for (let j = 0; j < D.corners; j++) { const x = v[i + j * 2], y = v[i + j * 2 + 1]; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
    const [x0, y0, x1, y1] = box.map((n, j) => (j & 1 ? F.oy : F.ox) + n * F.s), rows = q ? 4 : 5, w = (y1 - y0) / rows, line = [];
    for (let j = 0; j <= rows; j++) { const y = y0 + w * j, a = [x0 + w * .3, y], b = [x1 - w * .3, y]; line.push(...(j & 1 ? [b, a] : [a, b])); }
    const p = outline(F, v, i, D.corners), len = line.slice(1).reduce((a, [x, y], j) => a + Math.hypot(x - line[j][0], y - line[j][1]), 0);
    g.save(); g.clip(p); g.globalAlpha = .55; g.strokeStyle = c(PARTS[q]); g.lineWidth = w * 1.5; g.lineJoin = g.lineCap = 'round'; g.setLineDash([u * len, len * 2]); g.beginPath(); line.forEach(([x, y], j) => g[j ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); g.restore();
    if (u === 1) { g.strokeStyle = '#fff'; g.lineWidth = 2.4 * F.k; g.stroke(p); return; }
    let d = u * len, j = 1; for (; j < line.length - 1; j++) { const m = Math.hypot(line[j][0] - line[j - 1][0], line[j][1] - line[j - 1][1]); if (d <= m) break; d -= m; }
    const [a, b] = [line[j - 1], line[j]], m = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = mix(a[0], b[0], cl(d / m)), y = mix(a[1], b[1], cl(d / m));
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, w * .62, 0, TAU); g.stroke();
  });
});
function strip(F, t, x) {   // the script up to now. Returns the height of the line at the playhead, null for an empty lane, -1 for many lines
  const { g, l } = F, y0 = l.y;
  g.strokeStyle = c('--line-1'); g.lineWidth = 1; g.beginPath(); for (const p of [0, 50, 100]) { const y = Math.round(y0 + F.Y(p) / F.dpr) + .5; g.moveTo(0, y); g.lineTo(F.W, y); } g.stroke();
  if (F.step < 2) return null;
  const put = (cv, a) => { g.globalAlpha = a; for (let X = x - loop(t) / D.ms * F.loop; X > -F.loop; X -= F.loop) g.drawImage(cv, X, y0, F.loop, l.h); g.globalAlpha = 1; };
  g.save(); g.beginPath(); g.rect(0, y0, x, l.h); g.clip(); if (F.step === 2) put(F.paths, 1); else if (F.reading) put(F.reading, F.step > 3 ? .3 : 1); if (F.step > 3) put(F.stroke, 1); g.restore();
  if (F.step === 2) return -1;
  const i = loop(t) / 1000 * D.fps, a = i | 0; return y0 + F.Y(F.step > 3 ? pos(t)[0] : mix(D.read[a], D.read[(a + 1) % D.frames], i - a)) / F.dpr;
}
const still = new Image();   // the frame the parts were painted on
const grip = $('.hero .grip'), readB = $('[data-pos]'); let shown = -1;
function draw(F) {
  const { g } = F; if (!F.W || !D) return;
  g.setTransform(F.dpr, 0, 0, F.dpr, 0, 0); g.clearRect(0, 0, F.W, F.H);
  const t = smooth(), f = cl(Math.floor(now / 1000 * D.fps + .01), 0, D.frames - 1), x = F.r.x + F.split * F.r.w, line = F.kind === 'wall' ? F.W - 1.5 : F.kind === 'walk' ? F.W * .72 : x, paint = F.kind === 'walk' && F.step === 1;
  if (F.split > .001) seen(F, f);
  picture(F, x, paint && still.complete && still.naturalWidth ? still : live ? video : poster);
  if (paint) painted(F);
  const y = strip(F, t, line);
  g.fillStyle = c('--highlight');
  if (F.kind === 'walk') { if (F.split > .002 && F.split < .998) g.fillRect(x - 1, F.r.y, 2, F.r.h); if (y !== null) g.fillRect(line - 1, F.l.y, 2, F.l.h); }
  else if (F.kind === 'hero') g.fillRect(cl(line - 1, 0, F.W - 2), F.r.y, 2, F.l.y + F.l.h - F.r.y);
  if (y > 0) { g.beginPath(); g.arc(line, y, 5.5 + (F.step > 3 && !video.paused ? 4 * Math.exp(-pos(t)[1] / 90) : 0), 0, TAU); g.fill(); }   // it swells as it sets a point
  if (F.kind === 'hero') {
    grip.style.transform = `translateX(${cl(x, F.r.x + 22, F.W - 22).toFixed(1)}px)`; grip.classList.toggle('l', F.split < .3); grip.classList.toggle('r', F.split > .72);
    const p = Math.round(pos(t)[0]); if (p !== shown) readB.textContent = shown = p;
  }
}

// ---- playing: one clip for all figures, so one pause for all
let last = 0, raf = 0; still.onload = () => wake();
const frame = (ms) => {
  raf = 0; const dt = Math.min(100, ms - last) / 1000; last = ms; let moving = !video.paused;
  if (!video.requestVideoFrameCallback && !video.paused) { live = true; tell(video.currentTime * 1000); }
  for (const F of figs) if (F.on) {
    F.split = calm.matches || Math.abs(F.to - F.split) < .001 ? F.to : mix(F.split, F.to, 1 - Math.exp(-dt * 7));
    if (F.kind === 'walk' && F.step === 1) F.brush = calm.matches || !want ? 1 : cl(F.brush + dt / 3.2);
    moving ||= F.split !== F.to || (F.step === 1 && F.brush < 1); draw(F);
  }
  if (moving) wake();
};
export const wake = () => { raf ||= requestAnimationFrame(frame); };
const plays = $$('[data-play]');
const go = () => {
  if (want && D && !document.hidden && figs.some((F) => F.on)) { if (!begun) { begun = true; video.currentTime = D.poster / D.fps; } video.play().then(wake, () => {}); } else video.pause();
  for (const b of plays) { b.classList.toggle('stopped', !want); b.setAttribute('aria-label', want ? 'Pause the film' : 'Play the film'); } wake();
};
/** the clip, from the frame the parts were painted on */
export const rewind = () => { if (begun && want) video.currentTime = D.still / D.fps; };
export const playing = () => want;
plays.forEach((b) => b.addEventListener('click', () => { want = !want; go(); }));
addEventListener('visibilitychange', go);

// ---- the pink line of the first screen: buttons, keys (the native range), a mouse, or a finger that moves sideways
const modes = $$('.hero [data-to]'), slide = $('.slide'), zone = $('[data-zone]'), HALF = +hero.el.dataset.split; let used = false;
const setSplit = (v, jump) => { used = true; hero.to = cl(v); if (jump) hero.split = hero.to; slide.value = Math.round(hero.to * 100); modes.forEach((b) => b.setAttribute('aria-pressed', +b.dataset.to === (hero.to < .02 ? 0 : hero.to > .98 ? 100 : Math.round(HALF * 100)))); wake(); };
modes.forEach((b) => b.addEventListener('click', () => setSplit(b.dataset.to / 100)));
slide.addEventListener('input', () => setSplit(slide.value / 100, true));
let from = null;   // a finger takes the line only after it has moved sideways; a vertical swipe is the browser's and scrolls the page
const toX = (e) => { const r = zone.getBoundingClientRect(); setSplit((e.clientX - r.left) / r.width, true); };
zone.addEventListener('pointerdown', (e) => { if (e.button) return; from = { x: e.clientX, take: e.pointerType === 'mouse' }; if (from.take) { zone.setPointerCapture(e.pointerId); toX(e); } });
zone.addEventListener('pointermove', (e) => { if (!from) return; if (!from.take && Math.abs(e.clientX - from.x) > 8) { from.take = true; zone.setPointerCapture(e.pointerId); } if (from.take) toX(e); });
for (const k of ['pointerup', 'pointercancel']) zone.addEventListener(k, () => { from = null; });

// ---- start
onTheme(() => { for (const F of figs) if (F.on) strips(F); wake(); });
(async () => {
  await later();
  const [d] = await Promise.all([load('/media/demo.json'), poster.decode().catch(() => {}), document.fonts.ready]);
  for (const s of d.shots) {
    const n = s.points.group.length, N = s.to - s.from;
    s.shapes = s.outline.map((o) => series(o, d.corners * 2)); s.measure = series(s.measure, 4); s.xy = series(s.points.xy, n * 2);
    s.gone = new Uint8Array(n * N); s.points.lost.forEach((r, j) => { for (let q = 0; q < r.length; q += 2) for (let i = 0; i < r[q + 1]; i++) s.gone[(r[q] + i) * n + j] = 1; });
  }
  d.read = series(d.read, 1); d.ms = d.frames / d.fps * 1000; S0 = d.stroke.filter(([f]) => f < d.frames).map(([f, p]) => [f / d.fps * 1000, p]); S1 = [...S0.slice(-2).map(([t, p]) => [t - d.ms, p]), ...S0, ...S0.slice(0, 2).map(([t, p]) => [t + d.ms, p])]; M1 = slopes(S1); D = d; now = d.poster / d.fps * 1000; if (figs.some((F) => F.kind === 'walk')) still.src = import.meta.resolve('/media/still.webp');
  const io = new IntersectionObserver((es) => { for (const e of es) { const F = figs.find((f) => f.el === e.target); F.on = e.isIntersecting; if (F.on) { size(F); draw(F); F.el.classList.add('drawn'); } } go(); }, { rootMargin: '80px' });
  const ro = new ResizeObserver((es) => { for (const e of es) { const F = figs.find((f) => f.el === e.target); size(F); draw(F); } });
  for (const F of figs) { io.observe(F.el); ro.observe(F.el); }
  // once, unless the visitor was faster: the line moves a little, to show that it can be moved
  if (!calm.matches && want) for (const [v, ms] of [[HALF - .2, 1400], [HALF, 2500]]) setTimeout(() => { if (!used) { hero.to = v; wake(); } }, ms);
})().catch((e) => console.error('The tracker view stays a still:', e));   // css/10-hero.css hides its buttons until it draws

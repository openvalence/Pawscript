// fusion.js: the fusion figure on the front page, drawn from a real tracking run (fusion/scenes.json, baked by the app's own
// modules). Only body parts were kept: the bake drops every genital part, the tracker's unnamed groups and its whole-scene
// signal, then runs the app's fusion (src/lib/fusion.js) on what is left. No picture from the video is in the data, only each
// part's outline, the tracked points inside it, the weights fusion gave each candidate per window and the fused stroke.
// Two scenes play in turn, each showing one thing fusion does; the caption under the stage says which.
(() => {
  const fig = document.querySelector('[data-fusion]');
  if (!fig) return;
  const stage = fig.querySelector('canvas[data-fusion-stage]');
  const laneEls = [...fig.querySelectorAll('canvas[data-fusion-lane]')];
  const titleEl = fig.querySelector('[data-fusion-title]'), textEl = fig.querySelector('[data-fusion-text]'), stepEl = fig.querySelector('[data-fusion-step]');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const P8 = globalThis.pawDraw;   // paw.js: runs, guides, head, color, ramp
  const css = (n) => P8.color(n);
  const TAU = Math.PI * 2, FADE = 450, WIN = 4000;
  const BODY = ['--series-sky', '--series-orange'];                                   // Bottom, Top
  const INK = ['--highlight', '--series-green', '--intent', '--reality', '--tx-mut']; // candidates, heaviest first
  const COPY = {
    hands: ['Hands count for less', 'Both bodies move together, and fusion gives their torso and thigh against each other about 70% of the stroke. A hand moves with the stroke too, but a hand often moves on its own, so it starts at a fifth of a body’s say and ends up near 20%.'],
    switch: ['Relative or absolute, per window', 'Fusion weighs every candidate again each 0.5 s from the last 2 s of motion. Here the top body moving in the frame reads cleanest most of the time, and for 1.5 s the two bodies against each other read better, so it switches to them and back.'],
  };
  let D = null;
  fetch('/fusion/scenes.json').then((r) => r.json()).then((d) => { D = d; prep(); refit(); kick(); }).catch(() => {});

  // per scene: its length, and the box its parts use over the whole scene, so the drawing fits the stage and holds still
  function prep() {
    const ax = D.w / D.h;
    for (const S of D.scenes) {
      S.dur = S.t[S.t.length - 1] + 1000 / S.fps;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const F of S.frames) for (const p of F.p || []) for (const [x, y] of p?.o || (p ? [p.c] : [])) { x0 = Math.min(x0, x * ax); x1 = Math.max(x1, x * ax); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      S.box = [x0, y0, x1, y1];
    }
  }
  const sceneAt = (t) => {
    let T = ((t % cycle()) + cycle()) % cycle();
    for (const [k, S] of D.scenes.entries()) { if (T < S.dur) return { k, S, t: T }; T -= S.dur; }
    return { k: 0, S: D.scenes[0], t: 0 };
  };
  const cycle = () => D.scenes.reduce((a, S) => a + S.dur, 0);

  // a frame's parts and points at scene time t: the baked frames are 15 fps (even frames), drawn in between by blending
  function frameAt(S, t) {
    const last = (S.frames.length - 1) & ~1, f = (t * S.fps) / 1000, i0 = Math.max(0, Math.min(last, Math.floor(f / 2) * 2)), i1 = Math.min(last, i0 + 2);
    const A = S.frames[i0], B = S.frames[i1].p ? S.frames[i1] : A, u = i1 > i0 ? Math.min(1, (f - i0) / (i1 - i0)) : 0;
    const mix = (a, b) => a + (b - a) * u;
    const parts = A.p.map((a, k) => {
      const b = B.p[k];
      if (!a) return null;
      if (!b) return a;
      return { c: [mix(a.c[0], b.c[0]), mix(a.c[1], b.c[1])], o: a.o && b.o && a.o.length === b.o.length ? a.o.map((q, j) => [mix(q[0], b.o[j][0]), mix(q[1], b.o[j][1])]) : a.o };
    });
    return { parts, pts: A.x, ptsB: B.x.length === A.x.length ? B.x : null, u };
  }
  // each candidate's weight at scene time t: the windows' weights, eased from one window's middle to the next
  function weightsAt(S, t) {
    const W = S.windows, mid = (w) => (w.t + w.t1) / 2;
    if (t <= mid(W[0])) return W[0].w;
    for (let k = 0; k + 1 < W.length; k++) if (t < mid(W[k + 1])) { const u = (t - mid(W[k])) / (mid(W[k + 1]) - mid(W[k])), e = u * u * (3 - 2 * u); return W[k].w.map((a, j) => a + (W[k + 1].w[j] - a) * e); }
    return W[W.length - 1].w;
  }
  const strokeAt = (S, t) => { const f = Math.max(0, Math.min(S.frames.length - 1, (t * S.fps) / 1000)), i = Math.floor(f), j = Math.min(S.frames.length - 1, i + 1), u = f - i; return (S.frames[i].f + (S.frames[j].f - S.frames[i].f) * u) / 1000; };

  // ---- drawing ----
  const fit = (el) => { const r = el.getBoundingClientRect(), dpr = devicePixelRatio || 1, g = el.getContext('2d'); el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, W: r.width, H: r.height }; };
  let SG = null, L = [];
  const refit = () => { SG = fit(stage); L = laneEls.map((el) => ({ ...fit(el), kind: el.dataset.fusionLane })); };
  const smoothPath = (g, q) => {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m0 = mid(q[q.length - 1], q[0]);
    g.beginPath(); g.moveTo(m0[0], m0[1]);
    for (let i = 0; i < q.length; i++) { const m = mid(q[i], q[(i + 1) % q.length]); g.quadraticCurveTo(q[i][0], q[i][1], m[0], m[1]); }
    g.closePath();
  };
  const mono = (g, px, w = 500) => { g.font = `${w} ${px}px "Martian Mono", ui-monospace, monospace`; };
  const partName = (S, k) => { const p = S.parts[k]; return `${p.who ? 'Top' : 'Bottom'} ${p.side ? p.side.toUpperCase() + ' ' : ''}${p.part}`; };

  function drawStage(t) {
    const { g, W, H } = SG, { k: sk, S, t: st } = sceneAt(t);
    g.clearRect(0, 0, W, H);
    g.strokeStyle = css('--line-1'); g.lineWidth = 1; g.beginPath();
    const cell = H / 7;
    for (let x = cell; x < W; x += cell) { const px = Math.round(x) + 0.5; g.moveTo(px, 0); g.lineTo(px, H); }
    for (let y = cell; y < H; y += cell) { const py = Math.round(y) + 0.5; g.moveTo(0, py); g.lineTo(W, py); }
    g.stroke();
    // fade between scenes
    const edge = Math.min(st, S.dur - st), alpha = still.matches ? 1 : Math.min(1, edge / FADE);
    g.globalAlpha = alpha;
    // the parts' box fitted into the stage's right part (the legend takes the left on wide stages)
    const wide = W >= 560, ax = D.w / D.h, [bx0, by0, bx1, by1] = S.box, padX = wide ? W * 0.36 : 12, pad = 14;
    const sc = Math.min((W - padX - pad - 34) / (bx1 - bx0), (H - 2 * pad) / (by1 - by0));
    const ox = padX + (W - padX - 34 - (bx1 - bx0) * sc) / 2 - bx0 * sc, oy = (H - (by1 - by0) * sc) / 2 - by0 * sc;
    const Xf = (x) => ox + x * ax * sc, Yf = (y) => oy + y * sc;   // baked units: frame fractions x 1000
    const F = frameAt(S, st), w = weightsAt(S, st);
    // the parts: outline (dashed and fainter for hands, feet, head and tail: the parts fusion trusts less) and points
    S.parts.forEach((P, k) => {
      const p = F.parts[k];
      if (!p) return;
      const col = css(BODY[P.who]), ext = P.role !== 'core';
      if (p.o && p.o.length >= 3) {
        smoothPath(g, p.o.map(([x, y]) => [Xf(x), Yf(y)]));
        g.fillStyle = col; g.globalAlpha = alpha * (ext ? 0.05 : 0.12); g.fill();
        g.globalAlpha = alpha * (ext ? 0.55 : 0.9); g.strokeStyle = col; g.lineWidth = ext ? 1 : 1.5; g.setLineDash(ext ? [3, 3] : []); g.stroke(); g.setLineDash([]);
      }
    });
    g.globalAlpha = alpha;
    const pts = F.pts, pB = F.ptsB;
    for (let j = 0; j < pts.length; j += 3) {
      const x = pB ? pts[j] + (pB[j] - pts[j]) * F.u : pts[j], y = pB ? pts[j + 1] + (pB[j + 1] - pts[j + 1]) * F.u : pts[j + 1];
      g.fillStyle = css(BODY[S.parts[pts[j + 2]].who]); g.beginPath(); g.arc(Xf(x), Yf(y), 1.8, 0, TAU); g.fill();
    }
    // the candidates: a pair is a line between its two sides' centers (each side its parts' centers by their share), one body
    // against the frame is a ring on that body; both drawn as thick as their weight
    const side = (list) => { let a = 0, b = 0, n = 0; for (const [k, s] of list) { const p = F.parts[k]; if (!p) continue; a += p.c[0] * s; b += p.c[1] * s; n += s; } return n ? [Xf(a / n), Yf(b / n)] : null; };
    // each part outlined in the color of the candidate that leans on it most (the candidate's weight times the part's share
    // of its side), as strongly as that
    const lean = S.parts.map(() => [0, -1]);
    S.cands.forEach((C, j) => { for (const [k, sh] of [...C.a, ...C.b]) { const v = (w[j] || 0) * sh; if (v > lean[k][0]) lean[k] = [v, j]; } });
    lean.forEach(([v, j], k) => {
      const p = F.parts[k];
      if (j < 0 || v < 0.01 || !p?.o || p.o.length < 3) return;
      smoothPath(g, p.o.map(([x, y]) => [Xf(x), Yf(y)]));
      g.strokeStyle = css(INK[j]); g.lineWidth = 1.5 + 4 * Math.min(1, v * 4); g.globalAlpha = alpha * Math.min(1, v * 6); g.stroke();
    });
    S.cands.forEach((C, j) => {
      const a = side(C.a), b = C.cam ? null : side(C.b), wt = w[j] || 0, col = css(INK[j]);
      if (!a || wt < 0.01) return;
      g.strokeStyle = col; g.lineCap = 'round';
      if (b) {
        g.lineWidth = 1 + 12 * wt; g.globalAlpha = alpha * (0.35 + 0.6 * Math.min(1, wt * 2));
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        for (const q of [a, b]) { g.globalAlpha = alpha; g.fillStyle = col; g.beginPath(); g.arc(q[0], q[1], 3 + 4 * wt, 0, TAU); g.fill(); }
      } else {
        g.lineWidth = 1 + 8 * wt; g.globalAlpha = alpha * (0.35 + 0.6 * Math.min(1, wt * 2));
        g.beginPath(); g.arc(a[0], a[1], 14 + 30 * wt, 0, TAU); g.stroke();
      }
    });
    g.globalAlpha = alpha; g.lineCap = 'butt';
    // the legend: each candidate, its live share as a bar and a number
    if (wide) {
      let y = 22;
      mono(g, 10); g.fillStyle = css('--tx-mut'); g.textBaseline = 'middle'; g.fillText('CANDIDATE · SHARE NOW', 16, y); y += 22;
      S.cands.forEach((C, j) => {
        const col = css(INK[j]), wt = w[j] || 0, bw = W * 0.36 - 40;
        mono(g, 11); g.fillStyle = css('--tx'); g.fillText(C.label, 16, y);
        g.fillStyle = css('--line-2'); g.fillRect(16, y + 10, bw, 4);
        g.fillStyle = col; g.fillRect(16, y + 10, bw * wt, 4);
        g.textAlign = 'right'; g.fillStyle = col; g.fillText(`${Math.round(wt * 100)}%`, 16 + bw, y); g.textAlign = 'left';
        y += 34;
      });
    }
    // the fused stroke on a rail at the right edge
    const rx = W - 18, top = H * 0.12, bot = H * 0.88, py = bot - strokeAt(S, st) * (bot - top);
    g.globalAlpha = 1;
    g.strokeStyle = css('--line-3'); g.lineWidth = 2; g.beginPath(); g.moveTo(rx, top); g.lineTo(rx, bot); g.stroke();
    g.fillStyle = css('--highlight'); g.shadowColor = css('--highlight'); g.shadowBlur = 12; g.fillRect(rx - 9, py - 4, 18, 8); g.shadowBlur = 0;
    // the caption follows the scene
    if (titleEl && titleEl.dataset.k !== String(sk)) {
      titleEl.dataset.k = String(sk);
      const [a, b] = COPY[S.key] || ['', ''];
      titleEl.textContent = a; if (textEl) textEl.textContent = b; if (stepEl) stepEl.textContent = `${sk + 1} / ${D.scenes.length}`;
    }
  }

  function drawLane(Ln, t) {
    const { g, W, H, kind } = Ln, { S, t: st } = sceneAt(t);
    g.clearRect(0, 0, W, H);
    const t0 = st - WIN / 2, m = Math.min(8, H * 0.15), Y = (v) => m + (1 - v) * (H - 2 * m), at = (x) => t0 + (x / W) * WIN, inside = (u) => u >= 0 && u <= S.dur - 1000 / S.fps;
    if (kind === 'share') {
      for (let x = 0; x < W; x += 2) {
        const u = at(x); if (!inside(u)) continue;
        const w = weightsAt(S, u), tot = w.reduce((a, b) => a + b, 0) || 1; let y = H;
        for (let j = 0; j < w.length; j++) { const h = (w[j] / Math.max(1, tot)) * H; g.fillStyle = css(INK[j]); g.globalAlpha = 0.85; g.fillRect(x, y - h, 2, h); y -= h; }
      }
      g.globalAlpha = 1; P8.head(g, W / 2, H);
      return;
    }
    P8.guides(g, W, Y);
    const pts = [], dt = (WIN / W) * 2;
    let prev = null;
    for (let x = 0; x <= W + 2; x += 2) {
      const u = at(x); if (!inside(u)) { if (pts.length) break; continue; }
      const v = strokeAt(S, u); pts.push([x, Y(v), prev === null ? 0 : (Math.abs(v - prev) * 100 * 1000) / dt]); prev = v;
    }
    if (pts.length > 1) P8.runs(g, pts, P8.ramp);
    P8.head(g, W / 2, H, Y(strokeAt(S, st)));
  }

  // ---- the clock runs while the figure is on screen; reduced motion holds the first scene at 3 s ----
  let start = performance.now(), raf = 0, onScreen = false, pausedAt = null;
  const now = () => (still.matches ? 3000 : pausedAt ?? performance.now() - start);
  const paint = () => { if (!D) return; if (!SG) refit(); const t = now(); drawStage(t); for (const Ln of L) drawLane(Ln, t); };
  const frame = () => { raf = 0; paint(); if (onScreen && !still.matches) raf = requestAnimationFrame(frame); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen && pausedAt !== null) { start = performance.now() - pausedAt; pausedAt = null; }
    if (!onScreen && pausedAt === null) pausedAt = performance.now() - start;
    kick();
  }).observe(fig);
  new ResizeObserver(() => { refit(); kick(); }).observe(fig);
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => setTimeout(kick, 0));
  still.addEventListener('change', kick);
})();

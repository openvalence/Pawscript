// fusion.js: the fusion figure on the front page. A drawing of how fusion behaves, made in the page from formulas: no
// video and no tracker output. Three parts move on one stroke, each covered by tracked points with the outline around
// them and a ring sized by its weight; a camera pan takes Top hips out of the frame, its weight drops to zero and the
// fused stroke carries on from the other two. The lanes under it show each part's signal, the fused one and the shares.
// The weights follow fusion's rule in spirit (src/lib/fusion.js steps 4-5): weight = how much of the part is seen,
// averaged over a 2 s window, times how clean its signal is. Reduced motion holds one frame with Top hips half out.
(() => {
  const fig = document.querySelector('[data-fusion]');
  if (!fig) return;
  const stage = fig.querySelector('canvas[data-fusion-stage]');
  const laneEls = [...fig.querySelectorAll('canvas[data-fusion-lane]')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const P8 = globalThis.pawDraw;   // paw.js: runs, guides, head, color, ramp
  const css = (n) => P8.color(n);
  const TAU = Math.PI * 2, LOOP = 14000, STILL = 6300, WIN = 8000, CAM = 5.7;
  const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = (e0, e1, x) => { const u = cl((x - e0) / (e1 - e0)); return u * u * (3 - 2 * u); };
  const wrap = (t) => ((t % LOOP) + LOOP) % LOOP;
  const noise = (t, s) => 0.5 * Math.sin(t / 97 + s * 1.3) + 0.3 * Math.sin(t / 41 + s * 2.9) + 0.2 * Math.sin(t / 17 + s * 5.1);

  // the true stroke: 0..1, about 0.8 strokes a second with the pace drifting, so turns are not evenly spaced
  const phase = (t) => (TAU * 11 * t) / LOOP + 1.1 * Math.sin((TAU * t) / LOOP) + 0.35 * Math.sin((TAU * t * 3) / LOOP);
  const stroke = (t) => 0.5 - 0.46 * Math.cos(phase(wrap(t)));
  // the camera pan: 0 at rest, 1 with the scene shifted left until Top hips is out of the frame
  const pan = (t) => { const u = wrap(t) / LOOP; return smooth(0.3, 0.42, u) * (1 - smooth(0.62, 0.74, u)); };

  // the parts, in frame units (x 0..16, y 0..9); q: how clean its signal is, amp: how far it moves with the stroke
  const PARTS = [
    { name: 'Top hips', ink: '--series-orange', r: 1.8, amp: 1.0, q: 0.95, seed: 1 },
    { name: 'Shaft', ink: '--series-green', r: 0.42, len: 3.6, amp: 1.0, q: 1.0, seed: 2 },
    { name: 'Bottom hips', ink: '--series-sky', r: 2.45, amp: 0.3, q: 0.55, seed: 3 },
  ];
  // each part's center at t, camera included
  const where = (k, t) => {
    const s = stroke(t), cam = -CAM * pan(t);
    if (k === 0) return [2.2 + 1.6 * s + cam, 4.6 + 0.12 * Math.sin(phase(wrap(t)) * 2)];
    if (k === 1) return [4.0 + 1.6 * s + 1.8 + cam, 4.6];
    return [11.9 - 0.42 * s + cam, 4.55];
  };
  // a part's points: a jittered lattice inside its shape, fixed per part (offsets from its center)
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  for (const [k, P] of PARTS.entries()) {
    const pts = [];
    if (P.len) for (let i = 0; i < 12; i++) pts.push([(i / 11 - 0.5) * P.len * 0.92 + (rnd(k * 99 + i) - 0.5) * 0.12, (rnd(k * 77 + i) - 0.5) * P.r * 1.3]);
    else for (let gy = -3; gy <= 3; gy++) for (let gx = -3; gx <= 3; gx++) {
      const x = (gx + (rnd(k * 51 + gy * 7 + gx) - 0.5) * 0.7) / 3.4, y = (gy + (rnd(k * 31 + gy * 5 + gx) - 0.5) * 0.7) / 3.4;
      if (x * x + y * y < 0.8) pts.push([x * P.r, y * P.r]);
    }
    P.pts = pts;
  }
  const pointAt = (k, j, t) => {
    const [cx, cy] = where(k, t), [ox, oy] = PARTS[k].pts[j], n = 0.05;
    return [cx + ox + n * noise(t, k * 40 + j), cy + oy + n * noise(t + 500, k * 40 + j + 7)];
  };
  // how much of a part is in the frame now (0..1), and averaged over fusion's 2 s window
  const seenNow = (k, t) => { const P = PARTS[k]; let n = 0; for (let j = 0; j < P.pts.length; j++) if (pointAt(k, j, t)[0] > 0.15) n++; return n / P.pts.length; };
  const seen = (k, t) => { let a = 0; for (let i = -4; i <= 4; i++) a += seenNow(k, t + i * 250); return a / 9; };
  // each part's signal along the stroke, turned the way fusion turns it, 0..1 (NaN while the part is out of the frame)
  const signal = (k, t) => {
    const P = PARTS[k], v = seenNow(k, t);
    if (v < 0.2) return NaN;
    return cl(stroke(t) + (0.035 / P.q + 0.06 * (1 - v)) * noise(t * 1.7, P.seed * 9));
  };
  const shares = (t) => {
    const w = PARTS.map((P, k) => seen(k, t) ** 2 * P.q * P.amp ** 0.5), tot = w.reduce((a, b) => a + b, 0) || 1;
    return w.map((x) => x / tot);
  };
  const fused = (t) => {
    const w = shares(t); let a = 0, n = 0;
    for (let k = 0; k < PARTS.length; k++) { const s = signal(k, t); if (s === s) { a += w[k] * s; n += w[k]; } }
    return n ? a / n : stroke(t);
  };

  // ---- drawing ----
  const fit = (el) => { const r = el.getBoundingClientRect(), dpr = devicePixelRatio || 1, g = el.getContext('2d'); el.width = Math.round(r.width * dpr); el.height = Math.round(r.height * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, W: r.width, H: r.height }; };
  let S = null, L = [];
  const refit = () => { S = fit(stage); L = laneEls.map((el) => ({ ...fit(el), kind: el.dataset.fusionLane })); };
  const hull = (P) => {
    const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (p.length < 3) return p;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
    for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const tag = (g, str, x, y, col) => {
    g.font = '500 11px "Martian Mono", ui-monospace, monospace';
    const w = g.measureText(str).width + 12;
    g.fillStyle = css('--bg'); g.globalAlpha = 0.86; g.fillRect(x, y - 10, w, 20); g.globalAlpha = 1;
    g.strokeStyle = col; g.lineWidth = 1; g.strokeRect(x + 0.5, y - 9.5, w - 1, 19);
    g.fillStyle = col; g.textBaseline = 'middle'; g.fillText(str, x + 6, y + 0.5);
    return w;
  };

  function drawStage(t) {
    const { g, W, H } = S, k = W / 16, X = (x) => x * k, Y = (y) => (y - 1) * (H / 7);   // the frame shows y 1..8
    g.clearRect(0, 0, W, H);
    // the frame's grid moves with the camera, so the pan reads as a pan
    const cam = -CAM * pan(t);
    g.strokeStyle = css('--line-1'); g.lineWidth = 1; g.beginPath();
    for (let x = ((cam % 1) + 1) % 1; x < 16; x += 1) { const px = Math.round(X(x)) + 0.5; g.moveTo(px, 0); g.lineTo(px, H); }
    for (let y = 2; y < 8; y++) { const py = Math.round(Y(y)) + 0.5; g.moveTo(0, py); g.lineTo(W, py); }
    g.stroke();
    const w = shares(t), rings = [];
    for (let p = PARTS.length - 1; p >= 0; p--) {
      const P = PARTS[p], col = css(P.ink), pts = P.pts.map((_, j) => pointAt(p, j, t)), vis = pts.filter((q) => q[0] > 0.15);
      // the outline around the part's visible points
      if (vis.length >= 3) {
        const h = hull(vis), pad = 0.32;
        const [cx, cy] = vis.reduce((a, q) => [a[0] + q[0] / vis.length, a[1] + q[1] / vis.length], [0, 0]);
        const q = h.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1; return [X(x + ((x - cx) / d) * pad), Y(y + ((y - cy) / d) * pad)]; });
        const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        g.beginPath();
        const m0 = mid(q[q.length - 1], q[0]); g.moveTo(m0[0], m0[1]);
        for (let i = 0; i < q.length; i++) { const m = mid(q[i], q[(i + 1) % q.length]); g.quadraticCurveTo(q[i][0], q[i][1], m[0], m[1]); }
        g.closePath();
        g.fillStyle = col; g.globalAlpha = 0.1; g.fill(); g.globalAlpha = 0.9; g.strokeStyle = col; g.lineWidth = 1.5; g.stroke(); g.globalAlpha = 1;
        rings.push({ p, x: X(cx), y: Y(cy), col });
      }
      // the points, each with a trail of its last 80 ms
      for (let j = 0; j < pts.length; j++) {
        const [x, y] = pts[j];
        if (x <= 0.15) continue;
        const [x1, y1] = pointAt(p, j, t - 80);
        g.strokeStyle = col; g.globalAlpha = 0.35; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x), Y(y)); g.stroke();
        g.globalAlpha = 1; g.fillStyle = col; g.beginPath(); g.arc(X(x), Y(y), 2.4, 0, TAU); g.fill();
      }
    }
    // a ring per part sized by its weight, with its name and share
    const small = W < 520;
    for (const { p, x, y, col } of rings) {
      const r = (8 + 34 * Math.sqrt(w[p])) * (small ? 0.6 : 1);
      g.strokeStyle = css('--bg'); g.lineWidth = 5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
      g.strokeStyle = col; g.lineWidth = 2.5; g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(x, y, 3.5, 0, TAU); g.fill();
      if (small) continue;
      const ty = PARTS[p].len ? y - r - 18 : y + r + 18;
      tag(g, `${PARTS[p].name} ${Math.round(w[p] * 100)}%`, Math.max(6, Math.min(W - 170, x - 40)), ty, col);
    }
    // the fused stroke on a rail at the frame's right edge
    const rx = W - 22, top = Y(1.5), bot = Y(7.5), py = bot - fused(t) * (bot - top);
    g.strokeStyle = css('--line-3'); g.lineWidth = 2; g.beginPath(); g.moveTo(rx, top); g.lineTo(rx, bot); g.stroke();
    g.fillStyle = css('--highlight'); g.shadowColor = css('--highlight'); g.shadowBlur = 12;
    g.fillRect(rx - 9, py - 4, 18, 8); g.shadowBlur = 0;
    if (!small) {
      g.font = '500 10px "Martian Mono", ui-monospace, monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
      g.fillText('fused', rx - 15, py); g.textAlign = 'left';
    }
  }

  function drawLane(Ln, t) {
    const { g, W, H, kind } = Ln;
    g.clearRect(0, 0, W, H);
    const t0 = t - WIN / 2, m = Math.min(8, H * 0.15), Y = (v) => m + (1 - v) * (H - 2 * m), at = (x) => t0 + (x / W) * WIN;
    if (kind === 'share') {
      for (let x = 0; x < W; x += 2) {
        const s = shares(at(x)); let y = H;
        for (let p = 0; p < PARTS.length; p++) { const h = s[p] * H; g.fillStyle = css(PARTS[p].ink); g.globalAlpha = 0.85; g.fillRect(x, y - h, 2, h); y -= h; }
      }
      g.globalAlpha = 1; P8.head(g, W / 2, H);
      return;
    }
    P8.guides(g, W, Y);
    if (kind === 'fused') {
      const pts = [], dt = (WIN / W) * 2;
      let prev = fused(at(-2));
      for (let x = 0; x <= W + 2; x += 2) { const v = fused(at(x)); pts.push([x, Y(v), (Math.abs(v - prev) * 100 * 1000) / dt]); prev = v; }
      P8.runs(g, pts, P8.ramp);
      P8.head(g, W / 2, H, Y(fused(t)));
      return;
    }
    const p = +kind;
    g.strokeStyle = css(PARTS[p].ink); g.lineWidth = 1.75; g.lineJoin = 'round'; g.beginPath();
    let on = false;
    for (let x = 0; x <= W + 2; x += 2) { const v = signal(p, at(x)); if (v !== v) { on = false; continue; } on ? g.lineTo(x, Y(v)) : g.moveTo(x, Y(v)); on = true; }
    g.stroke();
    const v = signal(p, t);
    P8.head(g, W / 2, H, v === v ? Y(v) : undefined);
  }

  // ---- the clock runs while the figure is on screen; reduced motion holds STILL ----
  let start = performance.now() - STILL, raf = 0, onScreen = false, pausedAt = null;
  const now = () => (still.matches ? STILL : pausedAt ?? performance.now() - start);
  const paint = () => { if (!S) refit(); const t = now(); drawStage(t); for (const Ln of L) drawLane(Ln, t); };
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
  kick();
})();

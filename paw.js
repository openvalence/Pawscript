// paw.js: the moving parts of pawscript.app. All of it runs off the sample project's published stroke script
// (sample/Pawscript sample.funscript, CC0, 86 points over 36 s) and one clock: the hero lane, the wordmark, the fusion
// illustration, the rail on the right and the status bar. Dragging the hero lane scrubs the clock. Reduced motion holds it
// still (scrubbing still works). The drawing pad is a demo on this page; the app's Smart stroke is separate code.
// No storage, no network.
(() => {
  const ACTS = [[0,65],[539,84],[1353,0],[2183,91],[2930,10],[3683,93],[4429,7],[5162,96],[5884,5],[6592,97],[7290,3],[7981,99],[8656,2],[9325,100],[9981,1],[10604,100],[11265,0],[11906,100],[12518,0],[13033,94],[13481,11],[14007,94],[14511,5],[15008,98],[15512,5],[16009,100],[16531,0],[16591,0],[17015,75],[17104,75],[17819,38],[18492,77],[18603,77],[19076,0],[19592,100],[20064,2],[20528,97],[20982,5],[21426,95],[21860,7],[22283,93],[22699,9],[23102,92],[23498,10],[23884,91],[24264,4],[24630,95],[25033,1],[25328,97],[25609,6],[25682,1],[26016,100],[26341,2],[26666,100],[26977,0],[27285,99],[27585,0],[27879,94],[28165,0],[28257,15],[28350,34],[28442,49],[28532,30],[28621,19],[28711,0],[28806,10],[28901,30],[28996,40],[29099,27],[29202,22],[29351,28],[29423,0],[29473,10],[29873,24],[30360,18],[30589,11],[31176,44],[31605,45],[31975,34],[32752,64],[32890,58],[33485,36],[34247,62],[35057,32],[35768,67],[35967,52]];
  const END = 36000, cl = (v) => Math.max(0, Math.min(1, v)), loop = (t) => ((t % END) + END) % END;
  // [position 0..1, speed in units/s] of a script (list of [ms, 0..100]) at t ms
  const at = (A, t) => {
    let lo = 0, hi = A.length - 1;
    if (t <= A[0][0]) return [A[0][1] / 100, 0];
    if (t >= A[hi][0]) return [A[hi][1] / 100, 0];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m][0] <= t) lo = m; else hi = m; }
    const [t0, p0] = A[lo], [t1, p1] = A[hi];
    return [(p0 + (p1 - p0) * (t - t0) / (t1 - t0)) / 100, Math.abs(p1 - p0) / (t1 - t0) * 1000];
  };
  const wobble = (t, s) => 0.06 * Math.sin(t / 190 + s * 1.7) + 0.04 * Math.sin(t / 61 + s * 4.1) + 0.03 * Math.sin(t / 23 + s);
  const clock = (ms) => `${Math.floor(ms / 60000)}:${(ms / 1000 % 60).toFixed(1).padStart(4, '0')}`;

  const root = document.documentElement, still = matchMedia('(prefers-reduced-motion: reduce)'), light = matchMedia('(prefers-color-scheme: light)');
  let css = getComputedStyle(root), tok = {};
  const color = (n) => (tok[n] ||= css.getPropertyValue(n).trim());
  const ramp = (v) => color(`--spd-${Math.min(8, (v / 45) | 0)}`);

  // the clock: base + elapsed, or the scrub position while a drag is on
  let base = 15200, start = performance.now(), scrub = null, now = base;
  const tick = (ms) => (scrub !== null ? scrub : still.matches ? base : base + (ms - start));

  // canvases
  const fit = (L) => {
    const r = L.el.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    L.W = r.width; L.H = r.height; L.el.width = Math.round(r.width * dpr); L.el.height = Math.round(r.height * dpr);
    L.g.setTransform(L.el.width / r.width, 0, 0, L.el.height / r.height, 0, 0);
  };
  const runs = (g, pts, inkAt, glow = true) => {   // a polyline in runs of one color, a soft wide pass under a sharp one
    let path = null, col = '';
    const flush = () => {
      if (!path) return;
      g.strokeStyle = col;
      if (glow) { g.globalAlpha = 0.18; g.lineWidth = 8; g.stroke(path); g.globalAlpha = 1; }
      g.lineWidth = 2.25; g.stroke(path); path = null;
    };
    g.lineJoin = g.lineCap = 'round';
    for (let k = 0; k < pts.length; k++) {
      const [x, y, v] = pts[k];
      if (x === null) { flush(); continue; }
      const c = inkAt(v);
      if (path && c !== col) { path.lineTo(x, y); flush(); }
      if (!path) { path = new Path2D(); path.moveTo(x, y); col = c; } else path.lineTo(x, y);
    }
    flush();
  };
  const guides = (g, W, Y) => {
    g.strokeStyle = color('--line-1'); g.lineWidth = 1; g.beginPath();
    for (const p of [0, 0.5, 1]) { const y = Math.round(Y(p)) + 0.5; g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
  };
  const head = (g, x, H, y) => {
    g.strokeStyle = color('--highlight'); g.globalAlpha = 0.25; g.lineWidth = 7; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    g.globalAlpha = 1; g.lineWidth = 1.5; g.stroke();
    if (y !== undefined) { g.fillStyle = color('--highlight'); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  };

  // lanes: <canvas data-lane> with data-follow (seconds shown around a fixed playhead) or data-secs (a fixed window),
  // data-ink (one token; default the speed ramp), data-amp, data-noise, data-seed, data-gap="0.38,0.66", data-points
  const lanes = [...document.querySelectorAll('canvas[data-lane]')].map((el) => ({ el, g: el.getContext('2d'), d: el.dataset, seen: false }));
  function lane(L, t) {
    const { g, W, H, d } = L;
    if (!W) return;
    g.clearRect(0, 0, W, H);
    const follow = +d.follow || 0, win = (follow || +d.secs || 20) * 1000, amp = d.amp ? +d.amp : 1, nz = +d.noise || 0, seed = +d.seed || 0;
    const [g0, g1] = (d.gap || '2,2').split(',').map(Number), m = Math.max(8, Math.min(22, H * 0.12)), Y = (p) => m + (1 - p) * (H - 2 * m);
    const t0 = follow ? t - win / 2 : 0, play = follow ? t : loop(t) % win;
    const f = (u) => { const [p, v] = at(ACTS, loop(u)); return [cl(0.5 + amp * (p - 0.5) + nz * wobble(u, seed)), amp * v]; };
    guides(g, W, Y);
    const pts = [];
    for (let x = 0; x <= W + 2; x += 2) {
      const xn = x / W, u = t0 + xn * win;
      if (xn > g0 && xn < g1) { pts.push([null]); continue; }
      const [p, v] = f(u); pts.push([x, Y(p), v]);
    }
    runs(g, pts, d.ink ? () => color(d.ink) : ramp);
    if (d.points !== undefined) {
      g.lineWidth = 1.5; g.strokeStyle = color('--tx-hi'); g.fillStyle = color('--bg');
      for (const k of [-1, 0, 1]) for (const [ta, pa] of ACTS) {
        const x = (ta + k * END - t0) / win * W;
        if (x < -4 || x > W + 4) continue;
        g.beginPath(); g.arc(x, Y(pa / 100), 3.2, 0, 7); g.fill(); g.stroke();
      }
    }
    const px = follow ? W / 2 : play / win * W;
    head(g, px, H, follow || !(px / W > g0 && px / W < g1) ? Y(f(t0 + px / W * win)[0]) : undefined);
  }

  // the wordmark letters ride the script, each 90 ms behind the one before
  const letters = [...document.querySelectorAll('.wm span')];
  // cosine between points, so a letter slows into each turn instead of reversing on a corner like the linear script does
  const ease = (t) => {
    const A = ACTS; let lo = 0, hi = A.length - 1;
    if (t <= A[0][0] || t >= A[hi][0]) return at(A, t)[0];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m][0] <= t) lo = m; else hi = m; }
    const [t0, p0] = A[lo], [t1, p1] = A[hi], f = (1 - Math.cos(Math.PI * (t - t0) / (t1 - t0))) / 2;
    return (p0 + (p1 - p0) * f) / 100;
  };
  const word = (t) => letters.forEach((el, i) => { el.style.transform = `translate3d(0, ${((0.5 - ease(loop(t - i * 90))) * 0.16).toFixed(4)}em, 0)`; });

  // readouts and pucks
  const reads = [...document.querySelectorAll('[data-read]')], pucks = [...document.querySelectorAll('[data-puck]')];
  let lastRead = 0;
  const readout = (t, ms) => {
    const [p, v] = at(ACTS, loop(t));
    for (const el of pucks) el.style.top = `${((1 - p) * 100).toFixed(2)}%`;
    if (!still.matches && ms - lastRead < 90) return;
    lastRead = ms;
    const val = { t: clock(loop(t)), p: Math.round(p * 100), v: Math.round(v) };
    for (const el of reads) el.textContent = val[el.dataset.read];
  };

  // the drawing pad: draw left to right across 8 s; the line is simplified (Ramer-Douglas-Peucker, 3 px) into points
  const padEl = document.querySelector('canvas[data-draw]');
  const pad = padEl && { el: padEl, g: padEl.getContext('2d'), seen: false, raw: null, A: ACTS.filter(([t]) => t >= 18603 && t <= 26666).map(([t, p]) => [t - 18603, p]) };
  const PAD_MS = 8000;
  const rdp = (P, eps) => {
    if (P.length < 3) return P;
    const [ax, ay] = P[0], [bx, by] = P[P.length - 1], L = Math.hypot(bx - ax, by - ay) || 1;
    let worst = 0, k = 0;
    for (let i = 1; i < P.length - 1; i++) { const d = Math.abs((by - ay) * P[i][0] - (bx - ax) * P[i][1] + bx * ay - by * ax) / L; if (d > worst) { worst = d; k = i; } }
    return worst > eps ? [...rdp(P.slice(0, k + 1), eps).slice(0, -1), ...rdp(P.slice(k), eps)] : [P[0], P[P.length - 1]];
  };
  const padY = (H) => { const m = 18; return [(p) => m + (1 - p) * (H - 2 * m), (y) => cl(1 - (y - m) / (H - 2 * m))]; };
  function drawPad(t) {
    const { g, W, H, A, raw } = pad;
    if (!W) return;
    const [Y] = padY(H), X = (ms) => ms / PAD_MS * W;
    g.clearRect(0, 0, W, H);
    guides(g, W, Y);
    if (raw) { runs(g, raw.map(([x, y]) => [x, y, 0]), () => color('--highlight'), false); return; }
    const pts = [];
    for (let i = 0; i < A.length; i++) {
      const v = i ? Math.abs(A[i][1] - A[i - 1][1]) / Math.max(1, A[i][0] - A[i - 1][0]) * 1000 : 0;
      if (i) pts.push([X(A[i - 1][0]), Y(A[i - 1][1] / 100), v], [X(A[i][0]), Y(A[i][1] / 100), v], [null]);
    }
    runs(g, pts, ramp);
    g.lineWidth = 1.5; g.strokeStyle = color('--tx-hi'); g.fillStyle = color('--bg');
    for (const [ta, pa] of A) { g.beginPath(); g.arc(X(ta), Y(pa / 100), 3.2, 0, 7); g.fill(); g.stroke(); }
    const dur = A[A.length - 1][0], u = dur ? ((t % dur) + dur) % dur : 0, [p] = at(A, u);
    head(g, X(u), H, Y(p));
    pad.puck.style.top = `${((1 - p) * 100).toFixed(2)}%`;
  }
  const padInfo = () => {
    const A = pad.A; let top = 0;
    for (let i = 1; i < A.length; i++) top = Math.max(top, Math.abs(A[i][1] - A[i - 1][1]) / Math.max(1, A[i][0] - A[i - 1][0]) * 1000);
    pad.info.textContent = `${A.length} points · top speed ${Math.round(top)} u/s · ${(A[A.length - 1][0] / 1000).toFixed(1)} s`;
  };
  if (pad) {
    pad.puck = padEl.parentElement.querySelector('.puck');
    pad.info = padEl.closest('.panel').querySelector('[data-pad-info]');
    const xy = (e) => { const r = padEl.getBoundingClientRect(); return [cl((e.clientX - r.left) / r.width) * r.width, e.clientY - r.top]; };
    padEl.addEventListener('pointerdown', (e) => { padEl.setPointerCapture(e.pointerId); pad.raw = [xy(e)]; drawPad(now); });
    padEl.addEventListener('pointermove', (e) => {
      if (!pad.raw) return;
      const q = xy(e), last = pad.raw[pad.raw.length - 1];
      if (q[0] > last[0]) { pad.raw.push(q); drawPad(now); }
    });
    const done = () => {
      if (!pad.raw) return;
      const [, toP] = padY(pad.H), P = rdp(pad.raw, 3);
      pad.raw = null;
      if (P.length >= 2 && P[P.length - 1][0] - P[0][0] > 20) {
        const x0 = P[0][0];
        pad.A = P.map(([x, y]) => [Math.round((x - x0) / pad.W * PAD_MS), Math.round(toP(y) * 100)]).filter((q, i, a) => !i || q[0] > a[i - 1][0]);
        padInfo();
      }
      drawPad(now);
    };
    padEl.addEventListener('pointerup', done); padEl.addEventListener('pointercancel', done);
    padInfo();
  }

  // dragging the hero lane scrubs the clock
  for (const L of lanes.filter((l) => l.d.scrub !== undefined)) {
    let x0 = 0;
    L.el.addEventListener('pointerdown', (e) => { L.el.setPointerCapture(e.pointerId); x0 = e.clientX; scrub = now; });
    L.el.addEventListener('pointermove', (e) => {
      if (scrub === null) return;
      scrub -= (e.clientX - x0) / L.W * (+L.d.follow || 12) * 1000; x0 = e.clientX;
      if (still.matches) paint(performance.now());
    });
    const up = () => { if (scrub === null) return; base = scrub; start = performance.now(); scrub = null; kick(); };
    L.el.addEventListener('pointerup', up); L.el.addEventListener('pointercancel', up);
  }

  // the section numbers on the rail light up with the section in view
  const ticks = [...document.querySelectorAll('.side nav a')];
  if (ticks.length) {
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) for (const a of ticks) a.classList.toggle('on', a.hash === `#${e.target.id}`);
    }, { rootMargin: '-45% 0px -50% 0px' });
    for (const a of ticks) { const s = document.getElementById(a.hash.slice(1)); if (s) io.observe(s.closest('section') || s); }
  }

  // the glow leans away from the pointer
  addEventListener('pointermove', (e) => {
    if (still.matches) return;
    root.style.setProperty('--mx', (e.clientX / innerWidth).toFixed(3));
    root.style.setProperty('--my', (e.clientY / innerHeight).toFixed(3));
  }, { passive: true });

  function paint(ms) {
    now = tick(ms);
    for (const L of lanes) if (L.seen) lane(L, now);
    if (pad && pad.seen) drawPad(now);
    word(now); readout(now, ms);
  }
  let raf = 0;
  const frame = (ms) => { raf = 0; paint(ms); if (!still.matches) raf = requestAnimationFrame(frame); };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  const all = pad ? [...lanes, pad] : lanes;
  const vis = new IntersectionObserver((es) => { for (const e of es) { const L = all.find((l) => l.el === e.target); if (L) L.seen = e.isIntersecting; } kick(); });
  const ro = new ResizeObserver(() => { for (const L of all) fit(L); kick(); });
  for (const L of all) { fit(L); vis.observe(L.el); ro.observe(L.el); }
  const recolor = () => { css = getComputedStyle(root); tok = {}; kick(); };
  light.addEventListener('change', recolor);
  still.addEventListener('change', () => { base = now; start = performance.now(); kick(); });
  kick();
})();

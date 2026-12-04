// dither.js: Pawscript's dither identity on the site (the app's src/ui/kit/dither-fx.js, paw-rcjp, ported small).
// The rule: a cell is on when its coverage V > T, with T = a * wave + (1 - a) * Bayer4. V holds still; only T moves, so a
// frozen frame is a still dither and the motion is only cells flipping. Cells are on or off in full ink, never blended.
// Pitch: at least 2 device px, whole device px. Reduced motion freezes T. No storage, no network.
//
// <canvas data-dither> inside a sized box draws a lane of the sample project's published script (sample/Pawscript
// sample.funscript, CC0): the area under the stroke, inked by speed (data-ink="speed", the app's --spd-0..8 ramp) or
// one token (data-ink="--series-sky"). data-amp scales the stroke about 50, data-noise adds a wobble (data-seed),
// data-gap="0.3,0.55" leaves a span empty (a part out of frame), data-secs fixes the window, data-cell the css px pitch.
(() => {
  const ACTS = [[0,65],[539,84],[1353,0],[2183,91],[2930,10],[3683,93],[4429,7],[5162,96],[5884,5],[6592,97],[7290,3],[7981,99],[8656,2],[9325,100],[9981,1],[10604,100],[11265,0],[11906,100],[12518,0],[13033,94],[13481,11],[14007,94],[14511,5],[15008,98],[15512,5],[16009,100],[16531,0],[16591,0],[17015,75],[17104,75],[17819,38],[18492,77],[18603,77],[19076,0],[19592,100],[20064,2],[20528,97],[20982,5],[21426,95],[21860,7],[22283,93],[22699,9],[23102,92],[23498,10],[23884,91],[24264,4],[24630,95],[25033,1],[25328,97],[25609,6],[25682,1],[26016,100],[26341,2],[26666,100],[26977,0],[27285,99],[27585,0],[27879,94],[28165,0],[28257,15],[28350,34],[28442,49],[28532,30],[28621,19],[28711,0],[28806,10],[28901,30],[28996,40],[29099,27],[29202,22],[29351,28],[29423,0],[29473,10],[29873,24],[30360,18],[30589,11],[31176,44],[31605,45],[31975,34],[32752,64],[32890,58],[33485,36],[34247,62],[35057,32],[35768,67],[35967,52]];
  const BF = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
  const TAU = Math.PI * 2, cl = (v) => Math.max(0, Math.min(1, v));
  // [position 0..1, speed in units/s] of the script at t ms
  const seg = (t) => {
    let lo = 0, hi = ACTS.length - 1;
    if (t <= ACTS[0][0]) return [ACTS[0][1] / 100, 0];
    if (t >= ACTS[hi][0]) return [ACTS[hi][1] / 100, 0];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ACTS[m][0] <= t) lo = m; else hi = m; }
    const [t0, p0] = ACTS[lo], [t1, p1] = ACTS[hi];
    return [(p0 + (p1 - p0) * (t - t0) / (t1 - t0)) / 100, Math.abs(p1 - p0) / (t1 - t0) * 1000];
  };
  const wobble = (t, s) => 0.06 * Math.sin(t / 190 + s * 1.7) + 0.04 * Math.sin(t / 61 + s * 4.1) + 0.03 * Math.sin(t / 23 + s);
  const mm = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

  const still = matchMedia('(prefers-reduced-motion: reduce)'), light = matchMedia('(prefers-color-scheme: light)');
  const rgb = (el, css) => { el.style.color = css; const c = getComputedStyle(el).color.match(/[\d.]+/g).map(Number); el.style.color = ''; return c; };
  const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

  const ink = (f) => {
    const d = f.el.dataset, names = d.ink === 'speed' ? [...Array(9)].map((_, k) => `--spd-${k}`) : [d.ink || '--reality'];
    f.pal = Uint32Array.from(['--line-3', ...names], (n) => pack(rgb(f.el, `var(${n})`)));
  };

  function setup(f) {
    const el = f.el, box = el.parentElement, W = box.clientWidth, H = box.clientHeight, d = el.dataset;
    if (!W || !H) return false;
    const dpr = devicePixelRatio || 1, cd = Math.max(2, Math.round((+d.cell || 3) * dpr));
    const nx = Math.ceil(W * dpr / cd), ny = Math.ceil(H * dpr / cd), step = cd / dpr;
    el.width = nx * cd; el.height = ny * cd;
    el.style.width = `${nx * step}px`; el.style.height = `${ny * step}px`;
    f.off.width = nx; f.off.height = ny;
    f.img = f.og.createImageData(nx, ny); f.px = new Uint32Array(f.img.data.buffer);
    f.nx = nx; f.ny = ny; f.cd = cd; f.step = step;
    const secs = +d.secs || Math.min(36, Math.max(12, W / 30)), amp = d.amp ? +d.amp : 1, nz = +d.noise || 0, seed = +d.seed || 0;
    const [g0, g1] = (d.gap || '2,2').split(',').map(Number), m = Math.min(8, H * 0.1), h = H - 2 * m, speed = d.ink === 'speed';
    const V = (f.V = new Float32Array(nx * ny)), K = (f.K = new Uint8Array(nx * ny));
    for (let i = 0; i < nx; i++) {
      const xn = (i + 0.5) * step / W, t = xn * secs * 1000;
      if (xn > g0 && xn < g1) continue;   // out of frame: no cells at all
      const [p0, v] = seg(t), p = cl(0.5 + amp * (p0 - 0.5) + nz * wobble(t, seed)), k = speed ? 1 + Math.min(8, (v / 45) | 0) : 1;
      const tilt = Math.hypot(1, amp * v / 100 * h * secs / W);   // vertical px to px across the stroke on a steep side
      for (let j = 0; j < ny; j++) {
        const q = j * nx + i, dd = (p - (1 - ((j + 0.5) * step - m) / h)) * h / tilt;   // px under the stroke
        if (dd > 0) { V[q] = 0.12 + 0.88 * Math.exp(-dd / 3); K[q] = k; } else V[q] = 0.05;
      }
    }
    const ruler = box.parentElement.querySelector('.ruler');
    if (ruler) ruler.replaceChildren(...[0, 1, 2, 3, 4].map((k) => Object.assign(document.createElement('span'), { textContent: mm(secs * k / 4) })));
    return true;
  }

  function draw(f, t) {
    if (!f.V) return;
    const { nx, ny, step, V, K, px, pal } = f, a = +(f.el.dataset.a || 0.22);
    for (let j = 0; j < ny; j++) {
      const y = (j + 0.5) * step, r = (j & 3) * 4;
      for (let i = 0; i < nx; i++) {
        const q = j * nx + i, x = (i + 0.5) * step;
        const T = a * (0.5 + 0.5 * Math.cos(TAU * (x / 160 - y / 256 - t / 2000))) + (1 - a) * BF[r + (i & 3)];
        px[q] = V[q] > T ? pal[K[q]] : 0;
      }
    }
    f.og.putImageData(f.img, 0, 0);
    f.g.clearRect(0, 0, f.el.width, f.el.height);
    f.g.imageSmoothingEnabled = false;
    f.g.drawImage(f.off, 0, 0, nx * f.cd, ny * f.cd);
  }

  // one clock for every field, about 30 frames a second, only while a field is on screen and motion is allowed
  const fields = [];
  let raf = 0, t0 = 0, last = -1e9;
  const tick = (now) => {
    raf = 0;
    if (still.matches) return;
    const live = fields.filter((f) => f.seen);
    if (!live.length) return;
    raf = requestAnimationFrame(tick);
    if (now - last < 33) return;
    last = now; t0 ||= now;
    for (const f of live) draw(f, now - t0);
  };
  const kick = () => { if (!raf && !still.matches) raf = requestAnimationFrame(tick); };
  const redraw = (f) => draw(f, still.matches || !t0 ? 0 : last - t0);

  const io = new IntersectionObserver((es) => { for (const e of es) { const f = fields.find((g) => g.el === e.target); if (f) f.seen = e.isIntersecting; } kick(); });
  const ro = new ResizeObserver((es) => { for (const e of es) { const f = fields.find((g) => g.el.parentElement === e.target); if (f && setup(f)) redraw(f); } });
  for (const el of document.querySelectorAll('canvas[data-dither]')) {
    const off = document.createElement('canvas'), f = { el, g: el.getContext('2d'), off, og: off.getContext('2d'), seen: false };
    fields.push(f); ink(f);
    ro.observe(el.parentElement); io.observe(el);
  }
  light.addEventListener('change', () => { for (const f of fields) { ink(f); redraw(f); } });
  still.addEventListener('change', () => { for (const f of fields) redraw(f); kick(); });
})();

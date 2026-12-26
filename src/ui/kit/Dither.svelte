<!--
  Dither: a fill made of cells (dither-fx.js ditherRect), as an element. It covers its positioned parent, under the text (put it
  first), takes no pointer and is one still picture: it draws when `v`, its size, the theme or the setting changes, and never
  while hidden. `v` (a number, or a few) is what drives it and settles over `settle` ms; reduced motion and settle={0} jump.
  `from`: where v starts when the fill is made by a change (a segment just picked); without it, it is made at v.
  cov: (x, y, w, h, v) -> 0..1, how many cells are lit at a cell's center, css px. Without it, v itself everywhere.
  With Dither fills off it is not displayed: the host shows its flat fill under :root[data-dither='off'].
  <Dither v={share} cov={(x, y, w, h, v) => (x < v * w ? 0.4 : 0)} ink="var(--accent)" />
-->
<script module>
  import { ditherRect, onFrame, reducedAt, watchLook, colorAt } from './dither-fx.js';
  import { observeDevice, deviceSize } from './device-size.js';

  // one of each observer for every fill in the window
  const live = new Map();   // canvas -> its { size, seen, look, draw }
  let ro, io;
  // apart from join: made in there, their callbacks would hold the first fill's canvas for good, and with it its closed document
  function observe() {
    // the canvas's exact device pixels, at any scale: its cells never land between two
    ro = new ResizeObserver((es) => { for (const e of es) {
      const [w, h] = deviceSize(e), r = e.contentRect, k = window.devicePixelRatio || 1;
      // an emulated scale (a test browser) is not in the device box: the css size times the scale then
      const px = (dev, css) => (Math.abs(dev - css * k) < 1.5 ? dev : Math.round(css * k));
      live.get(e.target)?.size(px(w, r.width), px(h, r.height));
    } });
    io = new IntersectionObserver((es) => { for (const e of es) live.get(e.target)?.seen(e.isIntersecting); });
    watchLook(() => { for (const m of live.values()) m.look(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const m of live.values()) m.draw(); });
  }
  function join(el, me) {
    if (!ro) observe();
    live.set(el, me);
    observeDevice(ro, el);
    io.observe(el);
    return () => { live.delete(el); ro.unobserve(el); io.unobserve(el); };
  }
</script>

<script>
  import { untrack } from 'svelte';

  let { v = 0, from: first, cov, ink = 'var(--accent)', settle = 140, class: cls = '', ...rest } = $props();

  let cv = $state();
  let W = 0, H = 0, on = true, stale = true, color = '', still = false;
  let cur = null, from = null, to = null, at = 0, off = null;   // cur eases from -> to since `at`
  const list = (x) => (Array.isArray(x) ? x : [x]);

  function draw() {
    if (!stale || !W || !H || !on || document.hidden || !cur) return;
    stale = false;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'), dpr = window.devicePixelRatio || 1, w = W / dpr, h = H / dpr, val = Array.isArray(v) ? cur : cur[0];
    g.clearRect(0, 0, W, H);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    ditherRect(g, 0, 0, w, h, cov ? (x, y) => cov(x, y, w, h, val) : val, color);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  const redraw = () => { stale = true; draw(); };
  const stop = () => { off?.(); off = null; };
  function step() {
    const k = Math.min(1, (performance.now() - at) / settle), e = 1 - (1 - k) ** 3;
    cur = to.map((b, i) => from[i] + (b - from[i]) * e);
    if (k === 1) stop();
    redraw();
  }

  $effect(() => {
    const look = () => { color = colorAt(cv, ink); still = reducedAt(cv); redraw(); };
    const leave = join(cv, { look, draw, size: (w, h) => { W = w; H = h; redraw(); }, seen: (s) => { on = s; draw(); } });
    look();
    return () => { stop(); leave(); };
  });
  $effect(() => {
    if (!cur && first != null) { cur = to = list(untrack(() => first)); }
    const next = list(v), jump = !cur || cur.length !== next.length || still || !settle || !on || (!W && first == null) || document.hidden;
    cov;
    if (to && next.length === to.length && next.every((x, i) => x === to[i])) { redraw(); return; }
    to = next;
    if (jump) { stop(); cur = next; redraw(); return; }
    from = cur; at = performance.now();
    off ??= onFrame(step);
  });
</script>

<canvas bind:this={cv} class="k-dither {cls}" aria-hidden="true" {...rest}></canvas>

<style>
  .k-dither { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  :global(:root[data-dither='off']) .k-dither { display: none; }
</style>

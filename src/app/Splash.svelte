<!--
  Splash (paw-rcjp): the loading screen. The raster logo, crisp at whole device px, in the middle of a low-contrast
  ordered-dither field (dither-fx.js splashCells) that grows with `progress` (0..1, or a function read every frame).
  Reduced motion freezes the threshold.
-->
<script>
  import { onMount } from 'svelte';
  import { splashCells, reducedAt, watchLook, colorAt } from '../ui/kit/dither-fx.js';
  import logoBig from '../../src-tauri/icons/icon.png';
  import logoSmall from '../../src-tauri/icons/128x128@2x.png';

  let { progress = 0 } = $props();
  let cv = $state();

  onMount(() => {
    const el = cv, g = el.getContext('2d'), img = new Image(), off = document.createElement('canvas'), og = off.getContext('2d');
    let W = 0, H = 0, dpr = 1, res = null, data = null, pal = null, still = false, raf = 0, last = -1e9, gap = 40, drawnP = -1, gone = false;
    const prog = () => +(typeof progress === 'function' ? progress() : progress) || 0;
    const rgb = (css) => colorAt(el, css).match(/[\d.]+/g).slice(0, 3).map(Number);
    const mixTo = (c, b, k) => c.map((v, i) => Math.round(v + (b[i] - v) * k));
    const pack = ([r, gg, b]) => ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0;
    const restyle = () => {
      // inks: dim and lit, each in four hues from violet (far) through blue to pink (near the logo, late in the load), all near the ground
      const bg = rgb('var(--bg)'), v = rgb('var(--intent)'), r = rgb('var(--reality)'), hues = [v, mixTo(v, r, 0.5), r, rgb('var(--highlight)')];
      pal = new Uint32Array([pack(bg), ...hues.map((c) => pack(mixTo(c, bg, 0.88))), ...hues.map((c) => pack(mixTo(c, bg, 0.76)))]);
      still = reducedAt(el); drawnP = -1;
    };
    const size = () => {
      dpr = window.devicePixelRatio || 1; W = innerWidth; H = innerHeight;
      el.width = Math.round(W * dpr); el.height = Math.round(H * dpr); drawnP = -1;
      const src = W >= 2000 ? logoBig : logoSmall;
      if (!img.src.endsWith(src)) img.src = src;
    };
    const draw = (t) => {
      const p = prog();
      if (still && Math.abs(p - drawnP) < 0.005) return;   // frozen: only the load grows the field
      res = splashCells(W, H, dpr, t, p, img.naturalWidth / dpr / 2, still, res);
      if (!data || data.width !== res.nx || data.height !== res.ny) { off.width = res.nx; off.height = res.ny; data = og.createImageData(res.nx, res.ny); }
      const px = new Uint32Array(data.data.buffer), cells = res.cells;
      for (let k = 0; k < cells.length; k++) px[k] = pal[cells[k]];
      og.putImageData(data, 0, 0);
      g.imageSmoothingEnabled = false;
      g.drawImage(off, 0, 0, res.nx * res.cd, res.ny * res.cd);
      if (img.complete && img.naturalWidth) g.drawImage(img, Math.round((W * dpr - img.naturalWidth) / 2), Math.round((H * dpr - img.naturalHeight) / 2));
      drawnP = p;
    };
    let t0 = 0;
    const frame = (now) => {
      if (gone) return;
      raf = requestAnimationFrame(frame);
      if (now - last < gap) return;
      t0 ||= now; last = now;
      const a = performance.now();
      draw(now - t0);
      gap = Math.max(40, 4 * (performance.now() - a));   // the field moves slowly: never more than a quarter of the main thread
    };
    img.onload = () => { drawnP = -1; };
    size(); restyle();
    raf = requestAnimationFrame(frame);
    addEventListener('resize', size);
    const unwatch = watchLook(restyle);
    return () => { gone = true; cancelAnimationFrame(raf); removeEventListener('resize', size); unwatch(); };
  });
</script>

<div class="splash" data-testid="splash"><canvas bind:this={cv} aria-hidden="true"></canvas></div>

<style>
  .splash { position: fixed; inset: 0; background: var(--bg); overflow: hidden; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
</style>

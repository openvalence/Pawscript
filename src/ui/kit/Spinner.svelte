<!--
  Spinner: the busy indicator. Under ARC_BELOW px (dither-fx.js) a 1.5px arc turning over a faint track, in currentColor,
  static under reduced motion (the duration is a --t-* token, which reduced motion zeroes). From ARC_BELOW px, two
  dithered masses sharing one body (dither-fx.js pairCells, paw-rcjp): cells on or off in full-strength ink, 4 css px
  each, crisp in device px. treatment: 'hues' (mass A in `color`, B in --highlight) or 'mesh' (both in `color`, B half
  density); left empty, the size picks it (dither-fx.js BUSY). The masses animate only while on screen; reduced motion
  shows a still frame. label='' makes it decorative (inside a busy button).
  <Spinner />  <Spinner size={12} label="" />  <Spinner size={48} color="var(--ok)" />
-->
<script>
  import { pairCells, busyTreatment, onFrame, reducedAt, watchLook, colorAt, ARC_BELOW } from './dither-fx.js';

  let { size = 16, label = 'Loading', treatment = '', color = 'var(--reality)', class: cls = '', ...rest } = $props();
  const arc = $derived(size < ARC_BELOW);
  const c = $derived(size / 2);
  const r = $derived((size - 1.5) / 2);
  const len = $derived(2 * Math.PI * r);
  let cv = $state();

  $effect(() => {
    const n = size, kind = treatment || busyTreatment(n), ink = color, el = cv;
    if (!el) return;
    const dpr = window.devicePixelRatio || 1, g = el.getContext('2d');
    el.width = el.height = Math.round(n * dpr);
    let inks, still, seen = false, off = null;
    const draw = (t) => {
      const { n: m, cd, cells } = pairCells(n, dpr, t, kind, still);
      g.clearRect(0, 0, el.width, el.height);
      for (let k = 1; k <= 2; k++) {
        g.fillStyle = inks[k - 1];
        for (let q = 0; q < cells.length; q++) if (cells[q] === k) g.fillRect((q % m) * cd, ((q / m) | 0) * cd, cd, cd);
      }
    };
    const run = () => { off?.(); off = null; if (!still && seen) off = onFrame(draw); else draw(0); };
    const restyle = () => { const a = colorAt(el, ink); inks = [a, kind === 'mesh' ? a : colorAt(el, 'var(--highlight)')]; still = reducedAt(el); run(); };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    restyle();
    io.observe(el);
    const unwatch = watchLook(restyle);
    return () => { off?.(); io.disconnect(); unwatch(); };
  });
</script>

{#if arc}
  <svg
    class="k-spinner {cls}"
    width={size}
    height={size}
    viewBox="0 0 {size} {size}"
    role={label ? 'img' : undefined}
    aria-label={label || undefined}
    aria-hidden={label ? undefined : 'true'}
    focusable="false"
    {...rest}
  >
    <circle class="kit-spinner-track" cx={c} cy={c} {r} />
    <circle class="kit-spinner-arc" cx={c} cy={c} {r} stroke-dasharray="{len * 0.3} {len}" transform="rotate(-90 {c} {c})" />
  </svg>
{:else}
  <canvas
    bind:this={cv}
    class="k-spinner kit-spinner-dither {cls}"
    style:width="{size}px"
    style:height="{size}px"
    role={label ? 'img' : undefined}
    aria-label={label || undefined}
    aria-hidden={label ? undefined : 'true'}
    {...rest}
  ></canvas>
{/if}

<style>
  .k-spinner {
    flex: none; display: block;
    animation: spin calc(var(--t-slow) * 2.5) linear infinite;
  }
  circle { fill: none; stroke: currentColor; stroke-width: 1.5; }
  .kit-spinner-track { opacity: .2; }
  .kit-spinner-arc { stroke-linecap: round; }
  /* in thirds: Linux (WebKit) turns on the graphics card by blending the two ends, and a whole turn ends where it starts */
  @keyframes spin { 33.33% { rotate: 120deg; } 66.67% { rotate: 240deg; } to { rotate: 360deg; } }
  .kit-spinner-dither { animation: none; image-rendering: pixelated; }
</style>

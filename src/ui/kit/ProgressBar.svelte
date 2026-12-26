<!--
  ProgressBar: the live progress bar (paw-rcjp, mockup v8-bar). value 0..1, or null for indeterminate. A canvas of 4 css px
  cells, on or off (dither-progress.js barCells): the fill grows with the value, its front denser and boiling; reaching 1 pulses
  once; a drop to a lower value (the next stage) drains the old fill. Indeterminate is a held field with no front. The wave runs
  only while something is in progress, on screen and in a visible window (25 fps at most); 0 and a finished 1 are still, and
  reduced motion draws one still frame per value. `label` and `showValue` add a row above the track.
  <ProgressBar value={done / total} label="Exporting funscript" showValue />  <ProgressBar value={null} label="Analyzing video" />
-->
<script>
  import { clamp } from './math.js';
  import { reducedAt, watchLook, colorAt } from './dither-fx.js';
  import { barLife, setValue, advance, barPhase, barActive, barCells, paintCells, mixRgb, frameLoop } from './dither-progress.js';

  let { value = null, tone = 'accent', label = '', showValue = false, class: cls = '', ...rest } = $props();

  const ind = $derived(value == null || !Number.isFinite(value));
  const v = $derived(ind ? 0 : clamp(value, 0, 1));
  const pct = $derived(Math.round(v * 100));

  let cv = $state(), tw = $state(0), th = $state(0);
  const life = barLife();
  let inks = null, still = false, seen = false, prev = null, sync = () => {};
  const now = () => performance.now();

  function draw(t) {
    const el = cv;
    if (!el || !inks || !(tw > 0) || !(th > 0)) return;
    const dpr = window.devicePixelRatio || 1, W = Math.round(tw * dpr), H = Math.round(th * dpr);
    if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
    const g = el.getContext('2d');
    g.clearRect(0, 0, W, H);
    prev = barCells(tw, th, dpr, still ? 0 : t, barPhase(life, t), prev);
    paintCells(g, prev, inks);
  }
  const loop = frameLoop((t) => { advance(life, t, still); draw(t); return !still && seen && !document.hidden && barActive(life, t); });

  $effect(() => {
    const el = cv;
    if (!el) return;
    tone;
    const restyle = () => { const c = colorAt(el, 'var(--c)'); inks = [colorAt(el, 'var(--line-4)'), c, mixRgb(c, colorAt(el, 'var(--tx-hi)'), 0.55)]; still = reducedAt(el); sync(); };
    sync = () => { const t = now(); advance(life, t, still); if (!still && seen && !document.hidden && barActive(life, t)) loop.kick(); else { loop.stop(); draw(t); } };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); });
    const vis = () => sync();
    io.observe(el);
    document.addEventListener('visibilitychange', vis);
    const unwatch = watchLook(restyle);
    restyle();
    return () => { loop.stop(); io.disconnect(); document.removeEventListener('visibilitychange', vis); unwatch(); sync = () => {}; };
  });
  $effect(() => { setValue(life, ind ? null : v, now()); sync(); });
  $effect(() => { tw; th; sync(); });
</script>

<div
  class="k-progress-bar kit-progress-bar-t-{tone} {cls}"
  class:kit-progress-bar-ind={ind}
  role="progressbar"
  aria-label={label || undefined}
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={ind ? undefined : pct}
  {...rest}
>
  {#if label || (showValue && !ind)}
    <div class="kit-progress-bar-head">
      <span class="kit-progress-bar-label">{label}</span>
      {#if showValue && !ind}<span class="kit-progress-bar-val k-num">{pct}%</span>{/if}
    </div>
  {/if}
  <div class="kit-progress-bar-track" bind:clientWidth={tw} bind:clientHeight={th}><canvas bind:this={cv} aria-hidden="true"></canvas></div>
</div>

<style>
  .k-progress-bar { --c: var(--accent); display: flex; flex-direction: column; gap: var(--space-2); width: 100%; min-width: 0; }
  .kit-progress-bar-t-neutral { --c: var(--tx-mut); }
  .kit-progress-bar-t-ok { --c: var(--ok); }
  .kit-progress-bar-t-warn { --c: var(--warn); }
  .kit-progress-bar-t-bad { --c: var(--bad); }
  .kit-progress-bar-t-info { --c: var(--info); }

  .kit-progress-bar-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-4); font-size: var(--fs-2); line-height: var(--lh-tight); }
  .kit-progress-bar-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--tx-mut); }
  .kit-progress-bar-val { flex: none; color: var(--tx-val); }

  /* Fixed height whatever the state: nothing reflows when progress starts or ends. */
  .kit-progress-bar-track { position: relative; flex: none; height: var(--space-6); box-sizing: border-box; overflow: hidden; background: var(--bg-sunken); border: var(--bw) solid var(--line-2); border-radius: var(--radius); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; image-rendering: pixelated; }
</style>

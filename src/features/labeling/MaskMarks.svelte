<!--
  MaskMarks: a map's region lines over a picture in the mask chain's picture window (heat.js normView edge and ants). Edge: the
  traced contour as a dark wide line under a white thin one (reads on dark and bright pictures; a nested section's thin line in
  its own color). Marching ants: white dashes over a dark line, only the dash offset animated (CSS: the chain and the map never
  rerun per frame); `paused` and a hidden document stop them. style: the picture's own size and transform (as its canvas).
-->
<script>
  import { offPaint, newest } from './chainworker.js';

  let { map, inner = null, innerColor = '', edge = false, ants = false, paused = false, style = '' } = $props();
  let line = $state.raw(null);   // {map (whose cells the paths are in), d, di}
  const show = newest((x) => { line = x; });
  $effect(() => {
    const m = map, s = inner?.map;
    show(m && (edge || ants) ? Promise.all([offPaint('contour', m), s ? offPaint('contour', s) : '']).then(([d, di]) => ({ map: m, d, di })) : null);
  });
  const d = $derived(line?.d || ''), di = $derived(line?.di || '');
  let hidden = $state(typeof document !== 'undefined' && document.hidden);
  $effect(() => { const f = () => { hidden = document.hidden; }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); });
</script>

{#if d}
  <svg class="mk" viewBox="0 0 {line.map.w} {line.map.h}" preserveAspectRatio="none" {style} aria-hidden="true">
    {#if edge}<path class="under" d={d} /><path class="over" d={d} />{#if di}<path class="under" d={di} /><path class="over" d={di} style:stroke={innerColor} />{/if}{/if}
    {#if ants}<path class="under thin" d={d} /><path class="ants" class:still={paused || hidden} d={d} />{/if}
  </svg>
{/if}

<style>
  .mk { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; overflow: visible; }
  path { fill: none; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
  .under { stroke: var(--media-scrim); stroke-width: 3.5px; }
  .under.thin { stroke-width: 1.5px; }
  .over { stroke: var(--on-media); stroke-width: 1.5px; }
  .ants { stroke: var(--on-media); stroke-width: 1.5px; stroke-dasharray: 5 5; animation: march 0.6s linear infinite; }
  .ants.still { animation-play-state: paused; }
  @keyframes march { to { stroke-dashoffset: -10; } }
</style>

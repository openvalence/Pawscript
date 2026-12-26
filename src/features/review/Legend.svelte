<script>
  // The heatmap legend bar: speed 0 .. top of scale in the chosen color scale, with the 800 pos/s speed ceiling ticked.
  // Any feature may mount it: <Legend {app} />.
  import { tooltip } from '../../ui/kit/index.js';
  import { SCALES } from '../../lib/analyze/index.js';
  import { heatmapSettings } from './state.svelte.js';
  import { CEILING } from '../../lib/finish.js';

  let { app } = $props();
  const hs = $derived((app.settings.values, heatmapSettings(app)));
  // the scale's own colors are data (analyze SCALES), not theme colors
  const css = (scale) => `linear-gradient(to right, ${(SCALES[scale] ?? SCALES.heat).map(([r, g, b]) => `rgb(${r},${g},${b})`).join(',')})`;
  const limitF = $derived(Math.min(1, CEILING.maxSpeed / hs.max));
</script>

<div class="speed-legend" data-help="review#heatmap/the-color-bar" role="img" aria-label="Heatmap legend: speed from 0 to {hs.max} pos/s">
  <div class="bar" style:background={css(hs.scale)}>
    <span class="tick" style:left="clamp(1px, {limitF * 100}%, calc(100% - 1px))" {@attach tooltip(`Speed ceiling ${CEILING.maxSpeed} pos/s`)}></span>
  </div>
  <div class="lab k-num"><span>0</span><span>{Math.round(hs.max / 2)}</span><span>{hs.max} pos/s</span></div>
</div>

<style>
  .bar { position: relative; height: 12px; border-radius: var(--radius); box-shadow: inset 0 0 0 1px var(--line-2); }
  .tick { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--tx-hi); box-shadow: 0 0 0 1px var(--bg); }
  .lab { display: grid; grid-template-columns: 1fr auto 1fr; margin-top: var(--space-2); font-size: var(--fs-1); color: var(--tx-mut); }
  .lab > :last-child { text-align: right; }   /* equal sides: the middle number under the middle of the bar */
</style>

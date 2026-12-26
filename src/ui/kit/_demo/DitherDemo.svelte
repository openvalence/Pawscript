<!-- The Dither fills page (/dev/kit.html?demo=dither): Dither.svelte alone, the ramp of values and one that settles on a press. -->
<script>
  import Dither from '../Dither.svelte';
  import Button from '../Button.svelte';
  let v = $state(0.3);
</script>

<section class="page">
  <h3>Dither fills</h3>
  <div class="row">{#each [0.06, 0.12, 0.2, 0.3, 0.45, 0.6, 0.8, 1] as d}<div class="box"><Dither v={d} /><span class="k-num">{d}</span></div>{/each}</div>
  <div class="row"><div class="wide"><Dither {v} cov={(x, y, w, h, v) => (x < v * w ? x / w : 0)} /></div>
    <Button onclick={() => (v = v > 0.5 ? 0.3 : 0.9)}>Change the value</Button></div>
</section>

<style>
  .page { display: grid; gap: var(--space-5); padding: var(--space-6); }
  .row { display: flex; gap: var(--space-5); align-items: center; }
  .box, .wide { position: relative; width: 72px; height: 40px; border: var(--bw) solid var(--line-2); display: grid; place-items: center; color: var(--tx-hi); }
  .wide { width: 320px; height: 12px; }
  span { position: relative; }
</style>

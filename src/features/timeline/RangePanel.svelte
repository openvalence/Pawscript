<script>
  // The Inspector's Range page under its title (paw-z1b9): the policy as curves (RangePolicy), then the gap fills in one fold.
  // The band itself is drawn and dragged on the stroke lane (RangeOverlay); the stroke lane's right-click Range › Range policy…
  // (timeline.autorange.policy) opens this page.
  import { Button } from '../../ui/kit/index.js';
  import RangePolicy from './RangePolicy.svelte';
  import CardFold from './CardFold.svelte';
  import { tl } from './state.svelte.js';
  import { acceptGaps } from './commands-range.js';
  import { gapText } from '../../lib/autorange.js';

  let { app } = $props();
  const gaps = $derived(tl.rangeGaps || []);
</script>

<RangePolicy {app} />
<CardFold {app} name="rangeGaps" label="Gaps" words={gaps.length ? `${gaps.length} shot${gaps.length === 1 ? '' : 's'} without strokes` : 'none'} tip="Shots with too few strokes, and the fill offered for each">
  {#snippet extra()}{#if gaps.length}<Button size="sm" tip="Accept every fill, one undo step" onclick={() => acceptGaps(app)}>Accept all</Button>{/if}{/snippet}
  {#each gaps as g (g.row.i + ':' + g.row.t0)}
    <div class="gap"><span>{gapText(g.row).replace(/^gap: /, '')}</span><Button size="sm" variant="ghost" onclick={() => acceptGaps(app, [g.row.i], g.row.t0)}>Accept</Button></div>
  {/each}
</CardFold>

<style>
  .gap { display: flex; gap: var(--space-3); align-items: center; justify-content: space-between; font-size: var(--fs-2); color: var(--tx-val); font-variant-numeric: tabular-nums; }
</style>

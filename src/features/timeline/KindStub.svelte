<script>
  // What a timeline row leaves when every kind it draws is hidden (kinds-hidden.js): its name, how many items are hidden, Show.
  import { Button } from '../../ui/kit/index.js';
  import { setHidden, kindCount, STUB_H, HIDEABLE } from './kinds-hidden.js';
  import { timelineOf } from './state.svelte.js';

  let { app, row } = $props();
  const names = $derived(row.kinds.map((k) => HIDEABLE[k]));
  const tip = $derived(`Show the ${names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0]}`);
  const count = $derived.by(() => { const T = timelineOf(app); return row.kinds.reduce((n, k) => n + kindCount(T, k), 0); });
</script>

<div class="stub" style:height="{STUB_H}px" role="group" aria-label="{row.title} hidden">
  <span class="k-caps">{row.title} · {count} hidden</span>
  <Button size="sm" variant="ghost" {tip} onclick={() => setHidden(app, row.kinds, false)}>Show</Button>
</div>

<style>
  /* --ctl-h-sm: the sm Button at the stub's height (the way the density tokens change it) */
  .stub { display: flex; align-items: center; gap: var(--space-3); padding: 0 var(--space-3); box-sizing: border-box; width: 100%; overflow: hidden;
    background: var(--bg-raised); white-space: nowrap; --ctl-h-sm: 14px; }
</style>

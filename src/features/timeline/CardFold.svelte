<!-- One row of the modifier card that folds: its label, what it is set to in words while it is closed (on the right of the label), a chevron; `extra` sits at its end
     and is pressed by itself. Open or not is remembered per row name (setting timeline.cardOpen). -->
<script>
  import { untrack } from 'svelte';
  import { Button } from '../../ui/kit/index.js';

  let { app, name, label, words = '', tip, open = false, extra = null, children } = $props();
  const KEY = 'timeline.cardOpen';
  let on = $state(untrack(() => app.settings?.get?.(KEY, {})?.[name] ?? open));
  function toggle() { on = !on; app.settings?.set?.(KEY, { ...app.settings?.get?.(KEY, {}), [name]: on }); }
</script>

<div class="fold" class:on data-fold={name}>
  <div class="row">
    <Button size="sm" variant="ghost" grow icon={on ? 'chevron-down' : 'chevron-right'} {tip} aria-expanded={on} onclick={toggle}><b>{label}</b><span class="w">{on ? '' : words}</span></Button>
    {@render extra?.()}
  </div>
  {#if on}<div class="body">{@render children?.()}</div>{/if}
</div>

<style>
  .fold { border-top: var(--bw) solid var(--line-1); }
  .row { display: flex; align-items: center; min-height: 26px; }
  .row :global(.k-button[aria-expanded]) { justify-content: flex-start; gap: var(--space-1); margin-left: -4px; padding: 0; color: var(--tx-mut); }
  .row :global(.k-button[aria-expanded]:hover) { background: none; }
  b { font-weight: 600; }
  .w { margin-left: var(--space-4); color: var(--tx-val); font-variant-numeric: tabular-nums; }
  .body { display: flex; flex-direction: column; gap: var(--space-1); padding: 0 0 var(--space-3); }
</style>

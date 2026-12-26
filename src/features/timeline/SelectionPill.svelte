<script>
  // paw-168y.6: the one place that says what is selected ("Shot 12 · 0:05.0–0:45.0 · 40 s", "Action: anal penetration · ...",
  // "Run #4 TAPNext++ · ...", "Loop 8 f × 28 · ...", "Cut 0:05.0", "3 points"), with the × that clears it (the same as Esc). Nothing selected: nothing shown. Click the words: the
  // view goes to it. At the left of the lane toolbar. What is selected is blue (--reality), as the selection is on the rows.
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import { selectionSpan, pointsSpan, describe, clearSelection } from './selection.js';

  let { app } = $props();
  const sel = $derived(selectionSpan(app) ?? pointsSpan(app));
  const d = $derived(sel ? describe(sel) : null);
  function zoom() {
    if (!sel || !(sel.t1 > sel.t0)) return;
    const pad = (sel.t1 - sel.t0) * 0.05;
    app.setView({ start: sel.t0 - pad, span: sel.t1 - sel.t0 + 2 * pad });
  }
</script>

{#if sel && d}
  <span class="pill" role="group" aria-label="Selection" data-testid="selection-pill" data-kind={sel.kind}>
    <Button size="sm" variant="ghost" class="body" onclick={zoom} tip={sel.t1 > sel.t0 ? 'Zoom the timeline to the selection' : undefined}>
      <span class="what">{d.label}</span>
      <span class="k-num">{d.when}</span>
      {#if d.len}<span class="k-num">{d.len}</span>{/if}
    </Button>
    <IconButton size="sm" icon="close" class="x" label="Clear the selection" tip="Deselect; the I/O range stays" shortcut="Escape" onclick={() => clearSelection(app)} />
  </span>
{/if}

<style>
  .pill {
    flex: 0 1 auto; min-width: 0; max-width: 24rem; display: inline-flex; align-items: stretch; margin-right: var(--space-2);
    border: var(--bw) solid var(--reality); border-radius: var(--radius); background: rgba(var(--reality-rgb), .12); font-size: var(--fs-2);
  }
  .pill :global(.k-button) { border-color: transparent; background: none; }
  .pill :global(.k-button:hover) { background: rgba(var(--reality-rgb), .2); }
  .pill :global(.body) { min-width: 0; overflow: hidden; gap: var(--space-2); white-space: nowrap; }
  .pill :global(.x) { flex: none; border-left: var(--bw) solid rgba(var(--reality-rgb), .45); }
  .what { overflow: hidden; text-overflow: ellipsis; min-width: 0; font-weight: 600; color: var(--tx-hi); }
  .k-num { font-size: var(--fs-1); color: var(--tx-mut); flex: none; }
  .k-num::before { content: '·'; margin-right: var(--space-2); }
</style>

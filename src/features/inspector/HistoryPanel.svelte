<script>
  import './inspector.css';
  import Toolbar from '../../ui/kit/Toolbar.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import VirtualList from '../../ui/kit/VirtualList.svelte';
  import EmptyState from '../../ui/kit/EmptyState.svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { cmd } from '../../app/cmd.js';
  import { stepText } from '../tracking/groups.js';
  let { app } = $props();
  const h = $derived(app.history);
  const entries = $derived(h.entries);       // [{id,label,time,size,applied}] oldest first
  const index = $derived(h.index);           // entries[0..index) are applied
  const items = $derived([{ id: 'base', label: 'Original', base: true }, ...entries]);
  let now = $state(Date.now()), list = $state();
  $effect(() => { const t = setInterval(() => (now = Date.now()), 5000); return () => clearInterval(t); });
  // keep the current state in view
  $effect(() => { list?.scrollToIndex(index); });

  const ago = (t) => { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 5 ? 'now' : s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h`; };
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour12: false });
  const keys = (id, d) => app.commands?.keysFor?.(id)?.[0] ?? d;
</script>

<div class="pi">
  <div class="pi-bar line">
    <span class="k-hint k-num">{entries.length ? `Step ${index} of ${entries.length}` : ''}</span>
    <Toolbar label="History">
      <IconButton icon="undo" size="sm" data-help="interface#undo-history/undo-redo" label={h.canUndo ? `Undo ${stepText(h.undoLabel)}`.trim() : 'Undo'} shortcut={keys('edit.undo', 'Ctrl+Z')} disabled={!h.canUndo} onclick={() => h.undo()} />
      <IconButton icon="redo" size="sm" data-help="interface#undo-history/undo-redo" label={h.canRedo ? `Redo ${stepText(h.redoLabel)}`.trim() : 'Redo'} shortcut={keys('edit.redo', 'Ctrl+Y')} disabled={!h.canRedo} onclick={() => h.redo()} />
      <span class="k-sep"></span>
      <IconButton icon="delete" size="sm" label="Clear history" {...cmd(app, 'history.clear', undefined, { tip: 'Forget every undo step; the script stays as it is' })} disabled={!entries.length} />
    </Toolbar>
  </div>
  {#if entries.length}
    <!-- controlled: a jump refused while a Track runs (app.undoBlock) leaves the highlight on the current step -->
    <VirtualList class="hist" bind:this={list} {items} bind:selected={() => index, () => {}} label="Undo history" onselect={(_, i) => h.goto(i)} data-testid="history">
      {#snippet row(e, i)}
        <span class="lab" data-help="interface#undo-history/{e.base ? 'original' : 'a-line'}" class:redo={!e.base && !e.applied} {@attach tooltip(e.base ? 'The document as loaded' : `Jump to this state (${clock(e.time)})`)}>{stepText(e.label)}</span>
        {#if !e.base}<span class="k-num meta tm">{ago(e.time)}</span>{/if}
      {/snippet}
    </VirtualList>
  {:else}
    <EmptyState icon="history" title="No edits yet" description="Every change appears here; click one to jump back to it." />
  {/if}
</div>

<style>
  .pi > :global(.hist) { flex: 1; min-height: 0; }
  .lab { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .lab.redo { color: var(--tx-mut); }
  .meta { flex: none; font-size: var(--fs-1); color: var(--tx-mut); }
  .tm { width: 3ch; text-align: right; }
</style>

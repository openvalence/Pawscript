<script>
  // The bottom tray's Rows tab (paw-idb5): every timeline row of this tab that can be hidden, as a short list. A row is its eye and its
  // name (a click hides or shows it on this tab); a row with a height of its own has a Height link that restores the default; the
  // rows that draw kinds (Actions, Shots) list their kinds as chips under the name (kinds-hidden.js: hidden on every tab, a stub is left).
  // The header right-click (commands-view.js rowMenu) and the View > Rows commands do the same.
  import { Chip, Button } from '../../ui/kit/index.js';
  import { rowsIn } from '../../app/layout.svelte.js';
  import { hiddenOf, setHidden, rowState, HIDEABLE } from './kinds-hidden.js';

  let { app } = $props();
  const L = $derived(app.layout);
  const rows = $derived(rowsIn(app.lanes || [], app).filter((r) => r.height !== 'fill'));
  const kinds = $derived(hiddenOf(app));
  const on = (r) => rowState(r, kinds, L.row(r.id).collapsed) === 'shown';
  const toggle = (r) => (r.kinds ? setHidden(app, r.kinds, on(r)) : L.setRow(r.id, { collapsed: on(r) }));
</script>

<div class="rows" data-testid="tray-rows">
  <p class="k-hint">Click a row to hide or show it on this tab</p>
  <ul class="list">
    {#each rows as r (r.id)}
      <li class:off={!on(r)}>
        <Button size="sm" variant="ghost" icon={on(r) ? 'eye' : 'eye-off'} pressed={on(r)} aria-label="{on(r) ? 'Hide' : 'Show'} {r.title}" onclick={() => toggle(r)} />
        <Button size="sm" variant="ghost" class="name" onclick={() => toggle(r)}>{r.title}</Button>
        {#if L.row(r.id).height != null}<Button size="sm" variant="ghost" class="link" tip="Back to the default row height" onclick={() => L.setRow(r.id, { height: null })}>Height</Button>{/if}
        {#if r.kinds}
          <span class="chips">{#each r.kinds as k (k)}<Chip selected={!kinds.has(k)} onchange={(v) => setHidden(app, [k], !v)}>{HIDEABLE[k]}</Chip>{/each}</span>
        {/if}
      </li>
    {/each}
  </ul>
  <div class="bar">
    <Button size="sm" tip="Restore this tab's row heights and visibility" onclick={() => L.resetRows()}>Reset rows</Button>
    {#if kinds.size}<Button size="sm" tip="Show every hidden kind on every tab" onclick={() => app.settings.set('timeline.hiddenKinds', [])}>Show all kinds</Button>{/if}
  </div>
</div>

<style>
  .rows { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-4) var(--space-5); }
  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
  li { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
  li.off :global(.k-button.name) { color: var(--tx-ghost); }
  li :global(.k-button.name) { color: var(--tx-hi); min-width: 72px; justify-content: flex-start; }
  li :global(.k-button.link) { color: var(--tx-mut); font-size: var(--fs-1); text-decoration: underline; }
  .chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  .bar { display: flex; gap: var(--space-3); }
</style>

<script>
  // MenuControls {app, items}: a right-click menu's items (kit MenuItems) laid out as the Inspector's controls (paw-igadz): each row a
  // small button that runs the same item (its run, else its command), a radio or checkbox pressed while checked, a submenu a labeled
  // row of its own items: the label in the Inspector's label column (--lab), the choices after it. Nothing behind them but the menu's own actions.
  import Button from '../../ui/kit/Button.svelte';
  import Self from './MenuControls.svelte';
  import { helpAt } from '../help/at.js';

  let { app, items = [], label = '' } = $props();
  const go = (it) => (it.run ? it.run() : it.cmd && app.commands.run(it.cmd, it.args));
  const rows = $derived(items.filter((it) => it && !it.separator && it.section == null));
</script>

<div class="mc" role="group" aria-label={label || undefined}>
  {#if label}<span class="lbl" {@attach helpAt(() => ({ hit: 'insp.' + (label === 'Fill' ? 'row' : label.toLowerCase()), name: label }))}>{label}</span>{/if}
  <div class="opts">
  {#each rows as it, k (it.id ?? k)}
    {#if it.items}
      <div class="sub"><Self {app} items={it.items} label={it.label} /></div>
    {:else}
      <Button size="sm" variant="ghost" pressed={it.type === 'radio' || it.type === 'checkbox' ? !!it.checked : undefined}
        disabled={!!it.disabled} tip={it.tip || ''} data-item={it.id} data-help={it.help} onclick={() => go(it)}>{it.short ?? it.label}</Button>
    {/if}
  {/each}
  </div>
</div>

<style>
  .mc { display: flex; min-width: 0; }
  .opts { display: flex; flex-wrap: wrap; align-items: center; min-width: 0; margin-left: calc(-1 * var(--space-2)); }   /* the words start on the column, their pressed ground around them */
  .opts :global(.k-button) { padding: 0 var(--space-2); }
  .sub { flex-basis: 100%; }
  .lbl { flex: none; width: var(--lab, 74px); font-size: var(--fs-1); font-weight: 600; line-height: 22px; color: var(--tx-mut); white-space: nowrap; }
</style>

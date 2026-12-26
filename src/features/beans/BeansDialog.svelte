<!-- BeansDialog (paw-qno0.11): File › Linked beans… (modal.js). The beans File › Link beans… linked to this video
     (doc.project.extra.beans), one row each: name (full path on hover), how it matched, Unlink (one undo step). -->
<script>
  import { Dialog, Button } from '../../ui/kit/index.js';
  import { fileName } from '../../app/project-logic.js';
  import { tooltip } from '../../ui/kit/tooltip.js';

  let { app } = $props();
  const P = $derived(app.project);
  const beans = $derived(app.doc.project?.extra?.beans || []);
  const how = (b) => (b.match === 'exact' ? 'exact match' : `${b.match} match, ${Math.round((b.confidence || 0) * 100)}% sure`);
</script>

{#if P?.beansDialog}
  <Dialog open={true} title="Linked beans" size="sm" onclose={() => (P.beansDialog = false)} data-testid="beans-dialog">
    {#if beans.length}
      <ul class="beans">
        {#each beans as b (b.path)}
          <li>
            <span class="name" {@attach tooltip(b.path)}>{fileName(b.path)}</span>
            <span class="k-hint">{how(b)}</span>
            <Button size="sm" data-help="publish#a-bean/unlink" onclick={() => P.unlinkBean(b.path)} data-testid="bean-unlink">Unlink</Button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="k-hint">No beans linked to this video. Pack carries the ones you link</p>
    {/if}
    {#snippet footer({ close })}
      <Button data-command="file.linkBeans" onclick={() => app.commands.run('file.linkBeans')}>Link beans…</Button>
      <Button variant="primary" data-autofocus="" onclick={() => close('done')}>Done</Button>
    {/snippet}
  </Dialog>
{/if}

<style>
  .beans { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); max-height: 50vh; overflow: auto; }
  .beans :global(.k-button:focus-visible) { outline-offset: -2px; }
  .beans li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: var(--space-3); }
  .name { color: var(--tx); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>

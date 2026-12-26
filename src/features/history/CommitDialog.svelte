<!-- CommitDialog (paw-up1r stage 2, the owner's "ctrl S brings up a commit dialog, showing changes since last commit and an
     optional message"): the changes grouped by section (app/history-diff.js), the note field (focused; Enter commits (closes it when nothing changed), Esc
     cancels: nothing is lost, the project is written as it changes), Commit / Cancel. paw-4onkx: an optional status (WIP, Draft,
     Final), the project's current one picked (none for a new project); the project page shows it. All changes in one shot or one scene:
     the commit is for that section ("Commit: Shot 14"). State on app.project (commitDraft), so per document. -->
<script>
  import { Dialog, Button, TextField, SegmentedControl } from '../../ui/kit/index.js';
  import { scopeLabel } from '../../app/history-diff.js';
  import { bareName, nothingNew, STATUSES } from '../../app/project-history.js';

  let { app } = $props();
  const P = $derived(app.project);
  const dr = $derived(P?.commitDraft);
  let note = $state(''), status = $state('');
  $effect(() => { if (!dr) { note = ''; status = P?.status || ''; } });
  const since = $derived(dr?.since ? `since “${bareName(dr.since.note || dr.since.label)}” · ${new Date(dr.since.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'since the project started');
  const title = $derived(dr && !dr.loading && dr.scope?.kind !== 'project' && dr.scope ? `Commit: ${scopeLabel(dr.scope)}` : 'Commit');
  // nothing changed since the last commit: a commit that sets a new status is still one, and so is the first one (since: an automatic entry)
  const can = $derived(!!dr && !dr.loading && (!nothingNew(dr) || (!!status && status !== P?.status)));
  const go = () => (can ? P.commit({ note, diff: dr, status: status || null }) : P.cancelCommit());   // paw-o01ir: nothing to commit: Enter closes it, as Esc does
</script>

<!-- opened once the changes are listed (a few ms; the dialog's first focus then lands in the note field) -->
{#if dr && !dr.loading}
  <Dialog open={true} {title} size="md" class="commit-dialog" onclose={() => P.cancelCommit()} data-testid="commit-dialog">
    <p class="k-hint since">{dr.empty ? 'Nothing changed' : 'Changes'} {since}</p>
    {#if !dr.empty}
      <ul class="groups" data-testid="commit-changes">
        {#each dr.groups as g, i (i)}
          <li><span class="sec">{scopeLabel(g.scope)}</span> <span class="lines">{g.lines.join(', ')}</span></li>
        {/each}
      </ul>
    {/if}
    {#if !dr.loading}
      <TextField bind:value={note} placeholder="Note (optional)" full data-autofocus="" onenter={go} data-testid="commit-note" />
      <!-- Enter commits from here too: the arrows and a click already pick, so on the picked status it did nothing -->
      <div class="status" role="presentation" data-testid="commit-status" onkeydowncapture={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }}>
        <span class="k-hint">Status</span>
        <SegmentedControl size="sm" label="Status" options={[{ value: '', label: 'None', tip: 'The project keeps the status it has' }, ...STATUSES.map(([value, label]) => ({ value, label }))]} bind:value={status} />
      </div>
    {/if}
    {#snippet footer()}
      <Button onclick={() => P.cancelCommit()}>{can ? 'Cancel' : 'Close'}</Button>
      {#if can}<Button variant="primary" onclick={go} data-testid="commit-ok">Commit</Button>{/if}
    {/snippet}
  </Dialog>
{/if}

<style>
  .since { margin-bottom: var(--space-4); }
  .status { display: flex; align-items: center; gap: var(--space-4); margin-top: var(--space-4); }
  .groups { list-style: none; margin: 0 0 var(--space-5); padding: 0; display: grid; gap: var(--space-2); max-height: 40vh; overflow: auto; }
  .groups li { line-height: 1.45; color: var(--tx); overflow-wrap: anywhere; }
  .sec { color: var(--tx-hi); font-weight: 600; }
  .sec::after { content: ':'; }
</style>

<script>
  // The status of the selected cards (paw-sazt9), one or many: WIP, Draft or Final with a note, committed into each project
  // (library-bulk.js changeStatus: an open one through its document, a closed one into its history). oncommitted(cards): read them again.
  import { untrack } from 'svelte';
  import Button from '../ui/kit/Button.svelte';
  import SegmentedControl from '../ui/kit/SegmentedControl.svelte';
  import TextField from '../ui/kit/TextField.svelte';
  import { STATUSES } from './project-history.js';
  import { changeStatus, common, eachCard, editable, ownerOf, projects, report } from './library-bulk.js';

  let { app, cards = [], oncommitted } = $props();
  const list = $derived(cards.filter(editable)), key = $derived(list.map((c) => c.key).join('|'));
  const now = $derived(common(list, (c) => c.status));   // null: they differ
  let picked = $state(''), note = $state(''), busy = $state(false);
  $effect(() => { void key; picked = now || ''; untrack(() => { note = ''; }); });
  async function commit() {
    if (!picked || busy) return;
    const of = list, status = picked, name = STATUSES.find(([k]) => k === status)[1], open = of.length === 1 && ownerOf(app, of[0].path);
    busy = true;
    try {
      const r = await eachCard(of, (c) => changeStatus(app, c.path, { status, note }));
      note = '';
      oncommitted?.(of);
      if (!open || r.failed.length) report(app, r, (n) => `Committed ${projects(n)} as ${name}`, () => oncommitted?.(of));   // an open project's own commit says so itself
    } finally { busy = false; }
  }
</script>

{#if list.length}
  <section class="status" data-testid="panel-status">
    <span class="k-hint">Status</span>
    <SegmentedControl size="sm" full label="Status" options={STATUSES.map(([value, label]) => ({ value, label }))} bind:value={picked} disabled={busy} />
    <span class="k-hint">Note</span>
    <div class="row">
      <TextField size="sm" full label="Commit note" placeholder="What changed (optional)" bind:value={note} disabled={busy} onenter={commit} />
      <Button size="sm" loading={busy} disabled={!picked || busy} tip="Commit with this status and note" data-testid="panel-commit" onclick={commit}>{list.length > 1 ? `Commit ${list.length}` : 'Commit'}</Button>
    </div>
  </section>
{/if}

<style>
  .status { display: grid; grid-template-columns: 80px minmax(0, 1fr); gap: var(--space-3); align-items: center; font-size: var(--fs-2); }
  .row { display: flex; gap: var(--space-3); min-width: 0; }
  .row > :global(:first-child) { flex: 1; min-width: 0; }
</style>

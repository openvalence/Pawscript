<script>
  // NewTag -- an action made on the spot (Task 4.6): its name and its family (the color and how it tracks, families.js FAMILY_TAGS).
  // The act picker shows it under "New action…"; the Shift+A / right-click "New action…" opens it as its own card (ActionsLane).
  // onadd({id, label, family}); the caller adds the mark and keeps the tag app-wide (commands-add.js noteCustomTag). A name that
  // comes to a tag the user already has (custom = their tags) adds that one, as it is: the card says so.
  import Button from '../../ui/kit/Button.svelte';
  import TextField from '../../ui/kit/TextField.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import { FAMILIES, FAMILY_IDS, customTagId } from './families.js';

  const MAX = 40;
  let { family = 'presenting', custom = [], onadd } = $props();
  // svelte-ignore state_referenced_locally
  let label = $state(''), fam = $state(family);   // the starting family only: the card is remade per open
  const name = $derived(label.trim().slice(0, MAX));
  const id = $derived(customTagId(name));
  const ok = $derived(id !== 'custom:');
  const had = $derived(custom.find((c) => c.id === id) ?? null);
  const note = $derived(!name ? '' : !ok ? 'Use letters or numbers' : had ? `Adds your action “${had.label}” (${FAMILIES[had.family]?.label.toLowerCase() ?? 'no family'})` : '');
  const add = () => ok && onadd?.(had ?? { id, label: name, family: fam });
  const options = FAMILY_IDS.map((f) => ({ value: f, label: FAMILIES[f].label, tip: `Colored and tracked as ${FAMILIES[f].label.toLowerCase()}` }));
</script>

<div class="nt" role="group" aria-label="New action" data-testid="new-tag">
  <TextField size="sm" bind:value={label} maxlength={MAX} placeholder="Name the new action" label="New action name" onenter={(_v, e) => { e.preventDefault(); add(); }} data-autofocus data-testid="new-tag-name" />
  <SegmentedControl size="sm" label="Family" {options} bind:value={fam} disabled={!!had} data-testid="new-tag-family" />
  {#if note}<p class="k-hint note" data-testid="new-tag-note">{note}</p>{/if}
  <Button size="sm" variant="primary" disabled={!ok} onclick={add} tip="Add it here and keep it for every project" data-testid="new-tag-add">Add action</Button>
</div>

<style>
  .nt { display: grid; gap: var(--space-2); justify-items: start; min-width: 0; }
  .note { margin: 0; }
</style>

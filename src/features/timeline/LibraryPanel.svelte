<!-- Modifiers: every look as a tile (LookTile.svelte), his own first, then the ones used last, then by what they do (lib/fx-looks.js
     GROUPS). Looks.svelte.js says what a tile does; the line at the top says where it goes. -->
<script>
  import { untrack } from 'svelte';
  import { TextField, Section, IconButton, showContextMenu, tooltip } from '../../ui/kit/index.js';
  import { LOOKS, GROUPS, groupOf, findLook, searchLooks, kindLabel, lookKind, isOwn } from '../../lib/fx-looks.js';
  import { fmtSpan } from '../../lib/time-format.js';
  import { ownLooks, selectedMod, stateOf, saveLook, overwriteLook, spanNow, naming, trying, idleNote } from './looks.svelte.js';
  import LookTile from './LookTile.svelte';

  let { app } = $props();
  let q = $state('');
  const own = $derived(ownLooks(app)), found = $derived(q.trim() ? searchLooks([...own, ...LOOKS], q) : null);
  // the ones used last: read when the pointer comes in, so a click never moves the tiles under it
  let ids = $state.raw(untrack(() => app.settings.get('fx.recent', [])));
  const recent = $derived(ids.map((id) => findLook(id, own)).filter(Boolean));
  const refresh = () => { ids = app.settings.get('fx.recent', []); };
  const groups = $derived([
    ...(own.length ? [{ id: 'own', label: 'Yours', looks: own }] : []), ...(recent.length ? [{ id: 'recent', label: 'Recent', looks: recent }] : []),
    ...GROUPS.map((g) => ({ ...g, looks: LOOKS.filter((l) => groupOf(l) === g.id) })),
  ]);
  const folded = $derived(new Set(app.settings.get('fx.folded', [])));
  const fold = (id, open) => app.settings.set('fx.folded', open ? [...folded].filter((x) => x !== id) : [...folded, id]);
  $effect(() => { if (naming.id && naming.where === 'panel') untrack(() => { q = ''; if (folded.has('own')) fold('own', true); }); });

  const sel = $derived(selectedMod(app)), s = $derived(sel && stateOf(app, sel)), kind = $derived(sel && lookKind(sel));
  const span = $derived(app.durationMs ? spanNow(app) : null);
  const line = $derived(sel ? `${kindLabel(kind)}: ${s.text}` : span ? `Adds over ${span.text}` : 'Open a video or script first');
  const played = $derived(trying.id ? app.doc.fx.find((e) => e.id === trying.id) : sel), idle = $derived(played ? idleNote(app, played) : '');
  const tip = $derived(idle ? `${kindLabel(lookKind(played))}: the strokes stay as they are` : sel ? `${fmtSpan(sel.t0, sel.t1)}, ${kindLabel(kind)} looks change it` : 'The range, else a short action here, else a set length');
  const more = (ev) => showContextMenu(ev.currentTarget, ['timeline.look.import', 'timeline.look.export'].map((id) => {
    const c = app.commands.get(id), why = app.commands.whyNot(id);
    return { label: c.title, icon: id.endsWith('import') ? 'import' : 'export', disabled: !!why, tip: why || undefined, run: () => app.commands.run(id) };
  }), { label: 'Looks' });
</script>

{#snippet grid(looks)}
  <div class="grid">{#each looks as look (look.id)}<LookTile {app} {look} on={!!s && !s.changed && s.look?.id === look.id} />{/each}</div>
{/snippet}

<div class="lib">
  <div class="top">
    <TextField bind:value={q} placeholder="Search looks" label="Search looks" icon="search" clearable full size="sm" />
    <IconButton size="sm" icon="more" label="Import or export looks" onclick={more} />
  </div>
  <div class="to">
    <span class="line" class:idle={!!idle} role="status" {@attach tooltip(tip)}>{idle || line}</span>
    <IconButton size="sm" icon="save" label="Overwrite {isOwn(s?.look) ? s.look.name : 'your look'}" disabled={!s?.changed || !isOwn(s.look)} onclick={() => overwriteLook(app, s.look.id, sel)} />
    <IconButton size="sm" icon="add" label="Save as a new look" disabled={!sel} onclick={() => saveLook(app, sel)} />
  </div>
  <div class="list k-scroll" role="group" aria-label="Looks" onpointerenter={refresh}>
    {#if found}
      {#if found.length}<div class="found">{@render grid(found)}</div>{:else}<p class="none">No look matches "{q.trim()}"</p>{/if}
    {:else}
      {#each groups as g (g.id)}
        <Section title={g.label} count={g.looks.length} open={!folded.has(g.id)} onchange={(o) => fold(g.id, o)}>{@render grid(g.looks)}</Section>
      {/each}
    {/if}
  </div>
</div>

<style>
  .lib { display: flex; flex-direction: column; height: 100%; min-height: 0; }
  .top, .to { flex: none; display: flex; align-items: center; gap: 4px; padding: 6px 8px 0; }
  .to { padding: 2px 8px 4px; border-bottom: 1px solid var(--line-2); }
  .line { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-2); color: var(--tx); }
  .line.idle { color: var(--warn-ink, var(--warn)); }
  .list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; }
  .list :global(.k-section-body) { padding: 2px 8px 8px; }
  .found { padding: 8px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 5px; }
  .none { margin: 0; padding: 8px; font-size: var(--fs-2); color: var(--tx-mut); }
</style>

<!-- The looks of one modifier, under the name on its card (FxEditor.svelte, whose head says which one it is on): save, the default, and its
     kind's looks as tiles, his own first. fx: the modifier (a doc.fx entry). A tile goes onto this modifier. -->
<script>
  import { IconButton } from '../../ui/kit/index.js';
  import { looksFor, lookKind, kindLabel, isOwn } from '../../lib/fx-looks.js';
  import { ownLooks, stateOf, saveLook, overwriteLook, useAsDefault, isDefault } from './looks.svelte.js';
  import LookTile from './LookTile.svelte';

  let { app, fx } = $props();
  const kind = $derived(lookKind(fx)), s = $derived(stateOf(app, fx)), looks = $derived(looksFor(kind, ownLooks(app)));
  const std = $derived(!!s.look && !s.changed && isDefault(app, s.look));
</script>

<div class="strip">
  <div class="head">
    <span class="now">Hover plays it, a click keeps it</span>
    <IconButton size="sm" icon="save" label="Overwrite {s.look?.name ?? 'the look'}" disabled={!s.changed || !isOwn(s.look)} onclick={() => overwriteLook(app, s.look.id, fx)} />
    <IconButton size="sm" icon="add" label="Save as a new look" onclick={() => saveLook(app, fx, 'card')} />
    <IconButton size="sm" icon="pin" label="Use for every new {kindLabel(kind)}" pressed={std} disabled={!s.look || s.changed} onclick={() => useAsDefault(app, s.look)} />
  </div>
  <div class="tiles">
    {#each looks as look (look.id)}<LookTile {app} {look} e={fx} where="card" kind={false} on={!s.changed && s.look?.id === look.id} />{/each}
  </div>
</div>

<style>
  .strip { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .head { display: flex; align-items: center; gap: 2px; min-width: 0; }
  .now { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-1); color: var(--tx-mut); }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(80px, 1fr)); gap: 4px; }
</style>

<script>
  // paw-sazt9: the Projects page's panel when several cards are selected. What they share is solid, what only some have is dashed with a
  // count, and a click or Enter changes all of them at once, with an Undo (library-bulk.js). Props: the cards, src(card) their stills,
  // menu (the page's menu for them; its first row is the main button), known ({tags, performers} to suggest), onsaved([[path, details]]),
  // onpagetags(cards, {add, drop}) for videos without a project (their tags are the page's own; gives the undo), oncommitted(cards).
  import Button from '../ui/kit/Button.svelte';
  import Chip from '../ui/kit/Chip.svelte';
  import ComboBox from '../ui/kit/ComboBox.svelte';
  import IconButton from '../ui/kit/IconButton.svelte';
  import ProgressBar from '../ui/kit/ProgressBar.svelte';
  import TextField from '../ui/kit/TextField.svelte';
  import { showContextMenu } from '../ui/kit/contextmenu.js';
  import { tooltip } from '../ui/kit/tooltip.js';
  import LibraryStatus from './LibraryStatus.svelte';
  import { changeDetails, common, eachCard, editable, editDetails, projects, report, shared, videos } from './library-bulk.js';

  let { app, cards, src, menu = [], known = {}, onsaved, onpagetags, oncommitted, onclose } = $props();
  const list = $derived(cards.filter(editable)), others = $derived(cards.filter((c) => !c.scene && c.path && !editable(c)));
  const main = $derived(menu.find((x) => x.run)), move = $derived(menu.find((x) => x.label === 'Move to folder'));
  const det = (c) => c.summary?.details || {};
  const tagged = $derived([...list, ...others]);
  const tags = $derived(shared(tagged, (c) => [...(det(c).tags || []), ...(c.tags || [])])), performers = $derived(shared(list, (c) => det(c).performers));
  const creator = $derived(common(list, (c) => det(c).creator));
  let busy = $state(null), text = $state({ tags: '', performers: '' });   // busy: [done, of]

  async function change(edit, said, page = null) {
    if (busy) return;
    busy = [0, list.length];
    const saved = [], on = (path, d) => { saved.push([path, d]); };
    try {
      const r = await eachCard(list, (c) => changeDetails(app, c.path, (d) => editDetails(d, edit), on), (n, of) => { busy = [n, of]; });
      onsaved?.(saved.splice(0));
      const back = page && onpagetags?.(page.cards, page), n = new Set([...r.done.map((x) => x.card.key), ...(back ? page.cards.map((c) => c.key) : [])]).size;
      if (back) r.done.push({ card: page.cards[0], back });
      report(app, r, () => said(n), () => onsaved?.(saved.splice(0)));
    } finally { busy = null; }
  }
  const has = (c, k, x) => (k === 'tags' ? [...(det(c).tags || []), ...(c.tags || [])] : det(c)[k] || []).some((y) => y.toLowerCase() === x.toLowerCase());
  function add(k, x) {
    if (!x?.trim()) return;
    text[k] = '';
    const rest = k === 'tags' ? others.filter((c) => !has(c, k, x)) : [];
    change({ add: { [k]: [x.trim()] } }, (n) => `Added ${x.trim()} to ${videos(n)}`, rest.length ? { cards: rest, add: x.trim() } : null);
  }
  function drop(k, x) {
    const on = k === 'tags' ? tagged.filter((c) => (c.tags || []).some((y) => y.toLowerCase() === x.toLowerCase())) : [];
    change({ drop: { [k]: [x] } }, (n) => `Took ${x} off ${videos(n)}`, on.length ? { cards: on, drop: x } : null);
  }
  function setCreator(v) {
    v = v.trim();
    if (v !== creator) change({ set: { creator: v } }, (n) => (v ? `${projects(n)} by ${v}` : `Creator cleared in ${projects(n)}`));
  }
</script>

{#snippet names(k, all, of, one)}
  <div class="chips" data-testid="many-{k}">
    {#each all as x (x.name)}
      {#if x.n === of}<Chip removable label={x.name} removeLabel="Take {x.name} off all {of}" onremove={() => drop(k, x.name)}>{x.name}</Chip>
      {:else}<Chip class="part" label={x.name} onclick={() => add(k, x.name)} {@attach tooltip(`Add to all ${of}`)}>{x.name} <span class="n">{x.n}/{of}</span></Chip>{/if}
    {/each}
    <ComboBox size="sm" full allowCustom label="Add a {one} to all" placeholder="Add a {one} to all {of}" bind:value={text[k]} onchange={(v) => add(k, v)}
      options={(known[k] || []).filter((t) => !all.some((x) => x.n === of && x.name.toLowerCase() === t.toLowerCase())).map((t) => ({ value: t, label: t }))} />
  </div>
{/snippet}

<aside class="panel" aria-label="Selected" data-testid="library-many">
  <div class="phead">
    <h3>{cards.length} selected</h3>
    <IconButton icon="close" size="sm" label="Select nothing" onclick={onclose} />
  </div>
  <div class="fan" aria-hidden="true">
    {#each cards.slice(0, 10) as c (c.key)}{@const s = src(c)}<div>{#if s}<img src={s} alt="" />{/if}</div>{/each}
  </div>
  <div class="acts">
    {#if main}<Button size="sm" variant="primary" icon={main.icon} tip={main.tip} onclick={() => main.run()}>{main.label}</Button>{/if}
    {#if move}<Button size="sm" icon="folder" iconRight="chevron-down" onclick={(e) => showContextMenu(e.currentTarget, move.items)}>Move to folder</Button>{/if}
    <Button size="sm" icon="more" iconRight="chevron-down" tip="Everything their right-click menu has" onclick={(e) => showContextMenu(e.currentTarget, menu)}>More</Button>
  </div>
  <LibraryStatus {app} cards={list} {oncommitted} />
  {#if tagged.length}
    <section class="fields" inert={!!busy}>
      <span class="k-hint">Tags</span>{@render names('tags', tags, tagged.length, 'tag')}
      {#if list.length}
        <span class="k-hint">Performers</span>{@render names('performers', performers, list.length, 'performer')}
        <span class="k-hint">Creator</span>
        <TextField size="sm" full label="Creator" placeholder={creator === null ? 'They differ now' : 'Who scripted them'} value={creator ?? ''} onchange={setCreator} />
      {/if}
    </section>
  {/if}
  <div class="say k-hint">
    {#if busy}<ProgressBar value={busy[0] / busy[1]} label="Saving {busy[0]} of {busy[1]}" />
    {:else if others.length}{others.length} without a project: only tags{:else if !tagged.length}Stash scenes are edited one at a time.{/if}
  </div>
</aside>

<style>
  .panel { display: flex; flex-direction: column; gap: var(--space-5); min-width: 0; padding: var(--space-4); border: 1px solid var(--line-1); border-radius: var(--radius); background: var(--bg-raised); align-self: start; max-height: 100%; overflow-y: auto; }
  .panel > :global(*) { flex: none; }
  .phead { display: flex; align-items: center; gap: var(--space-3); }
  h3 { flex: 1; font-size: var(--fs-3); font-weight: 500; color: var(--tx-hi); }
  .fan { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--space-2); }
  .fan div { aspect-ratio: 16 / 9; background: var(--bg-sunken); overflow: hidden; }
  .fan img { width: 100%; height: 100%; object-fit: cover; }
  .acts { display: flex; flex-wrap: wrap; gap: var(--space-2, 4px); }
  .fields { display: grid; grid-template-columns: 80px minmax(0, 1fr); gap: var(--space-4) var(--space-3); align-items: start; font-size: var(--fs-2); }
  .fields > .k-hint { line-height: var(--ctl-h-sm); }
  .chips { display: flex; flex-wrap: wrap; gap: var(--space-2, 4px); min-width: 0; }
  .chips :global(.part) { border-style: dashed; color: var(--tx-mut); }
  .n { color: var(--tx-faint, var(--tx-mut)); font-size: var(--fs-1); }
  .say { min-height: 16px; font-size: var(--fs-1); }
</style>

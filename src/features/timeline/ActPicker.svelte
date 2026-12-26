<script>
  // ActPicker -- paw-vwmo: an action's path as a guided three-step flow (owner, 2026-12-05: "bottom -> where? anus what? penis (must
  // be top) ... so it's a this that that easy"). Who (Top or Bottom, explicit; a Solo scene: the Actor or the Toy), where (that
  // character's parts, cut by the character cards: no giant list), what (the giving part; its giver filled in, a small override to the
  // receiver for self penetration or an extra), and the named act when several share the parts (dildo sitting / pegging). Each row
  // shows once the one before it is picked; earlier rows stay, a click changes them. The field types at any step: it filters the
  // step's chips and completes a named act (rimming, blowjob, a tagger label), which fills all three. Enter closes it once the act is complete. Mouse only works end to end. QA walk: the steps sit first under
  // the prompt (it asks for them), the field next, the other tags last. paths.js holds the rules; the caller stores the path (onpick).
  // Task 4.6: the tags with no who + part path (presenting, look down, idle ...) are a row "more" by family, the type-ahead finds
  // them and the user's own tags too, and "New action…" makes one on the spot (NewTag): onpick({named: id}) / onpick({custom: tag}).
  // paw-bdcy2: the user's own actions are a row of their own, each with Rename… and Delete on its right-click (a mark made from one keeps its label).
  import Button from '../../ui/kit/Button.svelte';
  import TextField from '../../ui/kit/TextField.svelte';
  import NewTag from './NewTag.svelte';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';
  import { NAMED, FAMILIES, FAMILY_IDS } from './families.js';
  import { furryOn } from '../../lib/content.js';
  import { rosterOf, whoName } from '../tracking/groups.js';
  import { anatomyOf } from '../tracking/cards.js';
  import { rosterFor } from '../tracking/roster.svelte.js';
  import { cap } from './acts.js';
  import { whoOptions, whereOptions, whatOptions, giverOptions, actOptions, pickStep, nextStep, enterCloses, suggest, pathLabel, actOf, partWord, isSelf } from './paths.js';

  /** path: the action's ({} / null: none yet); onpick(path): a step picked, ({named: id}): a named entry, ({custom: {id, label, family}}): the
   *  user's tag; tag: the mark's tag (its named entry shows pressed); ondone(): Enter with
   *  the act complete (the host closes the picker). */
  let { app, path = null, tag = null, onpick, ondone = null } = $props();
  // svelte-ignore state_referenced_locally
  const R = rosterFor(app);   // app never changes for a mounted picker
  const groups = $derived((app.doc?.shots || []).flatMap((s) => s.groups || []));
  const ctx = $derived({ solo: !!R.solo, roster: rosterOf(groups, R.added), furry: furryOn(), absent: (w, part) => anatomyOf(R.card(w), part) === 'absent' });
  const p = $derived(path ?? {});
  const step = $derived(nextStep(p, ctx));
  const who = (w) => (ctx.solo && w === 'c1' ? 'Actor' : whoName(w));
  const name = $derived(actOf(path?.act)?.label ?? (path?.rp && path?.gp ? pathLabel(path) : NAMED[tag]?.label ?? ''));
  let q = $state('');
  const named = FAMILY_IDS.flatMap((f) => Object.entries(NAMED).filter(([, n]) => n.as === 'base' && n.family === f).map(([v, n]) => ({ step: 'named', v, label: n.label, family: f, words: n.words })));
  const custom = $derived(app.settings.get('timeline.customTags', []));
  const starts = (l, s) => ` ${l.toLowerCase()}`.includes(` ${s}`);   // a word of it starts the query
  const others = (s) => [...named, ...custom.map((c) => ({ step: 'custom', v: c.id, label: cap(c.label), family: c.family }))].filter((o) => starts(o.words ? `${o.label} ${o.words}` : o.label, s));   // Teasing: by tease / tip / rubbing the hole too
  const byFamily = FAMILY_IDS.map((f) => ({ f, items: named.filter((o) => o.family === f) })).filter((g) => g.items.length);
  /** The first six matches: the steps' and acts', the named entries, and at least one of the user's tags when the query names one. */
  const hits = $derived.by(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    const o = others(s), mine = o.filter((h) => h.step === 'custom'), rest = [...suggest(q, p, ctx, who), ...o.filter((h) => h.step !== 'custom')];
    return [...rest.slice(0, 6 - Math.min(1, mine.length)), ...mine].slice(0, 6);
  });
  let making = $state(false);   // New tag… open
  const ask = { rw: 'Who takes it?', rp: 'Where?', gp: 'What goes in?', act: 'Which action?' };
  function pick(k, v) { q = ''; const x = k === 'named' ? { named: v } : k === 'custom' ? { custom: custom.find((c) => c.id === v) } : pickStep(path, k, v, ctx); onpick?.(x); return x; }
  /** Enter: the first match is picked; once that (or the path as it is, the field empty) makes the act complete, the picker closes. */
  const enter = (_v, e) => {
    if (hits[0]) { e.preventDefault(); if (enterCloses(pick(hits[0].step, hits[0].v), ctx)) ondone?.(); }
    else if (!q.trim() && path && enterCloses(path, ctx)) { e.preventDefault(); ondone?.(); }
  };
  // the user's own actions: kept app-wide (timeline.customTags); a rename or a delete changes the list, never a mark (it keeps its label and family)
  let renaming = $state(null);   // {id, label}
  const setCustom = (l) => app.settings.set('timeline.customTags', l);
  const forget = (c) => setCustom(custom.filter((x) => x.id !== c.id));
  const renamed = (c, label) => { const name = label.trim().slice(0, 40); renaming = null; if (name && name !== c.label) setCustom(custom.map((x) => (x.id === c.id ? { ...x, label: name } : x))); };
  const mine = (e, c) => showContextMenu(e, [{ section: cap(c.label) }, { label: 'Rename…', tip: 'Change its name in your list', run: () => (renaming = { id: c.id, label: c.label }) },
    { label: 'Delete', tip: 'Remove it from your list; marks already using it stay', run: () => forget(c) }]);
  const hitWord = (h) => (h.step === 'named' || h.step === 'custom' ? FAMILIES[h.family]?.label.toLowerCase() ?? 'tag' : h.step === 'rw' ? 'who' : h.step === 'rp' ? 'where' : h.step === 'gp' ? 'what' : h.by && h.by !== h.label ? h.by : 'act');
</script>

<div class="ap" role="group" aria-label="Act" data-testid="act-picker">
  <p class="name" data-testid="act-name">{#if name}<b>{name}</b>{#if p.gw && p.rw}<span class="k-hint">{isSelf(p) ? `${who(p.rw)} on itself` : `${who(p.gw)} → ${who(p.rw)}`}</span>{/if}{:else}<span class="k-hint">{ask[step ?? 'rw']}</span>{/if}</p>
  <div class="line" role="group" aria-label="Who">
    <span class="k-hint lab">who</span>
    {#each whoOptions(ctx) as w (w)}
      <Button size="sm" variant="ghost" pressed={p.rw === w} onclick={() => pick('rw', w)} tip={`${who(w)} takes it (the receiver)`} data-step="rw" data-v={w}>{who(w)}</Button>
    {/each}
  </div>
  {#if p.rw}
    <div class="line" role="group" aria-label="Where">
      <span class="k-hint lab">where</span>
      {#each whereOptions(p, ctx) as x (x)}
        <Button size="sm" variant="ghost" pressed={p.rp === x} onclick={() => pick('rp', x)} tip={x === 'Other' ? 'Anywhere else (tracked as the generic act)' : `${who(p.rw)}'s ${partWord(x)}`} data-step="rp" data-v={x}>{partWord(x)}</Button>
      {/each}
    </div>
  {/if}
  {#if p.rp}
    <div class="line" role="group" aria-label="What">
      <span class="k-hint lab">what</span>
      {#each whatOptions(p, ctx) as x (x)}
        <Button size="sm" variant="ghost" pressed={p.gp === x} onclick={() => pick('gp', x)} tip={`A ${partWord(x)} in or on it`} data-step="gp" data-v={x}>{partWord(x)}</Button>
      {/each}
    </div>
  {/if}
  {#if p.gp}
    {@const by = giverOptions(p, ctx)}
    {#if by.length > 1}
      <div class="line" role="group" aria-label="Whose">
        <span class="k-hint lab">whose</span>
        {#each by as w (w)}
          <Button size="sm" variant="ghost" pressed={p.gw === w} onclick={() => pick('gw', w)} tip={w === p.rw ? `${who(w)}'s own (self)` : `${who(w)} gives it`} data-step="gw" data-v={w}>{w === p.rw ? `${who(w)} (self)` : who(w)}</Button>
        {/each}
      </div>
    {/if}
    {@const acts = actOptions(p, ctx)}
    {#if acts.length > 1}
      <div class="line" role="group" aria-label="Which act">
        <span class="k-hint lab">which</span>
        {#each acts as id (id)}
          <Button size="sm" variant="ghost" pressed={(p.act ?? acts[0]) === id} onclick={() => pick('act', id)} tip={`This is ${actOf(id).label}`} data-step="act" data-v={id}>{actOf(id).label}</Button>
        {/each}
      </div>
    {/if}
  {/if}
  <TextField size="sm" bind:value={q} placeholder="Type an action or a part" label="Type an action or a part" onenter={enter} data-autofocus data-testid="act-type" />
  {#if hits.length}
    <div class="line" role="group" aria-label="Matches">
      {#each hits as h, k (h.step + h.v)}
        <Button size="sm" variant={k ? 'ghost' : 'default'} onclick={() => pick(h.step, h.v)} tip={k ? `Pick ${h.label} (${hitWord(h)})` : `Enter picks ${h.label} (${hitWord(h)})`}>{h.label}</Button>
      {/each}
    </div>
  {/if}
  <div class="line" role="group" aria-label="More actions">
    <span class="k-hint lab">more</span>
    {#each byFamily as g (g.f)}
      <span class="k-hint fam">{FAMILIES[g.f].label.toLowerCase()}</span>
      {#each g.items as o (o.v)}
        <Button size="sm" variant="ghost" pressed={tag === o.v} onclick={() => pick('named', o.v)} tip={`${o.label} (${FAMILIES[o.family].label.toLowerCase()})`} data-step="named" data-v={o.v}>{o.label}</Button>
      {/each}
    {/each}
    <Button size="sm" variant="ghost" pressed={making} onclick={() => (making = !making)} tip="Name a new action and pick its family" data-step="new">New action…</Button>
  </div>
  {#if custom.length}
    <div class="line" role="group" aria-label="Yours">
      <span class="k-hint lab">yours</span>
      {#each custom as c (c.id)}
        {#if renaming?.id === c.id}
          <TextField size="sm" bind:value={renaming.label} maxlength={40} label="Rename {c.label}" onenter={(v, e) => { e.preventDefault(); renamed(c, v); }} onchange={(v) => renamed(c, v)} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); renaming = null; } }} data-autofocus data-testid="custom-rename" />
        {:else}
          <Button size="sm" variant="ghost" pressed={tag === c.id} onclick={() => pick('custom', c.id)} oncontextmenu={(e) => { e.preventDefault(); mine(e, c); }} tip={`${cap(c.label)} (${FAMILIES[c.family]?.label.toLowerCase() ?? 'no family'}); right-click: rename or delete`} data-step="custom" data-v={c.id}>{cap(c.label)}</Button>
        {/if}
      {/each}
    </div>
  {/if}
  {#if making}<NewTag {custom} onadd={(tag) => { making = false; onpick?.({ custom: tag }); }} />{/if}
</div>

<style>
  .ap { display: grid; gap: var(--space-2); min-width: 0; }
  .name { display: flex; align-items: baseline; gap: var(--space-3); margin: 0; font-size: var(--fs-ui); min-height: 1.4em; }
  .name b { color: var(--tx-hi); font-weight: 500; }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); }
  .lab { width: 3.2rem; flex: none; }
  .fam { font-size: var(--fs-1); margin-left: var(--space-1); }
</style>

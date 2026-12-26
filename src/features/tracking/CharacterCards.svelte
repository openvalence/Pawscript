<script>
  // Character cards (owner ruling 2026-11-21): one card per roster entity (the first Bottom and Top always; a toy or a tentacle once the
  // roster has one; more Bottoms / Tops only by the plus here). The same component and data shape on the project (ScenesPanel) and on a
  // labeled picture (the labeling workspace's Cards pane). Chips and swatches, no forms: every field optional. A guess (cards.js
  // allGuesses: picture tags, per-body attention, painted parts, From paint) shows dotted with its score; it is stored only when the owner
  // accepts or edits it. Swaps exchange card data with the counterpart (Bottom n / Top n). The palette editor opens in place.
  import Section from '../../ui/kit/Section.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import Chip from '../../ui/kit/Chip.svelte';
  import Select from '../../ui/kit/Select.svelte';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import TextField from '../../ui/kit/TextField.svelte';
  import { FAMILIES, withFamilyValue, withFamilyStance, releaseFocus } from './cards.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { ACT_CHIPS, ACT_WHERE } from '../timeline/acts.js';
  import { rosterOf, nextOfKind, whoName, kindKey, cardOrder, entity } from './groups.js';
  import { whoColor } from './colors.js';
  import { FIELDS, PRESETS, HOUSING, SHAFT, valueOf, ownOf, detectedScore, tap, preset, withDetected, isCharacter, anatomyFor,
    withHousing, withShaft, linkToy, paintedNames, anatomyOf, paletteSlots, slotName, slotOf, withSlot, withSample, rangeOf, endsOf, hexOf,
    labOfHex, moveAccent, counterpart, acceptGuesses, TOY_SHAFTS, PART_NAME, cardWords } from './cards.js';

  /** store: a Roster (roster.svelte.js); groups: the groups the roster reads; guesses {who: {field: guess}}; pick(w, slot) -> Promise<{lab,
   *  add} | null> (the host's eyedropper; null: none here); fill(w): the host's From paint (null: automatic or none); offer {kind, conf} |
   *  null: a Toy 1 / Tentacle 1 the tagger sees; ondismiss(); onswap(w, level); where: 'project' | 'picture' (the reasons' words). */
  let { store, groups = [], guesses = {}, actGuesses = {}, pick = null, fill = null, offer = null, ondismiss = () => {}, onswap = () => {}, where = 'project' } = $props();

  let secondaryOpen = $state(false);
  const roster = $derived(rosterOf(groups, store.added));
  // paw-vwmo (owner 2026-12-05): a Solo scene (one character and a toy or tentacle): the character is the Actor (key 1), the toy or
  // tentacle key 2; no Top card
  const solo = $derived(where === 'project' && !!store.solo);
  const shownRoster = $derived(cardOrder(roster).filter((w) => !(solo && w === 'c2')));
  const keyOf = (w) => (!solo ? kindKey(w) : w === 'c1' ? 1 : /^[ye]/.test(w) ? 2 : 0);
  const nameOf = (w) => (solo && w === 'c1' ? 'Actor' : whoName(w));
  const CAST = [{ value: 'pair', label: 'Duo', tip: 'Top and Bottom' }, { value: 'solo', label: 'Solo', tip: 'One character and a toy or tentacle' }];
  const names = $derived(new Set(paintedNames(groups)));
  const has = (w, p) => names.has(`${w}_${p}`);
  const plain = (g = {}) => Object.fromEntries(Object.entries(g).filter(([f]) => !f.startsWith('palette.')));
  /** The card shown: the owner's, the guesses beside it (characters only). */
  const shown = (w) => (isCharacter(w) ? withFamilyStance(withDetected(store.card(w), plain(guesses[w]))) : store.card(w));
  const own = (c) => { const { detected: _, ...rest } = c; return rest; };   // eslint-disable-line no-unused-vars
  /** A chip click (cards.js tap): applies what the chip shows or un-applies it; absent: right click and Shift+click. */
  const step = (w, f, opt = {}) => {
    const c = shown(w), p = f.slice(8), implied = f.startsWith('anatomy.') ? SHAFT[c.shaft]?.implies?.[p] : undefined;
    store.setCard(w, own(tap(c, f, { implied, ...opt })));
  };
  const label = (c, f) => { const v = valueOf(c, f); return f.startsWith('anatomy.') ? PART_NAME[f.slice(8)] || f.slice(8) : v || f; };
  const opts = (keys, unknown) => [{ value: '', label: unknown }, ...keys.map((k) => ({ value: k, label: k }))];
  function setShaft(w, s) {
    if (s !== 'pegging') return store.setCard(w, withShaft(store.card(w), s, store.card(w).shaftOther));
    const r = linkToy(store.cards, roster, w, paintedNames(groups));
    if (!roster.includes(r.toy)) store.add(r.toy);
    store.setCards({ [r.toy]: r.cards[r.toy], [w]: r.cards[w] }, 'Card: pegging');
  }
  /** A card folds to what is set on it, in words; one with nothing set starts open, so a new character is one click a trait. A picture's cards stay open: labeling is setting them. */
  const isOpen = (w) => where === 'picture' || store.isOpen(w);
  /** A choice leaves the control: painter keys must not be typed into it (a closed Select types) */
  const leave = () => setTimeout(() => releaseFocus(document), 0);
  const setFamily = (w, f) => { store.setCard(w, withFamilyValue(store.card(w), f)); leave(); };
  const famOpts = (g) => [{ value: '', label: g ? `${FAMILIES[g.value]?.label || g.value} · ${g.score.toFixed(2)}` : 'family' }, ...Object.entries(FAMILIES).map(([k, f]) => ({ value: k, label: f.label }))];
  /** Enter or Escape in a text field of a card gives the keyboard back to the picture. */
  const release = (e) => { if ((e.key === 'Enter' || e.key === 'Escape') && e.target instanceof HTMLInputElement) e.target.blur(); };
  const pal = (w, s) => { const o = slotOf(store.card(w), s); return o !== undefined ? { slot: o, guess: null } : { slot: guesses[w]?.['palette.' + s]?.value || null, guess: guesses[w]?.['palette.' + s] || null }; };
  const swatch = (slot) => (slot?.spread?.[0] ? `linear-gradient(90deg, ${hexOf(endsOf(slot)[0])}, ${hexOf(endsOf(slot)[1])})` : slot?.c ? hexOf(slot) : null);
  const otherIn = (w) => { const o = counterpart(w); return o && roster.includes(o) ? o : ''; };
  const why = (w) => `No ${whoName(counterpart(w)) || 'counterpart'} on this ${where}`;
  function swap(w, level) { if (store.swap(w, level)) onswap(w, level); }

  // ---- the palette editor (in place): a draft slot; Enter accepts, Escape cancels ----
  let ed = $state(null), colorEl = $state(), dragFrom = -1;
  function open(w, s) { const p = pal(w, s); ed = { w, s, draft: p.slot ? { ...p.slot } : null, hex: p.slot?.c ? hexOf(p.slot) : '' }; }
  const tmpOf = () => ({ palette: { x: ed.draft } });
  function setColor(lab) { if (!lab) return; ed = { ...ed, draft: { c: lab, ...(ed.draft?.name ? { name: ed.draft.name } : {}) }, hex: hexOf(lab) }; }
  async function sample() {
    if (!pick || !ed) return;
    const at = ed, r = await pick(at.w, at.s);
    if (!r || ed !== at) return;
    const d = slotOf(withSample(tmpOf(), 'x', r.lab, r.add), 'x');
    ed = { ...ed, draft: d, hex: hexOf(d) };
  }
  function dropSample(i) { const s = ed.draft.samples.filter((_, k) => k !== i); ed = { ...ed, draft: s.length ? { ...rangeOf(s), ...(ed.draft.name ? { name: ed.draft.name } : {}) } : null }; }
  function accept() { if (!ed) return; store.setCard(ed.w, withSlot(store.card(ed.w), ed.s, ed.draft ?? null), 'Card: ' + slotName(ed.s, store.card(ed.w))); ed = null; }
  function removeAccent() { store.setCard(ed.w, withSlot(store.card(ed.w), ed.s, undefined), 'Card: accent removed'); ed = null; }
  const edKey = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); accept(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ed = null; } };
  /** Quick sample from a swatch (right click): straight into the slot, no editor. */
  async function quick(w, s) {
    if (!pick) return;
    const r = await pick(w, s);
    if (r) store.setCard(w, withSample(store.card(w), s, r.lab, r.add), 'Card: ' + slotName(s, store.card(w)));
  }
  const addAccent = (w) => store.setCard(w, withSlot(store.card(w), 'accent', null), 'Card: accent added');
  const dropOn = (w, s) => { if (dragFrom >= 0) store.setCard(w, moveAccent(store.card(w), dragFrom, Number(s.slice(7))), 'Card: accents reordered'); dragFrom = -1; };
</script>

<input bind:this={colorEl} class="k-sr" type="color" tabindex="-1" aria-hidden="true" onchange={(e) => setColor(labOfHex(e.currentTarget.value))} />
<Section title="Characters" count={roster.length} class="cards">
  <div class="list" onkeydown={release} role="presentation">
    {#if where === 'project'}
      <div class="chips" data-testid="card-cast"><SegmentedControl size="sm" label="Who is in the video" options={CAST} value={solo ? 'solo' : 'pair'} onchange={(v) => { store.setSolo?.(v === 'solo'); leave(); }} /></div>
    {/if}
    {#if offer && !roster.some((w) => w.startsWith(offer.kind === 'toy' ? 'y' : 'e'))}
      <div class="chips" data-testid="card-offer">
        <Chip class="det" removable label={offer.kind === 'toy' ? 'Toy 1' : 'Tentacle 1'} onclick={() => store.add(nextOfKind(roster, offer.kind))} onremove={ondismiss}
          {@attach tooltip(`The tagger sees a ${offer.kind} (${offer.conf.toFixed(2)}): click adds it`)}>+ {offer.kind === 'toy' ? 'Toy 1' : 'Tentacle 1'}<em class="num">{offer.conf.toFixed(2)}</em></Chip>
      </div>
    {/if}
    {#if where === 'picture'}
      <!-- a picture's act is a region's: where + what tags, and the second action's (secondary) -->
      <div class="card" data-testid="card-acts">
        <div class="hd"><b>Act</b><span class="k-hint">{#if !secondaryOpen && !(store.act.secondary || []).length}<Button size="sm" variant="ghost" onclick={() => (secondaryOpen = true)} data-testid="act-secondary-open" tip="A second action at the same time">+ secondary</Button>{/if}</span></div>
        {#each [['Where', ACT_WHERE, false], ['What', ACT_CHIPS, false], ...(secondaryOpen || (store.act.secondary || []).length ? [['Secondary', [...ACT_WHERE, ...ACT_CHIPS], true]] : [])] as [title, list, sec] (title)}
          <div class="chips">
            <span class="k-hint grp">{title}</span>
            {#each list.filter((a) => ((sec ? store.act.secondary : store.act.tags) || []).includes(a.id) || (!sec && actGuesses[a.id])) as a (a.id)}
              {@const on = ((sec ? store.act.secondary : store.act.tags) || []).includes(a.id)}
              {@const g = on || sec ? null : actGuesses[a.id]}
              <Chip class="st-{on ? 'present' : 'unknown'} {g ? 'det' : ''}" data-act={(sec ? 's:' : '') + a.id} onclick={() => store.toggleAct(a.id, sec)} {@attach tooltip(on ? `${a.label}: click clears` : g ? `Guess ${g.score.toFixed(2)}: click applies` : `${a.label}: click applies`)}>{a.label}{#if g}<em class="num">{g.score.toFixed(2)}</em>{/if}</Chip>
            {/each}
            <Select size="sm" options={[{ value: '', label: 'add' }, ...list.filter((a) => !((sec ? store.act.secondary : store.act.tags) || []).includes(a.id) && (sec || !actGuesses[a.id])).map((a) => ({ value: a.id, label: a.label }))]} value="" onchange={(v) => { if (v) store.toggleAct(v, sec); leave(); }} label="Add {title.toLowerCase()}" data-testid="act-add-{title.toLowerCase()}" />
          </div>
        {/each}
      </div>
    {/if}
    {#each shownRoster as w (w)}
      {@const c = shown(w)}
      {@const ch = isCharacter(w)}
      {@const fg = ownOf(c, 'family') ? null : c.detected?.family}
      {@const o = otherIn(w)}
      {@const full = isOpen(w)}
      <div class="card" data-who={w}>
        <div class="hd">
          {#if where === 'picture'}<i style:background={whoColor(w)}></i><b>{nameOf(w)}</b>{:else}<Button size="sm" variant="ghost" class="fold" icon={full ? 'chevron-down' : 'chevron-right'} aria-expanded={full} onclick={() => store.unfolded.set(w, !full)} tip={full ? 'Show only what is set' : 'Show every trait and color'} data-testid="card-fold"><i style:background={whoColor(w)}></i><b>{nameOf(w)}</b></Button>{/if}{#if keyOf(w)}<span class="k-hint num key" data-testid="card-key" {@attach tooltip(`Key ${keyOf(w)} paints ${nameOf(w)}`)}>{keyOf(w)}</span>{/if}
          {#if ch}
            <span class="pre">
              {#if Object.keys(guesses[w] || {}).length}<Button size="sm" variant="ghost" icon="check" onclick={() => store.setCard(w, acceptGuesses(store.card(w), guesses[w]), 'Card: guesses kept')} tip="Keep every guess on this card">Accept</Button>{/if}
              <Button size="sm" variant="ghost" disabled={!o} onclick={() => swap(w, 'cards')} tip={o ? `Swap cards with ${whoName(o)} (paint stays)` : why(w)} data-testid="card-swap-cards">Swap cards</Button>
            </span>
          {/if}
        </div>
        {#if !full}
          {@const said = cardWords(c, guesses[w])}
          {@const colors = ch ? paletteSlots(store.card(w), guesses[w]).map((s) => ({ s, slot: slotOf(store.card(w), s) })).filter((x) => x.slot?.c) : []}
          <Button size="sm" variant="ghost" full class="said" onclick={() => store.unfolded.set(w, true)} data-testid="card-said" tip="Show every trait and color">
            {#if said.is.length}<span>{said.is.join(', ')}</span>{/if}
            {#if said.not.length}<span class="q">no {said.not.join(', ')}</span>{/if}
            {#if said.guess.length}<span class="q g">{said.guess.join(', ')}?</span>{/if}
            {#if colors.length}<span class="sws">{#each colors as x (x.s)}<i class="sw" style:background={swatch(x.slot)}></i>{/each}</span>{/if}
            {#if said.empty && !said.guess.length}<span class="q">Nothing set</span>{/if}
          </Button>
        {:else}
        {#if ch}
          <div class="pre">
            {#each Object.keys(PRESETS) as p (p)}
              <Button size="sm" variant="ghost" onclick={() => store.setCard(w, own(preset(store.card(w), p)))} tip={p === 'none' ? 'No genitals' : `Sets ${PRESETS[p].join(', ')}`}>{p[0].toUpperCase() + p.slice(1)}</Button>
            {/each}
          </div>
          <div class="row">
            <Select size="sm" options={opts(Object.keys(HOUSING), 'housing')} value={c.housing || ''} onchange={(v) => { store.setCard(w, withHousing(store.card(w), v)); leave(); }} label="Genital housing" />
            <Select size="sm" options={opts(Object.keys(SHAFT), 'shaft')} value={c.shaft || ''} onchange={(v) => { setShaft(w, v); leave(); }} label="Shaft type" />
            {#if c.shaft === 'other'}<TextField size="sm" value={c.shaftOther || ''} placeholder="which" label="Other shaft type" onchange={(v) => store.setCard(w, withShaft(store.card(w), 'other', v.trim()))} />{/if}
            {#if c.toy}<span class="k-hint toy">{whoName(c.toy)}</span>{/if}
            <Button size="sm" variant="ghost" disabled={!o} onclick={() => swap(w, 'genitals')} tip={o ? `Swap genitals with ${whoName(o)}` : why(w)} data-testid="card-swap-genitals">Swap genitals</Button>
          </div>
          <div class="row">
            <Select size="sm" class={fg ? 'det' : ''} options={famOpts(fg)} value={store.card(w).family || ''} onchange={(v) => setFamily(w, v)} label="Body family" data-testid="card-family" />
            {#if store.card(w).family === 'other'}<TextField size="sm" value={store.card(w).familyOther || ''} placeholder="which" label="Other body family" onchange={(v) => store.setCard(w, withFamilyValue(store.card(w), 'other', v))} data-testid="card-family-other" />{/if}
          </div>
        {:else if entity(w)?.kind === 'toy'}
          <div class="row">
            <Select size="sm" options={opts(TOY_SHAFTS, 'shaft')} value={c.shaft || ''} onchange={(v) => { store.setCard(w, withShaft(store.card(w), v, store.card(w).shaftOther)); leave(); }} label="Shaft type" data-testid="card-toy-shaft" />
            {#if c.shaft === 'other'}<TextField size="sm" value={c.shaftOther || ''} placeholder="which" label="Other shaft type" onchange={(v) => store.setCard(w, withShaft(store.card(w), 'other', v.trim()))} />{/if}
          </div>
        {/if}
        <div class="chips">
          {#each anatomyFor(w) as a (a)}
            {@const f = 'anatomy.' + a}
            {@const mine = ownOf(c, f)}
            {@const v = anatomyOf(c, a, has(w, a))}
            {@const sc = detectedScore(c, f)}
            <Chip class="st-{v || 'unknown'} {sc != null || (v && !mine) ? 'det' : ''}" onclick={(e) => step(w, f, { absent: e.shiftKey })} oncontextmenu={(e) => { e.preventDefault(); step(w, f, { absent: true }); }} {@attach tooltip(mine === 'absent' ? 'Absent, never suggested: click clears' : mine ? 'Applied: click clears · right click absent' : sc != null ? `Guess ${sc.toFixed(2)} (${c.detected[f].by}): click applies` : v && !mine ? `Expected by the ${c.shaft} shaft: click applies` : 'Click applies · right click absent')}>{label(c, f)}{#if sc != null}<em class="num">{sc.toFixed(2)}</em>{/if}</Chip>
          {/each}
        </div>
        {#if ch}
          <div class="chips">
            {#each Object.entries(FIELDS) as [f, vals] (f)}
              {#each vals as x (x)}
                {@const on = ownOf(c, f) === x}
                {@const sc = !ownOf(c, f) && c.detected?.[f]?.value === x && c.detected[f].by !== 'family' ? c.detected[f].score : null}
                {@const fam = !ownOf(c, f) && c.detected?.[f]?.value === x}
                <Chip class="st-{on ? 'present' : 'unknown'} {fam ? 'det' : ''}" onclick={() => step(w, f, { value: x })} {@attach tooltip(on ? `${f[0].toUpperCase() + f.slice(1)}: click clears` : sc != null ? `Guess ${sc.toFixed(2)}: click applies` : `${f[0].toUpperCase() + f.slice(1)}: click applies`)}>{x}{#if sc != null}<em class="num">{sc.toFixed(2)}</em>{/if}</Chip>
              {/each}
            {/each}
          </div>
          <span class="k-hint" data-testid="card-palette-hint">Colors are for telling characters apart. Suggest does not read them.</span>
          <div class="chips" data-testid="card-palette">
            {#each paletteSlots(store.card(w), guesses[w]) as s (s)}
              {@const p = pal(w, s)}
              {@const acc = s.startsWith('accent.')}
              <Chip class="{p.guess ? 'det' : p.slot?.c ? '' : 'st-unknown'} {ed?.w === w && ed.s === s ? 'picking' : ''}" onclick={() => open(w, s)} oncontextmenu={(e) => { e.preventDefault(); quick(w, s); }}
                draggable={acc ? 'true' : undefined} ondragstart={acc ? () => { dragFrom = Number(s.slice(7)); } : undefined} ondragover={acc ? (e) => e.preventDefault() : undefined} ondrop={acc ? () => dropOn(w, s) : undefined}
                {@attach tooltip(`${slotName(s, store.card(w), guesses[w])}${p.slot?.c ? ' ' + hexOf(p.slot) : ''}${p.guess ? ` · guess ${p.guess.score.toFixed(2)}` : ''}: click edits`)}><i class="sw" class:empty={!p.slot?.c} style:background={swatch(p.slot)}></i>{slotName(s, store.card(w), guesses[w])}</Chip>
            {/each}
            <Button size="sm" variant="ghost" icon="add" onclick={() => addAccent(w)} tip="Add an accent or marking color">accent</Button>
            {#if fill}<Button size="sm" variant="ghost" onclick={() => fill(w)} tip="Fill from this character's paint on this frame">From paint</Button>{/if}
            <Button size="sm" variant="ghost" disabled={!o} onclick={() => swap(w, 'colors')} tip={o ? `Swap colors with ${whoName(o)}` : why(w)} data-testid="card-swap-colors">Swap colors</Button>
          </div>
        {/if}
        {/if}
        {#if ed?.w === w}
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <div class="editor" role="dialog" aria-label="Edit {slotName(ed.s, store.card(w), guesses[w])}" tabindex="-1" onkeydown={edKey} data-testid="card-palette-editor">
            <div class="row">
              <i class="big" class:empty={!ed.draft?.c} style:background={swatch(ed.draft)}></i>
              <TextField size="sm" value={ed.hex} placeholder="hex" label="Color as hex" onchange={(v) => setColor(labOfHex(v))} />
              <Button size="sm" variant="ghost" onclick={() => { colorEl.value = hexOf(ed.draft?.c || [0.6, 0, 0]); colorEl.click(); }} tip="The system color picker">Pick</Button>
              <Button size="sm" variant="ghost" disabled={!pick} onclick={sample} tip={pick ? 'Click the picture; Shift+click adds a sample' : 'No picture to sample here'}>Sample</Button>
            </div>
            {#if ed.draft?.samples?.length > 1}
              <div class="chips">
                {#each ed.draft.samples as sm, i (i)}<Chip removable label="sample {i + 1}" onremove={() => dropSample(i)}><i class="sw" style:background={hexOf(sm)}></i>{i + 1}</Chip>{/each}
              </div>
            {/if}
            {#if ed.s.startsWith('accent.')}<TextField size="sm" full value={ed.draft?.name || ''} placeholder="name (socks, stripes)" label="Accent name" onchange={(v) => { ed = { ...ed, draft: { ...(ed.draft || { c: [0.6, 0, 0] }), name: v.trim() || undefined } }; }} />{/if}
            <div class="row">
              <Button size="sm" variant="primary" onclick={accept} tip="Keep it (Enter)">Done</Button>
              <Button size="sm" variant="ghost" onclick={() => { ed = { ...ed, draft: null, hex: '' }; }} tip="No color here">Clear</Button>
              {#if ed.s.startsWith('accent.')}<Button size="sm" variant="ghost" onclick={removeAccent} tip="Remove this accent">Remove</Button>{/if}
              <Button size="sm" variant="ghost" onclick={() => { ed = null; }} tip="Leave it as it was (Escape)">Cancel</Button>
            </div>
          </div>
        {/if}
      </div>
    {/each}
    <div class="add">
      {#each ['top', 'bottom'] as k (k)}
        <Button size="sm" variant="ghost" icon="add" onclick={() => store.add(nextOfKind(roster, k))} tip={`Adds ${whoName(nextOfKind(roster, k))}`}>{k === 'bottom' ? 'Bottom' : 'Top'}</Button>
      {/each}
    </div>
  </div>
</Section>

<style>
  .list { display: grid; gap: var(--space-2); padding: var(--space-2) var(--space-4) var(--space-3); }
  .card { position: relative; display: grid; gap: var(--space-2); padding: var(--space-2) var(--space-3); border: 1px solid var(--line-1); border-radius: var(--radius); background: var(--bg); }
  .hd { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
  .hd i { display: inline-block; width: 9px; height: 9px; border-radius: var(--radius); flex: none; }
  .hd :global(.fold) { gap: var(--space-1); padding: 0; margin-left: calc(-1 * var(--space-2)); }
  .hd :global(.fold .k-button-label) { display: flex; align-items: center; gap: var(--space-2); }
  .card :global(.k-button.said) { height: auto; padding: 0; justify-content: flex-start; color: var(--tx-val); font-weight: 400; white-space: normal; text-align: left; }
  .card :global(.said .k-button-label) { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-3); line-height: var(--lh); }
  .q { color: var(--tx-mut); }
  .g { text-decoration: underline dotted; text-underline-offset: 3px; }
  .sws { display: inline-flex; gap: var(--space-1); }
  .sws .sw { margin: 0; }
  .hd b { color: var(--tx-hi); font-weight: 500; white-space: nowrap; }
  .key { flex: none; }
  .grp { min-width: 4.5em; align-self: center; }
  .hd .pre { margin-left: auto; }
  .pre { display: flex; flex-wrap: wrap; gap: var(--space-1); }
  .row { display: flex; flex-wrap: wrap; gap: var(--space-2); min-width: 0; align-items: center; }
  .card > .pre, .row > :global(.k-button) { margin-left: calc(-1 * var(--space-2)); }   /* the words of a bare button start where the fields do */
  .card > .pre > :global(.k-button), .row > :global(.k-button) { padding: 0 var(--space-2); }
  .toy { white-space: nowrap; }
  .chips { display: flex; flex-wrap: wrap; gap: var(--space-1); }
  .chips :global(.st-unknown) { color: var(--tx-ghost); border-style: dashed; border-color: var(--line-1); }
  .chips :global(.st-present) { color: var(--tx-hi); border-color: var(--sel-line); }
  .chips :global(.st-absent) { color: var(--tx-mut); text-decoration: line-through; }
  .chips :global(.det), .row :global(.det) { border-style: dotted; color: var(--tx-val); }
  .card :global(.det input::placeholder) { color: var(--tx-val); }
  .chips :global(.picking) { border-color: var(--sel-line); }
  .chips em { font-style: normal; color: var(--tx-mut); margin-left: var(--space-1); }
  .sw { display: inline-block; width: 14px; height: 10px; border-radius: var(--radius); margin-right: var(--space-1); vertical-align: -1px; border: var(--bw) solid var(--line-2); }
  .sw.empty, .big.empty { background: repeating-linear-gradient(135deg, var(--line-2) 0 1px, transparent 1px 3px); }
  .editor { display: grid; gap: var(--space-2); padding: var(--space-2); border: 1px solid var(--sel-line); border-radius: var(--radius); background: var(--bg-card); box-shadow: var(--shadow-2); }
  .big { display: inline-block; width: 40px; height: 22px; border-radius: var(--radius); border: var(--bw) solid var(--line-2); flex: none; }
  .num { font-family: var(--mono); font-variant-numeric: tabular-nums; }
  .add { display: flex; gap: var(--space-2); }
</style>

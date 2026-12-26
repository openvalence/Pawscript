<script>
  // The Groups tool's assign picker (paw-1mo; a rig picker since paw-h8c): a small popover at the pointer (A: for clicking, A again closes; Shift+A: for typing; right
  // click on a group, the assign-all pass, or after each stroke when the tool asks), or where the owner last dragged it
  // by its title (settings 'tracking.groups.pickerAt', stage fractions; double-click the title: back to the pointer).
  // the roster on top (keys 1-4: Bottom / Top / Toy / Tentacle, again = the next one; + adds one), the character's body below (BodyFigure: click a
  // drawn part, the genital inset beside it; its card decides the drawing and what is offered); parts it has painted here are filled. Typing filters ("ba" Enter = balls; the free ones first),
  // in either mode; Enter takes only what the filter or the arrows picked, never the part the pointer is over. Arrows move, Enter or a click assigns and closes (the pass: on to the next unassigned group), Esc closes (stops the
  // pass). A part dragged off the figure onto a group on the video assigns that group (the overlay's grab).
  import { whoRole, whoName, whoShort, partLabel, partHit, splitName, isUnassigned, IGNORE, isIgnore, KEY_KIND, KINDS, KIND_NAME, entity, groupName } from './groups.js';
  import { TARGETS, keyOf, offersFor, figureOf, paintedOf, offerLabel, whoForPart } from './figure.js';
  import { groupColor, whoColor } from './colors.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import BodyFigure from './BodyFigure.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import { cmd } from '../../app/cmd.js';
  import { eventChord } from '../../app/keymap.js';
  import { isTextField } from '../../app/commands.js';
  import { anatomyFor, valueOf, tap } from './cards.js';
  import Chip from '../../ui/kit/Chip.svelte';

  let { G, x = 0, y = 0, W = 0, H = 0, grab = null, unlessDrag = (f) => f } = $props();
  let q = $state(''), hi = $state(0), input = $state();
  const g = $derived(G.groups[G.picker?.k]);
  // the character: the group's own, else the one given it on the picture (hover 1 / 2 / 3), else the palette's. paw-fqqu: with none of
  // those and none picked here (keys 1-4, the roster), a typed part goes to the one who can have it (figure.js whoForPart); the row says whose
  let whoPick = $state('c1'), whoGiven = $state(false);
  const pickWho = (w) => { whoPick = w; whoGiven = true; };
  const pk = $derived(G.picker?.k);   // its own derived: A's picker turned to typing is the same group, what he typed stays
  $effect(() => { const k = pk; if (k != null) { const own = splitName(G.groups[k]?.name).who || G.whoSet.get(G.groups[k]); whoPick = own || G.who; whoGiven = !!own; q = ''; hi = 0; } });
  const cardOf = (w) => G.cardOf?.(w) || {};
  const who = $derived(whoGiven ? whoPick : whoForPart(q.trim().toLowerCase(), { who: whoPick, roster: G.roster, cardOf, painted: paintedOf(G.groups, g), group: g }));
  // figure.js offersFor: the card's absent parts and groups.js mayBePart (a group carrying a secondary) gray zones out with their reason
  const offers = $derived(offersFor({ who, cardOf, painted: paintedOf(G.groups, g), group: g }));
  const fig = $derived(figureOf(who, cardOf(who), view));
  const opts = $derived.by(() => {
    const all = offers.filter((o) => !o.off).map((o) => ({ ...o, label: offerLabel(o) }));
    const f = q.trim().toLowerCase(), hit = (o) => partHit(f, o.part, o.label);
    const top = new Map((G.proposalFor(g)?.parts || []).map((x, i) => [x.part, i]));   // paw-p9ve: the model's top guesses first (the owner's choice stays one key)
    const rank = (o) => (top.has(o.part) ? top.get(o.part) : 9);
    return [...all.filter((o) => !o.has), ...all.filter((o) => o.has)].filter(hit).map((o, i) => [o, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
  });
  $effect(() => { opts; if (hi >= opts.length) hi = Math.max(0, opts.length - 1); });
  // A opens it for clicking (the field empty, A again closes it), Shift+A or a click into the field for typing (G.picker.type)
  const typing = $derived(G.picker?.type !== false);
  const refocus = () => { if (typing) input?.focus({ preventScroll: true }); };
  $effect(() => { if (input && G.picker) { if (typing) input.focus({ preventScroll: true }); else input.blur(); } });
  // click mode: every key is the picker's while it is open (window capture, ahead of the app's key map): the painter's keys never
  // reach the picture under it (a letter starts the filter); a text field elsewhere keeps its typing
  $effect(() => {
    if (!G.picker || typing) return;
    const kd = (e) => { if (!e.isComposing && !(e.target !== input && isTextField(e.target))) clickKey(e); };
    addEventListener('keydown', kd, true);
    return () => removeEventListener('keydown', kd, true);
  });
  let by = $state('');   // what highlights a part: 'keys' (typing, arrows: Enter takes it), 'hover' (the pointer: only shown), '' nothing
  const eng = $derived(!!by);
  $effect(() => { pk; by = ''; });
  $effect(() => { by = q.trim() ? 'keys' : ''; });
  $effect(() => { const o = eng ? opts[hi] : null; G.pickHover = o ? o.name : ''; return () => { G.pickHover = ''; }; });   // the overlay previews it on the group
  const hiKey = $derived((eng && opts[hi]?.key) || '');
  const dim = $derived(q.trim() ? new Set(TARGETS.map((o) => keyOf(o.part, o.side)).filter((k) => !opts.some((o) => o.key === k))) : null);
  const cur = $derived(g && !isUnassigned(g) ? groupName(splitName(g.name)) : '');
  const pick = (o) => o && G.choose({ who: o.who, part: o.part, side: o.side });
  const hover = (k) => { const n = opts.findIndex((o) => o.key === k); if (n >= 0) { hi = n; if (!q.trim()) by = 'hover'; } };
  const grabPart = $derived(grab ? (e, o) => grab(e, { kind: 'label', who: o.who, part: o.part, side: o.side, text: partLabel(o.name), color: groupColor(o.name) }) : null);
  /** A key the picker acts on in either mode (true), else false. */
  function act(e) {
    const k = e.key, n = eventChord(e);   // n: the number row by its place, whatever it types
    if (k === 'Escape') { G.closePicker(); }   // Space types into the filter (the Groups tool's Space scrubs, never plays)
    else if (k === 'Enter') { if (ignHit && !opts.length) G.setIgnore(!ign); else if (by === 'keys') pick(opts[hi]); }
    else if (k === '`') setView(view === 'rear' ? 'front' : 'rear');
    else if (KEY_KIND[n]) { const kk = G.keyKind?.(n) ?? KEY_KIND[n], w = kk && G.whoOfKind(kk, who); if (w) pickWho(w); }
    else if (k.startsWith('Arrow') || k === 'Tab') {
      const back = k === 'ArrowUp' || k === 'ArrowLeft' || (k === 'Tab' && e.shiftKey), n = Math.max(1, opts.length);
      if (eng || back) hi = (hi + (back ? n - 1 : 1)) % n;   // nothing highlighted yet: the first press shows the first part
      by = 'keys';
    } else return false;
    return true;
  }
  // type mode (the field's keys): the rest types into the filter (never the app's keys)
  function key(e) {
    if (act(e)) e.preventDefault();
    e.stopPropagation();
  }
  // click mode: A closes, Shift+A types, any other letter starts the filter (typing from there on), the rest nothing
  function clickKey(e) {
    if ((e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey && !e.altKey) { if (!e.repeat) { if (e.shiftKey) G.typePicker(); else G.closePicker(); } }
    else if (/^[a-z]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { q += e.key; hi = 0; G.typePicker(); }
    else act(e);
    e.preventDefault(); e.stopPropagation();
  }
  // where: the owner's place for it (stage fractions), else next to the pointer; always on the stage
  const settings = $derived(G.app?.settings);
  // front or rear view (` or the control under the figure; remembered: settings 'tracking.groups.pickerView')
  let viewLocal = $state('front');
  const view = $derived(settings?.get ? (settings.get('tracking.groups.pickerView', 'front') === 'rear' ? 'rear' : 'front') : viewLocal);
  const setView = (v) => { if (settings) settings.set('tracking.groups.pickerView', v); else viewLocal = v; refocus(); };
  const saved = $derived(settings?.get?.('tracking.groups.pickerAt', null));
  let moving = $state(null);   // [left, top] stage px while its title is dragged
  let pw = $state(575), ph = $state(530);
  const clampX = (v) => Math.max(4, Math.min(W - pw - 4, v)), clampY = (v) => Math.max(4, Math.min(H - ph - 4, v));
  const left = $derived(clampX(moving ? moving[0] : Array.isArray(saved) ? saved[0] * W : x + 14));
  const top = $derived(clampY(moving ? moving[1] : Array.isArray(saved) ? saved[1] * H : y + 14));
  function move(e) {
    if (e.button !== 0) return;
    const el = e.currentTarget, ox = e.clientX - left, oy = e.clientY - top;
    el.setPointerCapture?.(e.pointerId);
    const mv = (ev) => { moving = [ev.clientX - ox, ev.clientY - oy]; };
    const up = () => {
      el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (moving && W && H && settings) settings.set('tracking.groups.pickerAt', [+(clampX(moving[0]) / W).toFixed(4), +(clampY(moving[1]) / H).toFixed(4)]);
      moving = null; refocus();
    };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  const left_pass = $derived(G.picker?.pass ? G.unassigned.length : 0);
  // paw-i5qx: Ignore is one of the picker's choices (the group becomes an ignore region, as V then a stroke makes one);
  // typing "ig" + Enter picks it when no part matches
  const ign = $derived(isIgnore(g));
  const ignHit = $derived(q.trim().length > 1 && IGNORE.startsWith(q.trim().toLowerCase()));
</script>

{#if g}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="gpick" class:moving={!!moving} tabindex="-1" bind:clientWidth={pw} bind:clientHeight={ph} style:left="{left}px" style:top="{top}px" role="dialog" aria-label="Assign {partLabel(g.name)}" data-testid="groups-picker"
    onpointerdown={(e) => e.stopPropagation()} onwheel={(e) => e.stopPropagation()}>
    <div class="hd">
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="what" style:--c={groupColor(g.name)} onpointerdown={move} ondblclick={() => settings && settings.set('tracking.groups.pickerAt', null)}
        {@attach tooltip(Array.isArray(saved) ? 'Drag to move (double-click: back to the pointer)' : 'Drag to move the picker')}><i></i>{partLabel(g.name)}</span>
      <input bind:this={input} bind:value={q} oninput={() => (hi = 0)} onkeydown={key} onfocus={() => G.typePicker?.()} class="flt" placeholder={typing ? 'type a part' : 'type a part · A closes'} aria-label="Filter parts" spellcheck="false" autocomplete="off" />
      {#if q.trim() && opts[hi]}<span class="to" data-testid="groups-pick-to">→ {partLabel(opts[hi].name)}</span>{/if}
    </div>
    <div class="ros" role="group" aria-label="Characters">
      {#each G.roster as w (w)}
        <button type="button" class="whob" class:on={who === w} style:--c={whoColor(w)} onclick={() => { pickWho(w); refocus(); }} aria-pressed={who === w} aria-label={whoName(w)} data-testid="groups-pick-who-{w}"
          {@attach tooltip({ text: `${whoName(w)}: ${whoRole(w)}`, shortcut: String(KINDS.indexOf(entity(w)?.kind) + 1) })}><span aria-hidden="true">{whoShort(w)}</span></button>
      {/each}
      <select class="whoadd" aria-label="Add a character" data-testid="groups-pick-add" value="" onchange={(e) => { const k = e.currentTarget.value; e.currentTarget.value = ''; if (k) { pickWho(G.addEntity(k)); refocus(); } }} {@attach tooltip('Add one: the next Bottom, Top, Toy or Tentacle')}>
        <option value="">+</option>
        {#each KINDS as k (k)}<option value={k}>{KIND_NAME[k]}</option>{/each}
      </select>
    </div>
    {#if G.labelMode}
      <!-- the picture's own card: anatomy only, optional (a part marked absent is never suggested for this character here) -->
      <div class="anat" data-testid="groups-pick-card">
        {#each anatomyFor(who) as a (a)}
          {@const v = valueOf(G.cardOf(who), 'anatomy.' + a)}
          <Chip class="ac-{v || 'unknown'}" onclick={(e) => G.setCard(who, tap(G.cardOf(who), 'anatomy.' + a, { absent: e.shiftKey }))} oncontextmenu={(e) => { e.preventDefault(); G.setCard(who, tap(G.cardOf(who), 'anatomy.' + a, { absent: true })); }} {@attach tooltip(v === 'absent' ? `${whoName(who)}: no ${a}, never suggested` : v ? `${whoName(who)}: has ${a}` : `${whoName(who)}: ${a} unknown`)}>{a}</Chip>
        {/each}
      </div>
    {/if}
    <BodyFigure {who} {offers} {fig} {cur} hi={hiKey} {dim} onview={setView} onhover={hover} ongrab={grabPart} onpick={(o, e) => unlessDrag(() => pick(o))(e)}>
      {#snippet extra()}
        <button type="button" class="ign" class:on={ign} class:hi={ignHit} aria-pressed={ign} data-testid="groups-pick-ignore" onclick={() => G.setIgnore(!ign)}
          {@attach tooltip(ign ? 'Ignore region · click: back to unassigned' : 'Ignore region: paint it on what SAM jumps to')}>{ign ? '✓ ignore' : 'ignore'}</button>
        {#if !opts.length && !ignHit}<span class="ft" data-help="painting#the-part-picker/filter-parts">no match</span>{:else if G.picker?.pass}<span class="ft" data-help="painting#the-part-picker/skip-stop">{left_pass} left</span><button type="button" class="lnk" onclick={() => G.skip()} {@attach tooltip('Leave this group unassigned, on to the next one')}>skip</button>{/if}
        {#if splitName(g.name).part === 'penis'}<button type="button" class="lnk" data-testid="groups-find-knot" onclick={() => { const k = G.picker.k; G.closePicker(); G.findKnot(k); }} {@attach tooltip({ text: 'Find a knot on this shaft', shortcut: 'Shift+K' })}>find knot</button>{/if}
        <button type="button" class="lnk" onclick={() => G.closePicker()} {@attach tooltip({ text: G.picker?.pass ? 'Stop assigning' : 'Close the picker', shortcut: 'Esc' })}>{G.picker?.pass ? 'stop' : 'close'}</button>
      {/snippet}
    </BodyFigure>
    <!-- paw-c1m1: what the part does on the next Track, the same switches as its list row's icons (commands: searchable, Quick menu, a reason when grayed) -->
    <div class="tg" data-testid="groups-pick-toggles">
      <Button size="sm" variant="ghost" icon="ruler" {...cmd(G.app, 'tracking.groupsDepth')}>measure depth</Button>
    </div>
  </div>
{/if}

<style>
  .gpick { position: fixed; z-index: 13; width: 575px; box-sizing: border-box; display: flex; flex-direction: column; gap: 6px; padding: 7px 8px 8px; user-select: none;
    background: var(--bg-card); border: 1px solid var(--line-2); border-radius: var(--radius); color: var(--tx); font-size: var(--fs-1);
    box-shadow: var(--shadow-2); pointer-events: auto; }
  .gpick.moving { opacity: .85; }
  .hd { display: flex; align-items: center; gap: 5px; }
  .anat { display: flex; gap: 3px; height: var(--ctl-h-sm); overflow: hidden; }
  .anat :global(.ac-unknown) { color: var(--tx-ghost); border-style: dashed; border-color: var(--line-1); }
  .anat :global(.ac-present) { color: var(--tx-hi); border-color: var(--sel-line); }
  .anat :global(.ac-absent) { color: var(--tx-mut); text-decoration: line-through; }
  .what { display: inline-flex; align-items: center; gap: 5px; color: var(--tx-hi); font-weight: 600; white-space: nowrap; cursor: move; touch-action: none; }
  .what i { width: 9px; height: 9px; border-radius: 50%; background: var(--c); }
  .flt { flex: 1; min-width: 0; font: inherit; color: var(--tx-hi); background: var(--bg-sunken); border: 1px solid var(--line-1); border-radius: var(--radius); padding: 2px 5px; outline: none; }
  .flt:focus { border-color: var(--accent, var(--line-2)); }
  .to { flex: none; color: var(--tx-hi); white-space: nowrap; }
  .ros { display: flex; flex-wrap: wrap; gap: 3px; }
  .whoadd { flex: none; width: 24px; font: inherit; font-weight: 700; color: var(--tx-mut); background: none; border: 1px solid var(--line-1); border-radius: var(--radius); padding: 2px 0; text-align: center; appearance: none; cursor: pointer; }
  .whoadd:hover { color: var(--tx-hi); border-color: var(--line-2); }
  .whob { font: inherit; font-weight: 700; color: var(--c); background: none; border: 1px solid var(--line-1); border-radius: var(--radius); padding: 2px 7px; cursor: pointer; }
  .whob.on { background: color-mix(in srgb, var(--c) 28%, transparent); border-color: var(--c); color: var(--tx-hi); }
  .ft { color: var(--tx-mut); font-size: .92em; white-space: nowrap; }
  .ign { font: inherit; color: var(--tx-mut); background: none; border: 1px dashed var(--line-2); border-radius: var(--radius-pill); padding: 0 7px; line-height: 17px; cursor: pointer; }
  .ign:hover, .ign.hi { color: var(--tx-hi); border-color: var(--tx-mut); }
  .ign.on { color: var(--tx-hi); border-style: solid; border-color: var(--tx-hi); background: color-mix(in srgb, var(--tx-hi) 14%, transparent); }
  .tg { display: flex; gap: 4px; flex-wrap: wrap; }
  .lnk { font: inherit; color: var(--tx-mut); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline dotted; }
</style>

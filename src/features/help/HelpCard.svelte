<!--
  HelpCard: the help of one thing beside it (F1, What is this?): what the guide says it is, its values, tips, its film, and the ways on.
  r: resolve.js. It is placed once on the free side of the thing and stays there; the thing has a thin ring while it is open.
  Escape, a press outside or F1 on something else closes it. It takes the focus only when F1 came from a focused control; Tab then goes
  round in it.
-->
<script>
  import { onMount } from 'svelte';
  import Keys from '../palette/Keys.svelte';
  import Button from '../../ui/kit/Button.svelte';
  import IconButton from '../../ui/kit/IconButton.svelte';
  import Dither from '../../ui/kit/Dither.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import { tabbables } from '../../ui/kit/focus.js';
  import { textOf } from './md.js';
  import { standBeside } from './beside.js';
  import { fileOf } from './guide.js';
  import Blocks from './Blocks.svelte';

  let { app, r, guide, x = NaN, y = NaN, focus = false, onclose, onmore } = $props();
  const TEXTS = 3, TIPS = 3, FOLD = 6;   // paragraphs of a section before Read more; tips before More tips; entries or rows that fold together

  const t = $derived(r.topic), section = $derived(t && guide.section(t));
  // a row of a table is its other cells; a section its first paragraphs, its entries folded by name
  const card = $derived.by(() => {
    if (!t) return { text: [], entries: [], figure: null };
    if (t.kind === 'row') {
      const b = t.blocks[0], cells = b.rows[0].cells.map((c, i) => ({ c, h: textOf(b.head[i]) })).filter(({ c, h }) => c.length && textOf(c) !== t.names.join(', ') && !t.names.includes(textOf(c)) && !(r.keys.length && /^keys?$/i.test(h)) && !/^#?$/.test(h));
      // what the row is one of: 'One slip of 12 on the way in' alone does not say what a Wriggle is
      const p = t.id.startsWith('modifiers-reference#') && section.blocks.find((b) => b.type === 'p'), of = p ? [{ type: 'p', text: [{ b: [{ t: section.title }] }, { t: ': ' }, ...p.text] }] : [];
      const full = (c) => (/[\p{L}\d)]$/u.test(textOf(c)) && textOf(c).includes(' ') ? [...c, { t: '.' }] : c);   // a cell has no full stop, a card's sentence has
      return { text: [...(cells.length === 1 ? [{ type: 'p', text: full(cells[0].c) }] : cells.map(({ c, h }) => ({ type: 'p', text: [{ b: [{ t: h }] }, { t: ': ' }, ...full(c)] }))), ...of], entries: [], figure: figureOf(section) };
    }
    const bs = t.blocks, big = (b) => t.kind === 'heading' && b.type === 'table' && b.rows.length > FOLD, see = (b) => b.type === 'callout' && b.kind === 'see';
    let n = 0;
    let text = bs.filter((b) => b.type !== 'figure' && b.type !== 'term' && b.type !== 'reference' && !see(b)).filter((b) => !big(b) && ++n <= (t.kind === 'heading' ? TEXTS : 8));
    text = text.filter((b, i) => b.type !== 'p' || !textOf(b).endsWith(':') || (text[i + 1] && text[i + 1] === bs[bs.indexOf(b) + 1]));   // 'To add one:' without its list
    return { text, entries: bs.filter((b) => b.type === 'term' || big(b)), figure: figureOf(t) || figureOf(t.kind === 'term' ? nearIn(section) : section) };
  });
  const figureOf = (s) => s?.blocks.find((b) => b.type === 'figure' && b.pictures.some((p) => fileOf(p.src) || (p.film && fileOf(p.film)))) || null;
  // an entry's own picture is the one under it, before the next entry; else the section's first, unless that is another entry's
  const nearIn = (s) => { const bs = s?.blocks || [], i = bs.findIndex((b) => b.type === 'term' && b.blocks === t.blocks), cut = (l) => { const e = l.findIndex((b) => b.type === 'term'); return e < 0 ? l : l.slice(0, e); }, after = cut(bs.slice(i + 1)); return { blocks: after.some((b) => b.type === 'figure') ? after : cut(bs) }; };
  // a section about more than the thing ('Fold held frames' for Fold) may not say what the thing is: the glossary's sentence comes
  // first, without its link, unless the text starts like one ('A tracker that ..')
  const what = $derived.by(() => {
    const one = r.title.replace(/s$/, ''), g = t?.kind === 'heading' && t.names[0] !== r.title && r.how !== 'area' && !t.id.startsWith('glossary#') && guide.find([r.title, one], ['glossary']), p = g && g.blocks[0];
    if (p?.type !== 'p' || (card.text[0]?.type === 'p' && /^(an? |(the )?NAME)/.test(textOf(card.text[0]).toLowerCase().replace(one.toLowerCase(), 'NAME')))) return null;
    return { type: 'p', text: p.text.at(-1).a ? p.text.slice(0, -1) : p.text };
  });
  const count = $derived(card.entries.reduce((n, b) => n + (b.rows?.length ?? 1), 0));
  // only the area is known: the thing's own words first, then what the area is
  const own = $derived(r.how === 'area' && r.own ? r.own.split('\n').filter((l) => l && l !== r.title) : []);
  // the tips made for the thing, else one of its section; those of its whole area only where the card is about the area, else behind
  // the button
  const tips = $derived(guide.tips([r.command, r.setting, t?.id, section?.id], r.area)), all = $derived([...tips.own, ...tips.area]);
  const first = $derived(all.slice(0, r.how === 'area' || t?.id === r.area?.topic ? TIPS : Math.min(TIPS, guide.tips([r.command, r.setting, t?.id]).own.length || (tips.own.length && 1))));
  let more = $state(false);
  const see = $derived((t ? guide.seeAlso(t) : []).slice(0, 3));
  const refOf = (l) => l.page + (l.anchor ? '#' + l.anchor : '');
  const f1 = $derived(app.commands.keysFor('help.this')[0]);

  let el = $state(), ring = $state();
  onMount(() => {
    const stand = standBeside(el, ring, r, x, y);
    if (focus) el.focus({ preventScroll: true });
    const down = (e) => { if (!el.contains(e.target) && !e.target.closest?.('.help-large, [data-help-card]')) onclose(); };
    const key = (e) => {
      if (document.querySelector('.help-large[open]')) return;
      const own = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.key === 'Escape') { own(); onclose(); return; }
      // with the focus in the card, Tab goes round its links and the arrows scroll it (outside of it they are the app's)
      if (!el.contains(document.activeElement) || e.ctrlKey || e.altKey || e.metaKey) return;
      const by = { ArrowDown: 40, ArrowUp: -40, PageDown: 300, PageUp: -300 }[e.key];
      if (by) { own(); el.querySelector('.body').scrollBy(0, by); }
      else if (e.key === 'Tab') { own(); const l = tabbables(el), i = l.indexOf(document.activeElement); l[(i < 0 ? (e.shiftKey ? l.length - 1 : 0) : i + (e.shiftKey ? -1 : 1) + l.length) % l.length].focus(); }
    };
    const dialog = el.closest('dialog');
    // the window, before menus, drags and dialogs that keep Escape for themselves: the card is on top of them
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    dialog?.addEventListener('close', onclose);
    return () => {
      stand();
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      dialog?.removeEventListener('close', onclose);
    };
  });
</script>

<div class="ring" bind:this={ring} popover="manual" aria-hidden="true"></div>
<div class="hc" bind:this={el} popover="manual" role="dialog" aria-labelledby="hc-title" tabindex="-1" data-help-card data-topic={t?.id} data-how={r.how} data-testid="help-card">
  <header>
    <Dither v={0.5} cov={(px, py, w, h, v) => v * Math.max(0, px / w - 0.5) * 1.6 * (0.35 + 0.65 * py / h)} ink="var(--cell-sel)" settle={0} />
    <div class="head">
      <h2 id="hc-title">{r.title}</h2>
      {#each r.keys.slice(0, 3) as k, i (k)}{#if i}<span class="or">or</span>{/if}<Keys keys={k} />{/each}
      <span class="grow"></span>
      <IconButton icon="close" size="sm" label="Close" shortcut="Escape" onclick={() => onclose()} />
    </div>
    {#if r.place && r.place !== r.title}<p class="place">{r.place}</p>{/if}
  </header>
  <div class="body k-scroll">
    {#if own.length}<p class="own">{#each own as l, i (i)}{#if i}<br />{/if}{l}{/each}</p>{/if}
    {#if t && r.how === 'area' && r.title !== t.names[0]}<h3>{t.names[0]}</h3>{/if}
    {#if what}<Blocks blocks={[what]} onlink={onmore} small />{/if}
    {#if card.text.length}<Blocks blocks={card.text} onlink={onmore} onout={(u) => app.backend.openUrl?.(u)} small />{/if}
    {#if card.entries.length}
      {#if count > FOLD}
        <details class="all"><summary><Icon name="chevron-right" size={12} />What is in it <span class="k-num">{count}</span></summary><Blocks blocks={card.entries} onlink={onmore} fold small /></details>
      {:else}<Blocks blocks={card.entries} onlink={onmore} fold small />{/if}
    {/if}
    {#if card.figure}<div class="film"><Blocks blocks={[{ ...card.figure, caption: null }]} small /></div>{/if}
    {#if all.length}
      <section class="tips" aria-label="Tips">
        {#if first.length || more}<span class="k-caps">Tips{#if !tips.own.length && r.area}: {r.area.title}{/if}</span>{/if}
        {#each more ? all : first as tip (tip.id)}<div class="tip"><b>{tip.names.join(', ')}</b><Blocks blocks={tip.blocks} onlink={onmore} small /></div>{/each}
        {#if all.length > first.length && !more}<span class="more"><Button size="sm" variant="ghost" icon="chevron-down" onclick={() => (more = true)}>{first.length ? 'More tips' : `Tips for the ${r.area.title}`} ({all.length - first.length})</Button></span>{/if}
      </section>
    {/if}
  </div>
  <footer>
    <div class="acts">
      {#if t}<Button size="sm" variant="primary" data-testid="help-more" onclick={() => onmore()}>Read more{#if f1}<span class="f1"><Keys keys={f1} /></span>{/if}</Button>{/if}
      {#if r.command}<Button size="sm" variant="ghost" icon="keyboard" onclick={() => { onclose(); app.commands.run('palette.keys', { focus: r.command, slot: r.keys.length ? 0 : -1 }); }}>Edit shortcut</Button>{/if}
    </div>
    {#if see.length}<nav aria-label="See also"><span class="k-caps">See also</span>{#each see as l, i (i)}<a href="#{refOf(l)}" draggable="false" onclick={(e) => { e.preventDefault(); onmore(refOf(l)); }}>{textOf(l.a)}</a>{/each}</nav>{/if}
  </footer>
</div>

<style>
  .hc { position: fixed; inset: auto; margin: 0; padding: 0; width: min(380px, calc(100vw - 16px)); max-height: 600px; overflow: hidden; color: var(--tx); background: var(--bg-card);
    border: 1px solid var(--line-3); border-top: 2px solid var(--accent); border-radius: var(--radius); box-shadow: var(--shadow-3); font: var(--fs-3) / 1.55 var(--font); outline: none; }
  .hc:popover-open { display: flex; flex-direction: column; animation: in var(--t-quick) var(--ease-out); }
  @keyframes in { from { opacity: 0; } }
  .hc:focus-visible { box-shadow: var(--shadow-3), 0 0 0 var(--ring-w) var(--focus); }
  .ring { position: fixed; inset: auto; margin: 0; padding: 0; background: none; border: 1px solid var(--accent); border-radius: var(--radius); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); pointer-events: none; overflow: visible; }
  header { position: relative; flex: none; padding: var(--space-4) var(--space-3) var(--space-4) var(--space-6); border-bottom: 1px solid var(--line-1); }
  .head { position: relative; display: flex; align-items: center; gap: var(--space-3); min-height: var(--ctl-h-sm); color: var(--tx-val); }
  h2 { margin: 0 var(--space-3) 0 0; min-width: 0; font: 500 var(--fs-5) / 1.25 var(--font-head); color: var(--tx-hi); overflow-wrap: anywhere; }
  .or, .place { color: var(--tx-mut); font-size: var(--fs-2); }
  .place { position: relative; margin: 1px 0 0; line-height: 1.4; }
  .grow { flex: 1; }
  .body { flex: 1 1 auto; min-height: 0; display: grid; align-content: start; gap: var(--space-5); padding: var(--space-5) var(--space-6); overflow-wrap: anywhere; }
  .own { margin: 0; color: var(--tx); }
  h3 { margin: 0 0 calc(-1 * var(--space-3)); font: 500 var(--fs-3) / 1.4 var(--font-head); color: var(--tx-hi); }
  .film { width: 100%; }
  .tips { display: grid; gap: var(--space-4); padding: var(--space-4) var(--space-5); border-left: 2px solid var(--accent); background: color-mix(in srgb, var(--accent) 7%, transparent); }
  .tips > .k-caps { color: var(--accent-ink); }
  .tip b { font-weight: 500; color: var(--tx-hi); }
  nav a { color: var(--accent-ink); text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--accent-ink) 40%, transparent); text-underline-offset: 3px; }
  .more { justify-self: start; }
  nav a:hover { text-decoration-color: currentColor; }
  nav a:focus-visible { outline: var(--ring-w) solid var(--focus); outline-offset: 1px; }
  .k-num { color: var(--tx-mut); font-size: var(--fs-1); }
  .all summary { display: flex; align-items: center; gap: var(--space-3); min-height: 24px; color: var(--tx-hi); cursor: pointer; list-style: none; }
  .all summary::-webkit-details-marker { display: none; }
  .all summary > :global(svg) { flex: none; color: var(--tx-mut); }
  .all[open] > summary > :global(svg) { rotate: 90deg; }
  .all summary:hover { color: var(--accent-ink); }
  .all summary:focus-visible { outline: var(--ring-w) solid var(--focus); outline-offset: 1px; }
  .f1 { margin-left: var(--space-3); }
  footer { flex: none; display: grid; gap: var(--space-3); padding: var(--space-4) var(--space-6); border-top: 1px solid var(--line-1); background: var(--bg-raised); }
  .acts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
  nav { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--space-5); font-size: var(--fs-2); }
  @media (prefers-reduced-motion: reduce) { .hc:popover-open { animation: none; } }
</style>

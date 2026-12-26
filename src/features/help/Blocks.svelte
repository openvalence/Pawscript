<!--
  Blocks: the guide's blocks (md.js) drawn: the card and the guide's page use the same. onlink(ref): a link inside the guide
  ('painting#name-a-part'); without it links are plain text. ids: put the anchors on the elements (the page). fold: terms fold behind
  their names (the card). The points of a picture and the rows that name them light each other up (img/<name>.json).
-->
<script>
  import Keys from '../palette/Keys.svelte';
  import Icon from '../../ui/kit/Icon.svelte';
  import Figure from './Figure.svelte';
  import Blocks from './Blocks.svelte';
  import { isKey, textOf, CALLOUTS } from './md.js';
  import { regionsOf } from './guide.js';

  let { blocks, onlink, onout, ids = false, fold = false, small = false } = $props();
  const id = (anchor) => (ids && anchor ? anchor : undefined);
  // a picture with points: the next table or numbered list has one row per point
  const points = $derived(blocks.map((b) => (b?.type === 'figure' && b.pictures.length === 1 ? regionsOf(b.pictures[0].src) : null)));
  let hot = $state('');   // '<block of the picture>:<point>'
  const picOf = $derived.by(() => { let f = -1; return blocks.map((b, i) => { if (points[i]) f = i; else if (b.type === 'table' || b.type === 'ol') { const was = f; f = -1; return was; } return -1; }); });
  const over = (i, k) => (points[picOf[i]]?.some((r) => r.n === k + 1) ? { onpointerenter: () => (hot = `${picOf[i]}:${k + 1}`), onpointerleave: () => (hot = '') } : {});
  const lit = (i, k) => picOf[i] >= 0 && hot === `${picOf[i]}:${k + 1}`;
  const refOf = (s) => s.page + (s.anchor ? '#' + s.anchor : '');
  const STOP = /^[.,;:)]+/;   // what follows a key cap stays on its line
  // in a narrow place a row is its name with its cells under it: each says which column it was, unless that is plain to see
  const columns = (b) => b.head.map((h, k) => { const t = textOf(h); return k && b.head.length > 2 && t && !/^(keys?|what|it )/i.test(t) ? t + ': ' : undefined; });
  const keyName = (k) => k.replace(/\bEsc$/, 'Escape');
</script>

{#snippet text(spans)}{#each spans as s, i (i)}{@const dot = spans[i + 1]?.t?.match(STOP)?.[0]}{#if s.code != null}{#if isKey(s.code)}{#if dot}<span class="nb"><Keys keys={keyName(s.code)} />{dot}</span>{:else}<Keys keys={keyName(s.code)} />{/if}{:else}<code>{s.code}</code>{/if}{:else if s.b}<b>{@render text(s.b)}</b>{:else if s.i}<i>{@render text(s.i)}</i>{:else if s.a && s.page && onlink}<a href="#{refOf(s)}" draggable="false" onclick={(e) => { e.preventDefault(); onlink(refOf(s)); }}>{@render text(s.a)}</a>{:else if s.a && s.href && onout}<a href={s.href} draggable="false" onclick={(e) => { e.preventDefault(); onout(s.href); }}>{@render text(s.a)}</a>{:else if s.a}{@render text(s.a)}{:else if s.img}{s.alt}{:else}{i && s.t && isKey(spans[i - 1].code ?? '') ? s.t.replace(STOP, '') : s.t}{/if}{/each}{/snippet}

{#snippet nested(list)}<Blocks blocks={list} {onlink} {onout} {ids} {small} />{/snippet}
{#snippet item(it)}{#if it.length === 1 && it[0].type === 'p'}{@render text(it[0].text)}{:else}{@render nested(it)}{/if}{/snippet}

<div class="bl" class:small>
  {#each blocks as b, i (i)}
    {#if b.type === 'h'}
      <svelte:element this={'h' + Math.min(6, b.level)} id={id(b.anchor)} tabindex="-1">{@render text(b.text)}</svelte:element>
    {:else if b.type === 'p'}<p>{@render text(b.text)}</p>
    {:else if b.type === 'ul' || b.type === 'ol'}
      <svelte:element this={b.type} start={b.start > 1 ? b.start : undefined}>
        {#each b.items as it, k (k)}<li class:lit={lit(i, k)} {...over(i, k)}>{@render item(it)}</li>{/each}
      </svelte:element>
    {:else if b.type === 'table'}
      {@const heads = columns(b)}
      <table>
        <thead><tr>{#each b.head as h, k (k)}<th style:text-align={b.align[k]}>{@render text(h)}</th>{/each}</tr></thead>
        <tbody>
          {#each b.rows as r, k (k)}
            <tr id={id(r.anchor)} class:lit={lit(i, k)} {...over(i, k)}>{#each r.cells as c, n (n)}<td style:text-align={b.align[n]} class:nil={!c.length} data-head={heads[n]}>{@render text(c)}</td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    {:else if b.type === 'term' && fold}
      <details class="term"><summary><Icon name="chevron-right" size={12} /><span>{@render text(b.title)}</span></summary><div class="def">{@render nested(b.blocks)}</div></details>
    {:else if b.type === 'term'}
      <div class="term" id={id(b.anchor)} tabindex="-1"><div class="t">{@render text(b.title)}</div><div class="def">{@render nested(b.blocks)}</div></div>
    {:else if b.type === 'reference'}
      <dl class="ref">{#each b.items as r, k (k)}<dt>{r.label}</dt><dd>{@render text(r.value)}</dd>{/each}</dl>
    {:else if b.type === 'callout'}
      <div class="call {b.kind}"><span class="k-caps">{CALLOUTS[b.kind]}</span><div>{@render nested(b.blocks)}</div></div>
    {:else if b.type === 'quote'}<blockquote>{@render nested(b.blocks)}</blockquote>
    {:else if b.type === 'figure'}
      <figure class:pair={b.pictures.length > 1}>
        {#each b.pictures as p, k (k)}
          <div class="pic"><Figure {...p} points={points[i]} hot={hot.startsWith(i + ':') ? +hot.split(':')[1] : 0} onhot={(n) => (hot = n ? `${i}:${n}` : '')} />{#if b.pictures.length > 1}<figcaption>{p.alt}</figcaption>{/if}</div>
        {/each}
        {#if b.caption}<figcaption>{@render text(b.caption)}</figcaption>{/if}
      </figure>
    {:else if b.type === 'code'}<pre>{b.text}</pre>{/if}
  {/each}
</div>

<style>
  .bl { display: grid; gap: var(--space-4); min-width: 0; line-height: 1.6; color: var(--tx); overflow-wrap: anywhere; container-type: inline-size; user-select: text; cursor: auto; }
  .bl :global(.bl) { container-type: normal; }
  .bl > :global(*) { margin: 0; min-width: 0; }
  h1, h2, h3, h4, h5, h6 { font: 500 var(--fs-4) / 1.3 var(--font-head); color: var(--tx-hi); outline: none; scroll-margin-top: var(--space-6); }
  h1 { font-size: var(--fs-6); }
  h2 { font-size: 17px; margin-top: var(--space-7) !important; padding-top: var(--space-5); border-top: 1px solid var(--line-1); }
  h3 { font-size: 15px; margin-top: var(--space-5) !important; }
  b { font-weight: 500; color: var(--tx-hi); }
  ul, ol { padding-left: 1.5em; display: grid; gap: var(--space-2); }
  li::marker { color: var(--tx-mut); }
  .nb { white-space: nowrap; }
  code { font: 11px/1.4 var(--mono); padding: 1px 4px; border-radius: var(--radius); background: var(--bg-sunken); color: var(--tx-val); }
  pre { font: 11px/1.6 var(--mono); padding: var(--space-4) var(--space-5); background: var(--bg-sunken); border: 1px solid var(--line-1); overflow-x: auto; white-space: pre; }
  a { color: var(--accent-ink); text-decoration: underline; text-decoration-color: color-mix(in srgb, var(--accent-ink) 40%, transparent); text-underline-offset: 3px; }
  a:hover { text-decoration-color: currentColor; }
  a :global(b) { color: inherit; }
  .term { outline: none; scroll-margin-top: var(--space-6); }
  .term > .t { color: var(--tx-hi); }
  .def { padding-left: var(--space-5); border-left: 1px solid var(--line-1); margin-top: 2px; }
  summary { display: flex; align-items: center; gap: var(--space-3); min-height: 24px; color: var(--tx-hi); cursor: pointer; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary > :global(svg) { flex: none; color: var(--tx-mut); transition: rotate var(--t-quick) var(--ease-out); }
  details[open] > summary > :global(svg) { rotate: 90deg; }
  summary:hover { color: var(--accent-ink); }
  summary:focus-visible, a:focus-visible { outline: var(--ring-w) solid var(--focus); outline-offset: 1px; }
  details .def { margin: 0 0 var(--space-3) 5px; padding-left: 12px; }
  .ref { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px var(--space-5); padding: var(--space-3) var(--space-5); background: var(--bg-raised); border: 1px solid var(--line-1); font-size: var(--fs-2); }
  dt { color: var(--tx-mut); }
  dd { margin: 0; }
  .call { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--space-4); align-items: baseline; padding: var(--space-3) var(--space-5); border-left: 2px solid var(--accent); background: color-mix(in srgb, var(--accent) 7%, transparent); }
  .call > .k-caps { color: var(--accent-ink); }
  .call.note, .call.see { border-color: var(--line-3); background: var(--bg-raised); }
  .call.note > .k-caps, .call.see > .k-caps { color: var(--tx-mut); }
  .call.warning { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 9%, transparent); }
  .call.warning > .k-caps { color: var(--warn-ink); }
  blockquote { padding-left: var(--space-5); border-left: 2px solid var(--line-2); }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-2); line-height: 1.5; }
  th { text-align: left; font-weight: 500; color: var(--tx-mut); padding: var(--space-2) var(--space-4) var(--space-2) 0; border-bottom: 1px solid var(--line-2); }
  td { vertical-align: top; padding: var(--space-3) var(--space-4) var(--space-3) 0; border-bottom: 1px solid var(--line-0); }
  td:first-child { overflow-wrap: break-word; }   /* a row's number stays whole */
  tr, li { scroll-margin-top: var(--space-6); }
  tr.lit, li.lit { background: var(--sel-bg); }
  figure { display: grid; gap: var(--space-3); }
  figure.pair { grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
  .pic { display: grid; gap: var(--space-2); align-content: start; }
  figcaption { font-size: var(--fs-2); color: var(--tx-mut); line-height: 1.5; }
  /* the place a link or a search led to */
  .bl :global(.here) { animation: here 1.6s var(--ease-out); }
  @keyframes here { from { background: var(--sel-bg-hover); } to { background: transparent; } }
  @media (prefers-reduced-motion: reduce) { .bl :global(.here) { animation: none; } summary > :global(svg) { transition: none; } }
  /* the card, or a narrow dock: a row is its name with the rest under it */
  .small table, .small .ref { font-size: var(--fs-2); }
  @container (max-width: 430px) {
    table, tbody, tr, td { display: block; }
    thead { display: none; }
    td { border: 0; padding: 0; text-align: left !important; }
    td.nil { display: none; }
    td[data-head]::before { content: attr(data-head); color: var(--tx-mut); }
    td:first-child { color: var(--tx-hi); }
    tr { padding: var(--space-3) 0; border-bottom: 1px solid var(--line-1); }
    tr:last-child { border: 0; }
    tr.lit { box-shadow: 0 0 0 4px var(--sel-bg); }
    h1 { font-size: 18px; }
  }
</style>

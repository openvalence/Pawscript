<script>
  // A character's parts as a rig picker (paw-h8c): its drawn body (figure.js: one front figure; from behind the card's pose, legs, hooves; tail, wings; the genital inset
  // beside it; every secondary on its owner), body / other / tentacle as chips under it with the `extra` snippet. Every zone is colored in its
  // part's overlay color (groupColor of who_part_side, the picture's colors and side tags): outlined while free, filled once painted; a zone
  // that is `off` is ghosted, its reason the tip, its click inert. No state of its own. Props: who, offers (figure.js offersFor), fig
  // (figure.js figureOf), cur (the name the group already is), hi (the keyboard's key), dim (Set of keys the filter hides, or null),
  // onpick(offer, event), onhover(key | ''), ongrab(pointerdown event, offer) (dragging a part off the figure), extra (a snippet),
  // onview(view) (the front / rear control; none: no control).
  import { VIEW, SCALE, EXTRA, keyOf, figureOf, figureZones, offersFor, zoneTip, zoneName } from './figure.js';
  import SegmentedControl from '../../ui/kit/SegmentedControl.svelte';
  import { whoName, partWord } from './groups.js';
  import { shortTag } from './group-labels.js';
  import { groupColor } from './colors.js';
  import { tooltip } from '../../ui/kit/tooltip.js';

  let { who = 'c1', offers = null, fig = null, cur = '', hi = '', dim = null, onpick, onhover, ongrab, extra, onview } = $props();
  const list = $derived(offers || offersFor({ who }));
  const byKey = $derived(new Map(list.map((o) => [o.key, o])));
  const F = $derived(fig || figureOf(who)), Z = $derived(figureZones(F));
  const cls = (base, o, z) => [base, { has: o.has, cur: o.name === cur, hi: o.key === hi, dim: !!dim?.has(o.key), off: !!o.off, sec: !!z?.sec, far: !!z?.far }];
  const VIEW_OPTS = [{ value: 'front', label: 'front', tip: 'Seen from the front', shortcut: '`' }, { value: 'rear', label: 'rear', tip: 'Seen from behind', shortcut: '`' }];
  const on = (o) => ({
    'data-drop-part': o.part, 'data-drop-side': o.side || undefined, 'aria-label': zoneName(o), 'aria-disabled': o.off ? 'true' : undefined,
    style: `--c: ${groupColor(o.name)}`,
    onclick: (e) => { if (!o.off) onpick?.(o, e); },
    onpointerenter: () => onhover?.(o.off ? '' : o.key), onpointerleave: () => onhover?.(''),
    onpointerdown: (e) => { if (!o.off) ongrab?.(e, o); },
  });
</script>

{#snippet zone(z)}
  {@const o = byKey.get(keyOf(z.part, z.side))}
  {#if o}
    <g role="button" tabindex="-1" class={cls('rg', o, z)} {...on(o)} {@attach tooltip(zoneTip(o, who))}>
      {#if !z.exact}<rect class="hit" x={z.hit[0]} y={z.hit[1]} width={z.hit[2]} height={z.hit[3]} rx="4" />{/if}
      {#each z.d as d (d)}<path class="sh" {d} />{/each}
      {#each z.deco as x (x.d)}<path class={x.k} d={x.d} />{/each}
      {#if z.t && o.side}<text class="tag" aria-hidden="true" x={z.t[0]} y={z.t[1]}>{shortTag(o.name)}</text>{/if}
    </g>
  {/if}
{/snippet}

<div class="fig" data-testid="body-figure">
  <svg viewBox="0 0 {VIEW[0]} {VIEW[1]}" width={VIEW[0] * SCALE} height={VIEW[1] * SCALE} role="group" aria-label="{whoName(who)}'s body">
    <g class="guide" aria-hidden="true">
      {#each Z.wings as d (d)}<path class="wing" {d} />{/each}
      {#each Z.guides.body as d (d)}<path {d} />{/each}
    </g>
    {#each Z.body as z (z.id)}{@render zone(z)}{/each}
    {#each Z.captions as c (c.side)}<text class="cap" x={c.x} y={c.y}>{c.text}</text>{/each}
    <g transform="translate({Z.insetX} 0) scale({Z.insetScale})" role="group" aria-label="Genitals">
      {#each Z.guides.inset as d (d)}<path class="frame" {d} />{/each}
      {#each Z.inset as z (z.id)}{@render zone(z)}{/each}
    </g>
  </svg>
  <div class="row">
    {#each EXTRA.map((p) => byKey.get(p)).filter(Boolean) as o (o.key)}
      <button type="button" class={cls('chip', o)} {...on(o)} {@attach tooltip(zoneTip(o, who))}>{partWord(o.part)}</button>
    {/each}
    {#if onview && F.kind === 'body'}<SegmentedControl size="sm" label="View" options={VIEW_OPTS} value={F.view} onchange={(v) => onview(v)} data-testid="body-figure-view" />{/if}
    {#if extra}<span class="corner">{@render extra()}</span>{/if}
  </div>
</div>

<style>
  .fig { display: flex; flex-direction: column; gap: 6px; }
  svg { display: block; overflow: visible; width: 100%; height: auto; }
  .guide path { fill: color-mix(in srgb, var(--tx) 10%, var(--bg-card)); stroke: color-mix(in srgb, var(--tx) 26%, var(--bg-card)); stroke-width: 1; stroke-linejoin: round; pointer-events: none; }
  .guide path.wing { fill: color-mix(in srgb, var(--tx) 6%, var(--bg-card)); stroke-dasharray: 3 2; }
  .frame { fill: none; stroke: color-mix(in srgb, var(--tx) 22%, var(--bg-card)); stroke-width: 1; pointer-events: none; }
  .rg { cursor: pointer; outline: none; }
  .rg .hit { fill: transparent; stroke: none; pointer-events: all; }
  .rg:hover .hit, .rg.hi .hit, .rg:focus-visible .hit { fill: color-mix(in srgb, var(--c) 14%, transparent); stroke: var(--tx-hi); stroke-width: 1; stroke-dasharray: 3 2; }
  .rg .sh { fill: color-mix(in srgb, var(--c) 16%, var(--bg-card)); stroke: color-mix(in srgb, var(--c) 75%, var(--tx)); stroke-width: 1.2; stroke-linejoin: round; transition: fill var(--t-quick); }
  .rg.far .sh { fill: color-mix(in srgb, var(--c) 8%, transparent); stroke-dasharray: 2.5 2; stroke-width: .9; }
  .rg.sec:not([data-drop-part='knot']) .sh { fill: color-mix(in srgb, var(--c) 30%, var(--bg-card)); stroke-width: 1; stroke-dasharray: 2 1.5; }
  .rg[data-drop-part='knot'] .sh { fill: color-mix(in srgb, var(--c) 30%, var(--bg-card)); stroke-width: 1.4; }
  .rg .muz { fill: color-mix(in srgb, var(--c) 32%, var(--bg-card)); stroke: none; pointer-events: none; }
  .rg .dot { fill: var(--tx-hi); stroke: none; opacity: .75; pointer-events: none; }
  .rg .line { fill: none; stroke: color-mix(in srgb, var(--c) 75%, var(--tx)); stroke-width: .9; opacity: .6; pointer-events: none; }
  .rg .tag { font: 700 8.5px/1 var(--font-ui, sans-serif); fill: var(--tx-hi); text-anchor: middle; dominant-baseline: central; pointer-events: none; paint-order: stroke; stroke: color-mix(in srgb, var(--c) 16%, var(--bg-card)); stroke-width: 2.5px; }
  .cap { font: 600 9px/1 var(--font-ui, sans-serif); fill: var(--tx-mut); text-anchor: middle; }
  .rg.has .sh { fill: color-mix(in srgb, var(--c) 72%, var(--bg-card)); }
  .rg.has .muz { fill: color-mix(in srgb, var(--c) 45%, var(--bg-card)); }
  .rg.has .tag { fill: var(--bg-card); stroke: color-mix(in srgb, var(--c) 72%, var(--bg-card)); }
  .rg:hover .sh, .rg.hi .sh, .rg:focus-visible .sh { fill: color-mix(in srgb, var(--c) 45%, var(--bg-card)); stroke: var(--tx-hi); stroke-width: 1.8; }
  .rg.has:hover .sh, .rg.has.hi .sh { fill: color-mix(in srgb, var(--c) 88%, var(--tx-hi)); }
  .rg.cur .sh { stroke: var(--tx-hi); stroke-width: 1.8; stroke-dasharray: 3 2; }
  .rg.dim, .chip.dim { opacity: .22; }
  .rg.off, .chip.off { opacity: .45; cursor: not-allowed; }
  .rg.off .sh { fill: none; stroke: var(--tx-ghost); stroke-dasharray: 2 2; pointer-events: all; }
  .rg.off:hover .hit { fill: none; stroke: none; }
  .row { display: flex; align-items: center; gap: 4px; height: 26px; white-space: nowrap; }
  .corner { margin-left: auto; display: flex; align-items: center; gap: 6px; }
  .chip { font: inherit; color: var(--tx); background: color-mix(in srgb, var(--c) 10%, transparent); border: 1px solid color-mix(in srgb, var(--c) 72%, var(--tx)); border-radius: var(--radius-pill); padding: 2px 9px; min-height: 24px; cursor: pointer; }
  .chip.has { background: color-mix(in srgb, var(--c) 72%, var(--bg-card)); color: var(--bg-card); font-weight: 600; }
  .chip:hover, .chip.hi { background: color-mix(in srgb, var(--c) 40%, transparent); color: var(--tx-hi); }
  .chip.cur { outline: 1px dashed var(--tx-hi); outline-offset: 1px; }
</style>

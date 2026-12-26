<!-- One look as a tile (the Modifiers panel, LookStrip): its picture from its real math (lib/fx-looks.js previewOf: dashed = the strokes
     before, solid = after). Held, it plays (peekLook); a click puts it on (pickLook); dragged, it lands on the timeline (lookDrop);
     ⋯ or a right-click: its menu. No rows of its own change size: the name field takes the name's place. -->
<script>
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { Button, IconButton, showContextMenu } from '../../ui/kit/index.js';
  import { previewOf, kindLabel, kindColor, isOwn, firstLook, NAME_MAX } from '../../lib/fx-looks.js';
  import { peekLook, endPeek, pickLook, lookMenu, renameLook, isDefault, naming } from './looks.svelte.js';
  import { libDrag } from './library.js';

  /** e: the modifier the tile goes onto (the strip's); none: what looks.svelte.js targetFor says. on: it is the look in use. */
  let { app, look, e = undefined, on = false, where = 'panel', kind = true } = $props();
  const H = 44;
  const pic = $derived.by(() => {
    const p = previewOf(look), [a, b] = p.view, [lo, hi] = p.y, X = (t) => ((t - a) / (b - a)) * 100, Y = (v) => H - 4 - ((v - lo) / (hi - lo)) * (H - 8);
    const line = (s) => {
      let i = s.findIndex((q) => q.at >= a), j = s.findIndex((q) => q.at > b);
      return s.slice(Math.max(0, i - 1), j < 0 ? undefined : j + 1).map((q) => `${X(q.at).toFixed(2)},${Y(q.pos).toFixed(2)}`).join(' ');
    };
    return { before: line(p.before), after: line(p.after), marks: p.marks.map(X) };
  });
  const named = $derived(naming.id === look.id && naming.where === where && isOwn(look));
  const std = $derived(isDefault(app, look) && look !== firstLook(look.kind)), what = $derived(kindLabel(look.kind));

  let quiet = false;   // after a click it plays for real: not tried again until the pointer comes back
  const enter = (ev) => { if (ev.pointerType !== 'touch' && !ev.buttons && !quiet) peekLook(app, look, { e }); };
  const leave = () => { quiet = false; endPeek(); };
  function pick() { quiet = true; pickLook(app, look, { e, src: where }); }
  function menu(ev) { endPeek(); quiet = true; showContextMenu(ev, lookMenu(app, look, where), { label: look.name }); }
  function drag(ev) {
    endPeek();
    libDrag.entry = look;
    ev.dataTransfer.effectAllowed = 'copy';
    ev.dataTransfer.setData('text/plain', `${what}: ${look.name}`);
  }
  const field = (el) => { el.focus(); el.select(); };
  function key(ev) {
    ev.stopPropagation();
    if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); naming.id = null; }
  }
  $effect(() => () => endPeek());   // gone under the pointer (deleted, folded, searched away)
</script>

<div class="tile" class:on style:--c={kindColor(look.kind)} role="group" onpointerenter={enter} onpointerleave={leave} oncontextmenu={menu} data-look={look.id}>
  <Button class="look-hit" draggable="true" pressed={on} aria-label="{what}: {look.name}" tip={look.tip ?? 'A look you saved'} ondragstart={drag} ondragend={() => (libDrag.entry = null)} onclick={pick}>
    <svg viewBox="0 0 100 {H}" preserveAspectRatio="none" aria-hidden="true">
      {#each pic.marks as x (x)}<line x1={x} x2={x} y1="0" y2={H} class="mark" />{/each}
      <polyline points={pic.before} class="was" /><polyline points={pic.after} class="is" />
    </svg>
    <span class="name" class:off={named}>{look.name}</span>
    {#if kind}<span class="kind">{what}</span>{/if}
  </Button>
  {#if std}<span class="std" role="img" aria-label="Default" {@attach tooltip(`Every new ${what} starts from this`)}></span>{/if}
  <IconButton size="sm" icon="more" class="look-more" label="More for {look.name}" tip="Default, rename, delete" onclick={menu} />
  {#if named}<input class="rename" value={look.name} maxlength={NAME_MAX} aria-label="Look name" {@attach field} onkeydown={key} onblur={(ev) => { if (naming.id === look.id) renameLook(app, look.id, ev.currentTarget.value); }} />{/if}
</div>

<style>
  .tile { position: relative; min-width: 0; background: var(--bg-card); border: 1px solid var(--line-2); border-radius: var(--radius); }
  .tile:hover { border-color: var(--highlight); }
  .tile.on { border-color: var(--c); box-shadow: inset 0 0 0 1px var(--c); }
  .tile :global(.look-hit) { display: block; width: 100%; height: auto; padding: 3px; border: 0; background: none !important; text-align: left; line-height: normal; cursor: grab; }
  .tile :global(.look-hit:active) { cursor: grabbing; }
  .tile :global(.look-hit > .k-button-label) { display: flex; flex-direction: column; }
  svg { display: block; width: 100%; height: 44px; border-radius: var(--radius); background: var(--bg-sunken); overflow: hidden; }
  polyline { fill: none; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
  .was { stroke: var(--tx-ghost); stroke-width: 1; stroke-dasharray: 2 2; }
  .is { stroke: var(--c); stroke-width: 1.5; }
  .mark { stroke: var(--c); stroke-width: 1; stroke-dasharray: 1 3; opacity: .7; vector-effect: non-scaling-stroke; }
  .name, .kind { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 2px; }
  .name { margin-top: 3px; font-size: var(--fs-2); line-height: 16px; color: var(--tx-hi); }
  .name.off { visibility: hidden; }
  .kind { font-size: var(--fs-1); line-height: 14px; color: var(--tx-mut); }
  .std { position: absolute; left: 7px; top: 7px; width: 6px; height: 6px; border-radius: var(--radius-pill); background: var(--c); }
  .tile :global(.look-more) { position: absolute; right: 4px; top: 4px; width: 20px; min-width: 0; height: 18px; background: var(--bg-card); opacity: 0; }
  .tile:hover :global(.look-more), .tile :global(.look-more:focus-visible) { opacity: 1; }
  .rename { position: absolute; left: 3px; right: 3px; top: 49px; width: auto; height: 18px; padding: 0 2px; box-sizing: border-box; border: 1px solid var(--focus); border-radius: var(--radius); background: var(--bg-sunken); color: var(--tx-hi); font: inherit; font-size: var(--fs-2); outline: none; }
</style>

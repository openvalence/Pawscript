<!-- The modifiers over this one's span in the order they play (lib/fx.js orderOf): drag a row to move it, Alt+up / down on a focused one, its eye mutes
     it, a click selects it. One undo step a drag. -->
<script>
  import { ToggleButton, Icon } from '../../ui/kit/index.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { moveInOrder } from '../../lib/fx.js';
  import { lookKind, kindLabel, kindColor } from '../../lib/fx-looks.js';
  import { stateOf } from './looks.svelte.js';
  import { muteFx, commitFx } from './commands-fx.js';
  import { tl } from './state.svelte.js';

  let { app, S, id } = $props();
  const ROW = 24;
  let drag = $state.raw(null);
  const name = (e) => kindLabel(lookKind(e));
  function select(e) { tl.cut = null; tl.fxSel = []; if (e.on) { tl.fx = null; tl.mark = e.on; } else { tl.mark = null; tl.fx = e.id; } }
  const move = (e, to) => { const next = moveInOrder(app.doc.fx, e.id, to); if (next !== app.doc.fx) commitFx(app, `${name(e)}: order`, next); };
  function down(ev, e, i) { if (ev.button || ev.target.closest('.eye')) return; ev.currentTarget.setPointerCapture(ev.pointerId); drag = { e, i, y: ev.clientY, dy: 0, to: i }; }
  function over(ev) { if (!drag) return; const dy = ev.clientY - drag.y; drag = { ...drag, dy, to: Math.min(S.length - 1, Math.max(0, drag.i + Math.round(dy / ROW))), moved: drag.moved || Math.abs(dy) > 3 }; }
  function up() { const d = drag; drag = null; if (!d) return; if (!d.moved) select(d.e); else if (d.to !== d.i) move(d.e, d.to); }
  const shift = (i) => (!drag?.moved ? 0 : i === drag.i ? drag.dy : i > drag.i && i <= drag.to ? -ROW : i < drag.i && i >= drag.to ? ROW : 0);
  function key(ev, e, i) {
    if (ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) { ev.preventDefault(); ev.stopPropagation(); move(e, i + (ev.key === 'ArrowUp' ? -1 : 1)); }
    else if (ev.key === 'Enter' && ev.target === ev.currentTarget) { ev.preventDefault(); select(e); }
    else if (ev.key === 'Escape' && drag) { ev.stopPropagation(); drag = null; }
  }
</script>

<div class="stack" role="listbox" aria-label="Order they play in" tabindex="-1">
  {#each S as e, i (e.id)}
    <div class="row" class:me={e.id === id} class:off={e.muted} class:held={drag?.moved && drag.i === i} role="option" aria-selected={e.id === id} tabindex="0" data-stack={e.id} style:transform="translateY({shift(i)}px)"
      onpointerdown={(ev) => down(ev, e, i)} onpointermove={over} onpointerup={up} onpointercancel={() => (drag = null)} onkeydown={(ev) => key(ev, e, i)} {@attach tooltip(drag ? '' : e.id === id ? 'Drag to change when it plays\nAlt+up / down: move it' : 'Click to select it, drag to reorder\nAlt+up / down: move it')}>
      <span class="grip"><Icon name="grip" size={12} /></span><span class="n">{i + 1}</span><i style:background={kindColor(lookKind(e))}></i><b>{name(e)}</b><span class="look">{stateOf(app, e).text}</span>
      <span class="eye"><ToggleButton size="sm" icon={e.muted ? 'eye-off' : 'eye'} pressed={!!e.muted} label={e.muted ? 'Unmute' : 'Mute'} onclick={() => muteFx(app, e.id)} /></span>
    </div>
  {/each}
</div>

<style>
  .stack { display: flex; flex-direction: column; outline: none; }
  .row { display: flex; align-items: center; gap: var(--space-2); height: 24px; padding-left: 2px; border-radius: var(--radius); font-size: var(--fs-1); color: var(--tx-val); cursor: grab; touch-action: none; user-select: none; outline: none; }
  .row:hover { background: color-mix(in srgb, var(--tx-hi) 6%, transparent); }
  .row.me { background: color-mix(in srgb, var(--reality) 14%, transparent); color: var(--tx-hi); }
  .row.held { position: relative; z-index: 1; background: var(--bg-card); box-shadow: var(--shadow-1); cursor: grabbing; }
  .row:focus-visible { box-shadow: inset 0 0 0 1px var(--focus); }
  .row:not(.held) { transition: transform 100ms; }
  .grip { display: grid; color: var(--tx-ghost); }
  .n { width: 10px; text-align: right; color: var(--tx-mut); font-variant-numeric: tabular-nums; }
  i { flex: none; width: 8px; height: 8px; border-radius: var(--radius); }
  b { flex: none; font-weight: 500; }
  .look { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--tx-mut); }
  .off b, .off .look { opacity: .5; }
  .eye { flex: none; }
  @media (prefers-reduced-motion: reduce) { .row { transition: none !important; } }
</style>

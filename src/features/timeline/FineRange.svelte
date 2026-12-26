<!-- One number on a line (value a number) or a from-to with two thumbs (value [from, to]; they may cross: a range turned around). A drag previews
     (oninput), the release is one oncommit, Esc oncancel; Shift: a tenth as fast; double-click: back to `dflt`; the arrows (editor-item.svelte.js) move
     the focused thumb 5 steps, Shift 1. Its readout is typed into on a click. value null: several values (`mixed`). -->
<script>
  import { tick } from 'svelte';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { editorItem } from '../../ui/kit/editor-item.svelte.js';
  import { snapTo } from '../../ui/kit/curve.js';

  let { value, min = 0, max = 1, step = 0.01, dflt, scale = 1, unit = '', label, tip = '', fmt, readout = true, disabled = false, ends = ['From', 'To'], oninput, oncommit, oncancel, testid } = $props();
  const two = $derived(Array.isArray(value)), vals = $derived(two ? value : [value]);
  const word = $derived(fmt ?? ((v) => `${+(v * scale).toFixed(2)}${unit ? ` ${unit}` : ''}`));
  const pct = (v) => 100 * Math.min(1, Math.max(0, ((v ?? min) - min) / (max - min || 1)));
  let track = $state(), drag = $state.raw(null), typing = $state(-1);
  const put = (i, v) => { const s = snapTo(v, { min, max, step }); if (s === vals[i]) return false; oninput?.(two ? value.map((x, k) => (k === i ? s : x)) : s); return true; };
  function down(e) {
    if (e.button || disabled) return;
    const r = track.getBoundingClientRect(), v = min + ((e.clientX - r.left) / r.width) * (max - min), near = vals.map((x) => Math.abs(pct(x) - pct(v)) * r.width / 100);
    const i = two && near[1] <= near[0] && !(near[1] === near[0] && v < vals[0]) ? 1 : 0;
    e.preventDefault();
    track.setPointerCapture(e.pointerId);
    track.querySelectorAll('.t')[i]?.focus({ preventScroll: true });
    const far = !(near[i] <= 10) && !e.shiftKey;   // off the thumb: it comes to the pointer
    drag = { i, x: e.clientX, v: far ? v : vals[i] ?? v, per: (max - min) / r.width, fine: e.shiftKey, moved: far && put(i, v) };
  }
  function move(e) {
    if (!drag) return;
    const at = drag.v + (e.clientX - drag.x) * drag.per * (drag.fine ? 0.1 : 1);
    if (e.shiftKey !== drag.fine) drag = { ...drag, x: e.clientX, v: at, fine: e.shiftKey };
    if (put(drag.i, at)) drag.moved = true;
  }
  function up() { const d = drag; drag = null; if (d?.moved) oncommit?.(); }
  function cancel() { const d = drag; drag = null; if (d?.moved) oncancel?.(); }
  const reset = (e) => { e.preventDefault(); if (dflt === undefined || disabled) return; const same = two ? value.every((v, k) => v === dflt[k]) : value === dflt; if (!same) { oninput?.(dflt); oncommit?.(); } };
  const KEYS = { PageUp: 20, PageDown: -20, Home: -1e9, End: 1e9 };
  function key(e, i) {
    if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); cancel(); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.closest('.fine').querySelectorAll('.val')[i]?.focus(); return; }
    if (!(e.key in KEYS)) return;
    e.preventDefault(); e.stopPropagation();
    if (put(i, (vals[i] ?? min) + KEYS[e.key] * step)) oncommit?.();
  }
  const nudger = (i) => () => ({ nudge: (dx, dy, fine) => { if (put(i, (vals[i] ?? min) + (dx || dy) * step * (fine ? 1 : 5))) oncommit?.(); } });
  const num = (v) => String(+((v ?? min) * scale).toFixed(3));
  function typed(e, i) {
    if (typing !== i) return;
    typing = -1;
    const s = e.currentTarget.value, v = parseFloat(s.replace(',', '.'));
    if (s !== num(vals[i]) && Number.isFinite(v) && put(i, v / scale)) oncommit?.();
  }
  /** The readout is its field: focused it holds the bare number, selected. */
  function type(e, i) { const el = e.currentTarget; typing = i; tick().then(() => el.select()); }
</script>

<div class="fine" class:two class:off={disabled} data-testid={testid}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="track" bind:this={track} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} ondblclick={reset} {@attach tooltip(tip)}>
    <i class="line"></i><i class="fill" style:left="{two ? Math.min(pct(vals[0]), pct(vals[1])) : 0}%" style:width="{two ? Math.abs(pct(vals[1]) - pct(vals[0])) : pct(vals[0])}%"></i>
    {#each vals as v, i (i)}
      <span class="t" class:on={drag?.i === i} class:none={v == null} role="slider" tabindex={disabled ? -1 : 0} aria-label={two ? `${label}: ${ends[i].toLowerCase()}` : label} aria-valuemin={min * scale} aria-valuemax={max * scale}
        aria-valuenow={v == null ? undefined : v * scale} aria-valuetext={v == null ? 'different values' : word(v)} aria-disabled={disabled} style:left="{pct(v ?? (min + max) / 2)}%" onkeydown={(e) => key(e, i)} {@attach editorItem(nudger(i))}></span>
    {/each}
  </div>
  {#if readout}{#each vals as v, i (i)}
    <input class="val" {disabled} value={typing === i ? num(v) : v == null ? 'mixed' : word(v)} aria-label={two ? `${label}: ${ends[i].toLowerCase()}` : `${label}: value`} onfocus={(e) => type(e, i)} onblur={(e) => typed(e, i)}
      onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Escape') typing = -1; if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }} {@attach tooltip(two ? `${ends[i]}\nClick to type` : 'Click to type')} />
  {/each}{/if}
</div>

<style>
  .fine { display: flex; align-items: center; gap: var(--space-2); min-width: 0; flex: 1; }
  .track { position: relative; flex: 1; min-width: 40px; height: 24px; margin: 0 6px; cursor: ew-resize; touch-action: none; }
  .line, .fill { position: absolute; top: 11px; height: 2px; pointer-events: none; }
  .line { left: 0; right: 0; background: var(--line-3); }
  .fill { background: var(--reality); }
  .t { position: absolute; top: 3px; width: 8px; height: 18px; margin-left: -4px; box-sizing: border-box; border: 2px solid var(--reality); border-radius: var(--radius-pill); background: var(--bg-card); outline: none; }
  .track:hover .t, .t.on { outline: 1px solid var(--highlight); outline-offset: 1px; }
  .t:focus-visible { outline: var(--ring-w, 2px) solid var(--focus); outline-offset: 2px; }
  .t.none { border-style: dotted; }
  .val { flex: none; width: 54px; height: 20px; padding: 0 3px; box-sizing: border-box; border: 1px solid transparent; border-radius: var(--radius); background: none; color: var(--tx-val); font: var(--fs-1) / 1 var(--mono);
    font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; cursor: text; }
  .val:hover:not(:disabled) { border-color: var(--line-2); color: var(--tx-hi); }
  .val:focus { outline: none; border-color: var(--focus); background: var(--bg-sunken); color: var(--tx-hi); }
  .off { opacity: .45; }
  .off .track { cursor: default; }
</style>

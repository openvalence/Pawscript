<!-- A curve he draws with dots: the amount over the span (0..1) and the path of a Push in / Pull out (0..100, a dot of null = as tracked there).
     Press on the empty plot: a dot, dragged in the same press; drag a dot; double-click it: gone; right-click: its menu; a click on its value: typed. One
     onput stream and one oncommit a gesture (Esc: oncancel). Shift: a tenth as fast. A focused dot moves with the arrows, Delete removes it.
     ops {move(dots, i, u, v), add(dots, u, v), remove(dots, i)}: the rules of the two (lib/fx-handles.js, lib/fx.js); at(u): the trace, for a null dot. -->
<script>
  import { monotone } from '../../lib/fx-keys.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { editorItem } from '../../ui/kit/editor-item.svelte.js';
  import { showContextMenu } from '../../ui/kit/index.js';
  import { nearestHandle, placeLabels } from '../../ui/kit/curve.js';

  let { dots, max = 1, at = () => 0, lines = [], play = null, ops, height = 80, label, word, scale = 1, color, menu = null, tips = 'Drag it anywhere\nShift: fine · double-click: remove', onput, oncommit, oncancel, testid } = $props();
  const PAD = 9;
  let box = $state(), w = $state(0), drag = $state.raw(null), hot = $state(-1), typing = $state(-1);
  const X = (u) => PAD + u * (w - 2 * PAD), Y = (v) => PAD + (1 - v / max) * (height - 2 * PAD), U = (x) => (x - PAD) / Math.max(1, w - 2 * PAD), V = (y) => max * (1 - (y - PAD) / (height - 2 * PAD));
  const vs = $derived(dots.map(([u, v]) => v ?? at(u)));
  const curve = $derived.by(() => { if (play) return play; const f = monotone(dots.map((d) => d[0]), vs); return Array.from({ length: 81 }, (_, k) => [k / 80, f(k / 80)]); });
  const poly = (P) => P.map(([u, v]) => `${X(u).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const hit = (x, y) => nearestHandle(dots.map((d, i) => ({ x: X(d[0]), y: Y(vs[i]) })), x, y, 13);
  const shown = $derived(drag?.i ?? hot);
  const tag = $derived.by(() => {
    if (shown < 0 || !dots[shown] || !w) return null;
    const it = { x: X(dots[shown][0]), y: Y(vs[shown]), w: word(dots[shown][1], shown).length * 6.1 + 8, h: 16 }, [p] = placeLabels([it], [curve.map(([u, v]) => [X(u), Y(v)])], w, height);
    return { ...p, text: word(dots[shown][1], shown) };
  });

  function down(e) {
    if (e.button || typing >= 0) return;
    const [x, y] = local(e);
    let i = hit(x, y), D = dots, fresh = false;
    if (i < 0) {   // the empty plot: a dot there
      const u = Math.min(1, Math.max(0, U(x)));
      D = ops.add(dots, u, Math.min(max, Math.max(0, V(y))));
      if (D === dots) return;
      i = D.findIndex((d) => !dots.includes(d)); fresh = true;
      onput?.(D);
    }
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    drag = { i, D, x, y, u: D[i][0], v: D[i][1] ?? at(D[i][0]), asis: D[i][1] == null, fine: e.shiftKey, moved: fresh, fresh };
    queueMicrotask(() => box?.querySelectorAll('.d')[i]?.focus({ preventScroll: true }));
  }
  function move(e) {
    const [x, y] = local(e);
    if (!drag) { hot = hit(x, y); return; }
    const k = drag.fine ? 0.1 : 1, u = drag.u + (U(x) - U(drag.x)) * k, v = drag.v + (V(y) - V(drag.y)) * k;
    if (e.shiftKey !== drag.fine) drag = { ...drag, x, y, u, v, fine: e.shiftKey };
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 2) return;
    drag.moved = true;
    onput?.(ops.move(drag.D, drag.i, u, drag.asis && Math.abs(v - at(drag.D[drag.i][0])) < max * 0.03 ? null : v));
  }
  function up() { const d = drag; drag = null; if (d?.moved) oncommit?.(d.fresh ? 'add' : 'move'); }
  function cancel() { const d = drag; drag = null; if (d?.moved) oncancel?.(); }
  const once = (D, how = 'move') => { if (D !== dots) { onput?.(D); oncommit?.(how); } };
  function dbl(e) { const i = hit(...local(e)); if (i >= 0) { e.preventDefault(); hot = -1; once(ops.remove(dots, i), 'remove'); } }
  function key(e, i) {
    if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); cancel(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); once(ops.remove(dots, i), 'remove'); }
    else if (e.key === 'Enter') { e.preventDefault(); typing = i; }
  }
  const nudger = (i) => () => ({ nudge: (dx, dy, fine) => { const d = dots[i]; if (d) once(ops.move(dots, i, d[0] + dx * (fine ? 0.01 : 0.05), dy ? vs[i] + dy * max * (fine ? 0.01 : 0.05) : d[1])); } });
  function context(e) {
    const i = hit(...local(e));
    e.stopPropagation();
    showContextMenu(e, [...(i >= 0 ? [{ label: 'Type a value…', tip: 'Enter the number', shortcut: 'Enter', run: () => (typing = i) }, { label: 'Remove this dot', tip: 'Take it off the curve', shortcut: 'Del', disabled: ops.remove(dots, i) === dots, run: () => once(ops.remove(dots, i), 'remove') }] : []),
      ...(menu?.(i, once) ?? [])], { label });
  }
  function typed(e) {
    const i = typing, v = parseFloat(String(e.currentTarget.value).replace(',', '.'));
    if (i < 0) return;
    typing = -1;
    if (Number.isFinite(v)) once(ops.move(dots, i, dots[i][0], v / scale));
  }
  const field = (el) => { el.focus(); el.select(); };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="plot" class:adding={hot < 0} bind:this={box} bind:clientWidth={w} style:height="{height}px" style:--c={color ?? 'var(--reality)'} aria-label={label} role="group" data-testid={testid}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel} onpointerleave={() => (hot = -1)} ondblclick={dbl} oncontextmenu={context}>
  {#if w}
    <svg width={w} {height} aria-hidden="true">
      <line class="guide" x1={PAD} x2={w - PAD} y1={Y(max)} y2={Y(max)} /><line class="guide" x1={PAD} x2={w - PAD} y1={Y(0)} y2={Y(0)} />
      {#each lines as l, i (i)}<polyline class="ghost" points={poly(l)} />{/each}
      <polyline class="area" points="{X(curve[0][0])},{Y(0)} {poly(curve)} {X(curve.at(-1)[0])},{Y(0)}" class:off={max !== 1} /><polyline class="curve" points={poly(curve)} />
    </svg>
    {#each dots as d, i (i)}
      <span class="d" class:asis={d[1] == null} class:on={drag?.i === i} class:hot={hot === i} role="slider" tabindex="0" aria-label="{label}: dot {i + 1}" aria-valuemin={0} aria-valuemax={max * scale} aria-valuenow={Math.round(vs[i] * scale)} aria-valuetext={word(d[1], i)}
        style:left="{X(d[0])}px" style:top="{Y(vs[i])}px" onkeydown={(e) => key(e, i)} {@attach tooltip(drag ? '' : tips)} {@attach editorItem(nudger(i))}></span>
    {/each}
    {#if typing >= 0 && dots[typing]}
      <input class="typed" value={Math.round(vs[typing] * scale)} aria-label="{label}: dot {typing + 1}" style:left="{Math.min(w - 50, Math.max(2, X(dots[typing][0]) - 23))}px" style:top="{Math.min(height - 22, Math.max(2, Y(vs[typing]) - 26))}px" {@attach field} onblur={typed}
        onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') typed(e); else if (e.key === 'Escape') typing = -1; }} />
    {:else if tag}<span class="tag" style:left="{tag.x}px" style:top="{tag.y}px">{tag.text}</span>{/if}
  {/if}
</div>

<style>
  .plot { position: relative; width: 100%; user-select: none; touch-action: none; background: var(--bg-sunken); border: var(--bw) solid var(--line-1); border-radius: var(--radius); box-sizing: content-box; margin: 0 calc(-1 * var(--bw)); }
  .plot.adding { cursor: copy; }
  svg { position: absolute; inset: 0; overflow: visible; pointer-events: none; }
  .guide { stroke: var(--line-2); stroke-dasharray: 4 4; }
  .ghost { fill: none; stroke: var(--tx-ghost); stroke-dasharray: 2 3; }
  .curve { fill: none; stroke: var(--c); stroke-width: 2; stroke-linejoin: round; }
  .area { fill: var(--c); fill-opacity: .1; stroke: none; }
  .area.off { display: none; }
  .d { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; outline: none; cursor: grab; }
  .d::after { content: ''; position: absolute; inset: 5px; box-sizing: border-box; border: 2px solid var(--c); border-radius: 50%; background: var(--bg-card); }
  .d.asis::after { border-color: var(--tx-ghost); }
  .d.hot::after, .d.on::after { outline: 1px solid var(--highlight); outline-offset: 2px; }
  .d:focus-visible::after { outline: var(--ring-w, 2px) solid var(--focus); outline-offset: 2px; }
  .d.on { cursor: grabbing; }
  .tag { position: absolute; pointer-events: none; padding: 0 4px; border-radius: var(--radius); background: color-mix(in srgb, var(--bg-card) 90%, transparent); color: var(--tx-hi); font: 10px/16px var(--mono); white-space: nowrap; z-index: 1; }
  .typed { position: absolute; width: 46px; height: 20px; padding: 0 3px; box-sizing: border-box; border: 1px solid var(--focus); border-radius: var(--radius); background: var(--bg-sunken); color: var(--tx-hi); font: var(--fs-1) / 1 var(--mono); outline: none; z-index: 2; }
</style>

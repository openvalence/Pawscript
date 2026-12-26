<script>
  // The standing fusion pad (paw-439e): the same value as the Tracker row's pad chip (derive.fuse.pad of the shot, or of
  // the range override the row edits: tr.fuseControls), as a square the owner sees and grabs. A drag = the handle jumps under
  // the pointer and follows it (Shift = fine: a quarter speed from where it was); the trace re-fuses per animation frame (only
  // the weighting re-runs), the release is one undo step, Esc / a canceled pointer = back, nothing written. A press that does
  // not move writes nothing, so a double-click (back to the automatic mix) is one undo step. Arrows nudge (Shift fine),
  // 0 / Home = back too. The handle rests on the faint ring, where the automatic mix sits; the edges say what each side means. In the fusion
  // panel (Adjust) and the run row's Fused popover (TrackingLane).
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { editorItem } from '../../ui/kit/editor-item.svelte.js';
  import { partList } from '../../lib/content.js';
  import { trackingFor } from './tracking.svelte.js';
  import { padRests } from './pad-drag.js';

  let { app, shot, run, auto = null, size = 132 } = $props();
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);
  const stored = $derived.by(() => { const p = shot >= 0 && run ? tr.fuseControls(shot, run).pad : null; return p ? { x: p.x || 0, y: p.y || 0, m: p.m, off: true } : { x: auto?.x || 0, y: auto?.y || 0 }; });
  let drag = $state(null), raf = 0, box = $state();
  const cur = $derived(drag?.cur || stored);
  const info = $derived(shot >= 0 && run ? tr.fuseInfo(shot, tr.run(run)) : null);
  const still = $derived((cur.off || drag?.moved) && info?.carrier && (cur.m || drag ? info.same : info.carrier.id === info.autoCarrier?.id) ? info.carrier.label : '');   // m: the pad as a mix (fusion.js padMix), same = that side moves like the automatic mix
  const FINE = 0.25;
  const r2 = (v) => Math.round(v * 100) / 100, c1 = (v) => r2(Math.max(-1, Math.min(1, v)));
  const at = (v) => `${((v + 1) / 2) * 100}%`, top = (v) => `${((1 - v) / 2) * 100}%`;
  const isAuto = (p) => padRests(p, auto);
  const text = (p) => (!isAuto(p) ? `${p.x < 0 ? 'relative' : 'absolute'} ${Math.abs(p.x).toFixed(2)} · ${p.y < 0 ? 'core' : 'extremities'} ${Math.abs(p.y).toFixed(2)}` : 'the automatic mix');
  const set = (p, label, commit = true) => tr.setFuse(shot, { pad: p && !isAuto(p) ? { x: c1(p.x), y: c1(p.y) } : null }, { run, label, commit });
  /** Pointer -> pad value (the box: x -1..1 left to right, y -1..1 bottom to top). */
  const valueAt = (e) => { const b = box.getBoundingClientRect(); return { x: c1(((e.clientX - b.left) / b.width) * 2 - 1), y: c1(1 - ((e.clientY - b.top) / b.height) * 2) }; };
  function down(e) {
    if (e.button !== 0 || shot < 0 || !run) return;
    e.preventDefault();
    box.setPointerCapture(e.pointerId); box.focus({ preventScroll: true });
    drag = { cur: { ...stored }, from: { ...stored }, x0: e.clientX, y0: e.clientY, fine: e.shiftKey, shot, run, moved: false };
  }
  function move(e) {
    const d = drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 2) return;
    const fine = e.shiftKey;
    if (fine !== d.fine) { d.from = { ...d.cur }; d.x0 = e.clientX; d.y0 = e.clientY; d.fine = fine; }   // a gain change re-anchors: no jump
    const b = box.getBoundingClientRect();
    const v = fine ? { x: c1(d.from.x + ((e.clientX - d.x0) / b.width) * 2 * FINE), y: c1(d.from.y - ((e.clientY - d.y0) / b.height) * 2 * FINE) } : valueAt(e);
    drag = { ...d, cur: v, moved: true };
    live();
  }
  function live() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; const q = drag; if (q) tr.setFuse(q.shot, { pad: isAuto(q.cur) ? null : { x: q.cur.x, y: q.cur.y } }, { commit: false, run: q.run }); }); }
  function end(e) {
    const d = drag;
    drag = null; cancelAnimationFrame(raf); raf = 0;
    if (!d?.moved) return;   // a press without a move writes nothing
    if (e.type === 'pointerup') tr.setFuse(d.shot, { pad: isAuto(d.cur) ? null : { x: d.cur.x, y: d.cur.y } }, { run: d.run, label: 'Fusion: pad' });
    else { tr.derivePreview = null; }   // canceled: the preview goes, nothing written
  }
  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && drag) { e.preventDefault(); e.stopPropagation(); end({ type: 'cancel' }); return; }
    if (e.key === '0' || e.key === 'Home') { e.preventDefault(); e.stopPropagation(); set(null, 'Fusion: pad back to automatic'); }
  }
  // paw-5z78: the arrows come through the key map (the pad focused is the editor selection): 0.1, Shift 0.02
  const padItem = () => ({ nudge: (dx, dy, fine) => { if (shot >= 0 && run) set({ x: stored.x + dx * (fine ? 0.02 : 0.1), y: stored.y + dy * (fine ? 0.02 : 0.1) }, 'Fusion: pad'); } });
  const TIP = $derived(`Fusion pad: drag the handle to nudge the fused signal\nLeft: bodies against each other; right: body against camera\nUp: hands, head, ${partList(['paws'])}; down: hips, thighs, torso\nRing: the automatic mix, where the handle rests\nShift drags fine; double-click or 0 puts it back`);   // paw-43vn: the part examples follow furry items (lib/content.js)
</script>

<div class="fpad" style:--sz="{size}px" data-testid="fuse-standing-pad">
  <span class="t">extremities</span>
  <span class="l">relative</span>
  <div bind:this={box} class="box" class:on={!!drag} role="slider" tabindex="0" aria-label="Fusion pad: {text(cur)}" aria-valuetext={text(cur)}
    aria-valuenow={cur.x} aria-valuemin={-1} aria-valuemax={1} {@attach tooltip(TIP)}
    onpointerdown={down} onpointermove={move} onpointerup={end} onpointercancel={end} onlostpointercapture={(e) => drag && end(e)}
    ondblclick={() => set(null, 'Fusion: pad back to automatic')} onkeydown={key} {@attach editorItem(padItem)}>
    {#if auto}<i class="auto" style:left={at(auto.x)} style:top={top(auto.y)}></i>{/if}
    <i class="dot" style:left={at(cur.x)} style:top={top(cur.y)}></i>
  </div>
  <span class="r">absolute</span>
  <span class="b">core</span>
  <span class="v num">{text(cur)}</span>
  <span class="still" data-testid="fuse-pad-still">{still ? 'The parts on this side move like the automatic mix, so the strokes barely change' : ''}</span>
</div>

<style>
  .fpad { display: grid; grid-template-columns: auto var(--sz) auto; grid-template-rows: auto var(--sz) auto auto; align-items: center; justify-content: center; gap: var(--space-1) var(--space-2); font: var(--fs-2) / 1.3 var(--font); color: var(--tx-mut); user-select: none; }
  .box { position: relative; grid-column: 2; grid-row: 2; width: var(--sz); height: var(--sz); border: 1px solid var(--line-3); border-radius: var(--radius); cursor: crosshair; touch-action: none; outline: none;
    background: linear-gradient(var(--line-2), var(--line-2)) center / 1px 100% no-repeat, linear-gradient(var(--line-2), var(--line-2)) center / 100% 1px no-repeat, var(--bg-sunken); }
  .box:focus-visible { box-shadow: 0 0 0 var(--ring-w, 2px) var(--focus); }
  .box.on { border-color: var(--highlight); }
  .box i { position: absolute; border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; }
  .dot { width: 12px; height: 12px; background: var(--highlight); box-shadow: 0 0 0 2px var(--bg-card); }
  .auto { width: 12px; height: 12px; border: 1.5px solid var(--tx-ghost); box-sizing: border-box; }
  .t { grid-column: 2; grid-row: 1; text-align: center; }
  .b { grid-column: 2; grid-row: 3; text-align: center; }
  .l { grid-column: 1; grid-row: 2; writing-mode: vertical-rl; transform: rotate(180deg); }
  .r { grid-column: 3; grid-row: 2; writing-mode: vertical-rl; }
  .v { grid-column: 1 / -1; grid-row: 4; margin-top: var(--space-2); text-align: center; color: var(--tx-val); font-variant-numeric: tabular-nums; }
  /* its room is always kept: the popover hangs from its lower edge, so a line that comes mid-drag moved the pad from under the pointer */
  .still { grid-column: 1 / -1; grid-row: 5; text-align: center; width: calc(var(--sz) + 7em); height: 3lh; overflow: hidden; justify-self: center; }
</style>

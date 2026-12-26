<script>
  // The cut lines inside the stroke window (paw-168y.3, a stroke-overlay layer at z 50: over the strokes and modifier curves, under
  // the modifier handles): the same lines as on the rows above (CutLines.svelte), down through the lane and its edge band. Hover a
  // line: its grip shows (col-resize); click: select the cut; drag: move it on frames (row-drags.js cutDrag: snapped, Shift not; the marks
  // stay; one undo step), as from the Shots strip's grip.
  // paw-7h8im: the Join marker at the foot of every cut lives here too (it was ModHandles', z 60, so it covered Autorange's corner
  // squares and the points on the cut and took their press): a marker (a click selects the Join, ModHandles shows its handles), so it
  // sits at the bottom of the stack (lane-stack.js): painted as an outline under every handle layer, pressed after them, and a press
  // on a point sitting on a cut (or its marker) is the point's.
  import { tl, listOf } from './state.svelte.js';
  import { boundaryTimes } from './shots.js';
  import { cutLines, cutAt, joinAt, joinMenu, JOIN_MARK } from './cut-lines.js';
  import { actingJoins } from '../../lib/finish.js';
  import { cutDrag } from './row-drags.js';

  let { app, axis, geom } = $props();
  let canvas = $state(), hot = $state(null), hotJoin = $state(null), drag = null;   // hot: the time of the cut under the pointer; hotJoin: of the Join marker
  $effect(() => { tl.hotCut = hot; return () => { tl.hotCut = null; }; });
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const joins = $derived(axis === 'stroke' ? actingJoins(app.doc, app.doc.shots || []).map((j) => j.at) : []);   // one per acting Join
  if (import.meta.env.VITE_TEST_ID) $effect(() => { if (axis === 'stroke') window.__joinMarks = joins.map((c) => ({ c, x: geom.X(c), y: geom.h - JOIN_MARK - 2 })); });
  $effect(() => {
    tl.themeTick;
    const { w, h, edge, dpr, view } = geom, H = h + (edge || 0), list = listOf(app, 'shots');
    if (!canvas || !w) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(H * dpr); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, H);
    const mut = css('--tx-mut'), sel = css('--reality'), hi = css('--tx-hi'), guides = app.settings?.get?.('timeline.sceneGuides', true) !== false;   // off: render.js's edge ticks
    for (const l of cutLines(boundaryTimes(list), view, w, tl.cut)) {
      const x = Math.round(l.x) + 0.5, on = hot != null && Math.abs(geom.X(hot) - l.x) < 1;
      if (!guides && !on && !l.sel) continue;
      ctx.strokeStyle = l.sel ? sel : on ? hi : mut; ctx.globalAlpha = l.sel || on ? 0.9 : l.move ? 0.5 : 0.6; ctx.lineWidth = on ? 1.5 : 1;
      ctx.setLineDash(l.move ? [1.5, 3] : []);
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      if (on || l.sel) {   // the grip: an outline over a point (the point takes the press there, so it shows through)
        ctx.globalAlpha = 1; ctx.setLineDash([]); ctx.beginPath(); ctx.roundRect(x - 3, H / 2 - 9, 6, 18, 2);
        if (geom.pointAt?.(l.x, H / 2)) { ctx.strokeStyle = l.sel ? sel : hi; ctx.lineWidth = 1.5; ctx.stroke(); } else { ctx.fillStyle = l.sel ? sel : hi; ctx.fill(); }
      }
    }
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    // the Join marker at each cut's foot: an outline (dim at rest), so a point or a handle under it always shows
    for (const c of joins) {
      const x = geom.X(c), act = tl.cut != null && !tl.fx && Math.abs(tl.cut - c) <= 1, yb = h - 2, M = JOIN_MARK;
      if (x < -10 || x > w + 10) continue;
      ctx.strokeStyle = act ? hi : hotJoin === c ? css('--highlight') : mut; ctx.globalAlpha = act || hotJoin === c ? 1 : 0.55; ctx.lineWidth = act || hotJoin === c ? 2 : 1.5;
      ctx.beginPath(); ctx.moveTo(x, yb); ctx.lineTo(x + M - 1, yb - M); ctx.lineTo(x, yb - 2 * M + 1); ctx.lineTo(x - M + 1, yb - M); ctx.closePath(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    canvas.dataset.cuts = String(cutLines(boundaryTimes(list), view, w).length);
  });

  const join = (x, y) => (y >= 0 ? joinAt(joins, geom.X, geom.h, x, y, geom.pointAt) : null);
  const at = (x, y) => (x >= 0 ? cutAt(listOf(app, 'shots').map((s) => s.start_ms), geom.X, x, y, geom.pointAt) : -1);
  export function hover(e, x, y) {
    const j = join(x, y), i = j == null ? at(x, y) : -1;
    hotJoin = j;
    hot = i > 0 ? listOf(app, 'shots')[i].start_ms : null;
    return j != null ? 'pointer' : i > 0 ? 'col-resize' : null;
  }
  /** F1 (LaneView asks the layers top-down, as for a hover) */
  export const help = (x, y) => (join(x, y) != null ? 'strokes.join' : at(x, y) > 0 ? 'shots.cut' : null);
  export function leave() { hotJoin = null; if (!drag) hot = null; }
  export function down(e, x, y) {
    const j = join(x, y);
    if (j != null) { tl.fx = null; tl.cut = j; app.player.seek(j); return true; }   // the marker selects its Join (its handles: ModHandles)
    const i = at(x, y);
    if (i < 1) return false;
    drag = cutDrag(app, canvas, e, listOf(app, 'shots')[i].start_ms);
    return true;
  }
  export function move(e) { if (drag) { drag.move(e); hot = drag.at(); } }
  export function up(e) { const d = drag; drag = null; d?.end(e); }
  // paw-l2we5: the way back from Remove this stroke on a Join's fill: its marker's menu (cut-lines.js joinMenu)
  export function menu(e, x, y) { const c = join(x, y); return c != null ? joinMenu(app, c) : null; }
  export function cancel() { drag?.cancel(); drag = null; }
</script>

<canvas class="cuts" bind:this={canvas} aria-hidden="true" data-testid="lane-cut-lines" style:width="{geom.w}px" style:height="{geom.h + (geom.edge || 0)}px"></canvas>

<style>
  .cuts { position: absolute; left: 0; top: 0; pointer-events: none; }
</style>

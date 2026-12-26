<script>
  // D11 (paw-mwzp.1, the owner: "overlay a box behind the strokes ... that way that section is a section not a marker"): each run
  // range as a faint box of its run's color over the stroke window's plot, a stroke-window layer (stroke-overlay.js, z 10: under
  // every other layer; faint, so the strokes read as on top). Only on the lane that has the run handle row (geom.edge: the Track
  // tab's combined lane while there are runs). The selected range is brighter with solid edges, and its run's tracked extent shows
  // as a dashed outline (where an end can be dragged out to). A range end being dragged (tr.rangeDraft) moves its box live.
  // Never takes the pointer: the handle row (RunRangeStrip, in the edge band) does.
  import { trackingFor } from './tracking.svelte.js';
  import { paint } from './colors.js';
  import { onThemeChange } from '../../ui/kit/tokens.js';

  let { app, geom } = $props();
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);
  let cv = $state(null), theme = $state(0);
  $effect(() => onThemeChange(() => theme++));
  const TINT = 0.09, TINT_ON = 0.15, EDGE = 0.55;   // ponytail: the owner's "faint" default; one place to make it stronger

  $effect(() => {
    const { w, h, dpr, X, edge } = geom, on = !!edge && app.mode === 'track';
    if (!cv) return;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    void theme;
    if (!on) return;
    const d = tr.rangeDraft, sel = tr.rangeSel, list = tr.runRanges.map((r) => (d && r.id === d.id ? { ...r, t0: d.t0, t1: d.t1 } : r));
    for (const r of list) {
      const a = X(r.t0) + 1, b = X(r.t1) - 1;   // 1 px in from each end: two runs that meet keep their own edges
      if (b < 0 || a > w || b - a < 1) continue;
      g.fillStyle = g.strokeStyle = paint(tr.ghost(r.run)?.color || 'var(--accent)');
      g.globalAlpha = r.id === sel ? TINT_ON : TINT; g.fillRect(a, 0, b - a, h);
      g.globalAlpha = r.id === sel ? 1 : EDGE; g.fillRect(a, 0, 1, h); g.fillRect(b - 1, 0, 1, h);
    }
    const s = list.find((r) => r.id === sel), x = s && tr.runExtent(s.run);
    if (x) {
      g.strokeStyle = paint(tr.ghost(s.run)?.color || 'var(--accent)'); g.globalAlpha = 0.45; g.setLineDash([3, 3]);
      g.strokeRect(X(x.t0) + 0.5, 0.5, X(x.t1) - X(x.t0) - 1, h);
    }
    g.globalAlpha = 1; g.setLineDash([]);
  });
</script>

<canvas bind:this={cv} class="rboxes" style:height="{geom.h}px" aria-hidden="true" data-testid="run-boxes"></canvas>

<style>
  .rboxes { position: absolute; left: 0; top: 0; width: 100%; pointer-events: none; display: block; }
</style>

<script>
  // Tracking activity on the video (setting tracking.activity, View menu; activity.js, paw-pktnm, paw-fhxci): what a running
  // Track sees dithered over the picture, under the run overlay's shaft and labels (order 15 < tracking.runs' 20). It repaints
  // when its data changes (draw reads it: tracked); the kit's frame clock runs only through the fade in / out.
  import { untrack } from 'svelte';
  import { trackingFor } from './tracking.svelte.js';
  import { activeJob, strength, fading, drawActivity } from './activity.js';
  import { frameLoop } from '../../ui/kit/dither-progress.js';
  import { reducedAt, watchLook } from '../../ui/kit/dither-fx.js';

  let { app } = $props();
  // svelte-ignore state_referenced_locally
  const tr = trackingFor(app);
  const on = $derived(app.settings.get('tracking.activity', true) !== false);
  const running = $derived(activeJob(on, tr, app.doc.media?.path));
  let start = 0, end = null, snap = null, canvas = null;
  const memo = {};
  let reduced = false;
  const still = () => reduced;
  $effect(() => { const f = () => (reduced = reducedAt(document.documentElement)); f(); return watchLook(f); });
  const loop = frameLoop((now) => { app.player?.overlays?.invalidate(); return fading(now, running, start, end, still()); });

  $effect(() => {
    const r = running;
    untrack(() => {
      const now = performance.now();
      if (r) { start = now; end = null; snap = null; } else if (start && end == null) end = now;
      if (start && !still()) loop.kick();
    });
  });

  function draw(ctx, E) {
    const r = running;
    if (r) snap = { live: tr.live, progress: tr.progress, frac: tr.progressFrac, tick: tr.tick, axis: tr.axis };   // tracked: data changes repaint
    const s = still(), k = strength(performance.now(), r, start, end, s);
    if (!(k > 0) || !snap) return;
    canvas ??= document.createElement('canvas');
    drawActivity(ctx, E, { ...snap, fm: app.player.frameMs || 1000 / 30 }, { k, still: s, canvas, memo });
  }

  $effect(() => {
    const layer = app.player?.overlays;
    if (!layer) return;
    const off = untrack(() => layer.add({ id: 'tracking.activity', order: 15, draw }));
    return () => { off(); loop.stop(); };
  });
</script>

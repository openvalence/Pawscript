<script>
  // "Show what the tagger sees" (setting hydra.show, View menu): the tagger's view of the frame on screen, drawn on app.player.overlays.
  // Each tag's heat tinted in its part's color with its box and score, the CAM regions the groups seed from, and the act the shot's
  // describe names with the tags that named it (view.js). The frame is asked of the tracker (hydra_view) once the picture
  // rests, paused; answers are kept per frame (frame-reader.svelte.js). Read-only: nothing here writes the project.
  import { untrack } from 'svelte';
  import { hydraLayers } from './view.js';
  import { FrameReader } from './frame-reader.svelte.js';
  import { hydraViewRequest } from '../../lib/protocol.js';
  import { groupPaint, paint, TAG_COLOR } from '../tracking/colors.js';
  import { pathRect } from '../video/overlays.svelte.js';

  let { app } = $props();
  // svelte-ignore state_referenced_locally
  const reader = readers.get(app) || readers.set(app, new FrameReader(app, hydraViewRequest)).get(app);
  // session only: a window that starts with the view left on (an earlier session) does not load the tagger by itself
  if (!started) { started = true; if (app.settings.get('hydra.show', false) === true) app.settings.set('hydra.show', false); }
  const on = $derived(app.settings.get('hydra.show', false) === true);
  $effect(() => { if (on) return reader.rest(); });

  // colors resolve at paint time (theme tokens); a tinted grid is made once per map and color
  const rgbMemo = new Map(), tints = new WeakMap();
  function rgbOf(css) {
    if (!rgbMemo.has(css)) {
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      c.fillStyle = css; c.fillRect(0, 0, 1, 1);
      rgbMemo.set(css, [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)]);
    }
    return rgbMemo.get(css);
  }
  const colorOf = (key) => (key ? groupPaint(key) : paint(TAG_COLOR));
  function tint(l, css) {
    const k = css + '|' + l.alpha, by = tints.get(l.map) || tints.set(l.map, new Map()).get(l.map);
    if (!by.has(k)) {
      const cv = document.createElement('canvas'); cv.width = l.w; cv.height = l.h;
      const g = cv.getContext('2d'), img = g.createImageData(l.w, l.h), [r, gg, b] = rgbOf(css);
      for (let i = 0; i < l.map.length; i++) { const o = 4 * i; img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = l.map[i] * l.alpha; }
      g.putImageData(img, 0, 0);
      by.set(k, cv);
    }
    return by.get(k);
  }
  function text(ctx, s, x, y, color, alpha = 1) {
    ctx.globalAlpha = alpha; ctx.lineWidth = 3; ctx.strokeStyle = paint('var(--media-scrim)'); ctx.strokeText(s, x, y);
    ctx.fillStyle = color; ctx.fillText(s, x, y); ctx.globalAlpha = 1;
  }
  let memo = { res: null, shot: null, out: null };
  function layersFor(res, shot) {
    if (memo.res !== res || memo.shot !== shot) memo = { res, shot, out: hydraLayers(res?.error ? null : res, shot) };
    return memo.out;
  }

  function draw(ctx, E) {
    if (!on || !app.doc.media?.path) return;
    const t = E.timeMs, res = reader.at(t), { err, busy } = reader;
    const shot = (app.doc.shots || []).find((s) => t >= s.start_ms && t < s.end_ms) || null, L = layersFor(res, shot);
    ctx.save();
    if (res && !res.error) {
      const [x0, y0] = E.map(0, 0), [x1, y1] = E.map(1, 0), [x2, y2] = E.map(0, 1);
      ctx.save(); ctx.transform(x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      for (const l of L.heats) ctx.drawImage(tint(l, colorOf(l.key)), 0, 0, 1, 1);
      ctx.restore();
      ctx.lineWidth = 2; ctx.setLineDash([]);
      for (const r of L.regions) {
        const c = colorOf(r.key);
        ctx.strokeStyle = c; ctx.beginPath();
        for (const [a, b, cc, d] of r.edges) { const [X0, Y0] = E.map(a, b), [X1, Y1] = E.map(cc, d); ctx.moveTo(X0, Y0); ctx.lineTo(X1, Y1); }
        ctx.stroke();
        if (r.peak) { const [X, Y] = E.map(r.peak[0], r.peak[1]); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(X, Y, 4, 0, 2 * Math.PI); ctx.fill(); }
      }
      ctx.font = '11px Chakra Petch, sans-serif';
      for (const b of L.boxes) {
        const c = colorOf(b.key), a = b.drive ? 1 : 0.4;
        ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]);
        ctx.beginPath(); pathRect(ctx, E, ...b.box); ctx.stroke(); ctx.setLineDash([]);
        const [X, Y] = E.map(b.box[0], b.box[1]);
        text(ctx, `${b.tag} ${b.p.toFixed(2)}`, X + 3, Y - 4, c, a);
      }
    }
    // top left of the picture: the state, then the act the shot's describe names and the tags that named it
    const cs = [E.map(0, 0), E.map(1, 0), E.map(0, 1), E.map(1, 1)], X = Math.max(4, Math.min(...cs.map((p) => p[0])) + 8);
    let Y = Math.max(14, Math.min(...cs.map((p) => p[1])) + 18);
    ctx.font = '12px Chakra Petch, sans-serif';
    const ink = paint('var(--tx-hi)'), mut = paint('var(--tx-mut)');
    const state = res ? `Hydra on the ${res.device === 'cuda' ? 'GPU' : 'CPU'}, ${res.ms} ms`
      : err && !busy ? `Hydra: ${err}` : app.player.playing ? 'Hydra: pause to read this frame' : app.sidecar === 'busy' ? 'Hydra: waiting for the tracker' : busy ? 'Hydra is reading this frame' : 'Hydra: waiting for the frame';
    text(ctx, state, X, Y, mut);
    Y += 17;
    if (!L.described) text(ctx, 'This shot is not described, so no act is named', X, Y, mut);
    for (const a of L.acts) {
      const by = a.by.map((b) => `${b.tag} ${b.p.toFixed(2)}`).join(', ');
      ctx.font = 'bold 12px Chakra Petch, sans-serif'; text(ctx, a.label, X, Y, paint(TAG_COLOR));
      const w = ctx.measureText(a.label + '  ').width;
      ctx.font = '12px Chakra Petch, sans-serif'; if (by) text(ctx, 'from ' + by, X + w, Y, ink);
      Y += 16;
    }
    ctx.restore();
  }

  $effect(() => {
    const layer = app.player?.overlays;
    if (!layer) return;
    return untrack(() => layer.add({ id: 'hydra.view', order: 40, draw }));
  });
</script>

<script module>
  let started = false;   // the first overlay of the window has switched the stored view off
  const readers = new WeakMap();   // app -> its frames' answers (kept across a remount: a tab switch, a mode change)
</script>

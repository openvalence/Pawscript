<!--
  StrokeSoft: the strip beside the Machine as the Stroker's soft sleeve (setting machine.strokeView = soft, picked in the strip's
  right-click menu): the flat cutaway of the same solved section (strokerrun.js: one solver for this and the Stroker), upright, with
  the Stroker's own sleeve, size and window. A picture of where, which way and how fast; nothing here is the Machine's fit.
-->
<script>
  import { hexToRgb } from '../../ui/kit/color.js';
  import { tooltip } from '../../ui/kit/tooltip.js';
  import { contextMenu } from '../../ui/kit/contextmenu.js';
  import { onThemeChange } from '../../ui/kit/tokens.js';
  import { followOf } from '../../lib/follow.svelte.js';
  import { DisplayClock, timeSource } from './clock.js';
  import { rodProfile, driveAt, seated, padPress, caseRadius, sleeveOuter } from './stroker.js';
  import { readSetup, drivenScript } from './strokersetup.js';
  import { takeRunner } from './strokerrun.js';
  import { placeSection, placeSkin, geoOf, drawFlat, TINTS } from './strokerdraw.js';

  let { app, menu } = $props();
  const get = (k, d) => (app.settings.values, app.settings.get(k, d));
  const now = $derived(readSetup(get)), pen = $derived(rodProfile(now.body));
  const geo = $derived(geoOf(pen, now.body, now.sleeve));
  const script = $derived((app.devicePreview?.rev, drivenScript(app, followOf(app).script, now.rig)));
  const taken = takeRunner(() => kick()), run = taken.r;
  $effect(() => { run.detail = get('stroker.detail', 'auto'); run.set('main', now.solve, script); });
  $effect(() => taken.show(w > 0 && !app.tabs?.home));
  $effect(() => () => { cancelAnimationFrame(raf); taken.release(); });
  let cv = $state(), w = $state(0), h = $state(0), theme = $state(0), raf = 0;
  const clock = new DisplayClock(), sec = {}; let pts = null, have = false;
  $effect(() => onThemeChange(() => theme++));
  const sized = (node) => { const o = new ResizeObserver(([e]) => { w = e.contentRect.width; h = e.contentRect.height; }); o.observe(node); return () => o.disconnect(); };
  const kick = () => { raf ||= requestAnimationFrame(frame); };
  $effect(() => { geo; script; w; h; theme; app.view; get('stroker.gain', 1.6); get('stroker.sleeveTint', 'clear'); if (!app.player.playing) app.player.shownMs; kick(); });
  function frame() {
    raf = 0; if (!cv || w < 20 || h < 40) return;
    const pl = app.player, tNow = performance.now(), src = timeSource(pl), t = clock.at(src.t, tNow, { playing: src.direct, frameMs: pl.frameMs || 1000 / 30 });
    run.at(t, app.view.start, app.view.start + app.view.span);
    const { rig, sleeve } = now, L = geo.L, e = script.length ? driveAt(script, t, rig) : rig.downMm;
    have = !!run.section('main', t, sec) || have;
    const rOf = (z) => { const s = Math.round(L - z); return s < 0 ? 0 : geo.rp[Math.min(geo.rp.length - 1, s)]; };
    if (have) pts = placeSection(sec, e, { gain: Math.max(1, Math.min(3, +get('stroker.gain', 1.6) || 1)), rOf }, pts);
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'), cs = getComputedStyle(cv), col = (n, d) => { try { return hexToRgb(cs.getPropertyValue(n).trim()).map((x) => x / 255); } catch { return d; } };
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    // the frame stands still: the rod, the plate and the top of the window; the wall may run out over the top
    const top = Math.max(L + 12, Math.min(L + 50, Math.max(rig.downMm, rig.upMm) + 30)), half = Math.max(geo.rp[L] + 24, sleeveOuter(sleeve) + 6), k = Math.min((h - 6) / (top + 14), w / (2 * half));
    const y0 = h - 3 - 11 * k, to = (z, r) => [w / 2 + r * k, y0 - z * k];
    drawFlat(g, to, k, { geo, plate: padPress(geo, e).c, skin: placeSkin(geo, have ? sec.A : null), pts: have ? pts : null, sec: have ? sec : null, hot: col('--series-orange', [1, 0.6, 0.2]), line: col('--tx', [0.9, 0.9, 0.9]), tint: TINTS[get('stroker.sleeveTint', 'clear')] || TINTS.clear, sleeve, seat: seated(geo, e), showCase: false, caseAt: (x) => caseRadius(sleeve, x) });
    if (pl.playing || clock.moving(tNow)) kick();
  }
</script>

<div class="ss" {@attach sized}>
  <canvas bind:this={cv} aria-label="Stroke as a soft sleeve" {@attach contextMenu(menu)} {@attach tooltip('The Stroker’s sleeve moving with the script\nRight-click: back to the bar, to set the window')}></canvas>
</div>

<style>
  .ss { flex: 1; position: relative; min-height: 90px; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
</style>

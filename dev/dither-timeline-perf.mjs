// dev/dither-timeline-perf.mjs -- what the timeline's dither costs (paw-v4rdo), in YOUR test instance (CDP_* env, dev/test-app.mjs): a
// generated 30 minute script (about 9,000 points) with 60 actions over the open clip, panned and zoomed whole, 5 min and 30 s in view,
// Dither fills off and on by turns. ms of main thread for all rows' repaint after a view change (the effects), the stroke lane's own
// base paint, and the frame interval while it pans.
//   node dev/dither-timeline-perf.mjs [clip or project to open]
import { connectTestApp } from './cdp-connect.mjs';
const { browser, page } = await connectTestApp(), ev = (f, a) => page.evaluate(f, a);
if (process.argv[2]) await ev((p) => { app.project.openPaths([p]); }, process.argv[2]);
await page.waitForFunction(() => { if (app.doc.media && app.mode !== 'refine') app.setMode('refine'); return app.doc.media && app.player.ready && window.__lanesPerf; }, null, { timeout: 60000 });
await page.waitForTimeout(3000);
const D = await ev(() => {
  const pts = []; let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let at = 200, i = 0; at < 1.8e6; i++, at += (at % 300000 < 60000 ? 450 : 170) + Math.round(60 * r())) pts.push({ at, pos: i % 2 ? 85 - Math.round(20 * r()) : 5 + Math.round(20 * r()) });
  app.doc.axes = { ...app.doc.axes, stroke: pts }; app.doc.activeAxis = 'stroke'; app.doc.fx = []; app.doc.loops = []; app.doc.range = null;
  app.doc.marks = Array.from({ length: 60 }, (_, i) => ({ id: 'b' + i, kind: 'base', tag: ['stroking', 'fellatio', 'teasing', 'anal'][i % 4], t0: i * 30000 }));
  return [app.durationMs, pts.length];
});
console.log(`duration ${(D[0] / 60000).toFixed(1)} min, ${D[1]} points`);
const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return +b[Math.floor(p * (b.length - 1))].toFixed(2); };
for (const [name, span] of [['whole', D[0]], ['5 min', 300000], ['30 s', 30000]]) for (const mode of ['pan', 'zoom']) for (const on of [false, true]) {
  const r = await ev(async ({ span, mode, on }) => {
    app.settings.set('ui.ditherFills', on); app.commands.run('view.theme.dark'); document.documentElement.toggleAttribute('data-dither', false); if (!on) document.documentElement.setAttribute('data-dither', 'off');
    const frame = () => new Promise((f) => requestAnimationFrame(f)), js = [], iv = [], P = window.__lanesPerf;
    app.setView({ start: 600000, span }); await frame(); await frame(); P.base.length = 0;
    let last = await frame();
    for (let k = 0; k < 90; k++) {
      const z = mode === 'zoom' ? 1 + 0.004 * (k + 1) : 1, start = Math.max(0, 600000 + (mode === 'pan' ? k * span * 0.003 : 0)), t0 = performance.now();
      app.setView({ start, span: span / z });
      await new Promise((f) => queueMicrotask(() => queueMicrotask(f)));
      js.push(performance.now() - t0);
      const t = await frame(); iv.push(t - last); last = t;
    }
    return { js, iv, base: [...P.base] };
  }, { span, mode, on });
  console.log(`${name.padEnd(6)} ${mode.padEnd(4)} dither ${on ? 'on ' : 'off'}  rows ${q(r.js, 0.5)} (p95 ${q(r.js, 0.95)}) ms   stroke lane ${r.base.length ? `${q(r.base, 0.5)} (p95 ${q(r.base, 0.95)})` : '-'} ms   frame ${q(r.iv, 0.5)} (p95 ${q(r.iv, 0.95)}) ms`);
}
await ev(() => { app.settings.set('ui.ditherFills', true); document.documentElement.removeAttribute('data-dither'); });
await browser.close();

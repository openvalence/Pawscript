// dev/dprog-look.mjs -- the live progress dither (paw-rcjp, mockups v8-bar and v9-timeline v9c) in place, on synthetic data: the
// kit gallery's ProgressBar rows (dark, light, reduced motion) and the Scenes row of dev/shell.html as the progress surface
// (detect, describe, track, the pulse and the drain after it, the tracker's confidence once tracked, reduced motion). The store's
// job fields are set by hand: no sidecar runs. Its own vite, headless Edge, dpr 1.5.
//   node dev/dprog-look.mjs <out-dir> [prefix]
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [out = '.', prefix = 'after'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-dprog-look-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
async function open(path, { reduced = false, viewport = { width: 1440, height: 900 } } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1.5, reducedMotion: reduced ? 'reduce' : 'no-preference' }), page = await ctx.newPage();
  page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
  for (let k = 0; k < 60; k++) { try { await page.goto(base + path); break; } catch { await page.waitForTimeout(1000); } }
  return { ctx, page };
}
async function bars(theme, reduced = false) {
  const { ctx, page } = await open(`/dev/kit.html?demo=buttons&theme=${theme}${reduced ? '&motion=reduce' : ''}`, { reduced });
  await page.waitForFunction(() => window.__kitReady);
  await page.waitForTimeout(900);
  const row = page.locator('section', { has: page.locator('h3', { hasText: 'ProgressBar' }) });
  const name = `${prefix}-bars-${theme}${reduced ? '-reduced' : ''}`;
  await row.screenshot({ path: `${out}/${name}.png` });
  console.log('wrote', name);
  await ctx.close();
}
const SH = [0, 0.09, 0.2, 0.31, 0.4, 0.52, 0.66, 0.79, 0.88, 1];   // synthetic shot edges, share of the video
async function timeline(reduced = false) {
  const { ctx, page } = await open('/dev/shell.html?mode=track', { reduced, viewport: { width: 1600, height: 900 } });
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 30000 });
  await page.evaluate(async (SH) => {
    const app = window.app, d = app.durationMs;
    window.__tr = (await import('/src/features/tracking/tracking.svelte.js')).trackingFor(app);
    window.__sc = SH.slice(0, -1).map((a, i) => ({ start_ms: Math.round(a * d), end_ms: Math.round(SH[i + 1] * d) }));
    app.setView({ start: 0, span: d });
    document.activeElement?.blur?.();
  }, SH);
  const shot = async (name) => {
    await page.mouse.move(2, 2);
    const box = await page.evaluate(() => { const r = document.querySelector('[data-tl-lane="scenes"]').getBoundingClientRect(), q = document.querySelector('[data-tl-lane="ruler"]')?.getBoundingClientRect() || r; return { x: r.x, y: q.y, width: r.width, height: r.bottom - q.y }; });
    await page.screenshot({ path: `${out}/${prefix}-tl-${name}${reduced ? '-reduced' : ''}.png`, clip: box });
    console.log('wrote', `${prefix}-tl-${name}${reduced ? '-reduced' : ''}`);
  };
  const job = (busy, range, done) => page.evaluate(([busy, range, done]) => { const tr = window.__tr; tr.busy = busy; tr.busyRange = range; tr.progress = { done, total: 1000, stage: '', rate: 0 }; tr.startedAt = Date.now(); }, [busy, range, done]);
  const sc = (i) => page.evaluate((i) => ({ t0: window.__sc[i].start_ms, t1: window.__sc[i].end_ms }), i);
  // detect: no shots yet, the pass reads the whole video
  await page.evaluate(() => { window.__pawDev.setScenes([]); });
  await job('scenes', null, 420); await page.waitForTimeout(700); await shot('1-detect');
  await page.evaluate(() => { window.__pawDev.setScenes(window.__sc); });
  await job('', null, 0); await page.waitForTimeout(150); await shot('2-detect-pulse');
  await page.waitForTimeout(650); await shot('3-detect-drain');
  await page.waitForTimeout(1200);
  await job('describe', await sc(4), 580); await page.waitForTimeout(700); await shot('4-describe');
  await job('track', await sc(1), 640); await page.waitForTimeout(700); await shot('5-track');
  // the run lands with its confidence (synthetic: high, one unsure stretch), then the job ends
  await page.evaluate(() => {
    const app = window.app, tr = window.__tr, s = window.__sc[1], n = 400, t = new Float64Array(n), v = new Float32Array(n);
    for (let k = 0; k < n; k++) { const u = k / (n - 1); t[k] = s.start_ms + u * (s.end_ms - s.start_ms); v[k] = Math.max(0, Math.min(1, 0.9 - 0.7 * Math.exp(-(((u - 0.62) / 0.08) ** 2)) + 0.05 * Math.sin(k * 0.7))); }
    app.doc.ghosts = app.doc.ghosts.map((g) => (g.id === 'run1' ? { ...g, source: { ...g.source, range: { t0: s.start_ms, t1: s.end_ms } } } : g));
    tr.runs = [{ id: 'run1', n: 1, color: g0(app).color, visible: true, range: { start: s.start_ms, end: s.end_ms }, confidence: { t, v }, samples: { t, v }, points: { at: t, pos: Float64Array.from(v, (x) => 100 * x) }, points0: null, frames: null, params: {}, tracker: 'flow', name: 'flow', events: [], notes: [], scenes: [], flips: [], channels: {}, channel: 'primary' }];
    function g0(app) { return app.doc.ghosts.find((g) => g.id === 'run1'); }
  });
  await job('', null, 0); await page.waitForTimeout(150); await shot('6-track-pulse');
  await page.waitForTimeout(800); await shot('7-track-drain');
  await page.waitForTimeout(1500); await shot('8-tracked');
  const loop = await page.evaluate(() => new Promise((ok) => { let n = 0; const raf = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { n++; return raf(f); }; setTimeout(() => { window.requestAnimationFrame = raf; ok(n); }, 600); }));
  console.log(`rAF calls in 600 ms after the drain: ${loop}`);
  await ctx.close();
}
try {
  for (const theme of ['dark', 'light']) await bars(theme);
  await bars('dark', true);
  await timeline();
  await timeline(true);
} finally {
  await browser.close();
  await vite.close();
}
console.log(fails ? `${fails} failure(s)` : 'ok');
process.exit(fails ? 1 : 0);

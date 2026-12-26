// dev/dither-look.mjs -- the dither identity in place (paw-rcjp), dark and light, on dev/shell.html's bundled sample (its own vite,
// headless Edge, dpr 1.5): the setup screen's splash at about 50 % and 95 % (the clock moved forward, the screen real), the
// status bar's busy indicator, the kit gallery's Spinner row and a
// busy button; the splash under reduced motion; and the splash's cost per frame at 4K (2560 x 1440 at 1.5, 3840 x 2160 at 1).
//   node dev/dither-look.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = process.argv[2] || '.';
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
// its own dependency cache: node_modules/.vite is shared with every other worktree's dev server
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-dither-look-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
async function open(path, { theme = 'dark', reduced = false, viewport = { width: 1440, height: 900 } } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1.5, reducedMotion: reduced ? 'reduce' : 'no-preference' }), page = await ctx.newPage();
  page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
  for (let k = 0; k < 60; k++) { try { await page.goto(base + path); break; } catch { await page.waitForTimeout(1000); } }
  if (path.startsWith('/dev/shell.html')) {   // the shell sets the theme from its settings at boot: set it after
    await page.waitForFunction(() => window.app?.doc, null, { timeout: 30000 });
    await page.evaluate((t) => { if (t === 'dark') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); }, theme);
  }
  return { ctx, page };
}
async function splash(theme, p, name, reduced = false) {
  const { ctx, page } = await open('/dev/shell.html', { theme, reduced });
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 30000 });
  await page.evaluate(async (p) => {
    const real = Date.now, ahead = -30000 * Math.log(1 - p);   // setup-screen.js: progress = 1 - exp(-elapsed / 30 s)
    Date.now = () => real() + (window.__ahead || 0);
    const { setupDone } = await import('/src/app/setup-screen.js');
    setupDone(async () => ({ state: 'unpacking', what: 'runtime' }), document.getElementById('app'), 0);
    window.__ahead = 0;
    await new Promise((r) => { const w = () => (document.querySelector('[data-testid=splash]') ? r() : setTimeout(w, 20)); w(); });
    window.__ahead = ahead;   // after the screen took its start time
  }, p);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log('wrote', name);
  await ctx.close();
}
async function busy(theme) {
  const { ctx, page } = await open('/dev/shell.html?mode=refine', { theme });
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 30000 });
  await page.evaluate(() => { app.sidecar = 'busy'; });
  await page.waitForSelector('[data-testid=status-tracker-busy] canvas');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/busy-shell-${theme}.png` });
  const sb = await page.locator('[data-testid=status-tracker-busy]').boundingBox();
  await page.screenshot({ path: `${out}/busy-statusbar-${theme}.png`, clip: { x: sb.x - 160, y: sb.y - 8, width: sb.width + 320, height: sb.height + 16 } });
  console.log('wrote busy', theme);
  await ctx.close();
  const k = await open(`/dev/kit.html?demo=buttons${theme === 'dark' ? '' : '&theme=' + theme}`, { theme });
  await k.page.waitForSelector('canvas.k-spinner');
  const btn = k.page.locator('button', { hasText: 'Render preview' });
  await btn.click();
  await k.page.waitForTimeout(400);
  const row = k.page.locator('section', { has: k.page.locator('h3', { hasText: 'Spinner' }) });
  await row.screenshot({ path: `${out}/busy-kit-${theme}.png` });
  await btn.screenshot({ path: `${out}/busy-button-${theme}.png` });
  await k.ctx.close();
}
async function cost() {
  const { ctx, page } = await open('/dev/shell.html', { viewport: { width: 1280, height: 720 } });
  const r = await page.evaluate(async () => {
    const { splashCells } = await import('/src/ui/kit/dither-fx.js');
    const res = {};
    for (const [W, H, dpr] of [[2560, 1440, 1.5], [3840, 2160, 1]]) {
      const cv = document.createElement('canvas'), g = cv.getContext('2d'), off = document.createElement('canvas'), og = off.getContext('2d');
      cv.width = W * dpr; cv.height = H * dpr;
      const pal = new Uint32Array(9).map((_, k) => 0xff000000 | (k * 20));
      let prev = null, data = null; const ts = [];
      for (let f = 0; f < 90; f++) {
        const a = performance.now();
        prev = splashCells(W, H, dpr, 1800 + f * 40, 1, 128 / dpr, false, prev);
        if (!data) { off.width = prev.nx; off.height = prev.ny; data = og.createImageData(prev.nx, prev.ny); }
        const px = new Uint32Array(data.data.buffer); for (let k = 0; k < prev.cells.length; k++) px[k] = pal[prev.cells[k]];
        og.putImageData(data, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(off, 0, 0, prev.nx * prev.cd, prev.ny * prev.cd);
        ts.push(performance.now() - a);
      }
      ts.sort((x, y) => x - y);
      res[`${W}x${H}@${dpr}`] = { cells: prev.nx * prev.ny, min: +ts[0].toFixed(2), median: +ts[45].toFixed(2) };
    }
    return res;
  });
  console.log('splash cost per frame (ms):', JSON.stringify(r));
  await ctx.close();
}
try {
  for (const theme of ['dark', 'light']) {
    await splash(theme, 0.5, `splash-50-${theme}`);
    await splash(theme, 0.95, `splash-95-${theme}`);
    await busy(theme);
  }
  await splash('dark', 0.5, 'splash-50-reduced', true);
  await cost();
} finally {
  await browser.close();
  await vite.close();
}
console.log(fails ? `${fails} failure(s)` : 'ok');
process.exit(fails ? 1 : 0);

// dev/dither-fills-look.mjs -- the Dither fills (paw-sefm1) in the kit gallery: each page dark and light, at 100 % and 150 %, with
// the setting on and off, and what an idle page redraws (canvas calls counted over 3 s: must be 0). Its own vite, headless Edge.
//   node dev/dither-fills-look.mjs <out-dir> [page=dither,fields,buttons,chrome] [css selector to crop to]
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [out = '.', pages = 'dither,fields,buttons,chrome', sel = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-dither-fills-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
for (const demo of pages.split(',')) for (const theme of ['dark', 'light']) for (const dpr of [1, 1.5]) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: dpr }), page = await ctx.newPage();
  page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', demo, String(e.message).slice(0, 300)); });
  await page.addInitScript(() => {
    window.__draws = 0;
    for (const k of ['fill', 'fillRect', 'clearRect', 'putImageData', 'drawImage']) { const f = CanvasRenderingContext2D.prototype[k]; CanvasRenderingContext2D.prototype[k] = function (...a) { if (this.canvas.classList.contains('k-dither')) window.__draws++; return f.apply(this, a); }; }
  });
  await page.goto(`http://localhost:${port}/dev/kit.html?demo=${demo}&theme=${theme}`);
  await page.waitForFunction(() => window.__kitReady);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const shot = async (tag) => { const o = { path: `${out}/${demo}-${theme}-${dpr * 100}${tag}.png` }; if (sel) await page.locator(sel).first().screenshot(o); else await page.screenshot({ ...o, fullPage: true }); };
  await shot('');
  const n = await page.evaluate(async () => { window.__draws = 0; await new Promise((r) => setTimeout(r, 3000)); return window.__draws; });
  if (n) { fails++; console.log(`FAIL ${demo} ${theme} ${dpr}: ${n} canvas calls while idle`); }
  await page.evaluate(() => { document.documentElement.dataset.dither = 'off'; });
  await page.waitForTimeout(250);
  await shot('-off');
  await ctx.close();
}
await browser.close(); await vite.close();
console.log(fails ? `${fails} failed` : 'idle: 0 canvas calls on every page');
process.exit(fails ? 1 : 0);

// dev/viewonly-look.mjs -- the character cards in the labeling workspace on a GENERATED picture (dev/shell.html, its own vite, headless
// Edge, the in-memory mock backend, the models' answer stubbed): the Cards pane with guesses (picture tags, per-body attention, painted
// parts, From paint), the swap controls, the palette editor open, a range swatch, the eyedropper ring and the Color layer.
//   node dev/paintcards-look.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = process.argv[2] || '.';
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-paintcards-look-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25 })).newPage();
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a);
await ev(async () => {
  const c = new OffscreenCanvas(640, 400), x = c.getContext('2d'); x.fillStyle = '#3c4650'; x.fillRect(0, 0, 640, 400); x.fillStyle = '#96582a'; x.fillRect(100, 100, 160, 200);
  app.backend.files.set('/imgs/a.png', new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { app.settings.set('labeling.shuffle', false); app.settings.set('labeling.cards', true); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
await ev(() => { const p = app.labeling.pic; p.toggleAct('vaginal'); p.toggleAct('penetration'); p.toggleAct('oral', true); p.toggleAct('licking', true); });
await page.waitForTimeout(800);
const b = await page.getByTestId('card-acts').boundingBox(); console.log('act box', JSON.stringify(b));
const cb = await page.locator('[data-testid="label-cards"] [data-who="c2"]').first().boundingBox(); console.log('top card box', JSON.stringify(cb));
await page.screenshot({ path: `${out}/act-row.png` });
await browser.close(); await vite.close(); process.exit(fails ? 1 : 0);

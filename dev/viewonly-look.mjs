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
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 })).newPage();
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a);
await ev(async () => {
  for (const n of ['a', 'b', 'c', 'd', 'e']) {
    const c = new OffscreenCanvas(640, 400), x = c.getContext('2d'); x.fillStyle = '#3c4650'; x.fillRect(0, 0, 640, 400); x.fillStyle = '#96582a'; x.fillRect(100, 100, 160, 200);
    app.backend.files.set(`/imgs/${n}.png`, new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  }
  app.backend.appPaths = async () => ({ data_dir: '/data' });
  app.backend.files.set('/data/seeder/datasets.json', JSON.stringify({ version: 1, active: 'v2', datasets: [{ id: 'v2', name: 'v2', projects: false }] }));
});
await ev(() => { app.settings.set('labeling.shuffle', false); app.settings.set('labeling.cards', false); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
await page.screenshot({ path: process.argv[2] + '/dbg.png' }); console.log('dom', await ev(() => [!!document.querySelector('[data-testid=label-workspace]'), !!document.querySelector('[data-testid=label-slot]'), document.querySelector('.lw')?.innerText.slice(0, 200)]));
console.log('entered on', await ev(() => app.labeling.ds.active.id), 'slot:', await page.getByTestId('label-slot').innerText());
await page.screenshot({ path: `${out}/entered-v3.png` });
await ev(() => app.labeling.switchDataset('v2'));
await page.waitForTimeout(500);
console.log('view-only slot:', await page.getByTestId('label-slot').innerText());
const box = await page.getByTestId('label-slot').boundingBox(); console.log('slot box', JSON.stringify(box), 'viewport 1280');
if (!box || box.x + box.width > 1280 || box.x < 0) { fails++; console.log('FAIL slot clipped'); }
await page.screenshot({ path: `${out}/view-only.png` });
await ev(() => app.labeling.useV3());
await page.waitForTimeout(500);
await ev(() => { const ws = app.labeling; ws.tagJob = () => new Promise((r) => setTimeout(() => r({ error: 'model not found' }), 4000)); ws.sortNext(); });
await page.waitForTimeout(600);
console.log('scan slot:', await page.getByTestId('label-slot').innerText());
await page.screenshot({ path: `${out}/scan-running.png` });
await ev(async () => {
  const ws = app.labeling, G = ws.G; ws.setDuos(false);
  for (let i = 0; i < 3; i++) {
    await ws.show(i); G.pickPart('torso'); G.begin(0.2, 0.3 + i * 0.1, false); for (let k = 1; k <= 8; k++) G.move(0.2 + k * 0.04, 0.3 + i * 0.1); G.end();
    if (i === 1) ws.toggleComplete();
    if (i === 2) ws.toggleNone();
    await ws.flush();
  }
  await ws.show(0);
});
await page.waitForTimeout(800);
await page.getByTestId('dataset-button').click(); await page.getByTestId('dataset-gallery-open').click();
await page.waitForTimeout(1200);
console.log('gallery cells', await page.getByTestId('gallery-cell').count(), 'filter default', await page.locator('[data-testid^=gallery-filter-][aria-pressed=true]').first().innerText());
await page.screenshot({ path: `${out}/gallery.png` });
await browser.close(); await vite.close();
process.exit(fails ? 1 : 0);

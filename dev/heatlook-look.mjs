// dev/heatlook-look.mjs -- the character cards in the labeling workspace on a GENERATED picture (dev/shell.html, its own vite, headless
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
  const bodies = { orange: '#d2691e', white: '#f2f2f2', black: '#111111' };
  for (const [n, col] of Object.entries(bodies)) {
    const c = new OffscreenCanvas(640, 420), x = c.getContext('2d'); x.fillStyle = '#5a6672'; x.fillRect(0, 0, 640, 420);
    x.fillStyle = col; x.beginPath(); x.ellipse(320, 210, 150, 120, 0, 0, 7); x.fill(); x.fillRect(250, 280, 50, 110); x.fillRect(340, 280, 50, 110);
    app.backend.files.set(`/imgs/${n}.png`, new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  }
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { app.settings.set('labeling.shuffle', false); app.settings.set('labeling.cards', false); app.settings.set('labeling.layers', true); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
await ev(() => {
  const W = 48, H = 32, blob = (cx, cy, rx, ry, peak) => ({ w: W, h: H, map: Array.from({ length: W * H }, (_, k) => { const x = (k % W - cx) / rx, y = (Math.floor(k / W) - cy) / ry; return Math.round(255 * peak * Math.max(0, 1 - Math.hypot(x, y))); }) });
  const parts = { torso: { ...blob(24, 15, 14, 11, 0.95), score: 0.95 }, thigh: { ...blob(20, 25, 9, 9, 0.7), score: 0.7 }, penis: { ...blob(28, 24, 8, 8, 0.45), score: 0.45 }, head: { ...blob(24, 5, 8, 6, 0.85), score: 0.85 } };
  const tags = { canine: { ...blob(18, 14, 14, 12, 0.8), p: 0.8 }, knot: { ...blob(28, 22, 9, 9, 0.5), p: 0.5 }, tail: { ...blob(36, 12, 8, 8, 0.3), p: 0.3 } };
  const ws = app.labeling; ws.heatJob = async () => ({ result: { heat: { parts, tags } } });
  ws.layersOn = true; ws.setLayers(true);
});
const stage = page.getByTestId('label-stage');
for (const [i, n] of ['black', 'orange', 'white'].entries()) {
  await ev((k) => app.labeling.show(k), i); await page.waitForTimeout(1500);
  for (const l of ['heat', 'tags']) { await ev((id) => { app.labeling.layer = id; app.labeling.heatSolo = ''; }, l); await page.waitForTimeout(500); await stage.screenshot({ path: `${out}/${l}-${n}.png` }); }
}
await ev(() => { app.labeling.layer = 'heat'; app.labeling.heatSolo = 'p:penis'; }); await page.waitForTimeout(500); await stage.screenshot({ path: `${out}/heat-solo-penis-black.png` });
await ev(() => { app.labeling.heatSolo = ''; });
const box = await stage.boundingBox(); await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5); await page.waitForTimeout(300);
console.log('slot under pointer:', await page.getByTestId('label-slot').innerText());
await page.screenshot({ path: `${out}/layers-strip-black.png` });
await browser.close(); await vite.close(); process.exit(fails ? 1 : 0);

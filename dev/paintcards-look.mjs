// dev/paintcards-look.mjs -- the character cards in the labeling workspace on a GENERATED picture (dev/shell.html, its own vite, headless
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
const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 1.25 })).newPage();
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a);
// two generated characters: left brown with a cream belly (lit and shaded legs), right gray with a pink shaft
await ev(async () => {
  const c = new OffscreenCanvas(960, 640), x = c.getContext('2d');
  x.fillStyle = '#3c4650'; x.fillRect(0, 0, 960, 640);
  x.fillStyle = '#96582a'; x.fillRect(150, 160, 200, 260); x.fillStyle = '#ebdcbe'; x.fillRect(230, 230, 120, 190);
  x.fillStyle = '#96582a'; x.fillRect(160, 420, 60, 100); x.fillStyle = '#4b2d14'; x.fillRect(160, 520, 60, 100);
  x.fillStyle = '#8a8f98'; x.fillRect(560, 140, 220, 280); x.fillStyle = '#d2506e'; x.fillRect(640, 420, 30, 110);
  app.backend.files.set('/imgs/a.png', new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { app.settings.set('labeling.shuffle', false); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
await ev(() => {
  const ws = app.labeling, G = ws.G;
  const fill = (who, part, x0, y0, x1, y1, r = 0.02) => { G.setWho(who); G.setRadius?.(r); G.pickPart(part); const pts = []; for (let y = y0; y <= y1; y += r) pts.push([x0, y], [x1, y]); G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.disarm(); };
  fill('c1', 'torso', 0.165, 0.26, 0.36, 0.64); fill('c1', 'thigh', 0.17, 0.66, 0.225, 0.96, 0.015);
  fill('c2', 'torso', 0.59, 0.23, 0.81, 0.64); fill('c2', 'penis', 0.67, 0.67, 0.695, 0.82, 0.012);
  // the models' answer, stubbed: picture tags and attention maps (feral looking at the left body, anthro at the right)
  const W = 60, H = 40, blob = (cx) => Array.from({ length: W * H }, (_, k) => Math.round(255 * Math.max(0, 1 - Math.abs((k % W) - cx) / 14)));
  ws.heatJob = async () => ({ result: { heat: { parts: {}, tags: {}, card: { feral: { w: W, h: H, map: blob(15), p: 0.7 }, anthro: { w: W, h: H, map: blob(42), p: 0.8 }, canid: { w: W, h: H, map: blob(15), p: 0.6 }, digitigrade: { w: W, h: H, map: blob(15), p: 0.4 } },
    card_scores: { feral: 0.7, anthro: 0.8, canid: 0.6, wolf: 0.45, digitigrade: 0.4, penis: 0.9 } }, ms: 50 } });
  ws.setCards(true);
});
await page.waitForTimeout(1500);
const pane = page.getByTestId('label-cards');
if (await pane.count()) { await pane.screenshot({ path: `${out}/cards-pane.png` }); console.log('wrote cards-pane'); } else { fails++; console.log('FAIL no cards pane'); }
console.log('guesses', JSON.stringify(await ev(() => Object.fromEntries(Object.entries(app.labeling.guessesNow).map(([w, g]) => [w, Object.fromEntries(Object.entries(g).filter(([f]) => !f.startsWith('palette.')).map(([f, v]) => [f, `${v.value} ${v.score} ${v.by}`]))])))));
await page.screenshot({ path: `${out}/workspace-cards.png` }); console.log('wrote workspace-cards');
// a range swatch: two samples into an accent, then the palette editor open on it
await ev(() => { const R = app.labeling.pic; R.setCard('c1', { palette: { accents: [{ c: [0.75, 0.06, 0.1], spread: [0.15, 0.01, 0.02], samples: [[0.9, 0.06, 0.1], [0.6, 0.05, 0.08]], name: 'socks' }] } }); });
await page.waitForTimeout(300);
await page.locator('[data-testid="label-cards"] [data-who="c1"] [data-testid="card-palette"] .k-chip').filter({ hasText: 'socks' }).first().click();
await page.waitForTimeout(300);
const card = page.locator('[data-testid="label-cards"] [data-who="c1"]').first();
await card.screenshot({ path: `${out}/palette-editor.png` }); console.log('wrote palette-editor');
// the eyedropper ring over the picture
await page.locator('[data-testid="card-palette-editor"] button', { hasText: 'Sample' }).click();
const box = await page.getByTestId('label-stage').boundingBox();
await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.6);
for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
await page.waitForTimeout(300);
await page.getByTestId('label-stage').screenshot({ path: `${out}/eyedropper-ring.png` }); console.log('wrote eyedropper-ring', await ev(() => app.labeling.eyeD.toFixed(4)));
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
// the swap controls, then the Color layer
await page.locator('[data-testid="label-cards"] [data-who="c1"]').first().screenshot({ path: `${out}/swap-controls.png` }); console.log('wrote swap-controls');
await ev(() => { const R = app.labeling.pic, K = app.labeling.guessesNow; for (const w of ['c1', 'c2']) R.setCard(w, { palette: Object.fromEntries(Object.entries(K[w] || {}).filter(([f]) => f.startsWith('palette.')).map(([f, v]) => [f.slice(8), v.value])) }); app.labeling.setLayers(true); });
await page.waitForTimeout(800);
await ev(() => app.labeling.pickLayer('color'));
await page.waitForTimeout(600);
await ev(() => app.labeling.setCards(false));
await page.waitForTimeout(300);
await page.getByTestId('label-stage').screenshot({ path: `${out}/color-layer.png` });
console.log('wrote color-layer', JSON.stringify(await ev(() => { const c = document.querySelector('[data-testid=label-heat-layer]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return { layer: app.labeling.layer, w: c.width, h: c.height, tinted: n, vis: getComputedStyle(c).visibility }; })));
await browser.close(); await vite.close();
console.log(fails ? `${fails} failures` : 'done');
process.exit(fails ? 1 : 0);

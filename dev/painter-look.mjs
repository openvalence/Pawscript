// dev/painter-look.mjs -- the labeling painter on GENERATED pictures (dev/shell.html, its own vite, headless Edge, the in-memory mock
// backend): the dither with the blank-cell luminance shift and a secondary's look on three bodies (far from the fill's color, the
// fill's own color, very dark), the stroke in progress on a light / dark / mid-gray picture, and the heat overlay with fake heat.
//   node dev/painter-look.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = process.argv[2] || '.';
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-painter-look-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5 })).newPage();
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a);
// generated pictures: a plain field, a figure (head, neck, trunk, legs) in the body color; the color of the torso's fill for case 2
await ev(async () => {
  const { groupPaint } = await import('/src/features/tracking/colors.js');
  const fill = groupPaint('c1_torso');
  const pic = async (name, bg, body) => {
    const c = new OffscreenCanvas(960, 640), g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 960, 640);
    g.fillStyle = body; g.beginPath(); g.ellipse(480, 120, 60, 70, 0, 0, 7); g.fill();
    g.fillRect(455, 180, 50, 40); g.fillRect(380, 215, 200, 250); g.fillRect(390, 460, 70, 170); g.fillRect(500, 460, 70, 170);
    g.fillStyle = 'rgba(0,0,0,.12)'; for (let y = 0; y < 640; y += 9) g.fillRect(0, y, 960, 2);   // a little texture (fur stripes)
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
    app.backend.files.set('/imgs/' + name, b);
  };
  await pic('a-far.png', '#5a6a78', '#c8b18a');
  await pic('b-same.png', '#4a4f56', fill);
  await pic('c-dark.png', '#20242a', '#0b0b0d');
  await pic('d-light.png', '#e8e8e8', '#f4f4f4');
  await pic('e-mid.png', '#808080', '#8a8a8a');
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { app.settings.set('labeling.shuffle', false); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
const stage = page.getByTestId('label-stage');
const paint = () => ev(() => {
  const G = app.labeling.G, line = (part, pts, r = 0.03) => { G.setRadius?.(r); G.pickPart(part); G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.disarm(); };
  const fill = (part, x0, y0, x1, y1, r = 0.035) => { const pts = []; for (let y = y0; y <= y1; y += r) { pts.push([x0, y], [x1, y]); } line(part, pts, r); };
  fill('head', 0.47, 0.1, 0.53, 0.27, 0.03);
  fill('torso', 0.41, 0.36, 0.59, 0.7, 0.035);
  fill('penis', 0.485, 0.66, 0.515, 0.76, 0.015);
  G.innerHeld = true;   // Alt: the secondaries
  G.setRadius?.(0.03); G.pick?.(1); G.begin(0.47, 0.5, false); G.move(0.53, 0.52); G.move(0.5, 0.56); G.end();   // the stomach bulge zone on the torso
  G.begin(0.53, 0.25, false); G.move(0.6, 0.27); G.end();   // a tongue reaching outside the head
  G.innerHeld = false;
});
for (const [i, name] of [[0, 'dither-far'], [1, 'dither-same-color'], [2, 'dither-dark']]) {
  await ev((k) => app.labeling.show(k), i); await page.waitForFunction(() => app.labeling.ready); await paint(); await page.waitForTimeout(400);
  await stage.screenshot({ path: `${out}/${name}.png` }); console.log('wrote', name);
}
// the stroke in progress (the pen resting: its outline fitted) on light / dark / mid gray
for (const [i, name] of [[3, 'stroke-light'], [2, 'stroke-dark'], [4, 'stroke-mid']]) {
  await ev((k) => app.labeling.show(k), i); await page.waitForFunction(() => app.labeling.ready);
  await ev(() => { const G = app.labeling.G; G.setRadius?.(0.035); G.disarm(); G.begin(0.35, 0.4, false); for (let k = 1; k <= 20; k++) G.move(0.35 + 0.3 * k / 20, 0.4 + 0.15 * Math.sin(k / 3)); });
  await page.waitForTimeout(700);
  await stage.screenshot({ path: `${out}/${name}.png` }); console.log('wrote', name);
  await ev(() => app.labeling.G.end());
}
// the heat overlay with fake heat (the model's answer stubbed: a blob per part)
if (await ev(() => typeof app.labeling.setLayers === 'function')) {
  await ev((k) => app.labeling.show(k), 0); await page.waitForFunction(() => app.labeling.ready);
  await ev(() => {
    const W = 64, H = 43, blob = (cx, cy, r) => { const a = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a.push(Math.round(255 * Math.max(0, 1 - Math.hypot((x - cx) / r, (y - cy) / (r * 0.8))))); return a; };
    const L = (m, k, v) => ({ w: W, h: H, map: m, [k]: v });
    app.labeling.heatJob = async () => ({ result: { heat: { parts: { torso: L(blob(32, 22, 9), 'score', 0.91), head: L(blob(32, 8, 5), 'score', 0.84), penis: L(blob(32, 30, 3), 'score', 0.62) }, tags: { abs: L(blob(31, 21, 7), 'p', 0.71) } }, ms: 46 } });
    app.labeling.setLayers(true);
  });
  await page.waitForTimeout(900);
  await page.getByTestId('label-layers-strip').screenshot({ path: `${out}/layers-strip.png` }); console.log('wrote layers-strip');
  await ev(() => app.labeling.pickLayer('heat')); await page.waitForTimeout(400);
  await stage.screenshot({ path: `${out}/heat-all.png` }); console.log('wrote heat-all');
  await ev(() => app.labeling.pickLayer('cover')); await page.waitForTimeout(400);
  await stage.screenshot({ path: `${out}/coverage.png` }); console.log('wrote coverage');
  await ev(() => app.labeling.pickLayer('heat'));
  await page.screenshot({ path: `${out}/heat-workspace.png` }); console.log('wrote heat-workspace');
  console.log('heat layer', JSON.stringify(await ev(() => { const c = document.querySelector('[data-testid=label-heat-layer]'), r = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = 0; for (let i = 3; i < d.length; i += 4) a = Math.max(a, d[i]); return { w: c.width, h: c.height, css: [r.width, r.height], vis: getComputedStyle(c).visibility, maxAlpha: a, pic: getComputedStyle(document.querySelector('.lw .pic')).filter }; })));
}
await browser.close(); await vite.close();
console.log(fails ? `${fails} failures` : 'done');
process.exit(fails ? 1 : 0);

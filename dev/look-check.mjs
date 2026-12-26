// dev/look-check.mjs -- the painter's look on GENERATED pictures (dev/shell.html, its own vite, headless Edge, the in-memory mock backend).
//   node dev/look-check.mjs <out-dir> [labels] [secondary] [panel]
// labels: a part in two pieces on a bright busy region and on a dark one (the piece suffix '.02' and its backing), cropped round each label.
// secondary: a secondary on a parent of its own hue, on the Top color over a tan body, on a very dark body, on a white body, a tiny one,
// a bleeding tongue (pending, on an unnamed group). panel: the look controls.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [out = '.', ...want] = process.argv.slice(2), on = (k) => !want.length || want.includes(k);
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-look-check-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce' })).newPage();
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
// pictures: [name, background, body color or null, stripes]
await ev(async () => {
  const { groupPaint } = await import('/src/features/tracking/colors.js');
  const pic = async (name, draw) => { const c = new OffscreenCanvas(960, 640), g = c.getContext('2d'); draw(g); app.backend.files.set('/imgs/' + name, new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())); };
  const body = (g, bg, col) => { g.fillStyle = bg; g.fillRect(0, 0, 960, 640); g.fillStyle = col; g.beginPath(); g.ellipse(480, 120, 60, 70, 0, 0, 7); g.fill(); g.fillRect(455, 180, 50, 40); g.fillRect(380, 215, 200, 250); g.fillRect(390, 460, 70, 170); g.fillRect(500, 460, 70, 170); g.fillStyle = 'rgba(0,0,0,.12)'; for (let y = 0; y < 640; y += 9) g.fillRect(0, y, 960, 2); };
  // labels: left half bright and busy (white with fine light gray noise), right half dark and busy
  await pic('a-labels.png', (g) => { for (let y = 0; y < 640; y += 4) for (let x = 0; x < 960; x += 4) { const v = x < 480 ? 215 + ((x * 7 + y * 13) % 40) : 15 + ((x * 11 + y * 5) % 40); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 4, 4); } });
  await pic('b-same.png', (g) => body(g, '#4a4f56', groupPaint('c1_torso')));
  await pic('c-tan-top.png', (g) => body(g, '#5a6a78', '#c8935a'));
  await pic('d-dark.png', (g) => body(g, '#20242a', '#0b0b0d'));
  await pic('e-white.png', (g) => body(g, '#cfd3d8', '#f6f6f6'));
  await pic('f-panel.png', (g) => body(g, '#5a6a78', '#c8935a'));   // panel: c-tan-top's picture with nothing painted by the sections before it
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { app.settings.set('labeling.shuffle', false); app.settings.set('tracking.groups.labels', 'all'); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
const stage = page.getByTestId('label-stage');
const show = async (k) => { await ev((i) => app.labeling.show(i), k); await page.waitForFunction(() => app.labeling.ready); await wait(300); };

if (on('labels')) {
  await show(0);
  await ev(() => {
    const G = app.labeling.G, blob = (x, y, force) => { G.setRadius?.(0.04); G.begin(x, y, false, 1, force); G.move(x + 0.08, y); G.move(x + 0.08, y + 0.06); G.move(x, y + 0.06); G.end(); };
    G.pickPart('thigh', 'l'); blob(0.12, 0.3, false); blob(0.3, 0.3, true); G.disarm();   // bright: thigh in two pieces
    G.pickPart('calf', 'l'); blob(0.62, 0.3, false); blob(0.8, 0.3, true); G.disarm();   // dark: calf in two pieces
    G.active = -1;
  });
  await wait(500);
  const shown = await ev(() => (app.labeling.G.labelsShown || []).map((l) => ({ text: l.shown, x: l.x, y: l.y, w: l.w, h: l.h })));
  console.log('labels', JSON.stringify(shown));
  if (!shown.some((l) => /\.02$/.test(l.text))) { fails++; console.log('FAIL no label shows a .02 piece'); }
  const box = await stage.boundingBox();
  for (const [name, pick] of [['label-bright', (l) => l.x < box.width / 2], ['label-dark', (l) => l.x >= box.width / 2]]) {
    const l = shown.filter(pick).find((q) => /\.02$/.test(q.text)) || shown.find(pick);
    if (!l) { fails++; console.log('FAIL no label for', name); continue; }
    await page.screenshot({ path: `${out}/${name}.png`, clip: { x: box.x + l.x - 70, y: box.y + l.y - 30, width: 140, height: 60 } });
    console.log('wrote', `${out}/${name}.png`, l.text);
  }
}

if (on('secondary')) {
  const paint = (kind) => ev((k) => {
    const G = app.labeling.G, fill = (part, side, x0, y0, x1, y1, r = 0.035) => { G.setRadius?.(r); G.pickPart(part, side); const pts = []; for (let y = y0; y <= y1; y += r) pts.push([x0, y], [x1, y]); G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.disarm(); };
    const alt = (k0, pts, r = 0.025) => { G.active = k0; G.setRadius?.(r); G.innerHeld = true; G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.innerHeld = false; };
    if (k === 'top') G.setWho('c2');
    fill('torso', null, 0.41, 0.36, 0.59, 0.7);
    alt(0, [[0.46, 0.5], [0.54, 0.52], [0.5, 0.58]]);   // the stomach bulge zone
    fill('foot', 'l', 0.41, 0.86, 0.47, 0.97, 0.02);
    alt(1, [[0.43, 0.95]], 0.006);   // a few toes: tiny
    G.setWho('c1'); G.setRadius?.(0.03); G.begin(0.47, 0.12, false); G.move(0.53, 0.2); G.move(0.5, 0.25); G.end();   // an unnamed head
    alt(2, [[0.5, 0.22], [0.58, 0.26], [0.64, 0.27]]);   // a pending secondary bleeding out (a tongue to be)
    G.active = -1;
  }, kind);
  for (const [k, name, kind] of [[1, 'sec-same-hue', 'bottom'], [2, 'sec-top-on-tan', 'top'], [3, 'sec-dark', 'bottom'], [4, 'sec-white', 'bottom']]) {
    await show(k); await paint(kind); await wait(500);
    await stage.screenshot({ path: `${out}/${name}.png` }); console.log('wrote', `${out}/${name}.png`);
  }
}

if (on('panel')) {
  // the look settings: the default pixels of one region (labels off), every value changes them, a reset brings them back
  await show(5);
  await ev(() => { app.settings.set('tracking.groups.labels', 'none'); const G = app.labeling.G; G.setRadius?.(0.035); G.pickPart('torso'); const pts = []; for (let y = 0.36; y <= 0.7; y += 0.035) pts.push([0.41, y], [0.59, y]); G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.disarm(); G.active = -1; });
  await wait(500);
  const digest = () => ev(() => { const c = document.querySelector('[data-testid="label-stage"] canvas.ov'), l = document.querySelector('[data-testid="label-stage"] canvas.lum'); let h = 2166136261; for (const cv of [c, l]) { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 0; i < d.length; i += 3) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; } } return h.toString(16); });
  await wait(1500);   // the fill-in of a part just named is over
  const per = () => ev(() => [...document.querySelectorAll('[data-testid="label-stage"] canvas')].map((cv) => { let h = 2166136261; try { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; for (let i = 0; i < d.length; i += 3) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; } } catch { return cv.className + ':x'; } return cv.className.split(' ')[0] + ':' + h.toString(16); }));
  if (want.includes('debug')) console.log('changing', await ev(async () => { const cv = document.querySelector('[data-testid="label-stage"] canvas.ov'), A = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data.slice(); await new Promise((r) => setTimeout(r, 700)); const B = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let i = 0; i < A.length; i += 4) if (A[i] !== B[i] || A[i + 3] !== B[i + 3]) { n++; const p = i / 4, x = p % cv.width, y = (p / cv.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { n, box: [x0, y0, x1, y1], size: [cv.width, cv.height], active: app.labeling.G.active, tool: app.labeling.G.on }; }));
  const stable = async () => { let a = await digest(); for (let k = 0; k < 20; k++) { await wait(300); const b = await digest(); if (b === a) return b; a = b; } return a; };
  const d0 = await stable();
  await wait(500);
  if ((await digest()) !== d0) { fails++; console.log('FAIL the picture is not still (an animation): the digests cannot compare', await ev(() => [...document.querySelectorAll('[data-testid="label-stage"] canvas')].map((c) => c.className + ':' + c.width))); }
  console.log('default look digest', d0);
  if (d0 !== 'c69200c8') console.log('note: the default digest differs from the one master gave in headless Edge on the dev machine (c69200c8); compare with master on this machine');
  const { LOOK_KEYS } = await import('../src/features/tracking/group-look.js');
  const regionKeys = [...LOOK_KEYS.Regions];
  for (const k of regionKeys) {
    await ev((key) => { const m = app.settings.get(key); app.settings.set(key, key.endsWith('Width') ? m + 1 : key.endsWith('Cell') ? m + 2 : Math.max(0, m - 20)); }, k);
    const d1 = await stable();
    if (d1 === d0) { fails++; console.log('FAIL', k, 'changed nothing'); } else console.log('ok  ', k, 'changes the picture');
    await ev((key) => app.settings.reset([key]), k);
    if ((await stable()) !== d0) { fails++; console.log('FAIL', k, 'reset did not restore the default pixels'); }
  }
  await page.getByTestId('groups-options').click(); await wait(400);
  const pop = page.getByTestId('groups-look');
  await pop.screenshot({ path: `${out}/look-panel.png` }); console.log('wrote', `${out}/look-panel.png`);
  // a drag on Cell size redraws while it moves (before the release), and Reset look puts it back
  const field = page.locator('[data-prop="tracking.groups.ditherCell"]').first(), fb = await field.boundingBox();
  await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2); await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(fb.x + fb.width / 2 + k * 6, fb.y + fb.height / 2);
  await wait(100);
  const mid = await digest(), stored = await ev(() => app.settings.get('tracking.groups.ditherCell'));
  await page.mouse.up(); await wait(200);
  if (mid === d0) { fails++; console.log('FAIL the drag did not redraw before the release'); } else console.log('ok   the drag redraws live (stored still', stored + ')');
  await page.getByTestId('look-reset').click(); await page.keyboard.press('Escape');
  if ((await stable()) !== d0) { fails++; console.log('FAIL Reset look did not restore the default pixels'); } else console.log('ok   Reset look restores the default pixels');
}
await browser.close(); await vite.close();
console.log(fails ? `${fails} failures` : 'done');
process.exit(fails ? 1 : 0);

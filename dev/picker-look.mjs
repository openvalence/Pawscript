// dev/picker-look.mjs -- the Groups picker's drawn body on a GENERATED picture (dev/shell.html, its own vite, headless Edge, the in-memory
// mock backend): one screenshot of the picker per card state (unknown, anthro digitigrade canine Top, feral plantigrade Bottom, penis
// absent, each shaft type, dragon, hooved feral, a Toy, pegging, a group carrying a secondary), front and rear, both themes; the canine
// shaft's inset alone, enlarged.
//   node dev/picker-look.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = process.argv[2] || '.';
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-picker-look-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 })).newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 400)); });
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a);

await ev(async () => {
  const c = new OffscreenCanvas(960, 640), x = c.getContext('2d');
  x.fillStyle = '#4c5a66'; x.fillRect(0, 0, 960, 640);
  x.fillStyle = '#c8b18a'; x.beginPath(); x.ellipse(300, 120, 55, 65, 0, 0, 7); x.fill(); x.fillRect(220, 190, 160, 230); x.fillRect(230, 420, 60, 200);
  x.fillStyle = '#8a8f98'; x.fillRect(560, 140, 220, 280); x.fillStyle = '#d2506e'; x.fillRect(640, 420, 30, 110);
  app.backend.files.set('/imgs/a.png', new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { app.settings.set('labeling.shuffle', false); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
await ev(() => {
  const G = app.labeling.G;
  const fill = (who, part, x0, y0, x1, y1, r = 0.02) => { G.setWho(who); G.setRadius?.(r); G.pickPart(part); const pts = []; for (let y = y0; y <= y1; y += r) pts.push([x0, y], [x1, y]); G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.disarm(); };
  G.addEntity('toy');
  fill('c1', 'head', 0.28, 0.1, 0.34, 0.27);
  fill('c1', 'torso', 0.24, 0.32, 0.38, 0.62);
  fill('c1', 'thigh', 0.245, 0.68, 0.295, 0.78);
  fill('c2', 'torso', 0.6, 0.25, 0.8, 0.6);
  fill('c2', 'penis', 0.67, 0.66, 0.69, 0.8, 0.015);
  G.disarm(); G.active = -1; G.begin(0.5, 0.9, false); for (let x = 0.48; x <= 0.54; x += 0.02) { G.move(x, 0.88); G.move(x, 0.94); } G.end();   // the group the picker names
});
await page.waitForTimeout(400);
const target = () => ev(() => app.labeling.G.groups.findIndex((g) => /^unassigned/.test(g.name)));
const K = (f) => ev(async (src) => { const K = await import('/src/features/tracking/cards.js'); const G = app.labeling.G; (0, eval)(src)(K, G); }, f.toString());
async function shot(name, who, setup, view = 'front') {
  await ev(() => { app.labeling.G.closePicker(); });
  await ev((v) => app.settings.set('tracking.groups.pickerView', v), view);
  if (setup) await K(setup);
  const k = await target();
  await ev(([k, who]) => { const G = app.labeling.G; G.setWho(who); G.openPicker(k, [0.42, 0.2]); }, [k, who]);
  await page.waitForTimeout(350);
  const p = page.getByTestId('groups-picker');
  if (!(await p.count())) { fails++; console.log('FAIL no picker', name); return; }
  await p.screenshot({ path: `${out}/${name}.png` });
  const box = await p.boundingBox();
  console.log('wrote', name, Math.round(box.width), 'x', Math.round(box.height));
}
// the inset alone, enlarged (the picker zoomed 2x)
async function inset(name) {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await ev(() => { document.querySelector('[data-testid="groups-picker"]').style.zoom = '2'; document.querySelectorAll('.k-toast, [role="status"]').forEach((t) => { t.style.visibility = 'hidden'; }); });
  await page.waitForTimeout(200);
  await page.locator('[data-testid="groups-picker"] g[aria-label="Genitals"]').screenshot({ path: `${out}/${name}.png` });
  await ev(() => { document.querySelector('[data-testid="groups-picker"]').style.zoom = ''; });
  await page.setViewportSize({ width: 1280, height: 720 });
  console.log('wrote', name);
}
const clear = (K, G) => { for (const w of ['c1', 'c2', 'y1']) G.setCard(w, {}); const k = G.groups.findIndex((g) => /^unassigned/.test(g.name)); delete G.groups[k].secondary; };
const canine = (K, G) => { G.setCard('c2', K.withShaft(K.withHousing({ body: 'anthro', stance: 'digitigrade', family: 'canine', anatomy: { penis: 'present', breast: 'absent' } }, 'sheath'), 'canine')); };
const feral = (K, G) => { G.setCard('c1', K.withHousing({ ...K.preset({}, 'female'), body: 'feral', stance: 'plantigrade' }, 'slit')); };
for (const theme of ['dark', 'light']) {
  await ev((t) => app.commands.run('view.theme.' + t), theme);
  await page.waitForTimeout(300);
  await shot(`${theme}-unknown`, 'c1', clear);
  await shot(`${theme}-unknown-rear`, 'c1', clear, 'rear');
  await shot(`${theme}-canine-top`, 'c2', canine);
  if (theme === 'dark') await inset('dark-canine-inset');
  await shot(`${theme}-canine-top-rear`, 'c2', canine, 'rear');
  if (theme === 'dark') await inset('dark-canine-inset-rear');
  await shot(`${theme}-feral-bottom`, 'c1', feral);
  await shot(`${theme}-feral-bottom-rear`, 'c1', feral, 'rear');
  await shot(`${theme}-shaft-humanoid`, 'c2', (K, G) => { G.setCard('c2', K.withShaft({ family: 'human', body: 'anthro' }, 'humanoid')); });
  await shot(`${theme}-shaft-tapered-slit`, 'c2', (K, G) => { G.setCard('c2', K.withShaft(K.withHousing({ family: 'dragon', stance: 'digitigrade', anatomy: { penis: 'present' } }, 'slit'), 'tapered')); });
  await shot(`${theme}-shaft-equine`, 'c2', (K, G) => { G.setCard('c2', K.withShaft(K.withHousing({ family: 'equine', stance: 'digitigrade' }, 'sheath'), 'equine')); });
  await shot(`${theme}-penis-absent`, 'c1', (K, G) => { G.setCard('c1', { anatomy: { penis: 'absent' } }); });
  await shot(`${theme}-dragon-feral`, 'c2', (K, G) => { G.setCard('c2', { body: 'feral', family: 'dragon', stance: 'digitigrade' }); });
  await shot(`${theme}-hooved-feral`, 'c2', (K, G) => { G.setCard('c2', { body: 'feral', family: 'equine', stance: 'digitigrade' }); });
  await shot(`${theme}-toy`, 'y1', (K, G) => { G.setCard('y1', K.withShaft({ anatomy: { sheath: 'absent' } }, 'canine')); });
  if (theme === 'dark') await inset('dark-toy-inset');
  await shot(`${theme}-pegging`, 'c1', (K, G) => { const r = K.linkToy({ c1: K.preset({}, 'female') }, G.roster, 'c1'); G.setCard('c1', r.cards.c1); G.setCard(r.toy, r.cards[r.toy]); });
  await shot(`${theme}-secondary`, 'c1', (K, G) => { G.setCard('c1', { anatomy: { penis: 'present' } }); const k = G.groups.findIndex((g) => /^unassigned/.test(g.name)); G.groups[k].secondary = { w: 4, h: 4, rle: [0, 16] }; });
  await K(clear);
}
await ev(() => app.commands.run('view.theme.dark'));
await shot('dark-window-state', 'c2', canine);
await page.screenshot({ path: `${out}/window.png` }); console.log('wrote window');
await browser.close(); await vite.close();
console.log(fails ? `${fails} failures` : 'done');
process.exit(fails ? 1 : 0);

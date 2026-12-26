// dev/entities-look.mjs -- entities and character cards on GENERATED pictures (dev/shell.html, its own vite, headless Edge, the in-memory
// mock backend): the picker with the roster, its plus and a picture's anatomy chips; the labels in the grammar (Bottom L thigh.2, Toy 1
// penis, Tentacle 1); the Scenes tab's character cards (presets, three-state chips, a describer guess with its score).
//   node dev/entities-look.mjs <out-dir>
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as netServer } from 'node:net';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = process.argv[2] || '.';
mkdirSync(out, { recursive: true });
const port = await new Promise((ok) => { const s = netServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-entities-look-vite'), server: { port, strictPort: true }, logLevel: 'error' });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
let fails = 0;
const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1.5 })).newPage();
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
for (let k = 0; k < 60; k++) { try { await page.goto(base + '/dev/shell.html'); break; } catch { await page.waitForTimeout(1000); } }
await page.waitForFunction(() => window.app?.commands, null, { timeout: 60000 });
const ev = (f, a) => page.evaluate(f, a);

// ---- the character cards on the project's scene page ----
await ev(() => {
  app.setMode('scenes');
  const sq = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const g = (name, who, part, box) => ({ name, who, part, poly: sq(...box), t_ms: 0 });
  window.__pawDev.setScenes([{ start_ms: 0, end_ms: 4000, groups: [g('c1_torso', 'c1', 'torso', [0.3, 0.3, 0.5, 0.6]), g('c2_penis', 'c2', 'penis', [0.5, 0.5, 0.6, 0.55]), g('y1_penis', 'y1', 'penis', [0.7, 0.5, 0.8, 0.55])],
    describe: { tags: [{ tag: 'anthro', score: 0.88 }, { tag: 'canid', score: 0.71 }, { tag: 'wolf', score: 0.64 }, { tag: 'digitigrade', score: 0.52 }] } }]);
});
await ev(async () => {
  const { rosterFor } = await import('/src/features/tracking/roster.svelte.js');
  const K = await import('/src/features/tracking/cards.js');
  const R = rosterFor(app);
  let c1 = K.withHousing({ ...K.preset({}, 'female'), stance: 'plantigrade', species: 'maned wolf' }, 'slit');
  for (const [s, hex] of [['main', '#b5652e'], ['counter', '#efe2c8'], ['accent', '#2b2422'], ['pawpads', '#3a2c30']]) c1 = K.withSlot(c1, s, K.labOfHex(hex));
  R.setCard('c1', c1);
  let c2 = K.withShaft(K.withHousing({ anatomy: { penis: 'present', breast: 'absent' } }, 'sheath'), 'canine');
  for (const [s, hex] of [['main', '#6d7480'], ['counter', '#c9ccd2'], ['penis', '#c4576f'], ['sheath', '#5d636d']]) c2 = K.withSlot(c2, s, K.labOfHex(hex));
  R.setCard('c2', c2);
  R.add('b2'); R.setCard('b2', K.withShaft({}, 'other', 'barbed'));
  const r = K.linkToy(R.cards, ['c1', 'c2', 'y1', 'b2'], 'b2'); R.add(r.toy); R.setCard(r.toy, r.cards[r.toy]); R.setCard('b2', r.cards.b2);
});
await page.setViewportSize({ width: 1280, height: 2100 });   // the whole Characters section in view
await page.waitForTimeout(800);
const cards = page.locator('.cards').first();
if (await cards.count()) { await cards.screenshot({ path: `${out}/cards.png` }); console.log('wrote cards'); } else { fails++; console.log('FAIL no cards section'); }
await page.setViewportSize({ width: 1280, height: 860 });
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/cards-panel.png` }); console.log('wrote cards-panel');

// ---- a generated picture in the labeling workspace: groups of every kind, the picker open ----
await ev(async () => {
  const c = new OffscreenCanvas(960, 640), x = c.getContext('2d');
  x.fillStyle = '#4c5a66'; x.fillRect(0, 0, 960, 640);
  x.fillStyle = '#c8b18a'; x.beginPath(); x.ellipse(300, 120, 55, 65, 0, 0, 7); x.fill(); x.fillRect(220, 190, 160, 230); x.fillRect(230, 420, 60, 200);
  x.fillStyle = '#7a4fa0'; x.fillRect(600, 300, 40, 220);
  x.strokeStyle = '#3f8a5a'; x.lineWidth = 34; x.beginPath(); x.moveTo(760, 620); x.bezierCurveTo(900, 420, 650, 300, 820, 120); x.stroke();
  app.backend.files.set('/imgs/a.png', new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  app.backend.appPaths = async () => ({ data_dir: '/data' });
});
await ev(() => { app.settings.set('labeling.shuffle', false); return app.commands.run('labeling.open', { folder: '/imgs' }); });
await page.waitForFunction(() => app.labeling?.on && app.labeling.ready, null, { timeout: 30000 });
await ev(() => {
  const G = app.labeling.G;
  const fill = (who, part, x0, y0, x1, y1, r = 0.025) => { G.setWho(who); G.setRadius?.(r); G.pickPart(part); const pts = []; for (let y = y0; y <= y1; y += r) pts.push([x0, y], [x1, y]); G.begin(...pts[0], false); for (const p of pts.slice(1)) G.move(...p); G.end(); G.disarm(); };
  G.addEntity('toy'); G.addEntity('tentacle');
  fill('c1', 'head', 0.28, 0.1, 0.34, 0.27);
  fill('c1', 'torso', 0.24, 0.32, 0.38, 0.62);
  fill('c1', 'thigh', 0.245, 0.68, 0.295, 0.78, 0.02);
  G.disarm(); G.active = -1; G.begin(0.27, 0.86, false); for (let y = 0.86; y <= 0.95; y += 0.02) { G.move(0.245, y); G.move(0.295, y); } G.end();   // the thigh's second visible piece: its own group
  G.assign(G.groups.length - 1, { who: 'c1', part: 'thigh', side: 'l' });
  fill('y1', 'penis', 0.63, 0.48, 0.66, 0.8, 0.02);
  fill('e1', 'tentacle', 0.8, 0.2, 0.86, 0.9, 0.025);
  G.setCard('c1', { anatomy: { penis: 'absent', slit: 'present' } });
});
await page.waitForTimeout(500);
console.log('names', JSON.stringify(await ev(() => app.labeling.G.groups.map((g) => g.name))));
const stage = page.getByTestId('label-stage');
await stage.screenshot({ path: `${out}/labels-grammar.png` }); console.log('wrote labels-grammar');
console.log('labels', JSON.stringify(await ev(async () => { const { partLabel, isSplit } = await import('/src/features/tracking/groups.js'); const gs = app.labeling.G.groups; return gs.map((g) => partLabel(g.name, isSplit(gs, g.name))); })));
await page.screenshot({ path: `${out}/labels-workspace.png` }); console.log('wrote labels-workspace');
await ev(() => { const G = app.labeling.G, k = G.groups.findIndex((g) => /^c1_torso/.test(g.name)); G.openPicker(k, [0.5, 0.45]); });
await page.waitForTimeout(500);
const picker = page.getByTestId('groups-picker');
if (await picker.count()) { await picker.screenshot({ path: `${out}/picker.png` }); console.log('wrote picker'); } else { fails++; console.log('FAIL no picker'); }
await stage.screenshot({ path: `${out}/picker-stage.png` }); console.log('wrote picker-stage');
await browser.close(); await vite.close();
console.log(fails ? `${fails} failures` : 'done');
process.exit(fails ? 1 : 0);

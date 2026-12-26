// dev/modifiers-look.mjs -- paw-1292 the modifiers slice in YOUR Tauri test instance (node dev/test-app.mjs start ...; the CDP_*
// env it prints). Opens a project (use the generated sample clip, never owner media), lays synthetic strokes over it (two shots
// meeting badly at a cut), then shoots: the Modifiers panel; a tile clicked (added on the shot at the playhead, selected,
// its handles on the stroke); a handle mid-drag; the Join on the cut selected; a tile dragged onto the stroke (live preview).
//   node dev/modifiers-look.mjs <project.pawproj> <out-dir>
import { mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [proj, out = '.'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
let b, page;
for (let k = 0; ; k++) {
  try { ({ browser: b, page } = await connectTestApp()); break; } catch (e) { if (k > 300) throw e; await new Promise((r) => setTimeout(r, 2000)); }
}
const errs = [];
page.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', String(e.message).slice(0, 300)); });
await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
console.log('booted, #app children:', await page.evaluate(() => document.querySelector('#app')?.children.length ?? 0));
await page.evaluate((p) => window.app.project.openProject(p), proj);
await page.waitForFunction(() => window.app.doc.media && window.app.doc.axes?.stroke, null, { timeout: 60000 });
const CUT = 10000;
await page.evaluate((CUT) => {
  const app = window.app, s = [];
  for (let t = 0, k = 0; t < CUT - 200; t += 400, k++) s.push({ at: t, pos: k % 2 ? 90 - (k % 3) * 3 : 10 + (k % 4) * 2 });
  s.push({ at: CUT - 120, pos: 60 });                                       // shot A ends on a half-stroke
  s.push({ at: CUT + 30, pos: 52 }, { at: CUT + 90, pos: 58 }, { at: CUT + 160, pos: 50 });   // shot B warms up: stray points
  for (let t = CUT + 400, k = 0; t < 30000; t += 300, k++) s.push({ at: t, pos: k % 2 ? 70 - (k % 3) : 40 + (k % 2) });
  app.transact('Synthetic strokes (look)', () => {
    app.doc.axes = { ...app.doc.axes, stroke: s };
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: CUT, tags: ['oral'] }, { start_ms: CUT, end_ms: 20000, tags: ['anal'] }, { start_ms: 20000, end_ms: 30000, join: true, tags: ['anal'] }]);
    app.doc.fx = [];
    app.doc.finish = { joins: { all: {} } };   // a new project's (Joins on); a rerun on the restored project starts clean
  });
  app.setMode('refine');
  app.showPanel('timeline.library');
  app.setView({ start: 4000, span: 14000 });
  app.player.seek?.(14000);
}, CUT);
await page.waitForTimeout(1200);
const shot = (name, clip) => page.screenshot({ path: `${out}/${name}.png`, ...(clip ? { clip } : {}) }).then(() => console.log('shot', name));
const lane = () => page.evaluate(() => { const c = document.querySelector('canvas.mods'); const r = c?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; });
const around = (L) => ({ x: 0, y: Math.max(0, L.y - 40), width: 1600, height: Math.min(L.h + 80, 1000 - Math.max(0, L.y - 40)) });
const X = (L, v, t) => L.x + ((t - v.start) / v.span) * L.w, Y = (L, pos) => L.y + 10 + (1 - pos / 100) * (L.h - 20);
let L = await lane();
console.log('stroke lane:', JSON.stringify(L));
if (!L) { console.log('no modifiers layer on the stroke lane'); process.exit(1); }
await shot('10-library');

// a tile clicked: Opening up on the shot at the playhead (10..20 s), selected
const tileClick = (id) => page.locator(`.lib .tile[data-look="${id}"] .look-hit`).last().click();
await tileClick('shape/open-up');
await page.waitForTimeout(700);
const fx = await page.evaluate(() => window.app.doc.fx.map((e) => ({ id: e.id, kind: e.kind, t0: e.t0, t1: e.t1, params: e.params })));
console.log('after click:', JSON.stringify(fx));
L = await lane();
await shot('11-tile-added-handles');
await shot('11b-handles-lane', around(L));

// where the layer painted each handle (test builds: window.__modHandles), in page px
const H = async () => { const r = await page.evaluate(() => window.__modHandles); const L = await lane(); return { ...r, at: r.at.map((q) => ({ ...q, x: L.x + q.x, y: L.y + q.y })), cuts: r.cuts.map((c) => ({ ...c, x: L.x + c.x, y: L.y + c.y })) }; };
async function drag(id, dx, dy, name, { shift = false } = {}) {
  const q = (await H()).at.find((h) => h.id === id);
  if (!q) { console.log('no handle', id); return; }
  await page.mouse.move(q.x, q.y); await page.waitForTimeout(250);
  await shot(`${name}a-hover`, around(L));
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(q.x + (dx * k) / 8, q.y + (dy * k) / 8); await page.waitForTimeout(40); }
  await shot(`${name}b-drag`, around(L));
  await page.mouse.up(); if (shift) await page.keyboard.up('Shift');
  await page.waitForTimeout(400);
}
console.log('handles:', JSON.stringify((await H()).at.map((h) => h.id)));
await drag('hi', 0, -(Y(L, 70) - Y(L, 85)), '12-hi');
console.log('after drag:', JSON.stringify(await page.evaluate(() => window.app.doc.fx.map((e) => e.params))), 'undo label:', await page.evaluate(() => window.app.history?.entries?.at(-1)?.label ?? null));
await drag('env0', 0, 40, '12c-build');
console.log('after strength drag:', JSON.stringify(await page.evaluate(() => window.app.doc.fx.map((e) => e.params))));

// the Join: click the diamond at the bottom of the cut, then drag its fade and its meet triangle
const cd = (await H()).cuts.find((c) => c.c === CUT);
await page.mouse.click(cd.x, cd.y); await page.waitForTimeout(600);
console.log('join selected:', JSON.stringify(await page.evaluate(() => window.__modHandles.sel)), JSON.stringify((await H()).at.map((h) => h.id)));
await shot('13-join-selected', around(L));
await drag('fadeR', 160, 0, '13c-join-fade');
await drag('meet', 50, 0, '13e-join-meet');
console.log('join overrides:', JSON.stringify(await page.evaluate(() => window.app.doc.finish?.joins)));

// a tile dragged onto the stroke: the live preview mid-drag (Amplitude over the first shot)
await page.evaluate(() => window.app.setView({ start: 0, span: 22000 }));
await page.waitForTimeout(400);
L = await lane();
const v2 = await page.evaluate(() => window.app.view);
await page.evaluate(([x, y]) => {
  const t = document.querySelector('.tile[data-look="amplitude/build"] .look-hit');
  const dt = new DataTransfer();
  t.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  const lane = document.querySelector('canvas.mods').parentElement;
  lane.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
  window.__lookDT = dt;
}, [X(L, v2, 5000), L.y + L.h / 2]);
await page.waitForTimeout(600);
await shot('14-library-drag-preview');
await page.evaluate(([x, y]) => {
  const lane = document.querySelector('canvas.mods').parentElement, dt = window.__lookDT;
  lane.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
}, [X(L, v2, 5000), L.y + L.h / 2]);
await page.waitForTimeout(500);
console.log('after drop:', JSON.stringify(await page.evaluate(() => window.app.doc.fx.map((e) => `${e.kind}@${e.t0}-${e.t1}`))));
await shot('15-dropped-selected', around(L));
// Range over the strokes: the pass on, nothing selected; every section gets top / deep / intensity pills
await page.evaluate(() => window.app.setView({ start: 0, span: 30000 }));
await page.evaluate(() => { const app = window.app; app.commands.run('timeline.autorange'); app.commands.run('timeline.autorange.policy'); });
await page.waitForTimeout(900);
L = await lane();
console.log('range on:', await page.evaluate(() => window.app.doc.finish?.autorange), 'pills:', JSON.stringify((await H()).at.map((h) => h.id)));
await shot('16-range-pills');
await drag('r0hi', 0, (Y(L, 60) - Y(L, 90)), '17-range-top');
await drag('r0s', 0, 10, '18-range-intensity');
console.log('bands:', JSON.stringify(await page.evaluate(() => window.app.doc.finish?.bands)));
await shot('19-range-after');
// events: an Orgasm with a spurt marker, and a Tie, from the panel at the playhead, each selected with its handles
await page.evaluate(() => { const app = window.app; app.transact('Events (look)', () => { app.doc.fx = []; app.doc.finish = { joins: { all: {} } }; }); app.setView({ start: 9000, span: 22000 }); app.player.seek?.(24000); });
await page.waitForTimeout(500);
await tileClick('orgasm/band'); await page.waitForTimeout(400);
await page.evaluate(() => window.app.player.seek?.(25000)); await page.waitForTimeout(300);
await tileClick('spurt/new'); await page.waitForTimeout(500);
L = await lane();
console.log('events:', JSON.stringify(await page.evaluate(() => window.app.doc.fx.map((e) => `${e.kind}@${e.t0}-${e.t1}`))), 'handles:', JSON.stringify((await H()).at.map((h) => h.id)));
await shot('22-spurt-selected', around(L));
await page.evaluate(() => window.app.player.seek?.(15000)); await page.waitForTimeout(300);
await tileClick('tie/pop'); await page.waitForTimeout(600);
console.log('knot handles:', JSON.stringify((await H()).at.map((h) => h.id)));
await shot('23-one-knot-selected', around(L));

// no scenes at all (an untracked, hand-scripted video): one section on the band of its own points, a hand piece acts there
await page.evaluate(() => { const app = window.app; app.transact('No scenes (look)', () => { window.__pawDev.setScenes([]); app.doc.fx = []; app.doc.finish = { autorange: true, joins: { all: {} } }; }); });
await page.waitForTimeout(900);
console.log('no scenes, pills:', JSON.stringify((await H()).at.map((h) => h.id)));
await shot('20-range-no-scenes', around(L));
await drag('r0lo', 0, Y(L, 45) - Y(L, 10), '21-range-no-scenes-deep');
console.log('no-scene bands:', JSON.stringify(await page.evaluate(() => window.app.doc.finish?.bands)));
console.log('page errors:', errs.length);
await b.close().catch(() => {});

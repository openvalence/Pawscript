// dev/camera-type-check.mjs -- paw-d0cd8: one camera type per shot, in YOUR test instance (node dev/test-app.mjs start ...; the CDP_*
// env it prints), on a generated clip with no footage (dev/make-loop-clip.mjs) and an older project of it. Real CDP input:
//   1. right-click a shot: its Camera submenu lists the six types, a click on Moving sets it (one undo step), the chip says so; the
//      Shots panel and the Inspector name it; no camera range is offered by a drag along the row;
//   2. Shift+A, "moving": the Camera type is found, its second line says Camera, Enter sets it;
//   3. Live action on Handheld: every shot Moving; off: his types back;
//   4. save and reopen: kept; an older project (<old.pawproj>, camera ranges in it) opens as Moving / Turntable / none.
//   node dev/camera-type-check.mjs <clip on the app's PC> <old.pawproj there> <out dir here>     exits 1 on any FAIL (a page error or
//   console.error too); PNGs of the Camera submenu, the chips and the search to <out dir>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, old, out] = process.argv.slice(2);
if (!clip || !old || !out) { console.error('usage: node dev/camera-type-check.mjs <clip.mp4> <old.pawproj> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
page.on('console', (m) => { if (m.type() === 'error') { fails++; console.log('FAIL [console.error]', m.text().slice(0, 300)); } });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover|Save changes/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.find((c) => /^Edit/.test(c.label || c.id))?.id ?? d.choices?.[0]?.id ?? null); });
const lane = () => page.locator('[data-tl-lane="scenes"] canvas').first().boundingBox();
const xAt = async (b, t) => b.x + await ev(({ t, w }) => (t - app.view.start) / app.view.span * w, { t, w: b.width });
const types = () => ev(() => app.doc.shots.map((s) => s.type ?? null)), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const png = (name) => page.screenshot({ path: join(out, name + '.png') });
async function open(path) {
  const p = ev((v) => (/\.pawproj$/.test(v) ? app.project.openPaths([v], { force: true }) : app.project.openVideo(v, { force: true })), path);
  for (let k = 0; k < 10; k++) { await wait(400); await answer(); }
  await p.catch(() => {});
  await page.waitForFunction(() => (app.doc.media?.durationMs || 0) > 10000 && app.player.ready, null, { timeout: 60000 });
  await ev(() => { app.player.pause(); app.setMode('scenes'); app.setView({ start: 0, span: app.doc.media.durationMs }); });
  await wait(1000);
}
const menu = async (t) => { const b = await lane(); await page.mouse.click(await xAt(b, t), b.y + b.height * 0.7, { button: 'right' }); await wait(400); };
const camera = async (t) => { await menu(t); await page.getByRole('menuitem', { name: /^Camera/ }).first().hover(); await wait(500); return page.getByRole('menuitemradio').allInnerTexts(); };

try {
  await page.waitForFunction(() => window.app?.project && window.__pawDev, null, { timeout: 60000 });
  await open(clip);
  const D = await ev(() => app.doc.media.durationMs), q = Math.round(D / 4), mid = (i) => q * i + q / 2;
  await ev(({ q, D }) => window.__pawDev.setScenes([0, 1, 2, 3].map((i) => ({ start_ms: q * i, end_ms: i === 3 ? D : q * (i + 1), ...(i === 2 && { camera: [{ kind: 'pan', t0: q * 2, t1: q * 3 }] }) }))), { q, D });
  await wait(600);

  // 1. the Camera submenu
  const L = (await camera(mid(0))).map((t) => t.trim().split('\n')[0]);
  ok(L.length === 6 && ['Static', 'Moving', 'Turntable', 'POV top', 'POV bottom', 'Rides the stroke'].every((w, i) => L[i]?.startsWith(w)), `the six types: ${L.join(' | ')}`);
  await png('camera-submenu');
  const n = await ev(() => app._history.index);
  await page.getByRole('menuitemradio', { name: /^Moving/ }).click(); await wait(500);
  ok(same(await types(), ['moving', null, null, null]) && await ev(() => app._history.index) === n + 1, `Moving set in one step: ${JSON.stringify(await types())}`);
  await camera(mid(1)); await page.getByRole('menuitemradio', { name: /^Turntable/ }).click(); await wait(500);
  const checked = await (async () => { await camera(mid(2)); const t = await page.getByRole('menuitemradio', { checked: true }).allInnerTexts(); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); return t; })();
  ok(checked.length >= 1 && /^\s*Moving/.test(checked[0]), `a shot Detect saw panning reads Moving, as a guess: ${JSON.stringify(checked)}`);
  let b = await lane();
  await page.mouse.click(await xAt(b, mid(0)), b.y + b.height * 0.7); await wait(600);
  await png('chips');
  const cams = await ev(() => [...document.querySelectorAll('button[aria-label^="Shot "] svg[aria-label^="camera:"]')].map((e) => e.getAttribute('aria-label')));
  ok(cams.includes('camera: moving') && cams.includes('camera: turntable') && !await ev(() => /This panel crashed/.test(document.body.innerText)), `the Shots panel: ${JSON.stringify(cams)}`);
  const y = b.y + b.height * 0.7, x0 = await xAt(b, q * 0.2), x1 = await xAt(b, q * 0.7);
  await page.mouse.move(x0, y); await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(x0 + (x1 - x0) * k / 8, y); await wait(30); }
  await page.mouse.up(); await wait(400);
  const span = (await page.getByRole('menuitem').allInnerTexts()).map((t) => t.trim().split('\n')[0]);
  ok(span.some((t) => /^Select/.test(t)) && !span.some((t) => /Camera|Turntable/.test(t)), `a drag along the row: ${span.join(' | ')}`);
  await page.keyboard.press('Escape'); await wait(300);

  // 2. Shift+A, "moving"
  await ev((t) => { app.timelineSel.clear(); app.doc.range = null; app.player.seek(t); }, mid(3)); await page.mouse.move(10, 10); await wait(300);
  await page.keyboard.press('Shift+A'); await wait(500);
  await page.keyboard.type('moving'); await wait(500);
  const hits = (await page.getByRole('menuitem').allInnerTexts()).map((t) => t.trim().replace(/\s*\n\s*/g, ' / '));
  ok(hits.some((t) => /Moving/.test(t) && /Camera/.test(t)), `"moving" finds: ${hits.join(' | ')}`);
  await png('add-search-moving');
  await page.getByRole('menuitem', { name: /Camera/ }).filter({ hasText: 'Moving' }).first().click(); await wait(500);
  const his = await types();
  ok(same(his, ['moving', 'turntable', null, 'moving']), `picked: ${JSON.stringify(his)}`);

  // 3. Live action
  await page.getByRole('switch', { name: 'Live action' }).first().click({ force: true }); await wait(500); await answer(); await wait(300);
  const live = await ev(() => app.doc.liveAction);
  if (ok(!!live, `Live action on: ${JSON.stringify(live)}`)) {
    ok(same(await types(), Array(4).fill('moving')), `Handheld: ${JSON.stringify(await types())}`);
    await page.getByRole('switch', { name: 'Live action' }).first().click({ force: true }); await wait(500);
    ok(same(await types(), his), `off: his types back ${JSON.stringify(await types())}`);
  }

  // 4. save, reopen; the older project
  await ev(() => { window.__saving = Promise.resolve(app.project.save()).finally(() => { window.__saving = null; }); });
  for (let k = 0; k < 40 && (await ev(() => !!window.__saving)); k++) { await answer(); await wait(250); }
  await open(clip.replace(/\.[^.]+$/, '.pawproj'));
  ok(same(await types(), his), `reopened: ${JSON.stringify(await types())}`);
  await open(old);
  ok(same(await types(), ['moving', 'turntable', null, null]) && !await ev(() => app.doc.shots.some((s) => s.moves || s.cam_moves)), `the older project: ${JSON.stringify(await types())}`);
  await png('older-project');
} catch (e) { fails++; console.log('FAIL', e?.stack || e); await png('failed').catch(() => {}); } finally { await browser.close().catch(() => {}); }
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

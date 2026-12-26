// dev/pick-preview-check.mjs -- paw-t992h, the owner: "apply it when hovering as its more of a see and pick". In YOUR test instance
// (node dev/test-app.mjs start ...; the CDP_* env it prints), on a generated clip (any 8 s video): one shot with two parts painted,
// T with the fake sidecar's fake.groups (two measures added to the hips: below). Then, on what is painted:
//  1. the source chip's menu open, a part's submenu open, two of its measures hovered in turn: the lane plays each (its points
//     change, a screenshot of the lane each time), nothing written (document shots, undo index);
//  2. Escape: the lane is back to what it was, still nothing written;
//  3. opened again, a measure clicked: it plays, and it is one undo step.
// Every page exception and console error fails it. Screenshots: <out dir>/pick-preview-{0-before,1-hover-a,2-hover-b,3-escape,4-click}.png
//   node dev/pick-preview-check.mjs <clip.mp4> <out dir>
import { existsSync, rmSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';
import { runCtl } from './run-bar.mjs';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node dev/pick-preview-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const clip = join(resolve(out), `pickpreview-${Date.now()}.mp4`);
copyFileSync(src, clip);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 400)); } });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : /Save changes/.test(t) ? 'discard' : d.choices?.[0]?.id ?? null); });
const SQ = (x, y, w = 0.12, h = 0.12) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const chip = () => page.locator('[data-testid="run-controls"] .k-chip.src button').first();   // the kit Chip: its button inside
const lane = () => page.locator('[data-tracklane="combined"]').first();
const shot = async (name) => { const p = join(resolve(out), `pick-preview-${name}.png`); await lane().screenshot({ path: p }); console.log('     ' + p); return p; };
// what plays over the shot (the stroke as the lane draws it), what is written, the undo index
const state = () => ev(() => ({ pts: JSON.stringify(app.liveOf('stroke').script.filter((p) => p.at < 8000).map((p) => [p.at, Math.round(p.pos)])), shots: JSON.stringify(app.doc.shots), undo: app.history.index, src: TR.shotSource(TR.selected, TR.sceneOf(TR.selected)) }));
const track = () => ev(async () => { const tr = window.__pawDev.trackingFor(app); await tr.list(); tr.selectTracker('fake.groups'); app.doc.range = { t0: 0, t1: 8000 }; app.player.seek(500); for (let k = 0; k < 75 && !tr.canTrack; k++) await new Promise((r) => setTimeout(r, 200)); await tr.track(); });
const opener = () => page.locator('[role="menu"][data-level="0"] > .k-item[aria-haspopup="menu"]').first();
const measures = () => page.locator('[role="menu"][data-level="1"] > .k-item[role="menuitemradio"]:not([aria-disabled="true"])');

try {
  await page.reload();
  await page.waitForFunction(() => window.app?.project && window.__pawDev?.trackingFor, null, { timeout: 60000 });
  for (const f of ['.pawproj', '.pawruns']) { const p = clip.replace(/\.[^.]+$/, f); if (existsSync(p)) rmSync(p); }
  const p = ev((c) => app.project.openVideo(c, { force: true }), resolve(clip));
  for (let k = 0; k < 40 && !(await ev(() => !!(app.doc.media && app.player.ready))); k++) { await wait(500); await answer(); }
  await p.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await ev((g) => {
    app.devicePreview.toggle(false);
    app.setMode('track'); app.player.pause();
    app.transact('shot', () => { window.__pawDev.setScenes([{ start_ms: 0, end_ms: 8000, tags: ['penetration'], groups: g }]); });
  }, [{ name: 'c1_hips', who: 'c1', part: 'hips', poly: SQ(0.3, 0.45), pinned: true, t_ms: 500, source: 'user' },
      { name: 'c2_penis', who: 'c2', part: 'penis', poly: SQ(0.6, 0.45), pinned: true, t_ms: 500, source: 'user' }]);
  await track();
  await page.waitForFunction(() => !window.__pawDev.trackingFor(app).busy, null, { timeout: 90000 });
  // the fake sidecar measures each part's position only; a part's submenu needs two measures: its Own motion and Size (_rel,
  // _scale) are added to the run here, strokes of their own (700 / 450 ms)
  await ev(() => {
    window.TR = window.__pawDev.trackingFor(app);
    const r = TR.runs.at(-1), c = r.channels.sem_c1_hips_proj;
    for (const [k, per] of [['rel', 700], ['scale', 450]]) r.channels['sem_c1_hips_' + k] = { ...c, v: Float64Array.from(c.t, (t) => 0.5 + 0.4 * Math.sin((2 * Math.PI * t) / per)), min: 0.1, max: 0.9 };
    TR.select(r.id); app.player.seek(1500, { exact: true });
  }); await wait(800);
  await runCtl(page);
  const s0 = await state();
  await shot('0-before');

  // ---- 1. hover two measures ----
  await chip().click(); await wait(400);
  ok(await opener().count() > 0, `the source menu has a part with a submenu (chip "${(await chip().textContent()).trim()}")`);
  await opener().hover(); await wait(400);
  const n = await measures().count(), names = await measures().allTextContents();
  ok(n >= 2, `its measures: ${names.map((x) => x.trim()).join(', ')}`);
  // a measure that is not the one playing (the menu's own pick: checked)
  const picks = [];
  for (let k = 0; k < n && picks.length < 2; k++) if ((await measures().nth(k).getAttribute('aria-checked')) !== 'true') picks.push(k);
  await measures().nth(picks[0]).hover(); await wait(700);
  const s1 = await state();
  await shot('1-hover-a');
  ok(s1.pts !== s0.pts, `hovering "${names[picks[0]].trim()}": the lane plays it (source ${s1.src})`);
  ok(s1.shots === s0.shots && s1.undo === s0.undo, `nothing written (undo ${s0.undo} -> ${s1.undo})`);
  await measures().nth(picks[1]).hover(); await wait(700);
  const s2 = await state();
  await shot('2-hover-b');
  ok(s2.pts !== s1.pts && s2.pts !== s0.pts, `hovering "${names[picks[1]].trim()}": the lane changes again (source ${s2.src})`);
  ok(s2.shots === s0.shots && s2.undo === s0.undo, 'still nothing written');

  // ---- 2. Escape ----
  await page.keyboard.press('Escape'); await wait(100);
  await page.keyboard.press('Escape'); await wait(800);
  const s3 = await state();
  await shot('3-escape');
  ok(!(await page.locator('[role="menu"]').count()), 'the menu closed');
  ok(s3.pts === s0.pts && s3.src === s0.src, `Escape: back to what was there (source ${s3.src})`);
  ok(s3.shots === s0.shots && s3.undo === s0.undo, 'nothing written');

  // ---- 3. click one: one undo step ----
  await chip().click(); await wait(400);
  await opener().hover(); await wait(400);
  await measures().nth(picks[0]).hover(); await wait(300);
  await measures().nth(picks[0]).click(); await wait(1000);
  const s4 = await state();
  await shot('4-click');
  ok(s4.undo === s0.undo + 1, `the click is one undo step (${s0.undo} -> ${s4.undo})`);
  ok(s4.src === s1.src && s4.pts === s1.pts, `it plays what the hover showed (source ${s4.src})`);
  await ev(() => app.undo()); await wait(800);
  const s5 = await state();
  ok(s5.pts === s0.pts && s5.undo === s0.undo, 'undo: back to what was there');
} catch (e) {
  fails++;
  console.log('FAIL', e.stack || e);
}
console.log(fails ? `${fails} FAIL` : 'all ok');
await browser.close();
process.exit(fails ? 1 : 0);

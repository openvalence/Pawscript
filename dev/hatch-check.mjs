// dev/hatch-check.mjs -- paw-hrsk: clearing the low-confidence hatches by right-click, headless Edge on dev/shell.html (its own
// vite, random port; the mock backend) over the synthetic clip dev/assets/cfr2997.mp4 (make-clips.sh). The sidecar is stubbed in
// the page: a Flow field run over two shots (confidence 0.05, then 0.2).
//   1. after Flow track: two hatches;
//   2. right-click on shot 2's hatch on the Shots band: Checked: hide this; picking it hides that hatch;
//   3. right-click on shot 1's hatch on the stroke lane: Checked: hide this; then no hatch is left;
//   4. undo twice: both hatches are back.
//   node dev/hatch-check.mjs [shot.png]     exits 1 on any FAIL
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

if (!existsSync(new URL('./assets/cfr2997.mp4', import.meta.url))) { console.error('dev/assets/cfr2997.mp4 is missing: bash dev/assets/make-clips.sh'); process.exit(2); }
const shotPath = process.argv[2];
const port = await new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32', windowsHide: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const D = 30000;
const menuItems = () => ev(() => [...document.querySelectorAll('[role=menu] [role^=menuitem]')].map((e) => e.textContent.trim()));
const pick = async (label) => { await page.locator('[role=menu] [role^=menuitem]', { hasText: label }).first().click(); await wait(400); };
const hatches = () => ev(() => window.__tr.lowConf.map((h) => [h.t0, h.t1]));
try {
  for (let k = 0; k < 60; k++) { try { await page.goto(`http://localhost:${port}/dev/shell.html?mode=scenes&video=/dev/assets/cfr2997.mp4`); break; } catch { await wait(1000); } }
  await page.waitForFunction(() => window.app?.doc?.media, null, { timeout: 60000 });
  await ev(async (D) => {
    const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js');
    const tr = trackingFor(app);
    app.doc.media = { ...app.doc.media, durationMs: D };
    app.doc.axes = { stroke: [] }; app.doc.ghosts = [];
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 15000 }, { start_ms: 15000, end_ms: D }]);
    tr.trackers = [{ id: 'flow_field', name: 'Flow field', roi: 'none', params: [] }];
    tr.trackerId = 'flow_field'; tr.listed = true;
    const saw = (a, b) => { const o = []; for (let t = a, k = 0; t < b; t += 400, k++) o.push({ at: t, pos: k % 2 ? 90 : 10 }); return o; };
    tr.job = async (label, req) => {
      if (label !== 'track') return { canceled: true };
      const ts = []; for (let t = req.start_ms; t < req.end_ms; t += 100) ts.push(t);
      const points = saw(100, req.end_ms);
      return { result: { samples: ts.map((t) => [t, 0.5]), points, scenes: app.doc.shots.map((s) => ({ ...s, sign: 1 })), channels: {}, notes: [],
        events: [],
        confidence: ts.map((t) => [t, t < 15000 ? 0.05 : 0.2]) } };
    };
    window.__tr = tr;
  }, D);
  await wait(600);
  await page.locator('[data-command="track.flowPass"]').click();
  await page.waitForFunction(() => app.mode === 'track' && window.__tr.lowConf.length > 0 && window.__tr.selected, null, { timeout: 20000 }).catch(() => {});
  await ev((D) => app.setView({ start: 0, span: D }), D);
  await wait(800);

  // 1.
  ok(JSON.stringify(await hatches()) === '[[0,15000],[15000,30000]]', `two hatches: ${JSON.stringify(await hatches())}`);
  const lane = await ev(() => { const c = document.querySelector('[data-tracklane] canvas[aria-label="Tracker signals"]'), r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const X = (t) => lane.x + (t / D) * lane.w;
  if (shotPath) { await page.screenshot({ path: shotPath }); console.log('wrote', shotPath); }

  // 2. Checked on the Shots band (shot 2)
  await page.keyboard.press('Escape');
  const sc = await ev(() => { const r = document.querySelector('[data-tl-lane="scenes"] canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(sc.x + sc.w * (22000 / D), sc.y + sc.h * 0.8, { button: 'right' });
  await wait(400);
  const m2 = await menuItems();
  ok(m2[0]?.startsWith('Checked: hide this'), `the Shots band's menu starts with Checked: ${m2.slice(0, 4).join(' | ')}`);
  await pick('Checked: hide this');
  ok(JSON.stringify(await hatches()) === '[[0,15000]]', `shot 2's hatch hidden: ${JSON.stringify(await hatches())}`);

  // 3. Checked on the stroke lane (shot 1)
  await page.keyboard.press('Escape');
  await page.mouse.click(X(5500), lane.y + lane.h * 0.5, { button: 'right' });
  await wait(400);
  const m3 = await menuItems();
  ok(m3.some((s) => s.startsWith('Checked: hide this')), `the stroke lane's menu on a hatch: ${m3.slice(-3).join(' | ')}`);
  await pick('Checked: hide this');
  ok(JSON.stringify(await hatches()) === '[]', 'no hatch left');

  // 4. undo
  await page.keyboard.press('Escape');
  for (let k = 0; k < 2; k++) await ev(() => app.undo());
  await wait(300);
  ok((await hatches()).length === 2, 'two undos: both hatches are back');
} catch (e) {
  fails++; console.log('FAIL', e.message);
} finally {
  await browser.close();
  try { process.platform === 'win32' ? spawnSync('taskkill', ['/T', '/F', '/PID', String(vite.pid)], { windowsHide: true }) : vite.kill(); } catch { /* gone */ }
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

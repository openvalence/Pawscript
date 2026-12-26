// dev/flow-track-check.mjs -- paw-s9kq: the Scenes panel's Flow track button and the low-confidence hatches, headless Edge on
// dev/shell.html (its own vite, random port; the mock backend) over the synthetic clip dev/assets/cfr2997.mp4 (make-clips.sh).
// The sidecar is stubbed in the page: a Flow field run whose confidence is 0.05 over shot 1, 0.2 over shot 2 and 0.8 over shot 3.
//   1. the Actions panel has the Flow track button, enabled; a click runs Flow field (the Tracker panel's pick unchanged) and opens
//      the Track tab;
//   2. the store has two hatches (red over shot 1, orange over shot 2); the Shots band paints --bad pixels over shot 1,
//      --series-orange over shot 2 and neither over shot 3; the stroke lane paints the red edge over shot 1;
//   3. hovering the hatch gives "Unsure (5 %) ...";
//   4. a Bake of shot 2 takes its hatch away.
//   node dev/flow-track-check.mjs [shot.png]     exits 1 on any FAIL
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
try {
  for (let k = 0; k < 60; k++) { try { await page.goto(`http://localhost:${port}/dev/shell.html?mode=scenes&video=/dev/assets/cfr2997.mp4`); break; } catch { await wait(1000); } }
  await page.waitForFunction(() => window.app?.doc?.media, null, { timeout: 60000 });
  await ev(async () => {
    const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js');
    const tr = trackingFor(app), D = 60000;
    app.doc.media = { ...app.doc.media, durationMs: D };
    app.doc.axes = { stroke: [] }; app.doc.ghosts = [];
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 40000 }, { start_ms: 40000, end_ms: D }]);
    tr.trackers = [{ id: 'tapnext_points', name: 'TAPNext++', roi: 'box_or_points', params: [] }, { id: 'flow_field', name: 'Flow field', roi: 'none', params: [] }];
    tr.trackerId = 'tapnext_points'; tr.listed = true;
    const conf = (t) => (t < 20000 ? 0.05 : t < 40000 ? 0.2 : 0.8);
    window.__flowJobs = [];
    tr.job = async (label, req) => {
      window.__flowJobs.push({ label, tracker: req.tracker, start: req.start_ms, end: req.end_ms });
      if (label !== 'track') return { canceled: true };
      const ts = []; for (let t = req.start_ms; t < req.end_ms; t += 100) ts.push(t);
      const pts = []; for (let t = req.start_ms + 100, up = 0; t < req.end_ms; t += 400, up ^= 1) pts.push({ at: t, pos: up ? 90 : 10 });
      return { result: { samples: ts.map((t) => [t, 0.5]), points: pts, scenes: app.doc.shots.map((s) => ({ ...s, sign: 1 })), channels: {}, notes: [], confidence: ts.map((t) => [t, conf(t)]) } };
    };
    window.__tr = tr;
  });
  await wait(600);

  // 1. the button
  const btn = page.locator('[data-command="track.flowPass"]');
  ok(await btn.count() === 1, 'the Actions panel has the Flow track button');
  ok((await btn.textContent())?.trim() === 'Flow track', `its label: ${(await btn.textContent())?.trim()}`);
  ok(await btn.getAttribute('aria-disabled') !== 'true' && !(await btn.isDisabled()), 'enabled with a video and Flow field listed');
  await btn.click();
  await page.waitForFunction(() => app.mode === 'track' && window.__tr.lowConf.length > 0, null, { timeout: 20000 }).catch(() => {});
  const st = await ev(() => ({ mode: app.mode, jobs: window.__flowJobs.filter((j) => j.label === 'track'), pick: window.__tr.trackerId, hatches: window.__tr.lowConf.map((h) => [h.t0, h.t1, h.level]) }));
  ok(st.mode === 'track', `the Track tab (mode ${st.mode})`);
  ok(st.jobs.length === 1 && st.jobs[0].tracker === 'flow_field' && st.jobs[0].start === 0 && st.jobs[0].end === 60000, `one Flow field job over the whole video: ${JSON.stringify(st.jobs)}`);
  ok(st.pick === 'tapnext_points', `the Tracker panel's pick stays (${st.pick})`);
  ok(JSON.stringify(st.hatches) === JSON.stringify([[0, 20000, 'low'], [20000, 40000, 'doubt']]), `hatches ${JSON.stringify(st.hatches)}`);

  // 2. painted: count the pixels close to the theme's inks in each shot's part of the Shots band and the stroke lane's top edge
  await ev(() => app.setView({ start: 0, span: 60000 }));
  await page.mouse.move(2, 2);
  await wait(800);
  const px = await ev(() => {
    const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const red = rgb(css('--bad')), orange = rgb(css('--series-orange'));
    const near = (d, i, c, tol) => Math.abs(d[i] - c[0]) < tol && Math.abs(d[i + 1] - c[1]) < tol && Math.abs(d[i + 2] - c[2]) < tol;
    // the hatch is drawn at 55 % over the band: compare to the ink mixed half way with the lane background
    const bg = rgb(css('--bg-sunken')), mix = (c, a) => c.map((v, k) => v * a + bg[k] * (1 - a));
    const count = (cv, x0, x1, y0, y1, c, tol) => {
      const s = cv.width / cv.clientWidth, d = cv.getContext('2d').getImageData(Math.round(x0 * s), Math.round(y0 * s), Math.round((x1 - x0) * s), Math.round((y1 - y0) * s)).data;
      let n = 0; for (let i = 0; i < d.length; i += 4) if (near(d, i, c, tol)) n++; return n;
    };
    const sc = document.querySelector('[data-tl-lane="scenes"] canvas'), W = sc.clientWidth, H = sc.clientHeight, X = (t) => (t / 60000) * W;
    const band = (a, b, c) => count(sc, X(a) + 8, X(b) - 8, H * 0.6, H - 4, mix(c, 0.55), 40);
    const lane = [...document.querySelectorAll('canvas.base')].find((c) => c.clientHeight > 40);
    const laneTop = lane ? count(lane, (lane.clientWidth * 2000) / 60000, (lane.clientWidth * 18000) / 60000, 0, 2, red, 60) : -1;
    const laneTop3 = lane ? count(lane, (lane.clientWidth * 42000) / 60000, (lane.clientWidth * 58000) / 60000, 0, 2, red, 60) : -1;
    return { s1red: band(0, 20000, red), s2orange: band(20000, 40000, orange), s3red: band(40000, 60000, red), s3orange: band(40000, 60000, orange), s1orange: band(0, 20000, orange), laneTop, laneTop3 };
  });
  ok(px.s1red > 50 && px.s1orange < px.s1red / 4, `shot 1 hatched red (${px.s1red} red, ${px.s1orange} orange pixels)`);
  ok(px.s2orange > 50, `shot 2 hatched orange (${px.s2orange} pixels)`);
  ok(px.s3red < 10 && px.s3orange < 10, `shot 3 not hatched (${px.s3red} red, ${px.s3orange} orange pixels)`);
  ok(px.laneTop > 20 && px.laneTop3 < 5, `the stroke lane's red edge over shot 1 only (${px.laneTop} vs ${px.laneTop3} pixels)`);
  if (shotPath) { await page.screenshot({ path: shotPath }); console.log('wrote', shotPath); }

  // 3. the hover text over the hatch (shot 1's band, below its number)
  const box = await ev(() => { const r = document.querySelector('[data-tl-lane="scenes"] canvas').getBoundingClientRect(); return { x: r.left + r.width * (10000 / 60000), y: r.top + r.height * 0.8 }; });
  await page.mouse.move(box.x, box.y, { steps: 3 });
  await wait(900);
  const tip = await ev(() => document.body.innerText.match(/Unsure \(\d+ %\)[^\n]*/)?.[0] || '');
  ok(/^Unsure \(5 %\)/.test(tip), `hover: "${tip}"`);

  // 4. Bake shot 2: its hatch goes
  await ev(() => window.__tr.bake({ shots: [1] }));
  await wait(300);
  const after = await ev(() => window.__tr.lowConf.map((h) => [h.t0, h.t1, h.level]));
  ok(JSON.stringify(after) === JSON.stringify([[0, 20000, 'low']]), `after baking shot 2: ${JSON.stringify(after)}`);
} catch (e) {
  fails++; console.log('FAIL', e.message);
} finally {
  await browser.close();
  try { process.platform === 'win32' ? spawnSync('taskkill', ['/T', '/F', '/PID', String(vite.pid)], { windowsHide: true }) : vite.kill(); } catch { /* gone */ }
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

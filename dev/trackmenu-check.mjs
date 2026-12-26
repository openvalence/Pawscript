// trackmenu-check.mjs -- headless: the Track / Track ROI / cog tooltips name what Track takes, and the cog menu has a Flow track
// section with its own button (owner 2026-12-06). Synthetic clip dev/assets/cfr2997.mp4; stubbed tracker list.
//   node dev/trackmenu-check.mjs
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { chromium } from 'playwright';
const port = await new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32', windowsHide: true, env: { ...process.env, VITE_TEST_ID: 'trackmenu' } });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const tipOf = async (sel) => { await page.hover(sel); await wait(900); return ev(() => [...document.querySelectorAll('[role="tooltip"]')].map((e) => e.textContent.trim()).filter(Boolean).at(-1) || ''); };
try {
  for (let k = 0; k < 60; k++) { try { await page.goto(`http://localhost:${port}/dev/shell.html?mode=track&video=/dev/assets/cfr2997.mp4`); break; } catch { await wait(1000); } }
  await page.waitForFunction(() => window.app?.doc?.media, null, { timeout: 60000 });
  await ev(async () => {
    const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js');
    const tr = trackingFor(app);
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 4000, tags: ['anal'] }, { start_ms: 4000, end_ms: 9000, tags: ['anal'] }]);
    tr.trackers = [{ id: 'tapnext_points', name: 'TAPNext++ (points)', roi: 'points', params: [] }, { id: 'sam2_mask', name: 'SAM 2.1 mask', roi: 'box', params: [] }, { id: 'flow_field', name: 'Flow field', roi: 'none', params: [] }];
    tr.listed = true;
  });
  await wait(500);
  const t1 = await tipOf('[data-btn="track"]');
  ok(/^Track .+ with a grid of \d+ .+ points(T)?$/.test(t1), `Track tip: "${t1}"`);
  const t2 = await tipOf('[data-btn="track-roi"]');
  ok(/^Track one painted part of .+ with /.test(t2) || /No mask tracker/.test(t2), `Track ROI tip: "${t2}"`);
  const t3 = await tipOf('[data-btn="track-menu"]');
  ok(t3.startsWith('Tracker settings') && !/controls/.test(t3), `cog tip: "${t3}"`);
  await page.click('[data-btn="track-menu"]'); await wait(400);
  ok(await page.locator('[data-testid="track-menu-track.flowPass"]').isVisible(), 'the cog has a Flow track section');
  const b = page.locator('[data-testid="track-menu-track.flowPass"] button', { hasText: 'Flow track' });
  ok(await b.count() === 1, 'the Flow track section has its Flow track button');
  await page.screenshot({ path: process.argv[2] || 'trackmenu.png' });
} finally {
  await browser.close();
  try { process.platform === 'win32' ? spawnSync('taskkill', ['/T', '/F', '/PID', String(vite.pid)], { windowsHide: true }) : vite.kill(); } catch { /* gone */ }
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

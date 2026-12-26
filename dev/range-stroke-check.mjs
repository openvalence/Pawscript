// dev/range-stroke-check.mjs -- paw-z1b9: Autorange's band on the stroke lane, headless Edge on dev/shell.html (its own vite, random
// port; the mock backend) over the synthetic clip dev/assets/cfr2997.mp4 (make-clips.sh). A stubbed Flow field run makes two live
// shots of steady strokes; Refine, Autorange on.
//   1. no Range row; the band's handles are on the stroke lane (window.__rangeHandles), none of them on a point;
//   2. every point in view dragged down 25 px: each becomes a hand edit (Nudge / Patch), the band never changes;
//   3. the piece's top edge dragged up: the band changes (one undo step), the points do not;
//   4. right-click on the stroke: a Range submenu; Range policy… shows the Inspector's Range page (live / off, the curves);
//   5. a point added inside a run (a Patch), then the turn at its edge dragged sideways: no point appears that was not put there.
//   node dev/range-stroke-check.mjs [shot.png]     exits 1 on any FAIL
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

if (!existsSync(new URL('./assets/cfr2997.mp4', import.meta.url))) { console.error('dev/assets/cfr2997.mp4 is missing: bash dev/assets/make-clips.sh'); process.exit(2); }
const shotPath = process.argv[2];
const port = await new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32', windowsHide: true, env: { ...process.env, VITE_TEST_ID: 'range-stroke' } });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const D = 30000;
const script = () => ev(async () => (await import('/src/lib/script-of.js')).scriptOf(app, 'stroke'));
const bands = () => ev(() => JSON.stringify({ b: app.doc.finish?.bands || [], k: app.doc.finish?.keys || [] }));
try {
  for (let k = 0; k < 60; k++) { try { await page.goto(`http://localhost:${port}/dev/shell.html?mode=scenes&video=/dev/assets/cfr2997.mp4`); break; } catch { await wait(1000); } }
  await page.waitForFunction(() => window.app?.doc?.media, null, { timeout: 60000 });
  await ev(async (D) => {
    const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js');
    const tr = trackingFor(app);
    app.doc.media = { ...app.doc.media, durationMs: D };
    app.doc.axes = { stroke: [] }; app.doc.ghosts = [];
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 15000, tags: ['anal'] }, { start_ms: 15000, end_ms: D, tags: ['anal'] }]);
    tr.trackers = [{ id: 'flow_field', name: 'Flow field', roi: 'none', params: [] }];
    tr.trackerId = 'flow_field'; tr.listed = true;
    const saw = (a, b) => { const o = []; for (let t = a, k = 0; t < b; t += 400, k++) o.push({ at: t, pos: k % 2 ? 85 - (k % 3) * 4 : 12 + (k % 4) * 3 }); return o; };
    tr.job = async (label, req) => {
      if (label !== 'track') return { canceled: true };
      const ts = []; for (let t = req.start_ms; t < req.end_ms; t += 100) ts.push(t);
      return { result: { samples: ts.map((t) => [t, 0.5]), points: saw(100, req.end_ms), scenes: app.doc.shots.map((s) => ({ ...s, sign: 1 })), channels: {}, notes: [], events: [], confidence: ts.map((t) => [t, 0.9]) } };
    };
    window.__tr = tr;
  }, D);
  await wait(600);
  await page.locator('[data-command="track.flowPass"]').click();
  await page.waitForFunction(() => window.__tr.selected && window.app.liveOf?.('stroke')?.spans?.length, null, { timeout: 20000 }).catch(() => {});
  await ev(() => { app.setMode('refine'); });
  await wait(500);
  await ev(() => app.commands.run('timeline.autorange'));
  await ev(() => app.setView({ start: 2000, span: 6000 }));
  await wait(900);
  const lane = await ev(() => { const c = [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const view = await ev(() => app.view);
  const PAD = 10, X = (t) => lane.x + ((t - view.start) / view.span) * lane.w, Y = (pos) => lane.y + PAD + (1 - pos / 100) * (lane.h - 2 * PAD);

  // 1.
  ok(!(await ev(() => !!document.querySelector('[data-tl-lane="range"]'))), 'no Range row');
  const hs = await ev(() => window.__rangeHandles || []);
  ok(hs.some((q) => q.part === 'edge' && q.edge === 'hi') && hs.some((q) => q.part === 'edge' && q.edge === 'lo') && hs.some((q) => q.part === 'end'), `band handles on the stroke lane: ${hs.map((q) => q.part).join(' ')}`);
  let pts = (await script()).filter((p) => p.at > view.start + 200 && p.at < view.start + view.span - 200);
  const near = hs.filter((q) => q.part !== 'edge' && pts.some((p) => Math.hypot(X(p.at) - (lane.x + q.x), Y(p.pos) - (lane.y + q.y)) < 9));
  ok(!near.length, `no end bar or key on a point (${near.map((q) => q.id).join(', ') || 'none'})`);
  if (shotPath) { await page.screenshot({ path: shotPath }); console.log('wrote', shotPath); }

  // 2.
  const b0 = await bands();
  let moved = 0;
  for (const p of pts.slice(0, 8)) {
    const fx0 = await ev(() => JSON.stringify(app.doc.fx));
    await page.mouse.move(X(p.at), Y(p.pos)); await page.mouse.down(); await page.mouse.move(X(p.at), Y(p.pos) + 25, { steps: 5 }); await page.mouse.up(); await wait(150);
    if ((await ev(() => JSON.stringify(app.doc.fx))) !== fx0) moved++;
  }
  ok(moved === Math.min(8, pts.length), `every point dragged became a hand edit (${moved} of ${Math.min(8, pts.length)})`);
  ok((await bands()) === b0, 'the band never moved while points were dragged');

  // 3.
  await ev(() => app.undo()); await wait(100);
  const hi = (await ev(() => window.__rangeHandles || [])).find((q) => q.part === 'edge' && q.edge === 'hi');
  const s0 = JSON.stringify(await script());
  await page.mouse.move(lane.x + hi.x, lane.y + hi.y); await page.mouse.down(); await page.mouse.move(lane.x + hi.x, lane.y + hi.y - 20, { steps: 5 }); await page.mouse.up(); await wait(200);
  ok((await bands()) !== b0, 'the top edge moved the band');
  ok(JSON.stringify(await script()) === s0, 'the points stayed');

  // 4.
  await page.mouse.click(X(view.start + 3100), lane.y + lane.h / 2, { button: 'right' }); await wait(300);
  const items = await ev(() => [...document.querySelectorAll('[role=menu] [role^=menuitem]')].map((e) => e.textContent.trim()));
  ok(items.some((t) => /^Range/.test(t)), `stroke menu has Range: ${items.filter((t) => /Range/.test(t)).join(' | ')}`);
  await page.keyboard.press('Escape'); await wait(150);
  // the Range submenu: a key on the top edge, then drag it; split the band, then drag the new piece's start bar
  const rangeMenu = async (x, label) => {
    await page.mouse.click(x, lane.y + lane.h / 2, { button: 'right' }); await wait(300);
    const items = page.locator('[role=menu] [role^=menuitem]'), texts = await items.allTextContents();
    const k = texts.findIndex((s) => /^\s*Range\b/.test(s));
    if (k < 0) throw new Error(`no Range item: ${texts.join(' | ')}`);
    await items.nth(k).hover(); await wait(300);
    await page.locator('[role=menu] [role^=menuitem]', { hasText: label }).first().click(); await wait(300);
  };
  await rangeMenu(X(view.start + 1500), 'Add a key on the top edge here');
  const key = (await ev(() => window.__rangeHandles || [])).find((q) => q.part === 'key');
  ok(!!key, 'Range › Add a key: a key handle on the top edge');
  if (key) {
    const k0 = await bands();
    await page.mouse.move(lane.x + key.x, lane.y + key.y); await page.mouse.down(); await page.mouse.move(lane.x + key.x + 3, lane.y + key.y + 25, { steps: 5 }); await page.mouse.up(); await wait(200);
    ok((await bands()) !== k0, 'the key dragged');
  }
  await rangeMenu(X(view.start + 4500), 'Split band here');
  const bar = (await ev(() => window.__rangeHandles || [])).find((q) => q.part === 'end' && q.side === 't0' && Math.abs(q.x - (X(view.start + 4500) - lane.x)) < 8);
  ok(!!bar, 'Split band here: the new piece has a start bar there');
  if (bar) {
    const c0 = await bands();
    await page.mouse.move(lane.x + bar.x, lane.y + bar.y); await page.mouse.down(); await page.mouse.move(lane.x + bar.x + 30, lane.y + bar.y, { steps: 5 }); await page.mouse.up(); await wait(200);
    ok((await bands()) !== c0, 'the start bar dragged');
  }
  await ev(() => app.commands.run('timeline.autorange.policy')); await wait(500);
  ok(await ev(() => !!document.querySelector('[data-testid="autorange-live"]')), 'Range policy… shows the Range page (live / off)');
  ok(await ev(() => !!document.querySelector('[aria-label="Autorange policy curve"]')), 'the policy curves are on it');

  // 5.
  await ev(() => { app.transact('clear', () => { app.doc.fx = []; }); app.setView({ start: 4000, span: 3000 }); }); await wait(500);
  const v2 = await ev(() => app.view), X2 = (t) => lane.x + ((t - v2.start) / v2.span) * lane.w;
  pts = (await script()).filter((p) => p.at > v2.start + 300 && p.at < v2.start + v2.span - 300);
  const [p1, p2] = pts;
  await page.mouse.dblclick(X2((p1.at + p2.at) / 2), Y((p1.pos + p2.pos) / 2)); await wait(250);   // a point added inside the run: a Patch
  const mid = await script(), n0 = mid.length;
  await page.mouse.move(X2(p2.at), Y(p2.pos)); await page.mouse.down(); await page.mouse.move(X2(p2.at) + 25, Y(p2.pos), { steps: 5 }); await page.mouse.up(); await wait(200);   // the turn at its edge, sideways
  const after = await script();
  ok(after.length === n0,`the turn at the patch's edge dragged sideways: ${after.length} points, as before (${n0}); fx ${await ev(() => app.doc.fx.map((e) => e.kind).join(','))}`);
} finally { await browser.close(); vite.kill(); }
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

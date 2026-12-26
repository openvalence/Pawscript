// dev/dock-check.mjs -- the movable run controls (app/control-groups.js, app/DockSlot.svelte), headless (Playwright + Edge, headless:
// true; dev/shell.html on the mock backend; its own Vite server on a free port; the run set up as dev/run-editor-check.mjs does). Asserts:
//   1. at home: the grip, then the run's controls, under the lane;
//   2. dragging the grip lights the places that take it (home, the toolbar's drop box); Esc cancels (nothing moves);
//   3. dropped on the toolbar: the controls are in the lane toolbar, one line, the row under the lane is gone; they still act
//      (a size chip click writes the shot's size); the place is in the layout setting;
//   4. dropped anywhere else: floating where let go, inside the window after it narrows;
//   5. right-click on the grip, Reset its place: under the lane again;
//   6. the toolbar's separators: one style (.k-sep), the Track buttons draw no bars of their own.
//   node dev/dock-check.mjs [--shot <dir>]      exits 1 on any FAIL
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2), shots = argv.includes('--shot') ? argv[argv.indexOf('--shot') + 1] : null;
const { createServer } = await import('vite');
const server = await createServer({ root, logLevel: 'error', cacheDir: process.env.VITE_CACHE_DIR || undefined, server: { port: 20000 + Math.floor(Math.random() * 20000), strictPort: true, hmr: false, ws: false, watch: null } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1900, height: 950 } })).newPage();
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const snap = async (n) => { if (shots) await page.screenshot({ path: `${shots}/${n}.png` }); };
const where = () => ev(() => {
  const row = document.querySelector('[data-testid="run-controls"]'), R = (el) => { const r = el?.getBoundingClientRect(); return r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null; };
  return { home: !!row?.closest('[data-tracklane]'), rail: !!row?.closest('[data-dock="rail"]'), float: !!row?.closest('[data-dock="float"]'), row: R(row),
    box: R(row?.closest('.cg')), toolbar: R(document.querySelector('.lt')), stored: app.layout.group('run'), homeSlot: !!document.querySelector('[data-dock="home"]') };
});
async function dragGrip(to, { up = true } = {}) {
  const g = await page.locator('[data-testid="dock-grip"]').boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(g.x + g.width / 2 + ((to.x - g.x - g.width / 2) * k) / 8, g.y + g.height / 2 + ((to.y - g.y - g.height / 2) * k) / 8);
  await wait(150);
  if (up) { await page.mouse.up(); await wait(250); }
}

try {
  await page.goto(server.resolvedUrls.local[0] + 'dev/shell.html?mode=track');
  await page.waitForFunction(() => window.app?.doc);
  await ev(async () => {
    const R = await import('/src/lib/runs.js'), RC = await import('/src/lib/runs-channel.js'), T = await import('/src/features/tracking/tracking.svelte.js');
    const fx = await (await fetch('/test/fixtures/rederive-run.json')).json();
    const tr = T.trackingFor(window.app), c = fx.auto.channels;
    app.doc.media = { ...app.doc.media, width: 1920, height: 1080 };
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 8000 }, { start_ms: 8000, end_ms: 14000 }]);
    const run = R.makeRun({ n: 7, tracker: { id: 'cotracker_points', name: 'CoTracker3' }, params: fx.auto.params, range: { start: 0, end: 14000 }, roi: null,
      result: { samples: c.proj, points: [{ at: 100, pos: 0 }, { at: 7000, pos: 100 }], scenes: fx.scenes.map((s) => ({ ...s, sign: 1 })), channels: c, notes: [] }, frames: R.newFrames(), runs: [] });
    run.points = run.points0 = RC.pointsFromChannel(run, 'proj');
    tr.runs = [run];
    app.doc.runRanges = [{ id: 'rr7', run: run.id, t0: 0, t1: 8000, layer: 0 }];
    app.doc.ghosts = [...(app.doc.ghosts || []), tr.ghostOf(run)];
    Object.assign(window, { TR: tr, RID: run.id });
    app.layout.putBack('run');
    app.setView({ start: 0, span: 14000 });
    app.player.seek(3000);
  });
  await page.waitForSelector('[data-tracklane] [data-testid="run-controls"] [data-testid="run-controls-label"]', { timeout: 10000 });
  await wait(300);
  // 1. home
  const a = await where();
  ok(a.home && a.stored.at === 'home' && (await page.locator('[data-tracklane] [data-testid="dock-grip"]').count()) === 1, `at home: the grip and the controls under the lane (${JSON.stringify(a)})`);
  await snap('dock-1-home');
  // 2. drag: the targets light; Esc cancels
  const tb = a.toolbar;
  await dragGrip({ x: tb.x + tb.w * 0.55, y: tb.y + tb.h / 2 }, { up: false });
  const lit = await ev(() => ({ rail: !!document.querySelector('[data-dock="rail"].target'), railOver: !!document.querySelector('[data-dock="rail"].over'), home: !!document.querySelector('[data-dock="home"].target') }));
  await snap('dock-2-dragging');
  if (process.env.DOCK_DEBUG) console.log(await ev(() => [...document.querySelectorAll('*')].filter((x) => getComputedStyle(x).outlineStyle === 'dashed' || getComputedStyle(x).borderTopStyle === 'dashed').map((x) => { const r = x.getBoundingClientRect(); return `${x.tagName}.${x.className} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`; })));
  ok(lit.rail && lit.home, `while dragged, home and the toolbar light up (${JSON.stringify(lit)})`);
  await page.keyboard.press('Escape'); await wait(100); await page.mouse.up(); await wait(200);
  const b = await where();
  ok(b.home && b.stored.at === 'home' && !(await ev(() => !!document.querySelector('[data-dock="rail"]'))), `Esc cancels: still home, no drop box (${JSON.stringify(b.stored)})`);
  // 3. to the toolbar: find the drop box while dragging, drop on it
  await dragGrip({ x: tb.x + tb.w * 0.55, y: tb.y + tb.h / 2 }, { up: false });
  const box = await ev(() => { const r = document.querySelector('[data-dock="rail"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(box.x, box.y); await wait(150);
  ok(await ev(() => !!document.querySelector('[data-dock="rail"].over')), 'over the drop box: it shows the drop');
  await page.mouse.up(); await wait(300);
  const c = await where();
  ok(c.rail && !c.homeSlot && c.stored.at === 'rail' && c.box.h <= c.toolbar.h + 1, `dropped on the toolbar: it is there, one line, the row under the lane gone (${JSON.stringify(c)})`);
  const stored = await ev(() => app.settings.get('layout')?.track?.groups);
  ok(stored?.run?.at === 'rail', `kept in the layout setting (${JSON.stringify(stored)})`);
  await snap('dock-3-rail');
  await page.locator('[data-dock="rail"] [data-testid="size-ott"]').click(); await wait(200);
  const sz = await ev(() => TR.shotDerive(0, RID)?.strokes?.range ?? null);
  ok(sz === 'ott', `a size chip in the toolbar acts on the piece's shot (${sz})`);
  await ev(() => app.undo()); await wait(200);
  // narrow: never past the toolbar, it scrolls
  await page.setViewportSize({ width: 1100, height: 950 }); await wait(400);
  const n = await ev(() => { const gb = document.querySelector('[data-dock="rail"] .gb'), t = document.querySelector('.lt').getBoundingClientRect(), r = document.querySelector('[data-dock="rail"]').getBoundingClientRect();
    return { scroll: gb.scrollWidth > gb.clientWidth, inside: r.right <= t.right + 1, gb: [gb.clientWidth, gb.scrollWidth], buttons: [...document.querySelectorAll('.lt [data-btn]')].map((x) => x.dataset.btn) }; });
  ok(n.inside && n.scroll && ['groups', 'track', 'track-roi', 'track-menu'].every((k) => n.buttons.includes(k)), `a narrow toolbar: the group stays inside it and scrolls sideways; every Track button stays (${JSON.stringify(n)})`);
  await snap('dock-3b-rail-narrow');
  await page.setViewportSize({ width: 1900, height: 950 }); await wait(400);
  // 4. floating
  await dragGrip({ x: 900, y: 300 });
  const d = await where();
  ok(d.float && d.stored.at === 'float' && Math.abs(d.box.y - 300) < 40, `dropped over the video: floating where let go (${JSON.stringify(d)})`);
  await snap('dock-4-float');
  await page.setViewportSize({ width: 700, height: 400 }); await wait(400);
  const e = await ev(() => { const r = document.querySelector('[data-dock="float"]').getBoundingClientRect(); return { r: Math.round(r.right), b: Math.round(r.bottom), x: Math.round(r.x), W: innerWidth, H: innerHeight }; });
  ok(e.x >= 0 && e.r <= e.W + 1 && e.b <= e.H + 1, `a smaller window: it stays on screen (${JSON.stringify(e)})`);
  await page.setViewportSize({ width: 1900, height: 950 }); await wait(400);
  // 5. Put back
  await page.locator('[data-testid="dock-grip"]').click({ button: 'right' }); await wait(200);
  await page.getByRole('menuitem', { name: 'Reset its place' }).click(); await wait(300);
  const f = await where();
  ok(f.home && f.stored.at === 'home', `right-click, Put back: under the lane again (${JSON.stringify(f.stored)})`);
  // 6. the separators
  const s = await ev(() => {
    const t = document.querySelector('.lt'), seps = [...t.querySelectorAll('.k-sep')].map((x) => { const c = getComputedStyle(x); return `${c.width} ${c.backgroundColor} ${Math.round(x.getBoundingClientRect().height)}`; });
    const inl = t.querySelector('[data-btn="groups"]')?.closest('[role="group"]'), ic = inl && getComputedStyle(inl);
    return { seps: [...new Set(seps)], bars: ic ? [ic.borderLeftWidth, ic.borderRightWidth] : null };
  });
  ok(s.seps.length === 1 && s.bars?.every((w) => w === '0px'), `the toolbar's separators: one style ${JSON.stringify(s)}`);
} finally {
  await browser.close();
  await server.close();
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

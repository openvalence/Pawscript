// dev/library-page-check.mjs -- paw-4onkx in YOUR test instance (dev/test-app.mjs start, here or --rig): the project page
// as a library, asserted on what is painted. A generated clip only (no audio track).
//   node dev/library-page-check.mjs --make            makes the clip where the app runs (on the rig: node dev/rig.mjs --app exec
//                                                     --dir <dir> -- node dev/library-page-check.mjs --make); prints its path
//   node dev/library-page-check.mjs <clip> [<screenshot dir>]   the check, over CDP (files checked through the app)
// The clip opened, points made, a commit with status Draft, every tab closed: the card shows a DRAFT badge and the chips
// filter it (WIP hides it, Draft shows it). A click selects the card and the panel fills: its name, the video, a stroke
// line with points painted. The preview plays (a real click on the video) and the stroke playhead moves (its painted x
// grows). A title typed in the panel and Save: the closed project's file has it. The pin on All projects sets the start
// page. An unsaved edit survives closing the panel and selecting the card again; at 1000 px the panel is a column beside
// the selected card, not over it. A double-click opens the card in a tab. Exits 1 on any FAIL.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

if (process.argv[2] === '--make') {
  const d = join(tmpdir(), 'library-page-check'), clip = join(d, 'libcheck.mp4');
  rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=10', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-threads', '4', '-an', clip], { stdio: 'inherit', windowsHide: true });
  if (r.status) process.exit(1);
  console.log(JSON.stringify(clip));
  process.exit(0);
}

const { connectTestApp } = await import('./cdp-connect.mjs');
const [clip, shots = join(tmpdir(), 'library-page-shots')] = process.argv.slice(2);
if (!clip) { console.error('usage: node dev/library-page-check.mjs <clip> [<screenshot dir>]'); process.exit(2); }
mkdirSync(shots, { recursive: true });
const proj = clip.replace(/\.[^.\\/]+$/, '.pawproj');
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 300)); } });
const shot = async (name) => { const p = join(shots, name + '.png'); await page.screenshot({ path: p }); console.log('     screenshot ' + p); };
const settle = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200)))));
/** Luminance spread of what is painted in a locator (a flat box is ~0). */
const spread = async (loc) => {
  const b64 = (await loc.screenshot()).toString('base64');
  return ev((b64) => new Promise((res) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, s2 = 0, n = 0; for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; s += y; s2 += y * y; n++; } const m = s / n; res(Math.sqrt(Math.max(0, s2 / n - m * m))); }; im.src = 'data:image/png;base64,' + b64; }), b64);
};
const card = () => page.locator(`[data-testid="project-card"][data-path="${proj.replace(/\\/g, '\\\\')}"]`);

try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 120000 });
  await page.setViewportSize({ width: 1440, height: 900 });   // the panel's hint is only there above 1100 px; the rig's window is 1028
  await ev(() => app.tabs.closeAll({ quit: false }));
  for (const p of [proj]) await ev((p) => app.backend.remove(p).catch(() => {}), p);
  // the clip, points, a commit with status Draft
  await ev(async (p) => { app.dialog?.resolve?.(null); await app.project.openVideo(p, { force: true, mode: 'ignore' }); }, clip);
  await page.waitForFunction(() => app.player.ready && app.player.vw > 0, null, { timeout: 60000 });
  // a history left by an earlier run stays: the points differ each run, so the commit has something to commit
  await ev((j) => app.edit('Points', 'stroke', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => ({ at: s * 1000 + 100 + j, pos: s % 2 ? 95 : 5 }))), Date.now() % 97);
  const c = await ev(async () => (await app.project.commit({ note: 'library check', status: 'draft' }))?.status);
  ok(c === 'draft', `a commit with status Draft (${c})`);
  await ev(() => app.tabs.closeAll({ quit: false }));
  await page.waitForSelector('[data-testid="project-cards"]', { timeout: 15000 });
  await settle();
  ok(await card().count() === 1, 'the project page shows the clip\'s card');
  const badge = card().locator('[data-testid="card-status"]');
  ok((await badge.isVisible().catch(() => false)) && /draft/i.test(await badge.innerText()), `the card's status badge is painted: ${JSON.stringify(await badge.innerText().catch(() => ''))}`);

  // the status chips filter it
  const chip = (name) => page.locator('[data-testid="status-filter"]').getByRole('button', { name, exact: true });
  await chip('WIP').click(); await settle();
  ok(!(await card().isVisible().catch(() => false)), 'WIP picked: the card is hidden');
  await chip('Draft').click(); await settle();
  ok(await card().isVisible(), 'WIP or Draft picked: the card shows');
  await chip('WIP').click(); await chip('Draft').click(); await settle();

  // a click selects it and the panel fills
  ok(await page.locator('[data-testid="library-panel-empty"]').isVisible(), 'nothing selected: the panel says what a click does');
  await card().locator('.card-open').click();
  await page.waitForSelector('[data-testid="library-panel"]', { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('[data-testid="panel-stroke"] polyline')?.getAttribute('points')?.length > 20, null, { timeout: 15000 }).catch(() => {});
  ok(await ev(() => app.tabs.home), 'a click did not open it (the page still shows)');
  const panel = page.locator('[data-testid="library-panel"]');
  ok((await panel.locator('h3').innerText()) === 'libcheck', `the panel names the card (${await panel.locator('h3').innerText()})`);
  ok(/draft/i.test(await panel.locator('[data-testid="panel-status"]').innerText()), 'the panel shows the status');
  ok(await panel.locator('[data-testid="panel-actions"] button').count() >= 2, `the card's actions are buttons (${await panel.locator('[data-testid="panel-actions"] button').allInnerTexts()})`);
  const stroke = panel.locator('[data-testid="panel-stroke"]');
  const sp = await spread(stroke);
  ok(sp > 8, `the stroke line is painted (luminance spread ${sp.toFixed(1)})`);
  const video = panel.locator('[data-testid="panel-video"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="panel-video"]')?.readyState >= 2, null, { timeout: 20000 }).catch(() => {});
  const vs = await spread(video);
  ok(vs > 8, `the video's frame is painted (luminance spread ${vs.toFixed(1)})`);
  await shot('library-panel-selected');

  // play the preview: a real click on the picture; the playhead moves
  const x0 = (await panel.locator('[data-testid="panel-playhead"]').boundingBox())?.x;
  const box = await video.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 3);
  await wait(300);
  if (await ev(() => document.querySelector('[data-testid="panel-video"]').paused)) { await video.focus(); await page.keyboard.press('k'); await wait(300); }
  if (await ev(() => document.querySelector('[data-testid="panel-video"]').paused)) { await video.focus(); await page.keyboard.press('Space'); await wait(300); }
  ok(!(await ev(() => document.querySelector('[data-testid="panel-video"]').paused)), 'the preview plays');
  await wait(1500);
  const x1 = (await panel.locator('[data-testid="panel-playhead"]').boundingBox())?.x;
  await wait(1000);
  const x2 = (await panel.locator('[data-testid="panel-playhead"]').boundingBox())?.x;
  ok(x1 > x0 && x2 > x1, `the stroke playhead moves as it plays (x ${x0?.toFixed(1)} -> ${x1?.toFixed(1)} -> ${x2?.toFixed(1)})`);
  await shot('library-panel-playing');
  await ev(() => document.querySelector('[data-testid="panel-video"]').pause());

  // details: a title typed and saved into the closed project's file
  await panel.locator('input[aria-label="Title"]').fill('Library check');
  await panel.locator('input[aria-label="Creator"]').fill('checker');
  await panel.locator('[data-testid="panel-save"]').click();
  let det = null;
  for (let k = 0; k < 40 && det?.title !== 'Library check'; k++) { await wait(250); det = await ev(async (p) => JSON.parse(await app.backend.readText(p)).details, proj); }
  ok(det?.title === 'Library check' && det?.creator === 'checker', `Save wrote the details into the closed project (${JSON.stringify(det)})`);

  // an edit not saved is kept while the page is open: the panel closed and the card selected again brings it back
  const unsaved = panel.locator('[data-testid="panel-unsaved"]');
  ok(!(await unsaved.isVisible().catch(() => false)), 'saved: no "Unsaved details"');
  await panel.locator('input[aria-label="Title"]').fill('Not saved yet');
  ok(await unsaved.isVisible(), 'an edit: "Unsaved details" is painted');
  await panel.getByRole('button', { name: 'Close the panel' }).click();
  await page.waitForSelector('[data-testid="library-panel-empty"]', { timeout: 5000 });
  await card().locator('.card-open').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="library-panel"] input[aria-label="Title"]')?.value === 'Not saved yet', null, { timeout: 10000 }).catch(() => {});
  ok(await panel.locator('input[aria-label="Title"]').inputValue() === 'Not saved yet' && await unsaved.isVisible(), 'selected again: the unsaved title is back, marked unsaved');
  await panel.locator('input[aria-label="Title"]').fill('Library check');
  ok(!(await unsaved.isVisible().catch(() => false)), 'typed back to what is saved: not unsaved');

  // a narrow window: the panel is a column beside the cards, never over the selected one
  const vp = page.viewportSize() || await ev(() => ({ width: innerWidth, height: innerHeight }));
  await page.setViewportSize({ width: 1000, height: vp.height });
  await settle(); await wait(300);
  const pb = await panel.boundingBox(), cb = await card().boundingBox();
  const over = pb && cb && cb.x < pb.x + pb.width && pb.x < cb.x + cb.width && cb.y < pb.y + pb.height && pb.y < cb.y + cb.height;
  ok(pb && cb && !over && pb.x + pb.width <= 1000 + 1, `at 1000 px the panel (x ${pb?.x?.toFixed(0)}, w ${pb?.width?.toFixed(0)}) sits beside the selected card (x ${cb?.x?.toFixed(0)}, w ${cb?.width?.toFixed(0)})`);
  await shot('library-panel-narrow');
  await page.setViewportSize(vp);
  await settle();

  // the pin
  const row = page.locator('.folders .row').filter({ has: page.locator('[data-folder="all"]') });
  await row.hover();
  await row.locator('[data-pin="all"]').click();
  ok(await ev(() => app.settings.get('projects.start')) === 'all', 'the pin on All projects sets the start page');
  await row.locator('[data-pin="all"]').click();
  ok(!(await ev(() => app.settings.get('projects.start'))), 'clicked again: unpinned');

  // a double-click opens it
  await card().locator('.card-open').dblclick();
  await page.waitForFunction(() => !app.tabs.home && /^libcheck/.test(app.doc.media?.name || ''), null, { timeout: 30000 }).catch(() => {});
  ok(await ev(() => !app.tabs.home && /^libcheck/.test(app.doc.media?.name || '')), 'a double-click opened it in a tab');
  ok(await ev(() => app.doc.project?.extra?.details?.title) === 'Library check', 'the opened project has the saved title');
} catch (e) {
  fails++;
  console.log('FAIL', e?.stack || e);
} finally {
  await browser.close().catch(() => {});
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);

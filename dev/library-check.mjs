// dev/library-check.mjs -- paw-01iz in the REAL window (your test instance: node dev/test-app.mjs start ...; the CDP_* env it
// prints). The Projects page's folders, linked folder, tags and filter, asserted on what is painted. Generated clips only.
//   node dev/library-check.mjs run <clips dir> <linked dir>     (clips dir: delta.mp4; linked dir: alpha, bravo, charlie .mp4)
//   (node dev/test-app.mjs restart --dir <d>)
//   node dev/library-check.mjs after <clips dir> <linked dir>   (the folders, the link and the tags came back)
//   SHOT_DIR=<dir> saves screenshots.
// The folder dialog (Link to a folder on disk…) is native: the link is set in the 'library' setting instead.
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const [phase, clips, linked] = process.argv.slice(2);
if (!['run', 'after'].includes(phase) || !clips || !linked) { console.error('usage: node dev/library-check.mjs run|after <clips dir> <linked dir>'); process.exit(2); }
const shots = process.env.SHOT_DIR || null;
const D = join(clips, 'delta.mp4'), A = join(linked, 'alpha.mp4'), B = join(linked, 'bravo.mp4');
const proj = (v) => v.replace(/\.mp4$/, '.pawproj');
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 400)); } });
const answer = () => ev(() => { const d = app.dialog; if (!d) return ''; d.resolve(/^Found/.test(d.title || '') ? 'ignore' : d.choices.find((c) => c.kind !== 'danger')?.id ?? null); return d.title; });
const settle = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250)))));
const closeAll = async () => { await ev(() => app.tabs.closeAll({ quit: false })); await settle(); };
const openVideo = async (v) => {
  await closeAll();
  const p = ev((v) => app.project.openVideo(v, { force: true }), v);
  for (let k = 0; k < 6; k++) { await wait(300); await answer(); }
  await p;
  await page.waitForFunction((v) => app.doc.media?.path === v && app.player.ready, v, { timeout: 60000 });
};
const names = () => page.locator('[data-testid="project-card"] .nm').allInnerTexts();
const folderBtn = (name) => page.locator('[data-testid="project-folders"] .fold', { hasText: name }).first();
const cardOf = (name) => page.locator('[data-testid="project-card"]', { has: page.locator('.nm', { hasText: name }) }).first();
const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, n) }); };
const menu = async (name, item, sub) => {
  await cardOf(name).locator('.card-open').click({ button: 'right' });
  await page.getByRole('menuitem', { name: item }).click();
  if (sub) await page.getByRole('menuitemcheckbox', { name: sub }).or(page.getByRole('menuitem', { name: sub })).first().click();
  await settle();
};

try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 60000 });
  const s = await page.context().newCDPSession(page);
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  if (phase === 'run') {
    for (const f of [proj(D), proj(A), proj(B), join(clips, 'delta-renamed.pawproj')]) if (existsSync(f)) rmSync(f);
    await ev(() => { app.settings.set('library', {}); app.settings.set('recent', []); });
    // two projects: delta (elsewhere) and alpha (inside the folder to be linked), each with points, written beside its clip
    for (const v of [D, A]) {
      await openVideo(v);
      await ev(() => app.edit('Points', 'stroke', [{ at: 500, pos: 0 }, { at: 1000, pos: 100 }, { at: 1500, pos: 0 }]));
      ok(await ev(() => app.project.flushAutosave()), `${v.split(/[\\/]/).pop()} written`);
    }
    await closeAll();
    ok(await page.locator('[data-testid="view-name"]').innerText() === 'Recent', 'the page opens on Recent');
    ok(JSON.stringify((await names()).sort()) === '["alpha","delta"]', `Recent lists alpha and delta (${await names()})`);

    // a folder made on the page, then linked to the clips folder
    await page.locator('[data-testid="folder-new"]').click();
    await page.keyboard.type('Linked set'); await page.keyboard.press('Enter'); await settle();
    ok(await page.locator('[data-testid="view-name"]').innerText() === 'Linked set', 'New folder: typed, Enter, it is picked');
    await ev((dir) => { const l = app.settings.get('library'); app.settings.set('library', { ...l, folders: l.folders.map((f) => (f.name === 'Linked set' ? { ...f, dir } : f)) }); }, linked);
    await folderBtn('Linked set').click(); await wait(1200);
    const lc = await page.locator('[data-testid="project-card"]').evaluateAll((es) => es.map((e) => [e.querySelector('.nm').textContent, e.classList.contains('plain'), e.dataset.path.split(/[\\/]/).pop()]));
    ok(JSON.stringify(lc) === JSON.stringify([['alpha', false, 'alpha.pawproj'], ['bravo', true, 'bravo.mp4'], ['charlie', true, 'charlie.mp4']]), `the linked folder lists its clips: alpha as its project, bravo and charlie plain (${JSON.stringify(lc)})`);
    ok(/no project yet/i.test(await cardOf('bravo').innerText()), 'a plain video says "no project yet"');
    ok((await page.locator('[data-testid="folder-dir"]').innerText()) === linked, 'the folder shows its disk folder');
    await shot('library-linked.png');

    // a second folder; delta dragged onto it from Recent
    await page.locator('[data-testid="folder-new"]').click();
    await page.keyboard.type('Favorites'); await page.keyboard.press('Enter'); await settle();
    await folderBtn('Recent').click(); await settle();
    const from = await cardOf('delta').locator('.thumb').boundingBox(), to = await folderBtn('Favorites').boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(from.x + (to.x + 30 - from.x) * i / 12, from.y + (to.y + to.height / 2 - from.y) * i / 12);
    await page.mouse.up(); await settle();
    ok(await ev(() => app.tabs.list.length) === 0, 'the drag did not open the card');
    await folderBtn('Favorites').click(); await settle();
    ok(JSON.stringify(await names()) === '["delta"]', `dragged onto Favorites: delta is in it (${await names()})`);
    // alpha moved by its menu
    await menu('delta', 'Move to folder', 'Linked set'); await settle();
    ok(JSON.stringify(await names()) === '[]', 'Move to folder > Linked set: delta left Favorites (one folder at most)');
    await folderBtn('Recent').click(); await settle();
    await menu('delta', 'Move to folder', 'Favorites');

    // tags: two on delta, one on alpha picked from the suggestions
    await menu('delta', 'Tags…');
    await page.keyboard.type('solo'); await page.keyboard.press('Enter'); await settle();
    await page.keyboard.type('gold'); await page.keyboard.press('Enter'); await settle();
    await shot('library-tag-popover.png');
    await page.keyboard.press('Escape'); await settle();
    await menu('alpha', 'Tags…');
    await page.keyboard.type('go'); await settle();
    const sugg = await page.locator('.k-popover [role="option"]').allInnerTexts();
    ok(sugg.includes('gold'), `typing "go" suggests gold (${sugg})`);
    await page.keyboard.press('Enter'); await settle();
    await page.keyboard.press('Escape'); await settle();
    ok(/gold/.test(await cardOf('alpha').locator('[data-testid="card-tags"]').innerText()), 'alpha carries the suggested tag');

    await folderBtn('All projects').click(); await settle();
    await page.locator('[data-testid="tag-filter"] input').click(); await settle();
    const offered = await page.locator('[data-testid="tag-filter"] [role="option"], .k-popover [role="option"]').allInnerTexts();
    ok(JSON.stringify(offered.sort()) === '["gold","solo"]', `All projects: the tag field offers gold and solo (${offered})`);
    await page.getByRole('option', { name: 'solo', exact: true }).click(); await settle();
    ok(JSON.stringify(await names()) === '["delta"]', `chip solo: delta only (${await names()})`);
    await shot('library-tag-filter.png');
    await page.locator('[data-testid="tag-filter"]').getByRole('button', { name: 'Show videos without solo too' }).click(); await settle();
    await page.locator('.home .head .k-text-field input').fill('gold'); await settle();
    ok(JSON.stringify((await names()).sort()) === '["alpha","delta"]', `search "gold" matches the tag on both (${await names()})`);
    await page.locator('.home .head .k-text-field input').fill(''); await settle();

    // missing disk folder: said, link kept
    await page.locator('[data-testid="folder-new"]').click();
    await page.keyboard.type('Gone'); await page.keyboard.press('Enter'); await settle();
    await ev((dir) => { const l = app.settings.get('library'); app.settings.set('library', { ...l, folders: l.folders.map((f) => (f.name === 'Gone' ? { ...f, dir } : f)) }); }, join(linked, 'no-such-folder'));
    await folderBtn('Gone').click(); await wait(800);
    ok(await page.locator('[data-testid="folder-missing"]').count() === 1, 'a missing disk folder is said in the folder');
    ok(await ev(() => app.settings.get('library').folders.find((f) => f.name === 'Gone')?.dir?.endsWith('no-such-folder')), 'and its link is kept');

    // open from the linked folder: a project, then a plain video (a new project beside it)
    await folderBtn('Linked set').click(); await wait(1000);
    await cardOf('alpha').locator('.card-open').dblclick();
    await page.waitForFunction((v) => app.doc.media?.path?.toLowerCase() === v.toLowerCase() && !app.project.busy, A, { timeout: 30000 });
    ok(await ev(() => app.doc.axes.stroke?.length) === 3, 'alpha opened from the linked folder with its points');
    await closeAll();
    await folderBtn('Linked set').click(); await wait(800);
    await cardOf('bravo').locator('.card-open').dblclick();
    for (let k = 0; k < 6; k++) { await wait(300); await answer(); }
    await page.waitForFunction((v) => app.doc.media?.path?.toLowerCase() === v.toLowerCase() && app.player.ready, B, { timeout: 30000 });
    ok(true, 'bravo (plain) opened as a new project');
    await ev(() => app.project.flushAutosave());
    await closeAll();
    await folderBtn('Linked set').click(); await wait(1200);
    ok(!(await cardOf('bravo').evaluate((e) => e.classList.contains('plain'))), 'bravo is no longer plain once it has a project');
    await folderBtn('Recent').click(); await settle();
    ok(JSON.stringify((await names()).sort()) === '["alpha","bravo","delta"]', `Recent still lists what was opened (${await names()})`);
    await shot('library-recent.png');
    await cardOf('delta').locator('.card-open').dblclick();
    await page.waitForFunction((v) => app.doc.media?.path?.toLowerCase() === v.toLowerCase() && !app.project.busy, D, { timeout: 30000 });
    ok(true, 'delta opened from Recent');
    // Save As: its folder and tags follow it (the save dialog answered by a stub: it is native)
    const D2 = join(clips, 'delta-renamed.pawproj');
    if (existsSync(D2)) rmSync(D2);
    const stubbed = await ev((p) => { try { app.backend.saveDialog = async () => p; return app.backend.saveDialog.toString().includes('async'); } catch { return false; } }, D2);
    if (stubbed) {
      ok(await ev(() => app.project.saveAs()), 'Save As delta-renamed.pawproj');
      const it = await ev(() => app.settings.get('library').items.find((i) => /delta/i.test(i.path)));
      ok(/delta-renamed\.pawproj$/i.test(it?.path || '') && it.tags.includes('solo') && !!it.folder, `Save As: the folder and tags moved to the new path (${it?.path?.split(/[\/]/).pop()}, ${it?.tags})`);
    } else ok(false, 'could not stub the save dialog');
    await closeAll();

    // Forget: a filed project deleted outside the app is marked missing and its menu still cleans it up
    rmSync(proj(A));
    await wait(2100); await ev(() => window.dispatchEvent(new Event('focus'))); await wait(1500);
    await folderBtn('All projects').click(); await wait(1200);
    ok(/missing/i.test(await cardOf('alpha').innerText()), 'alpha.pawproj deleted outside: its card says missing');
    await cardOf('alpha').locator('.card-open').click({ button: 'right' });
    const items = await page.getByRole('menuitem').allInnerTexts();
    ok(items.includes('Forget'), `the missing card's menu offers Remove tag and Forget (${items.join(', ')})`);
    await page.getByRole('menuitem', { name: 'Forget' }).click(); await settle();
    ok(!(await ev(() => app.settings.get('library').items.some((i) => /alpha\.pawproj$/i.test(i.path)))), 'Forget: alpha left the library');

    // the drag ends however it ends: Escape, and a button released outside the window, leave no ghost and move nothing
    await folderBtn('Recent').click(); await settle();
    const dragTo = async (name) => {
      const f = await cardOf(name).locator('.thumb').boundingBox(), t = await folderBtn('Favorites').boundingBox();
      await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2); await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(f.x + (t.x + 30 - f.x) * i / 10, f.y + (t.y + t.height / 2 - f.y) * i / 10);
      return t;
    };
    const t1 = await dragTo('bravo');
    ok(await page.locator('.home .ghost').count() === 1, 'dragging: the ghost shows');
    await page.keyboard.press('Escape'); await settle();
    ok(await page.locator('.home .ghost').count() === 0, 'Escape: the ghost is gone');
    await page.mouse.up(); await settle();
    const t2 = await dragTo('bravo');
    await ev(([x, y]) => window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, buttons: 0, bubbles: true })), [t2.x + 30, t2.y + 10]); await settle();
    ok(await page.locator('.home .ghost').count() === 0, 'a move with no button held (released outside): the ghost is gone');
    await page.mouse.up(); await settle();
    void t1;
    ok(!(await ev(() => app.settings.get('library').items.some((i) => /bravo/i.test(i.path) && i.folder))), 'neither ended drag moved bravo');
    ok(await ev(() => app.tabs.list.length) === 0, 'and neither opened it');
    await ev(() => app.tabs.closeAll({ quit: true }));
  } else {
    await closeAll();   // a test-app restart is a kill: the open-tab list may bring a tab back (dev/home-check.mjs)
    await page.waitForFunction(() => document.querySelector('[data-testid="project-folders"]'), null, { timeout: 30000 });
    const fs = await page.locator('[data-testid="project-folders"] .fold').allInnerTexts();
    ok(['Linked set', 'Favorites', 'Gone'].every((n) => fs.some((t) => t.includes(n))), `after a restart: the folders are back (${fs.map((t) => t.replace(/\n/g, ' '))})`);
    await folderBtn('Favorites').click(); await settle();
    ok(/solo/.test(await cardOf('delta').innerText()), 'delta is in Favorites with its tags');
    await folderBtn('Linked set').click(); await wait(1200);
    ok((await names()).length === 3, 'the linked folder lists its clips again');
    await shot('library-after-restart.png');
  }
  await s.detach();
} catch (e) { fails++; console.log('FAIL', e.message.slice(0, 600)); await shot('library-fail.png').catch(() => {}); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await browser.close().catch(() => {});
process.exit(fails ? 1 : 0);

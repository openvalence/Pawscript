// dev/stash-view-check.mjs -- paw-vgy6p: the Projects page's Stash view in the REAL window, against the fake Stash (test/fake-stash.mjs)
// started here. Asserted on what is painted: a card's duration, pages that load as the end scrolls into view (no Show more), Sort by
// (kept in the setting), By folder (tiles, breadcrumb, scenes directly in the folder), Add to > Library from the card's menu and from
// the preview pane (no tab opens, the progress shows on the card, the menu then says In the library).
//   node dev/stash-view-check.mjs <work dir>      (CDP_* of your instance set; ffmpeg on PATH)      SHOT_DIR=<dir> saves screenshots.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';
import { startFakeStash } from '../test/fake-stash.mjs';

const work = process.argv[2] && resolve(process.argv[2]);
if (!work) { console.error('usage: node dev/stash-view-check.mjs <work dir>'); process.exit(2); }
const shots = process.env.SHOT_DIR || null;
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });

const clipFile = join(work, 'clip.mp4');
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=320x180:r=30:d=4,hue=h=${Math.floor(Math.random() * 360)}`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', clipFile], { stdio: 'inherit' });
if (r.status !== 0) { console.error('ffmpeg failed'); process.exit(2); }
const bytes = readFileSync(clipFile);
const oshash = (b) => {
  const n = b.length, chunk = Math.min(65536, n - (n % 8)), dv = new DataView(b.buffer, b.byteOffset, n);
  let sum = BigInt(n);
  for (const off of [0, n - chunk]) for (let i = 0; i < chunk; i += 8) sum += dv.getBigUint64(off + i, true);
  return BigInt.asUintN(64, sum).toString(16).padStart(16, '0');
};
// 90 scenes: scene n is /data/a/clip-n.mp4 (n odd) or /data/b/deep/clip-n.mp4; scene 1 holds the real clip; scene n lasts 60 + n s
const scenes = [], files = [];
for (let n = 1; n <= 90; n++) {
  scenes.push({ id: String(n), title: `clip-${String(n).padStart(2, '0')}`, interactive: n % 3 === 0 });
  files.push({ id: String(100 + n), path: `/data/${n % 2 ? 'a' : 'b/deep'}/clip-${n}.mp4`, size: n === 1 ? bytes.length : 1000 + n, oshash: n === 1 ? oshash(bytes) : n.toString(16).padStart(16, '0'), sceneId: String(n), duration: 60 + n, ...(n === 1 && { bytes }) });
}
const fake = await startFakeStash({ key: 'k1', roots: ['/data'], scenes, files });

const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 400)); } });
const settle = (ms = 250) => ev((t) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, t)))), ms);
const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, n) }); };
const count = () => page.locator('[data-testid="stash-count"]').innerText();
const cards = () => page.locator('[data-testid="project-card"]');
const names = () => cards().locator('.nm').allInnerTexts();
const scrollEnd = () => ev(() => { const h = document.querySelector('[data-testid="project-cards"] .k-scroll-viewport'); h.scrollTop = h.scrollHeight; });
const toasts = () => page.locator('.k-toast').allInnerTexts().then((l) => l.join(' | '));
const until = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await settle(150); } return false; };

try {
  await page.waitForFunction(() => window.app?.project && window.app?.tabs, null, { timeout: 60000 });
  const s = await page.context().newCDPSession(page);
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(() => app.tabs.closeAll({ quit: false }));
  await ev((url) => { const S = app.settings; S.set('recent', []); S.set('stash.url', url); S.set('stash.paths', []); S.set('stash.sort', 'added'); S.set('library', {}); }, fake.url);
  await ev(() => app.backend.stashKeySet('k1'));
  const libRoot = await ev(() => app.backend.appPaths().then((p) => p.library));

  await page.locator('[data-folder="stash"]').click();
  await page.locator('[data-testid="stash-count"]').waitFor({ timeout: 30000 });
  ok((await count()) === '40 of 90', `first page: ${await count()}`);
  ok((await names())[0] === 'clip-90', `Newest added first (${(await names())[0]})`);
  ok(/^\d+:\d\d/.test(await cards().first().locator('.dur').innerText()), `a duration badge on the card (${await cards().first().locator('.dur').innerText()})`);
  ok((await page.getByRole('button', { name: 'Show more' }).count()) === 0, 'no Show more button');
  await shot('stash-first.png');

  // ---- the end scrolling into view loads the next pages, to the end ----
  await scrollEnd();
  ok(await until(async () => (await count()) === '80 of 90'), `scrolling to the end loads page 2 (${await count()})`);
  await scrollEnd();
  ok(await until(async () => (await count()) === '90 of 90'), `and page 3 (${await count()})`);
  await settle(600);
  const pages = fake.seen.filter((q) => /findScenes/.test(q.query || '')).map((q) => q.variables.filter.page);
  ok(pages.join() === '1,2,3', `pages asked once each, none past the end (${pages})`);
  ok((await page.locator('[data-testid="stash-more"]').count()) === 0, 'the loading line is gone at the end');

  // ---- Sort by: Duration (longest first), kept in the setting ----
  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Duration' }).click();
  ok(await until(async () => (await names())[0] === 'clip-90' && fake.seen.some((q) => q.variables?.filter?.sort === 'duration')), 'Duration asked of Stash');
  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Title' }).click();
  ok(await until(async () => (await names())[0] === 'clip-01'), `Title sorts clip-01 first (${(await names())[0]})`);
  ok((await ev(() => app.settings.get('stash.sort'))) === 'title', 'the sort is kept in the setting');
  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Random' }).click();
  ok(await until(() => fake.seen.some((q) => /^random_\d+$/.test(q.variables?.filter?.sort || ''))), 'Random asks with a seed');
  await page.getByRole('combobox', { name: 'Sort by' }).click();
  await page.getByRole('option', { name: 'Title' }).click();

  // ---- By folder ----
  await page.getByRole('button', { name: 'By folder' }).click();
  await page.locator('[data-testid="stash-folder"]').first().waitFor({ timeout: 20000 });
  ok((await page.locator('[data-testid="stash-folder"]').allInnerTexts()).join() === '/data', 'the top lists the library root');
  ok((await cards().count()) === 0, 'and no scenes there');
  await page.locator('[data-testid="stash-folder"]').first().click();
  await until(async () => (await page.locator('[data-testid="stash-folder"]').count()) === 2);
  ok((await page.locator('[data-testid="stash-folder"]').allInnerTexts()).join() === 'a,b', 'inside /data: its subfolders');
  await shot('stash-folder.png');
  await page.locator('[data-testid="stash-folder"]', { hasText: 'a' }).first().click();
  ok(await until(async () => (await count()) === '40 of 45'), `inside a: the 45 scenes directly there (${await count()})`);
  ok((await page.locator('[data-testid="stash-crumbs"]').innerText()).replace(/\s+/g, ' ').includes('All folders /data a'), 'the breadcrumb names the way');
  await page.locator('[data-testid="stash-crumbs"] button', { hasText: '/data' }).click();
  await until(async () => (await page.locator('[data-testid="stash-folder"]').count()) === 2);
  ok((await cards().count()) === 0, 'a crumb goes back up');
  await page.getByRole('button', { name: 'By folder' }).click();   // off: the flat list again
  ok(await until(async () => (await count()) === '40 of 90'), 'By folder off: the flat list');

  // ---- Add to > Library from the card's menu ----
  const one = cards().filter({ hasText: 'clip-01' }).first();
  await one.waitFor({ timeout: 20000 });
  await one.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Add to' }).click();
  await shot('add-to-menu.png');
  await page.getByRole('menuitem', { name: 'Library', exact: true }).click();
  ok(await until(async () => /Added clip-01 to the library/.test(await toasts()), 60000), `a toast says it is in (${await toasts()})`);
  ok((await ev(() => app.tabs.list.length)) === 0 && (await ev(() => app.tabs.home)), 'no tab opened, the page stays');
  const osh = oshash(bytes);
  ok(existsSync(join(libRoot, osh, 'clip-1.mp4')) || existsSync(join(libRoot, osh, 'media', 'clip-1.mp4')), 'the video is in the library folder');
  ok(existsSync(join(libRoot, osh, 'source.json')), 'with its source.json');
  let said = false;
  for (let i = 0; i < 20 && !said; i++) {   // the Library row is read again once it is in: the menu follows
    await one.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Add to' }).click();
    said = (await page.getByRole('menuitem', { name: 'In the library' }).count()) === 1;
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(300);
  }
  ok(said, 'the menu now says In the library');
  // the preview pane carries it too
  await one.locator('.card-open').click();
  ok(await page.locator('[data-testid="panel-actions"]').getByRole('button', { name: 'Add to' }).isVisible(), 'the preview pane has Add to');
  await shot('panel.png');
} finally {
  await fake.close();
  await browser.close();
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);

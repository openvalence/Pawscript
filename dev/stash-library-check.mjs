// dev/stash-library-check.mjs -- paw-tghb8 library mode in the REAL window, against the fake Stash (test/fake-stash.mjs) started
// here on 127.0.0.1, so it runs on the same PC as the test instance (on the rig: dev/rig.mjs --app exec). Generated clips only.
//   node dev/stash-library-check.mjs <work dir>      (CDP_* of your instance set; ffmpeg on PATH)
//   SHOT_DIR=<dir> saves screenshots.
// What it walks, asserted on what is painted: the Projects page's Stash view lists the scene; opening it downloads the video
// into the library; Publish writes one .paw into a scratch Paw folder, the fake Stash "scans" it into the same Stash scene, and
// the remove dialog shows the Stash file's path (Leave it); a republish answered Remove with backup brings up the trash
// dialog (Cancel: nothing removed); the Library view's Free space takes the download; File > Move to library moves a project
// that was written beside its clip. The API key is set through the shell (the instance keeps it in memory: dev/test-app.mjs).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';
import { startFakeStash } from '../test/fake-stash.mjs';

const work = process.argv[2] && resolve(process.argv[2]);
if (!work) { console.error('usage: node dev/stash-library-check.mjs <work dir>'); process.exit(2); }
const shots = process.env.SHOT_DIR || null;
rmSync(work, { recursive: true, force: true });
for (const d of ['src', 'local', 'paw']) mkdirSync(join(work, d), { recursive: true });

// ---- two generated clips and the fake Stash -----------------------------------------------------------------------------
const clip = (out, hue) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=320x180:r=30:d=6,hue=h=${hue}`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', out], { stdio: 'inherit' });
  if (r.status !== 0) { console.error('ffmpeg failed'); process.exit(2); }
  return readFileSync(out);
};
/** Stash's oshash: the size plus the little-endian u64 words of the first and last 64 KiB, mod 2^64. */
const oshash = (b) => {
  const n = b.length, chunk = Math.min(65536, n - (n % 8)), dv = new DataView(b.buffer, b.byteOffset, n);
  let sum = BigInt(n);
  for (const off of [0, n - chunk]) for (let i = 0; i < chunk; i += 8) sum += dv.getBigUint64(off + i, true);
  return BigInt.asUintN(64, sum).toString(16).padStart(16, '0');
};
// new hues each run: new oshashes, so a rerun on the same instance does not find the last run's library projects
const hue = () => Math.floor(Math.random() * 360);
const bytes = clip(join(work, 'src', 'scene7.mp4'), hue()), OSH = oshash(bytes);
const LOCAL = join(work, 'local', 'beside.mp4');
clip(LOCAL, hue());
const FUN = JSON.stringify({ version: '1.0', inverted: false, range: 100, actions: [{ at: 500, pos: 10 }, { at: 1000, pos: 90 }, { at: 1500, pos: 10 }] });
const fake = await startFakeStash({
  key: 'k1', roots: ['/data', '/pawview'],
  scenes: [{ id: '7', title: 'Scene seven', interactive: true }],
  files: [{ id: '11', path: '/data/scene7.mp4', size: bytes.length, oshash: OSH, sceneId: '7', bytes, funscript: FUN }],
  // pawview shows <paw folder>\scene7.paw as /pawview/scene7.mp4 with the same video bytes: Stash joins it to scene 7
  onScan: (job, st) => { if (!st.files.some((f) => f.id === '90')) st.files.push({ id: '90', path: '/pawview/scene7.mp4', size: bytes.length, oshash: OSH, sceneId: '7' }); },
});

const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 400)); } });
const settle = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250)))));
const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, n) }); };
const closeAll = async () => { await ev(() => app.tabs.closeAll({ quit: false })); await settle(); };
/** The painted dialog: its title, message and detail text; null when none shows within ms. */
const dialog = async (title, ms = 30000) => {
  const d = page.locator('dialog[open]', { hasText: title }).first();
  try { await d.waitFor({ state: 'visible', timeout: ms }); } catch { return null; }
  return d.innerText();
};
const choose = async (id) => { await page.locator(`dialog[open] [data-choice="${id}"]`).first().click(); await settle(); };
const card = (sel) => page.locator(`[data-testid="project-card"]${sel}`).first();
const toasts = () => page.locator('.k-toast').allInnerTexts().then((l) => l.join(' | '));
const listing = (dir) => (existsSync(dir) ? readdirSync(dir) : []);

try {
  await page.waitForFunction(() => window.app?.project && window.app?.tabs, null, { timeout: 60000 });
  const s = await page.context().newCDPSession(page);
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await closeAll();
  await ev(({ url, paw }) => {
    const S = app.settings;
    S.set('recent', []); S.set('stash.url', url); S.set('stash.paths', []); S.set('paw.folder', paw); S.set('paw.viewPath', '/pawview'); S.set('project.newIn', 'beside');
  }, { url: fake.url, paw: join(work, 'paw') });
  await ev(() => app.backend.stashKeySet('k1'));
  ok(await ev(() => app.backend.stashKeyPresent()), 'the API key is stored');
  const libRoot = await ev(() => app.backend.appPaths().then((p) => p.library));
  ok(!!libRoot, `the instance has a library folder (${libRoot})`);
  const media = join(libRoot, OSH, 'media');

  // ---- Stash view: the scene, opened by download ----
  await page.locator('[data-folder="stash"]').click();
  await page.locator('[data-testid="stash-count"]').waitFor({ timeout: 30000 });
  ok((await page.locator('[data-testid="stash-count"]').innerText()) === '1 of 1', 'the Stash view counts 1 of 1');
  ok(await card(':has-text("Scene seven")').isVisible(), 'the Stash view paints the scene card');
  ok(fake.seen.every((r) => r.apikey === 'k1'), 'every request to Stash carries the stored key');
  await shot('stash-view.png');
  await card(':has-text("Scene seven")').locator('.card-open').dblclick();
  const q = await dialog('Scripts beside scene7.mp4');   // the open question for Stash's funscript beside the download
  if (q) await choose('open');
  await page.waitForFunction(() => app.doc.media?.path && /scene7\.mp4$/.test(app.doc.media.path) && app.player.ready, null, { timeout: 60000 });
  ok(listing(media).includes('scene7.mp4') && listing(media).includes('scene7.funscript'), `downloaded into the library's media folder (${listing(media)})`);
  ok(fake.seen.some((r) => /\/scene\/7\/stream/.test(r.url)), 'the video came from the scene stream');
  ok(await ev((u) => app.backend.stashOshash(u, '7'), fake.url) === OSH, 'what Stash serves is identified from its two ends (paw-7b5ux)');
  await settle();
  ok(await ev(() => app.project.flush().then(() => app.project.isLibrary)), 'the scene is placed in the library at once, before any edit');
  ok(existsSync(join(libRoot, OSH, 'scene7.pawproj')) && existsSync(join(libRoot, OSH, 'source.json')), 'scene7.pawproj and source.json in the library folder');

  // ---- Publish: one .paw, the remove dialog (Leave it) ----
  await ev(() => app.edit('Points', 'stroke', [{ at: 500, pos: 0 }, { at: 1000, pos: 100 }, { at: 1500, pos: 0 }, { at: 2000, pos: 100 }]));
  await ev(() => app.project.flush());
  const pub = ev(() => app.project.publish());
  let text = await dialog('Remove the original video?', 90000);
  await shot('remove-dialog.png');
  ok(!!text, `the remove dialog shows (${await toasts()})`);
  ok(text?.includes('/data/scene7.mp4'), 'the dialog names the Stash file by its full path');
  ok(text?.includes('Remove permanently') && text?.includes('Remove with backup') && text?.includes('Leave it'), 'three choices painted');
  if (text) await choose('leave');
  ok(await pub, 'publish says done');
  ok(listing(join(work, 'paw')).join() === 'scene7.paw', `one .paw in the Paw folder, no .part (${listing(join(work, 'paw'))})`);
  ok(fake.state.files[0].id === '90' && fake.state.files.some((f) => f.id === '11'), 'Leave it: the Paw file is primary, the original stays');
  ok(!fake.seen.some((r) => /deleteFiles/.test(r.query || '')), 'nothing deleted through Stash');
  ok(listing(join(work, 'src')).join() === 'scene7.mp4', 'nothing written beside anything');

  // ---- a republish answered Remove with backup: the trash dialog, Cancel ----
  await ev(() => app.edit('Points', 'stroke', [{ at: 500, pos: 0 }, { at: 1000, pos: 100 }, { at: 1500, pos: 0 }]));
  await ev(() => { const p = app.doc.project; app.doc.project = { ...p, extra: { ...p.extra, removeAsked: false } }; });   // asked once per project
  await ev(() => app.project.flush());
  const again = ev(() => app.project.publish());
  text = await dialog('Remove the original video?', 90000);
  if (text) await choose('backup');
  text = await dialog('Stash has no trash folder');
  await shot('trash-dialog.png');
  ok(!!text && /outside every Stash library/.test(text), 'Remove with backup on a Stash with no trash folder asks for one');
  if (text) await choose('cancel');
  ok(await again, 'the republish says done');
  ok(fake.state.files.some((f) => f.id === '11') && !fake.seen.some((r) => /deleteFiles|configureGeneral/.test(r.query || '')), 'Cancel: nothing removed, no Stash setting changed');

  // ---- Library view: Free space takes the download ----
  await closeAll();
  await page.locator('[data-folder="lib"]').click();
  await settle();
  const lc = card(`[data-path*="${OSH}"][data-path*="scene7.pawproj"]`);
  await lc.waitFor({ timeout: 30000 });
  ok(/published/i.test(await lc.innerText()) && /video copy/i.test(await lc.innerText()), `the Library card says published and shows the video copy (${(await lc.innerText()).replace(/\s+/g, ' ')})`);
  await shot('library-view.png');
  await lc.locator('.card-open').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Free space…' }).click();
  text = await dialog('Free space?');
  ok(!!text && /scene7\.paw/.test(text), 'Free space asks, and says re-editing unpacks from the .paw');
  if (text) await choose('ok');
  await settle();
  ok(!listing(media).includes('scene7.mp4'), `the download is gone (${listing(media)})`);

  // ---- File > Move to library: a project written beside its clip ----
  const opened = ev((v) => app.project.openVideo(v, { force: true }), LOCAL);
  if (await dialog('Scripts beside', 3000)) await choose('open');
  ok(await opened, 'beside.mp4 opens');
  await ev(() => app.edit('Points', 'stroke', [{ at: 500, pos: 0 }, { at: 1000, pos: 100 }]));
  await ev(() => app.project.flush());
  ok(existsSync(join(work, 'local', 'beside.pawproj')), 'its project is written beside it (project.newIn: beside)');
  const moving = ev(() => app.project.moveToLibrary());
  text = await dialog('Move to library?');
  ok(!!text, 'Move to library asks');
  if (text) await choose('ok');
  ok(await moving, 'Move to library says done');
  ok(!existsSync(join(work, 'local', 'beside.pawproj')) && await ev((r) => app.project.path?.replace(/\\/g, '/').startsWith(r.replace(/\\/g, '/')), libRoot), 'the project moved into the library; the clip stayed');
  ok(existsSync(LOCAL), 'beside.mp4 itself is untouched');
} catch (e) {
  fails++;
  console.log('FAIL', e?.stack || e);
  await shot('error.png').catch(() => {});
}
await fake.close();
await browser.close().catch(() => {});
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);

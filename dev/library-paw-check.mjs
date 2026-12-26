// dev/library-paw-check.mjs -- paw-tghb8 library mode with a local video in the REAL window (your test instance: the CDP_* env
// of node dev/test-app.mjs start; on the rig run it there with dev/rig.mjs --app exec). Generated clips only; ffmpeg on PATH.
//   node dev/library-paw-check.mjs <work dir>       SHOT_DIR=<dir> saves screenshots.
// What it walks, asserted on the disk and on what is painted: with "Project location: Library" a clip opened with a funscript
// beside it (kept as Reference) gets its project in the library folder and nothing new beside the clip; Publish writes one
// .paw into a scratch Paw folder whose video entry is the clip byte for byte and which carries the reference as a bean (the
// remove dialog: Leave it); the Library view paints the project as published. A project written beside its clip (Beside the
// video) still opens from there and saves there with the setting back on Library.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const work = process.argv[2] && resolve(process.argv[2]);
if (!work) { console.error('usage: node dev/library-paw-check.mjs <work dir>'); process.exit(2); }
const shots = process.env.SHOT_DIR || null;
rmSync(work, { recursive: true, force: true });
for (const d of ['src', 'side', 'paw']) mkdirSync(join(work, d), { recursive: true });

const clip = (out, hue) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=320x180:r=30:d=6,hue=h=${hue}`, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', out], { stdio: 'inherit' });
  if (r.status !== 0) { console.error('ffmpeg failed'); process.exit(2); }
  return readFileSync(out);
};
/** Stash's oshash (the library folder's name): the size plus the little-endian u64 words of the first and last 64 KiB. */
const oshash = (b) => {
  const n = b.length, chunk = Math.min(65536, n - (n % 8)), dv = new DataView(b.buffer, b.byteOffset, n);
  let sum = BigInt(n);
  for (const off of [0, n - chunk]) for (let i = 0; i < chunk; i += 8) sum += dv.getBigUint64(off + i, true);
  return BigInt.asUintN(64, sum).toString(16).padStart(16, '0');
};
/** A stored zip's entries read by their local headers (sizes in the ZIP64 extra when the 32-bit ones are 0xFFFFFFFF). */
const unzipStored = (buf) => {
  const out = {};
  for (let at = 0; buf.readUInt32LE(at) === 0x04034b50;) {
    const method = buf.readUInt16LE(at + 8), nl = buf.readUInt16LE(at + 26), xl = buf.readUInt16LE(at + 28);
    const name = buf.toString('utf8', at + 30, at + 30 + nl), x = at + 30 + nl;
    let size = buf.readUInt32LE(at + 22);
    for (let p = x; p < x + xl; p += 4 + buf.readUInt16LE(p + 2)) if (buf.readUInt16LE(p) === 1 && size === 0xffffffff) size = Number(buf.readBigUInt64LE(p + 4));
    if (method !== 0) throw new Error(`${name}: compressed (method ${method})`);
    out[name] = buf.subarray(x + xl, x + xl + size);
    at = x + xl + size;
  }
  return out;
};

// a new hue each run: a new oshash, so a rerun on the same instance does not find the last run's library project
const A = join(work, 'src', 'clipA.mp4'), aBytes = clip(A, Math.floor(Math.random() * 360)), AOSH = oshash(aBytes);
const REF = join(work, 'src', 'clipA.OG.funscript');
const refText = JSON.stringify({ version: '1.0', inverted: false, range: 100, metadata: { creator: 'Synth Author' }, actions: [{ at: 400, pos: 20 }, { at: 900, pos: 80 }, { at: 1400, pos: 20 }] });
writeFileSync(REF, refText);
const B = join(work, 'side', 'clipB.mp4'), BOSH = oshash(clip(B, 120)), BPROJ = join(work, 'side', 'clipB.pawproj');
const listing = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
const srcBefore = listing(join(work, 'src')).join();

const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 400)); } });
const settle = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250)))));
const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, n) }); };
const closeAll = async () => { await ev(() => app.tabs.closeAll({ quit: false })); await settle(); };
const dialog = async (title, ms = 30000) => {
  const d = page.locator('dialog[open]', { hasText: title }).first();
  try { await d.waitFor({ state: 'visible', timeout: ms }); } catch { return null; }
  return d.innerText();
};
const choose = async (id) => { await page.locator(`dialog[open] [data-choice="${id}"]`).first().click(); await settle(); };
const toasts = () => page.locator('.k-toast').allInnerTexts().then((l) => l.join(' | '));
const open = async (v, ask) => {
  const p = ev((v) => app.tabs.open([v]), v);   // what File > Open does: the video's own project if it has one
  const text = ask ? await dialog(ask) : null;
  if (text) await choose('open');
  const r = await p;
  await page.waitForFunction((v) => app.doc.media?.path === v && app.player.ready, v, { timeout: 60000 });
  return { ok: r !== false, text };
};
const stroke = () => ev(() => app.doc.axes.stroke?.length || 0);

try {
  await page.waitForFunction(() => window.app?.project && window.app?.tabs, null, { timeout: 60000 });
  const s = await page.context().newCDPSession(page);
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await closeAll();
  await ev((paw) => { const S = app.settings; S.set('recent', []); S.set('stash.url', ''); S.set('paw.folder', paw); S.set('project.newIn', 'appData'); }, join(work, 'paw'));
  const libRoot = await ev(() => app.backend.appPaths().then((p) => p.library));
  ok(!!libRoot, `the instance has a library folder (${libRoot})`);
  const libA = join(libRoot, AOSH);

  // ---- open with the setting on Library: the reference kept, the project in the library ----
  const o = await open(A, 'Scripts beside clipA.mp4');
  ok(o.ok && /clipA\.OG\.funscript/.test(o.text || '') && /Reference/.test(o.text || ''), `the open question lists clipA.OG.funscript as Reference (${(o.text || 'no dialog').replace(/\s+/g, ' ').slice(0, 160)})`);
  await ev(() => app.edit('Points', 'stroke', [{ at: 500, pos: 0 }, { at: 1000, pos: 100 }, { at: 1500, pos: 0 }, { at: 2000, pos: 100 }]));
  await ev(() => app.project.flush());
  await settle();
  await shot('lib-open.png');
  ok(existsSync(join(libA, 'clipA.pawproj')) && existsSync(join(libA, 'source.json')), `clipA.pawproj and source.json in the library folder (${listing(libA)})`);
  const src = JSON.parse(readFileSync(join(libA, 'source.json'), 'utf8'));
  ok(src.oshash === AOSH && src.video?.kind === 'local', `source.json: the clip's oshash, a local source (${JSON.stringify(src).slice(0, 200)})`);
  ok(listing(join(work, 'src')).join() === srcBefore, `nothing written beside the clip (${listing(join(work, 'src'))})`);

  // ---- Publish: one .paw in the Paw folder, the clip byte for byte, the reference as a bean ----
  const pub = ev(() => app.project.publish());
  const text = await dialog('Remove the original video?', 90000);
  await shot('lib-remove-dialog.png');
  ok(!!text && text.includes('clipA.mp4') && text.includes('Leave it'), `the remove dialog names the clip (${(text || 'none').replace(/\s+/g, ' ').slice(0, 200)})`);
  if (text) await choose('leave');
  ok(await pub, 'publish says done');
  const t = await toasts();
  ok(/Published v1 as clipA\.paw/.test(t), `the toast says Published v1 as clipA.paw (${t.slice(0, 300)})`);
  ok(listing(join(work, 'paw')).join() === 'clipA.paw', `one .paw in the Paw folder, no .part (${listing(join(work, 'paw'))})`);
  const z = unzipStored(readFileSync(join(work, 'paw', 'clipA.paw')));
  ok(z['clipA.mp4'] && Buffer.compare(z['clipA.mp4'], aBytes) === 0, `the .paw's clipA.mp4 is the clip byte for byte (${z['clipA.mp4']?.length} of ${aBytes.length})`);
  const bean = z['clipA.OG.bean'] && JSON.parse(z['clipA.OG.bean'].toString('utf8'));
  ok(!!bean, `the reference is a bean of its own (${Object.keys(z).join(', ')})`);
  ok(JSON.stringify(bean || {}).includes('Synth Author') && JSON.stringify(bean || {}).includes('OG'), `the bean carries its label and author (${JSON.stringify(bean || {}).slice(0, 240)})`);
  ok(!!z['clipA.bean'] && !!z['clipA.pawproj'] && !!z['clipA.funscript'], 'and the project bean, the project and the funscript');
  ok(listing(join(work, 'src')).join() === srcBefore && Buffer.compare(readFileSync(A), aBytes) === 0 && readFileSync(REF, 'utf8') === refText, 'Leave it: the clip and its reference untouched, still nothing beside them');

  // ---- the Library view paints it as published ----
  await closeAll();
  await page.locator('[data-folder="lib"]').click();
  const lc = page.locator('[data-testid="project-card"][data-path*="clipA.pawproj"]').first();
  await lc.waitFor({ timeout: 30000 });
  ok(/published/i.test(await lc.innerText()), `the Library card says published (${(await lc.innerText()).replace(/\s+/g, ' ')})`);
  await shot('lib-view.png');

  // ---- a project beside its clip: written there, then with the setting on Library it opens and saves there ----
  await ev(() => app.settings.set('project.newIn', 'beside'));
  ok((await open(B)).ok, 'clipB.mp4 opens (Beside the video)');
  await ev(() => app.edit('Points', 'stroke', [{ at: 500, pos: 0 }, { at: 1000, pos: 100 }, { at: 1500, pos: 0 }]));
  await ev(() => app.project.flush());
  ok(existsSync(BPROJ), 'clipB.pawproj is written beside the clip');
  await closeAll();
  await ev(() => app.settings.set('project.newIn', 'appData'));
  const m0 = statSync(BPROJ).mtimeMs;
  ok((await open(B)).ok && await stroke() === 3, `with Library on, clipB reopens with its 3 points (${await stroke()})`);
  ok(await ev((p) => app.project.path === p, BPROJ), 'its project is the one beside it');
  await ev(() => app.edit('Points', 'stroke', [{ at: 500, pos: 0 }, { at: 1000, pos: 100 }, { at: 1500, pos: 0 }, { at: 2000, pos: 100 }, { at: 2500, pos: 0 }]));
  await ev(() => app.project.flush());
  ok(statSync(BPROJ).mtimeMs > m0, 'the edit saved into clipB.pawproj beside the clip');
  await closeAll();
  ok((await open(B)).ok && await stroke() === 5, `reopened: the 5 points came back from beside it (${await stroke()})`);
  ok(!existsSync(join(libRoot, BOSH)), `nothing for clipB in the library folder (${listing(libRoot)})`);
  await shot('beside-reopen.png');
  await closeAll();
} catch (e) {
  fails++;
  console.log('FAIL', e?.stack || e);
  await shot('error.png').catch(() => {});
}
await browser.close().catch(() => {});
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);

// dev/hydra-view-check.mjs -- "Show what the tagger sees" in YOUR test instance (node dev/test-app.mjs start ...; the fake tracker's hydra_view:
// a penis blob at (0.44, 0.56) that seeds its part, masturbation, a faint wallpaper tag top right) on a generated clip
// (dev/make-loop-clip.mjs <clip> --secs 20). Describe all, View > Show what the tagger sees, pause at 3 s: the stage must PAINT the penis
// part's color at the blob and the state line, nothing changes in the project (no undo step), and turning it off clears the picture.
//   node dev/hydra-view-check.mjs <clip.mp4> <out dir>      (screenshots: <out>/hydra-on.png, <out>/hydra-off.png)
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/hydra-view-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const STAGE = '[data-testid="video-stage"]';
const shot = async (name) => page.locator(STAGE).screenshot({ path: `${out}/${name}.png` });
/** The stage's painted pixel at a point of the picture (0..1), read from a screenshot of it. */
async function pixel(nx, ny) {
  const buf = await page.locator(STAGE).screenshot();
  return ev(async ({ b64, nx, ny, s }) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const st = document.querySelector(s).getBoundingClientRect(), k = img.width / st.width;
    const v = document.querySelector(s + ' video'), r = v.getBoundingClientRect();   // fit: the picture's box on the stage
    const ar = app.player.vw / app.player.vh, w = Math.min(r.width, r.height * ar), h = w / ar, x0 = r.x + (r.width - w) / 2 - st.x, y0 = r.y + (r.height - h) / 2 - st.y;
    return [...g.getImageData(Math.round((x0 + nx * w) * k), Math.round((y0 + ny * h) * k), 1, 1).data];
  }, { b64: buf.toString('base64'), nx, ny, s: STAGE });
}

try {
  await page.waitForFunction(() => window.app && window.__pawDev, null, { timeout: 120000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await page.waitForFunction(() => !!window.__pawDev.trackingFor(app).describeParams, null, { timeout: 120000 });
  await ev(() => { app.player.pause(); app.transact('shots', () => { app.doc.shots = [{ start_ms: 0, end_ms: app.durationMs }]; }); });
  await ev(() => app.commands.run('track.describeAll'));
  await page.waitForFunction(() => app.doc.shots.every((s) => s.describe) && !window.__pawDev.trackingFor(app).busy, null, { timeout: 60000 });
  await ev(() => app.player.seek(3000));
  await wait(800);
  const before = await pixel(0.44, 0.56), steps = await ev(() => app._history.list().length);

  await ev(() => app.commands.run('hydra.toggle'));
  await page.waitForFunction(() => app.settings.get('hydra.show') === true, null, { timeout: 5000 });
  await wait(2500);   // rest 250 ms + the fake's answer
  await shot('hydra-on');
  const on = await pixel(0.44, 0.56), want = await ev(() => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = window.__pawDev?.groupPaint?.('penis') || getComputedStyle(document.documentElement).getPropertyValue('--series-vermilion').trim(); c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; });
  console.log('pixel before / on / penis color:', JSON.stringify({ before, on, want }));
  const d = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  ok(d(on, before) > 40, 'the blob center changed when the view came on');
  ok(d(on, want) < d(before, want), 'it moved toward the penis part color');
  ok(await ev(() => app._history.list().length) === steps, 'no undo step: nothing written to the project');

  await ev(() => app.commands.run('hydra.toggle'));
  await wait(600);
  await shot('hydra-off');
  const off = await pixel(0.44, 0.56);
  ok(d(off, before) < 30, `off: the picture is back (${JSON.stringify(off)})`);
} catch (e) { fails++; console.log('FAIL', e?.stack || e); }
finally { await browser.close().catch(() => {}); }
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);

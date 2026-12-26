// dev/crop-scene-check.mjs -- paw-3uyu: a crop of an earlier shot is linked as that shot's footage (tracking shotLinks).
// In YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints) on a generated clip of three 5 s shots
// (the fake sidecar cuts every 5 s): A, an unrelated insert, A cropped x1.6 at another loop phase
//   CLIP_SHOT_S=5 python experiments/cropscene/make_clips.py clip.mp4 A I A16   (then H.264: ffmpeg -c:v libx264)
// After Detect: one crop link, shot 3 = shot 1 cropped x1.6. Task 2.2: nothing is proposed from it (the insert is not made
// a cutaway, the third shot does not continue the first).
//   node dev/crop-scene-check.mjs <clip.mp4>
import { connectTestApp } from './cdp-connect.mjs';

const clip = process.argv[2];
const { browser: b, page } = await connectTestApp();
if (process.argv.includes('--reload')) {   // a dist rebuilt from a scratch copy after start
  await page.reload();
  await page.waitForFunction(() => window.app?.project && window.__pawDev?.trackingFor, null, { timeout: 60000 });
}
const ev = (f, a) => page.evaluate(f, a);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => console.log('[pageerror]', String(e.message).slice(0, 300)));
try {
  await ev(async (p) => {
    clearInterval(window.__noRecover);
    window.__noRecover = setInterval(() => { if (app.dialog) app.dialog.resolve('discard'); }, 150);
    await app.project.openVideo(p, { force: true });
    window.__tr = window.__pawDev.trackingFor(app);
  }, clip);
  await page.waitForFunction(() => app.doc.media && app.player.ready && app.player.vw > 0, null, { timeout: 60000 });
  await ev(() => { app.setMode('scenes'); app.player.pause(); });
  const det = await ev(async () => { const r = await __tr.detectScenes(); return { error: r?.error ?? null, n: app.doc.shots.length, cuts: app.doc.shots.map((s) => s.start_ms) }; });
  ok(det.n === 3 && det.cuts[1] === 5000 && det.cuts[2] === 10000, `Detect: three shots at 0 / 5 / 10 s ${JSON.stringify(det)}`);
  await ev(() => app.setView({ start: 0, span: 15000 }));
  await page.waitForFunction(() => __tr.shotLinks.links.length > 0, null, { timeout: 180000, polling: 500 });
  const data = await ev(() => ({ links: __tr.shotLinks.links.map((l) => ({ a: l.a.start_ms, b: l.b.start_ms, scale: +l.scale.toFixed(2), score: +l.score.toFixed(3), tighter: l.tighter })),
    live: app.doc.shots.map((s) => [s.cutaway ? 'cutaway' : '', s.continues ?? null]) }));
  const L0 = data.links[0];
  ok(data.links.length === 1 && L0.a === 0 && L0.b === 10000 && Math.abs(L0.scale - 1.6) < 0.1 && L0.tighter === 'b', `one crop link: shot 3 = shot 1 cropped x1.6 ${JSON.stringify(data.links)}`);
  ok(JSON.stringify(data.live) === JSON.stringify([['', null], ['', null], ['', null]]), `nothing proposed: the insert is no cutaway ${JSON.stringify(data.live)}`);
} catch (e) {
  fails++;
  console.log('FAIL', e.message);
} finally {
  await ev(() => clearInterval(window.__noRecover)).catch(() => {});   // the page outlives this script: never leave it discarding the next check's dialogs
  await b.close().catch(() => {});
}
console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);

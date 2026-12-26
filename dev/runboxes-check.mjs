// dev/runboxes-check.mjs -- D11 / D12 (paw-mwzp) in YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints),
// on a copy of a generated clip (dev/assets/cfr30.mp4) cut into three shots, two runs of the fake sidecar's painted-groups tracker
// (the whole video, then shots 2-3 again). Asserted on what is painted:
//   1. one tinted run box per range on the stroke window (the stroke-overlay layer, z 10), read back from its pixels;
//   2. each handle names its shot, run and tracker; the direction chip flips the run's scene (the chip then reads flipped);
//   3. the runs panel groups the runs by shot, the score / plays line is there, no red danger button.
// Screenshots: runboxes-lane.png (the stroke window), runboxes-panel.png (the Tracking panel) in <shots dir>.
//   node dev/runboxes-check.mjs <clip.mp4> <scratch dir> <shots dir>     exits 1 on any FAIL
import { join } from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [src, dir, shots] = process.argv.slice(2);
if (!src || !dir || !shots) { console.error('usage: node dev/runboxes-check.mjs <clip.mp4> <scratch dir> <shots dir>'); process.exit(2); }
mkdirSync(dir, { recursive: true }); mkdirSync(shots, { recursive: true });
const clip = join(dir, `rb-${Date.now()}.mp4`);
copyFileSync(src, clip);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (d) d.resolve(d.choices?.some((c) => c.id === 'discard') ? 'discard' : null); });
const box = (sel) => ev((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const track = async (t0, t1, pts) => {
  await ev(async () => { const tr = window.__pawDev.trackingFor(app); await tr.list(); tr.selectTracker('fake.groups'); });
  await page.waitForFunction(() => window.__pawDev.trackingFor(app).canTrack, null, { timeout: 60000 });
  await ev(async ([t0, t1, pts]) => {
    const tr = window.__pawDev.trackingFor(app); tr.paramsBy['fake.groups'] = { ...(tr.paramsBy['fake.groups'] || {}), group_points: pts };
    app.doc.range = { t0, t1 }; app.player.seek(t0 + 300); await tr.track(); app.doc.range = null;
  }, [t0, t1, pts]);
};

try {
  await ev(() => app.history?.markSaved?.());
  const p = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 10; k++) { await wait(400); await answer(); }
  await p.catch(() => {});
  await page.waitForFunction(() => app.player.ready && app.player.vw > 0, null, { timeout: 60000 });
  const D = await ev(() => app.durationMs), c = [0, Math.round(D / 3), Math.round((2 * D) / 3), D];
  await ev((c) => {
    app.setView?.({ start: 0, span: app.durationMs }); app.setMode('track');
    const SQ = (x, y) => [[x, y], [x + 0.12, y], [x + 0.12, y + 0.12], [x, y + 0.12]];
    const g = (t) => [{ name: 'c2_penis', who: 'c2', part: 'penis', poly: SQ(0.3, 0.45), pinned: true, t_ms: t, source: 'user', shaft: true }, { name: 'c1_hips', who: 'c1', part: 'hips', poly: SQ(0.6, 0.45), pinned: true, t_ms: t, source: 'user' }];
    app.transact('shots', () => { window.__pawDev.setScenes([0, 1, 2].map((k) => ({ start_ms: c[k], end_ms: c[k + 1], tags: ['anal', 'penetration'], groups: g(c[k] + 300) }))); });
  }, c);
  await track(0, D, 0);
  await page.waitForFunction(() => !window.__pawDev.trackingFor(app).busy && window.__pawDev.trackingFor(app).runs.length === 1, null, { timeout: 120000 });
  await track(c[1], D, 8);
  await page.waitForFunction(() => !window.__pawDev.trackingFor(app).busy && window.__pawDev.trackingFor(app).runs.length === 2, null, { timeout: 120000 });
  await wait(800);
  // 1. boxes
  const lay = await ev(() => {
    const tr = window.__pawDev.trackingFor(app), lane = document.querySelector('[data-tracklane="combined"]'), cv = lane?.querySelector('canvas[data-testid="run-boxes"]');
    const over = lane?.querySelector('canvas.over'), behind = !!(over && cv && (cv.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING));
    const g = cv?.getContext('2d'), r = cv?.getBoundingClientRect(), k = cv ? cv.width / r.width : 1;
    // the tint's alpha at the middle of each range, half way down the plot (painted pixels, not a flag)
    const alpha = cv ? tr.runRanges.map((x) => { const px = ((x.t0 + x.t1) / 2 - app.view.start) / app.view.span * r.width; return g.getImageData(Math.round(px * k), Math.round(cv.height / 2), 1, 1).data[3]; }) : [];
    return { ranges: tr.runRanges.length, alpha, behind, words: [...document.querySelectorAll('[data-testid="run-handle-words"]')].map((e) => e.innerText.trim()) };
  });
  ok(lay.alpha.length === lay.ranges && lay.alpha.every((a) => a > 10), `one tinted box per range painted on the stroke window (${JSON.stringify(lay)})`);
  ok(lay.behind, 'the box layer comes before the pointer canvas (the points stay on top and editable)');
  ok(lay.words.length === lay.ranges && lay.words.every((t) => /#\d/.test(t)), `each handle names its run (${JSON.stringify(lay.words)})`);
  // 2. the direction chip flips the run's scene
  const dir = await box('[data-testid="run-range"]:last-of-type [data-testid="run-handle-dir"]') || await box('[data-testid="run-handle-dir"]');
  if (dir) { await page.mouse.click(dir.x + dir.w / 2, dir.y + dir.h / 2); await wait(600); }
  const after = await ev(() => [...document.querySelectorAll('[data-testid="run-handle-dir"]')].map((e) => e.innerText.trim()));
  ok(!!dir && after.some((t) => /flipped/.test(t)), `the direction chip flips (${JSON.stringify(after)})`);
  // select the first range for the picture
  const b1 = await box('[data-testid="run-range"] .body');
  if (b1) { await page.mouse.click(b1.x + 30, b1.y + b1.h / 2); await wait(500); }
  await ev(() => app.player.seek(app.durationMs * 0.2)); await wait(500);   // inside the selected (first) range: its tray shows
  const tray = await box('[data-testid="run-controls"]');
  ok(!!tray && tray.w >= 300 && tray.h >= 20, `the selected run's controls sit in a tray on its box (${JSON.stringify(tray)})`);
  const laneBox = await box('[data-tracklane="combined"]');
  if (laneBox) await page.screenshot({ path: join(shots, 'runboxes-lane.png'), clip: { x: laneBox.x, y: laneBox.y, width: laneBox.w, height: laneBox.h } });
  // 3. the panel
  await ev(() => app.dock?.show?.('tracking'));
  const pan = await ev(() => { const t = document.querySelector('.tk'); return t ? { text: t.innerText, foot: t.querySelector('footer.foot')?.innerText ?? '', danger: !!t.querySelector('.danger, [data-variant="danger"]') } : null; });
  ok(!!pan && /Shot \d/.test(pan.text) && /Bake/.test(pan.foot) && /Export/.test(pan.foot), `the panel groups by shot and ends with Bake / Export (${pan ? pan.text.slice(0, 160).replace(/\n/g, ' | ') : 'no panel'})`);
  ok(!!pan && !pan.danger, 'no red danger button in the panel');
  const pb = await box('.tk');
  if (pb) await page.screenshot({ path: join(shots, 'runboxes-panel.png'), clip: { x: pb.x, y: pb.y, width: pb.w, height: Math.min(pb.h, 700) } });
} finally {
  await ev(() => app.project.close?.({ force: true })).catch(() => {});
  await browser.close();
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

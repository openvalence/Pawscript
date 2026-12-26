// dev/stroker-check.mjs -- paw-un2p / paw-rdyrm: the Machine panel's Stroker mode in YOUR test instance (node dev/test-app.mjs start ...;
// the CDP_* env it prints), or with a URL in headless Edge on a dev server.
//   node dev/stroker-check.mjs <clip.mp4 (its path where the app runs) | shell.html URL> <out dir>
// A generated clip (>= 32 s) and a known script: slow strokes, fast ones, a hold, a tremor, a throb, spurts. Real playback with the
// drawn moment compared with the video's own (the drawing never trails), seeks (the state for that moment, never a swing), the
// size handles, the rail markers, the note with its fix, the compared sleeve, the softness slider, the flat cutaway, the strip beside the
// Machine. Bursts of the drawing alone, no numbers: burst-<what>-<k>.png (a 300 px dock), stroke-<k>.png (large). Frame times
// (dev/perf/probe.mjs); no page or console errors.
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { install, mark, read } from './perf/probe.mjs';

const [target, OUT] = process.argv.slice(2);
if (!target || !OUT) { console.error('usage: node dev/stroker-check.mjs <clip.mp4 | shell.html URL> <out dir>'); process.exit(2); }
const harness = /^https?:/.test(target);
let browser, page;
if (harness) { browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] }); page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); await page.goto(target + '?mode=refine'); }
else ({ browser, page } = await (await import('./cdp-connect.mjs')).connectTestApp());
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource|Failed to fetch dynamically imported module/.test(m.text()) && !(harness && /Not allowed to load local resource|video\.scrubCache|posBar|sr6/.test(m.text()))) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 400)); } });

const V = () => ev(() => window.__strokerView && JSON.parse(JSON.stringify(window.__strokerView)));
const sk = page.locator('.sk'), stage = page.locator('.sk .stage');
const canvasBox = () => ev(() => { const r = document.querySelector('.sk .stage canvas:not(.gl)').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
/** Drag a model handle by mm along its own on-screen direction, as a hand does. */
async function dragMmBy(key, mm) {
  const h = (await V()).handles.find((x) => x[0] === key), b = await canvasBox(), x0 = b.x + h[1], y0 = b.y + h[2];
  await page.mouse.move(x0, y0); await wait(60); await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(x0 + (mm * h[3] * i) / 8, y0 + (mm * h[4] * i) / 8); await wait(25); }
  await page.mouse.up(); await wait(300);
}
async function railTo(key, z) { for (let k = 0; k < 2; k++) { const v = await V(), cur = key === 'down' ? v.rig.downMm : v.rig.upMm; if (Math.abs(cur - z) < 1) return; await dragMmBy(key, z - cur); } }
const solved = async () => { await wait(300); await page.waitForFunction(() => window.__strokerView?.all?.solved >= 1, null, { timeout: 60000 }).catch(() => {}); await wait(300); return V(); };
const away = async () => { await page.mouse.move(2, 2); await wait(200); };
const shot = async (name) => { await away(); await sk.first().screenshot({ path: `${OUT}/${name}.png` }); };
const pickSleeve = async (name) => { await page.locator('.sk .bar [role="combobox"]').click(); await wait(300); await page.getByRole('option', { name, exact: true }).click(); await wait(700); };
const fold = (name) => sk.getByRole('button', { name, exact: true }).click();

// the script: [what, from, to] of each part
const s = [{ at: 0, pos: 100 }], P = (at, pos) => s.push({ at, pos }), n = (k, f) => { for (let i = 0; i < k; i++) f(i); };
P(2000, 0); P(4000, 100); n(6, (k) => { P(4250 + k * 500, 0); P(4500 + k * 500, 100); });
P(7200, 40); P(9500, 40); n(14, (k) => P(9560 + k * 60, k % 2 ? 40 : 46)); P(10500, 40);
n(3, (k) => { P(10600 + k * 800, 32); P(10900 + k * 800, 40); P(11300 + k * 800, 40); });
P(13200, 40); n(3, (k) => { P(13260 + k * 500, 22); P(13420 + k * 500, 42); P(13700 + k * 500, 40); });
n(16, (k) => { P(15200 + k * 1000, 100); P(15700 + k * 1000, 0); });
const BURST = { slow: [500, 900, 1300, 1700], fast: [4300, 4350, 4400, 4450], back: [4560, 4610, 4660, 4710], turn: [4715, 4740, 4765, 4790], hold: [7180, 7260, 7600, 9000], tremor: [9890, 9920, 9950, 9980], throb: [10560, 10620, 10760, 10950], spurt: [13220, 13260, 13320, 13420] };

try {
  await page.waitForFunction(() => window.app?.project || window.app?.load, null, { timeout: 60000 });
  await wait(1500);
  if (!harness) { const p = ev((c) => app.project.openVideo(c, { force: true }), /^[A-Z]:/i.test(target) ? target : resolve(target)); await wait(1500); await ev(() => { const d = app.dialog; if (d) d.resolve(d.choices?.[0]?.id ?? null); }); await p; await wait(1500); }
  await ev((s) => {
    if (app.edit && app.doc.media) app.edit('Stroker check script', 'stroke', s); else app.load({ axes: { stroke: s }, activeAxis: 'stroke' });
    app.setMode?.('refine');
    for (const k of ['stroker.body', 'stroker.rig', 'stroker.sleeve', 'stroker.sleeves', 'stroker.weights', 'stroker.feel', 'stroker.cam', 'stroker.camUp', 'stroker.cut2d', 'stroker.compare', 'machine.strokeView']) app.settings.set(k, null);
    app.settings.set('machine.mode', 'machine');
    app.showPanel('machine.view'); app.layout.size('right', 600); app.layout.size?.('timeline', 160);
    app.player.pause(); app.player.seek(15700);
  }, s);
  await wait(2500);
  ok(await ev(() => !!document.querySelector('.mc .bar')), 'the Machine panel is up, in Machine mode');
  await install(page);
  const play = async (from = 15200, ms = 6000) => { await ev((t) => { app.player.seek(t); app.player.play(); }, from); await wait(800); await mark(page); await wait(ms); const r = await read(page), cost = await ev(() => window.__strokerView?.cost); await ev(() => app.player.pause()); return { ...r, cost }; };
  const perfMachine = await play();
  // 1. Stroker: 3D by default, solved
  await page.locator('.mc .bar').getByText('Stroker', { exact: true }).click(); await wait(600);
  const t0 = Date.now(), v3 = await solved();
  ok(v3?.mode3d === true && (await ev(() => app.settings.get('machine.mode') === 'stroker')), `click Stroker: the 3D stage, remembered; the ${(s.at(-1).at / 1000).toFixed(0)} s script solved in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // 2. playback: what is drawn is the script at the video's own moment (rVFC's media time), every frame
  await ev(() => { window.__lat = []; const v = document.querySelector('video'); let on = true; window.__latStop = () => { on = false; }; let shown = null;
    const cb = (_, m) => { shown = { t: m.mediaTime * 1000, at: performance.now() }; if (on) v.requestVideoFrameCallback(cb); }; if (v?.requestVideoFrameCallback) v.requestVideoFrameCallback(cb);
    const f = () => { const s = window.__strokerView; if (s && shown && performance.now() - shown.at < 60) window.__lat.push([s.t - (shown.t + (performance.now() - shown.at)), s.state]); if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const perfStroker = await play();
  const lat = await ev(() => { window.__latStop(); return window.__lat; });
  if (lat.length > 50) { const d = lat.map((x) => x[0]).sort((a, b) => a - b), q = (f) => d[Math.floor(f * (d.length - 1))]; ok(Math.abs(q(0.5)) < 35 && q(0.95) - q(0.05) < 60, `drawn moment less the video's (ms): median ${q(0.5).toFixed(1)}, 5..95 % ${q(0.05).toFixed(1)} .. ${q(0.95).toFixed(1)}, ${d.length} frames`); }
  else console.log('     (no video frames to compare the drawing with)');
  ok(lat.length < 50 || lat.filter((x) => x[1] !== 'solved').length === 0, 'every played frame drew the solved wall');
  // 3. a seek far away: the state for that moment at once, the same as when played there; nothing swings after it
  for (const t of [1300, 16450, 4650]) {
    const w = await ev(async (t) => { const t0 = performance.now(); app.player.seek(t); const L = []; while (performance.now() - t0 < 700) { await new Promise(requestAnimationFrame); const s = window.__strokerView; if (Math.abs(s.t - t) < 40) L.push([performance.now() - t0, s.lean, s.state]); } return L; }, t);
    const last = w.at(-1)?.[1], first = w[0];
    ok(first && w.every((x) => Math.abs(x[1] - last) < 0.02 || x[0] < first[0] + 40), `seek to ${t}: drawn ${first?.[0].toFixed(0)} ms after the seek (${first?.[2]}), then still (lean ${last?.toFixed(2)} mm)`);
  }
  // 4. bursts of the drawing alone: large over one stroke, then in a 300 px dock
  await ev(() => { app.settings.set('stroker.readouts', false); }); await wait(500);
  for (const [i, t] of [15230, 15330, 15450, 15570, 15690, 15730, 15800, 15900, 16050, 16180].entries()) { await ev((t) => app.player.seek(t), t); await away(); await wait(250); await stage.screenshot({ path: `${OUT}/stroke-${i}.png` }); }
  await ev(() => app.layout.size('right', 300)); await wait(700);
  const lean = {};
  for (const [k, ts] of Object.entries(BURST)) for (const [i, t] of ts.entries()) { await ev((t) => app.player.seek(t), t); await wait(300); (lean[k] ||= []).push((await V()).lean); await stage.screenshot({ path: `${OUT}/burst-${k}-${i}.png` }); }
  console.log('     lean (mm, + toward the end):', Object.entries(lean).map(([k, v]) => `${k} ${v.map((x) => x.toFixed(1)).join(' ')}`).join(' | '));
  ok(lean.slow[2] > 0.3 && lean.back[2] > 0.3 && lean.fast[2] < -0.3, 'the wall leans one way going down and the other going up');
  ok(Math.abs(lean.hold[3]) < Math.abs(lean.hold[0]), 'a hold comes to rest');
  await ev(() => { app.layout.size('right', 600); app.settings.set('stroker.readouts', true); app.player.seek(15700); }); await wait(700);
  // 5. the size: drag the end 15 mm; the setting, never the log
  const v0 = await V(); await dragMmBy('tip', 15);
  const v1 = await V(), stored = await ev(() => app.settings.get('stroker.body'));
  ok(v1.body.lengthMm > v0.body.lengthMm + 8 && stored?.lengthMm === v1.body.lengthMm, `drag the end: length ${v0.body.lengthMm} -> ${v1.body.lengthMm} mm, stored in settings`);
  ok(await ev(() => !(app.usage?.log || []).some((e) => /stroker\.body/.test(e.detail || ''))), 'the size is not in the usage log');
  await ev(() => app.settings.set('stroker.body', null)); await wait(300);
  const pad0 = (await V()).body.padMm; await dragMmBy('pad', 10); ok((await V()).body.padMm >= pad0 + 7, `drag the plate: ${pad0} -> ${(await V()).body.padMm} mm`);
  await ev(() => app.settings.set('stroker.body', null)); await wait(300);
  // 6. a short sleeve kept at the base: the note and its fix
  await pickSleeve('Fleshlight Quickshot'); await railTo('down', -14); await railTo('up', 28);
  const low = await solved(), share = (v) => v.all.share[0] + v.all.share[3];
  ok(low.missed && (await sk.locator('.miss').count()) === 1, `at the base: "${(await sk.locator('.miss').innerText().catch(() => '')).replace(/\s+/g, ' ')}"`);
  await shot('stroker-missed');
  for (let k = 0; k < 4 && (await sk.locator('.miss button').count()); k++) { await sk.locator('.miss button').click(); await wait(400); }
  const fixed = await solved();
  ok(!fixed.missed && share(fixed) > share(low), `after the fix: the glans ${(share(low) * 100).toFixed(0)} % -> ${(share(fixed) * 100).toFixed(0)} %`);
  // 7. a second sleeve beside it
  await sk.locator('.bar').getByRole('button', { name: /compare/ }).click(); await wait(300); await page.getByRole('menuitem', { name: 'Compare with' }).hover(); await wait(300); await page.getByRole('menuitemradio', { name: 'Closed sleeve (short)' }).click();
  await page.waitForFunction(() => window.__strokerView?.other?.solved >= 1, null, { timeout: 60000 }).catch(() => {}); await wait(400);
  ok((await sk.locator('.rowp.cmp').count()) === 3 && (await V()).other?.all > 0, `compared: ${(await sk.locator('.rowp.cmp').last().innerText()).replace(/\s+/g, ' ')}`);
  await shot('stroker-compare');
  // 8. a slider dragged: the view follows before the release
  await pickSleeve('Closed sleeve (long)'); await fold('Sleeve'); await wait(400);
  const th = page.locator('.sk [role="slider"][aria-label="Softness"]').first(); await th.scrollIntoViewIfNeeded();   // below the fold of a small panel
  const tb = await th.boundingBox(), soft0 = (await V()).soft;
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2); await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(tb.x + tb.width / 2 + i * 14, tb.y + tb.height / 2); await wait(60); }
  const mid = await V(); await page.mouse.up(); await wait(400);
  ok(mid.soft - soft0 > 0.04 && (await ev(() => app.settings.get('stroker.sleeves')?.['closed-long']?.soft)) > soft0, `softness ${soft0} -> ${mid.soft.toFixed(2)} while dragged, stored on release`);
  for (const [name, soft] of [['firm', 0], ['soft', 0.5], ['squishy', 1]]) { await ev((soft) => app.settings.set('stroker.sleeves', { 'closed-long': { soft } }), soft); await solved(); await ev(() => app.player.seek(15450)); await wait(400); await away(); await stage.screenshot({ path: `${OUT}/soft-${name}.png` }); }
  await ev(() => app.settings.set('stroker.sleeves', {})); await fold('Look'); await fold('Sensitivity'); await wait(400); await shot('stroker-edit'); for (const f of ['Sleeve', 'Look', 'Sensitivity']) await fold(f);
  // 9. the flat cutaway, orbiting, and back
  await sk.locator('.views').getByText('Cutaway', { exact: true }).click(); await wait(600); ok((await V()).mode3d === false, 'the flat cutaway'); await shot('stroker-flat');
  await sk.locator('.views').getByText('3/4', { exact: true }).click(); await wait(800);
  const b = await canvasBox(), c0 = (await V()).cam; await page.mouse.move(b.x + 40, b.y + b.h - 40); await page.mouse.down(); for (let i = 1; i <= 8; i++) { await page.mouse.move(b.x + 40 + i * 10, b.y + b.h - 40); await wait(20); } await page.mouse.up(); await wait(400);
  ok(Math.abs((await V()).cam.az - c0.az) > 5 && (await ev(() => app.settings.get('stroker.camUp')?.az != null)), 'orbit, remembered');
  // 10. the strip beside the Machine: the bar by default, the soft sleeve by its menu
  await ev(() => app.settings.set('machine.mode', 'machine')); await wait(1500);
  ok((await page.locator('.sw .track').count()) === 1, 'the Machine\'s strip is the bar');
  await page.locator('.sw canvas').first().click({ button: 'right' }); await wait(300); await page.getByRole('menuitem', { name: 'Show' }).hover(); await wait(300); await page.getByRole('menuitemradio', { name: 'Soft sleeve' }).click(); await wait(1500);
  ok((await page.locator('.sw .ss canvas').count()) === 1, 'the strip as the soft sleeve'); await away(); await page.locator('.mc').first().screenshot({ path: `${OUT}/strip-soft.png` });
  await ev(() => app.settings.set('machine.strokeView', null));
  const f = (r) => `${r.fps} fps, p95 ${r.p95} ms, dropped ${r.dropped}, long tasks ${r.long} (${r.longMs} ms)`;
  console.log('     perf Machine: ' + f(perfMachine)); console.log(`     perf Stroker 3D: ${f(perfStroker)}, its frame work ${perfStroker.cost?.toFixed(2)} ms`);
} catch (e) { fails++; console.log('FAIL', e?.stack || e); await page.screenshot({ path: `${OUT}/fail.png` }).catch(() => {}); }
finally { if (harness) await browser.close(); else await browser.close().catch(() => {}); }
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);

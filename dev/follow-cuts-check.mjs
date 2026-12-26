// dev/follow-cuts-check.mjs -- paw-h7tw7 / paw-yoy51 in YOUR test instance (FAKE_FLOW=real FAKE_PY=<python with the trackers' packages> node dev/test-app.mjs start --rig ...), on a
// clip of block strokes with shots at 0 / 10 / 18 / 26 s: Flow track (the real flow, on the CPU), then in the Shots tab K adds a cut in
// the middle of shot 1, `,` moves it, Delete takes it out, Ctrl+Z / Ctrl+Y walk them. After each the script must be what a Flow track
// on those cuts makes, with no Flow track run.
//   node dev/follow-cuts-check.mjs <clip on the rig> <out dir>
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/follow-cuts-check.mjs <clip on the rig> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 400)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover|Save changes/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const shot = async (n) => { const p = join(resolve(out), `follow-cuts-${n}.png`); await page.screenshot({ path: p }); console.log('     ' + p); };
const plays = () => ev(() => app.liveOf('stroke').script.map((p) => [p.at, Math.round(p.pos)]));
const cuts = () => ev(() => app.doc.shots.slice(1).map((s) => Math.round(s.start_ms)));
/** Settled: no scene of the run waits for its measurement. -> ms it took */
const settled = async () => { const t = Date.now(); await page.waitForFunction(() => !TR.runs.some((r) => r.scenes.some((s) => s.made)), null, { timeout: 60000, polling: 50 }); return Date.now() - t; };
const flow = async () => { await ev(() => TR.flowPass()); await page.waitForFunction(() => !TR.busy, null, { timeout: 120000 }); await wait(300); };
const near = (a, b) => a.length === b.length && a.every(([t, y], i) => t === b[i][0] && Math.abs(y - b[i][1]) <= 1);

try {
  await page.reload();
  await page.waitForFunction(() => window.app?.project && window.__pawDev?.trackingFor, null, { timeout: 60000 });
  const p = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 40 && !(await ev(() => !!(app.doc.media && app.player.ready))); k++) { await wait(500); await answer(); }
  await p.catch(() => {});
  await ev(async () => {
    window.TR = window.__pawDev.trackingFor(app);
    app.devicePreview.toggle(false); app.player.pause();
    app.transact('shots', () => window.__pawDev.setScenes([[0, 10000], [10000, 18000], [18000, 26000], [26000, 34000]].map(([a, b]) => ({ start_ms: a, end_ms: b, tags: ['penetration'], camera: [] }))));
    app.setView({ start: 0, span: 34000 });
    await TR.list();
  });
  await flow();
  const n = await ev(() => TR.runs.length), was = await plays(), at0 = await cuts();
  ok(n === 1 && was.length > 40, `Flow track: ${was.length} points on ${at0.length + 1} shots`);
  await ev(() => { app.setMode('scenes'); app.player.seek(5000, { exact: true }); }); await wait(500);
  await shot('0-tracked');

  const states = [['1-added', 'K'], ['2-moved', ','], ['3-deleted', 'Delete']], seen = [[at0, was]];
  for (const [name, key] of states) {
    await page.locator('body').press(key); await wait(60);
    const at = await cuts(), first = await ev(() => TR.runs[0].scenes.map((s) => Math.round(s.start_ms)));
    const ms = await settled();
    seen.push([at, await plays()]);
    ok(JSON.stringify(at) !== JSON.stringify(seen.at(-2)[0]), `${key}: cuts ${at.join(' ')}`);
    ok(first.length === at.length + 1, `the run's scenes follow at once: ${first.join(' ')} (measured again ${ms} ms later)`);
    await wait(300); await shot(name);
  }
  for (const [k, keys, i] of [['undo', 'Control+z', 2], ['undo', 'Control+z', 1], ['undo', 'Control+z', 0], ['redo', 'Control+y', 1]]) {
    await page.keyboard.press(keys); await wait(100); await settled(); await wait(150);
    ok(JSON.stringify([await cuts(), await plays()]) === JSON.stringify(seen[i]), `${k}: the cuts and the script as they were (${seen[i][0].join(' ')})`);
  }
  ok(await ev(() => TR.runs.length) === 1, 'still the one run');
  // a fresh Flow track on the same cuts
  const mine = await plays();
  await flow();
  const fresh = await plays();
  ok(near(mine, fresh), `a fresh Flow track on these cuts plays the same (${mine.length} / ${fresh.length} points)`);
  ok(!near(mine, was), 'and not what the first one played');
} catch (e) { fails++; console.log('FAIL', e.stack); await shot('error').catch(() => {}); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await browser.close();
process.exit(fails ? 1 : 0);

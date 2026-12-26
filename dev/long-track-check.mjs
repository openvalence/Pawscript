// dev/long-track-check.mjs -- paw-txgrc in YOUR test instance with the REAL sidecar (node dev/test-app.mjs start --rig --real-tracker):
// T on one long uncut shot (generated: strokes that never jump or repeat a picture; its painted groups as JSON [{who, part, poly, t_ms}]), the shaft's SAM beside the
// tracking. The words and the time left while both run, the run that lands (points, shaft, overlay), then Stop once (keeps what is
// tracked, as Stop says) and twice (keeps nothing).
//   node dev/long-track-check.mjs <clip on the app's machine> <groups.json> <out dir> [--stop]     (--stop: only the stops)
import { mkdirSync, readFileSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';
const [clip, gfile, out] = process.argv.slice(2), only = process.argv.includes('--stop');
const groups = JSON.parse(readFileSync(gfile, 'utf8')).map(({ who, part, poly, t_ms }) => ({ name: `${who}_${part}`, who, part, poly, pinned: true, t_ms, source: 'user' }));
mkdirSync(out, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const state = () => ev(() => {
  const tr = __pawDev.trackingFor(app), p = tr.progress;
  return { busy: tr.busy, stage: p.stage || '', done: p.done, total: p.total, text: tr.busy ? tr.progressLabel : '', runs: tr.runs.length };
});
const start = async () => {
  await ev(() => { const v = document.activeElement; v?.blur?.(); });
  await page.keyboard.press('KeyT');
  await page.waitForFunction(() => __pawDev.trackingFor(app).busy === 'track', null, { timeout: 20000 });
};
try {
  await page.waitForFunction(() => window.app?.project && window.__pawDev, null, { timeout: 90000 });
  await ev((p) => { app.project.openVideo(p, { force: true }); }, clip);
  for (let k = 0; k < 6; k++) { await wait(500); await ev(() => { if (app.dialog) app.dialog.resolve('discard'); }); }
  await page.waitForFunction(() => app.doc.media?.durationMs > 59000 && app.player.ready, null, { timeout: 90000 });
  await ev(async (g) => {
    const tr = __pawDev.trackingFor(app); await tr.list();
    app.transact('shot', () => __pawDev.setScenes([{ start_ms: 0, end_ms: Math.floor(app.doc.media.durationMs), tags: ['anal', 'penetration'], groups: g }]));
    tr.selectTracker('tapnext_points');
    app.setMode('track'); app.player.pause(); app.player.seek(g[0].t_ms, { exact: true });
    window.__toasts = []; const t = app.toast.bind(app); app.toast = (m, k, o) => { window.__toasts.push(String(m)); return t(m, k, o); };
  }, groups);
  await wait(1500);
  const n0 = (await state()).runs;
  if (!only) {
    await start();
    const t0 = Date.now(), seen = [];
    for (let s, last = ''; ;) {
      s = await state();
      const line = `${s.stage}|${s.text}`;
      if (line !== last) { seen.push({ t: (Date.now() - t0) / 1000, ...s }); last = line; }
      if (seen.length === 60) await page.screenshot({ path: `${out}/running.png` });
      if (!s.busy || Date.now() - t0 > 900000) break;
      await wait(300);
    }
    const end = seen.at(-1).t, by = {};
    for (const s of seen) (by[s.stage] ||= []).push(`${s.t.toFixed(0)}s ${s.text}`);
    for (const [k, v] of Object.entries(by)) console.log(`  ${k || '(none)'}: ${v.length} texts: ${v.filter((_, i) => i % Math.ceil(v.length / 5) === 0).join(' | ')} || last ${v.at(-1)}`);
    const early = seen.filter((s) => { const m = /(\d+):(\d+) left/.exec(s.text); return m && end - s.t > 15 && +m[1] * 60 + +m[2] < 5; });
    ok(!early.length, `no time left near 0:00 with more than 15 s to go: ${early.slice(0, 3).map((s) => `${s.t.toFixed(0)}s "${s.text}"`).join(', ')}`);
    const pct = seen.filter((s) => s.stage === 'inference').map((s) => s.done / s.total);
    ok(pct.length > 5 && pct.every((x, i) => !i || x >= pct[i - 1]), `"tracking the scene" only goes up (${pct.length} steps, ${pct[0]?.toFixed(3)} to ${pct.at(-1)?.toFixed(3)})`);
    await wait(2500);
    const r = await ev(() => {
      const tr = __pawDev.trackingFor(app), r = tr.runs.at(-1);
      return { runs: tr.runs.length, scenes: r?.scenes?.length, points: r?.points?.at?.length, shaft: JSON.stringify((r?.scenes || []).map((s) => s.shaft)).slice(0, 300), frames: r?.frames?.length ?? r?.overlays?.length ?? null, toasts: window.__toasts.slice(-4) };
    });
    console.log('  ' + JSON.stringify(r));
    ok(r.scenes === 1, `one uncut shot (${r.scenes})`);
    ok(r.runs === n0 + 1 && r.points > 50, `the run is in: ${r.points} points in ${end.toFixed(0)} s`);
    ok(/"source":"sam"/.test(r.shaft), 'its shaft was read from the masks');
    await ev(() => app.player.seek(31000, { exact: true })); await wait(1500);
    const ink = await ev(() => { const c = document.querySelector('[data-testid="video-stage"] canvas.ov'); if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 40; return n; });
    ok(ink > 500, `the overlay is drawn on the frame (${ink} px)`);
    await page.screenshot({ path: `${out}/finished.png` });
  }
  for (const times of [1, 2]) {
    await ev(() => { const tr = __pawDev.trackingFor(app); for (const r of [...tr.runs]) tr.removeRun(r.id); });   // T has nothing new to track beside a finished run
    await wait(800);
    await start();
    await page.waitForFunction(() => { const p = __pawDev.trackingFor(app).progress; return p.stage === 'inference' && p.done / p.total > 0.15; }, null, { timeout: 300000 });
    const t = Date.now();
    await page.keyboard.press('Escape');
    if (times === 2) { await wait(400); await page.keyboard.press('Escape'); }
    await page.waitForFunction(() => !__pawDev.trackingFor(app).busy, null, { timeout: 90000 });
    console.log(`  stop x${times}: over after ${((Date.now() - t) / 1000).toFixed(1)} s, ${JSON.stringify(await ev(() => window.__toasts.slice(-3)))}`);
    await wait(1500);
    const s = await state();
    if (times === 2) ok(s.runs === 0, `Stop twice keeps nothing (${s.runs} runs)`);
    else console.log(`  Stop once: ${s.runs} runs, ends at ${await ev(() => __pawDev.trackingFor(app).runs.at(-1)?.range?.t1 ?? null)}`);
    console.log('STOPPED ' + times); await wait(4000);
  }
} catch (e) { fails++; console.log('FAIL', String(e.message).slice(0, 500)); await page.screenshot({ path: `${out}/fail.png` }).catch(() => {}); }
await browser.close().catch(() => {});
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);

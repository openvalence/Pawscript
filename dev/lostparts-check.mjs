// dev/lostparts-check.mjs -- paw-xe4w "track until more is needed": the "?" where Track lost its parts, in YOUR test instance
// (FAKE_GRID=64 node dev/test-app.mjs start --rig ...; T's grid tracker stubbed to fake.grid), on a generated 4 s one-shot clip
// (dev/groups-hide-check.mjs --make <clip>). A run is put in the store whose penis share drops from 1.5 s to 3 s (the health
// channel Track returns); asserted on what the Shots strip PAINTS and on the store, real CDP pointer:
//  1. the "?" (--warn) is painted at the stretch's middle along the strip's top; hover tip names the part and the why;
//  2. nothing tracks by itself (no job, one run);
//  3. a click: Track tab, the I-O range over the stretch, the playhead on its first frame, painting open;
//  4. a stroke paints the penis there, T tracks: one new run over the stretch only; the "?" is gone (the new run plays there).
//   node dev/lostparts-check.mjs <clip.mp4> <out dir>      (screenshots <out>/lostparts-before.png, lostparts-after.png)
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/lostparts-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const A = 1500, B = 3000;
// the "?": its middle on screen and whether --warn is painted there and on the top line
// (the ring and its "?" below the top line: at a 125 % scale the 1.5 px ring is antialiased, so a box is scanned, not two pixels)
const q = () => ev(() => {
  const L = window.__pawDev.trackingFor(app).lost[0], c = document.querySelector('[data-tl-lane="scenes"] canvas'), r = c.getBoundingClientRect(), d = c.width / c.clientWidth;
  if (!L) return null;
  const probe = document.createElement('canvas').getContext('2d'); probe.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--warn').trim(); probe.fillRect(0, 0, 1, 1);
  const want = probe.getImageData(0, 0, 1, 1).data, ctx = c.getContext('2d'), v = app.view;
  const warn = (x, y) => { const p = ctx.getImageData(Math.round(x * d), Math.round(y * d), 1, 1).data; return Math.abs(p[0] - want[0]) + Math.abs(p[1] - want[1]) + Math.abs(p[2] - want[2]) < 40; };
  const X = (t) => ((t - v.start) / v.span) * c.clientWidth, x = (X(L.t0) + X(L.t1)) / 2;
  return { t0: L.t0, t1: L.t1, parts: L.parts, why: L.why, x: r.x + x, y: r.y + 8, ring: Array.from({ length: 17 * 12 }, (_, i) => [x - 8 + (i % 17), 3 + Math.floor(i / 17)]).some(([px, py]) => warn(px, py)), line: warn(X(L.t0) + 10, 1), before: warn(X(L.t0) - 20, 1) };
});

try {
  await page.waitForFunction(() => window.app && window.__pawDev?.groupsFor, null, { timeout: 30000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  const D = await ev(() => app.durationMs);
  await ev(async ({ D, A, B }) => {
    app.player.pause();
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: D }]);
    for (const [k, v] of [['tracking.groups.snap', false], ['tracking.groups.circle', false], ['tracking.groups.grow', false], ['tracking.groups.brush', 0.04], ['tracking.scenes', 'document']]) app.settings.set(k, v);
    const R = window.__pawDev, tr = R.trackingFor(app);
    const t = Array.from({ length: Math.floor(D / 33.3667) }, (_, k) => Math.round(k * 33.3667)), pairs = (f) => t.map((x) => [x, f(x)]);
    const run = R.makeRun({ n: 1, tracker: { id: 'fake.grid', name: 'Fake grid' }, params: {}, range: { start: 0, end: D }, roi: null,
      result: { samples: pairs((x) => 50 + 40 * Math.sin(x / 300)), points: [{ at: 200, pos: 0 }, { at: 700, pos: 100 }, { at: 1200, pos: 0 }, { at: 3500, pos: 100 }], scenes: [{ start_ms: 0, end_ms: D, sign: 1 }],
        channels: { sem_penis_n: pairs((x) => (x >= A && x < B ? 0 : 0.1)), sem_balls_n: pairs(() => 0.05) } },
      frames: R.newFrames(), runs: [] });
    app.doc.axes = { ...app.doc.axes, stroke: [] };
    tr.runs = [run];
    app.doc.ghosts = [tr.ghostOf(run)];
    app.doc.runRanges = [{ id: 'rr1', run: run.id, t0: 0, t1: D, layer: 0 }];
    tr.selectTracker('fake.grid');
    Object.defineProperty(tr, 'gridTracker', { get: () => tr.trackers.find((x) => x.id === 'fake.grid') });   // T's grid is TAPNext; the fake sidecar has fake.grid
    app.setMode('edit');
    app.setView({ start: 0, span: D });
  }, { D, A, B });
  await wait(800);

  // 1. painted, and its tip
  let m = await q();
  ok(m && m.parts.join() === 'penis' && Math.abs(m.t0 - A) < 40 && Math.abs(m.t1 - B) < 40, `one "?" over the stretch: ${JSON.stringify(m && { t0: m.t0, t1: m.t1, parts: m.parts, why: m.why })}`);
  ok(m?.ring && m?.line && !m?.before, `painted: the "?" ring ${m?.ring}, the top line ${m?.line}, nothing before it ${!m?.before}`);
  await page.mouse.move(m.x, m.y); await wait(500);
  const tip = await ev(() => { const s = document.body.innerText, i = s.indexOf('Penis lost here'); return i < 0 ? '' : s.slice(i, i + 60); });
  ok(/^Penis lost here: click to paint this stretch/.test(tip), `hover tip: "${tip}"`);
  await page.screenshot({ path: `${out}/lostparts-before.png` });

  // 2. nothing tracks by itself
  await wait(1500);
  ok((await ev(() => { const tr = window.__pawDev.trackingFor(app); return [tr.runs.length, !!tr.busy]; })).join() === '1,false', 'nothing tracked by itself');

  // 3. a click
  await page.mouse.click(m.x, m.y); await wait(1000);
  const s3 = await ev(() => ({ mode: app.mode, range: app.doc.range, at: app.player.timeMs, groups: window.__pawDev.groupsFor(app).on }));
  ok(s3.mode === 'track' && s3.groups && Math.abs(s3.range?.t0 - m.t0) < 34 && s3.range?.t1 === m.t1 && Math.abs(s3.at - s3.range.t0) < 2, `a click: Track tab, painting open, the range over the stretch, the playhead on its first frame: ${JSON.stringify(s3)}`);

  // 4. paint the penis there, T
  await ev(() => { const g = window.__pawDev.groupsFor(app); g.setWho('c1'); g.pickPart('penis'); });
  const b = await ev(() => { const r = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.move(b.x + 0.62 * b.w, b.y + 0.4 * b.h); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(b.x + (0.62 + 0.006 * k) * b.w, b.y + (0.4 + 0.004 * k) * b.h);
  await page.mouse.up(); await wait(600);
  const r4 = await ev(() => ({ range: app.doc.range, groups: (app.doc.shots[0].groups || []).map((g) => [g.name, Math.round(g.t_ms)]) }));
  ok(r4.groups.some(([, t]) => Math.abs(t - s3.range.t0) < 2) && r4.range?.t1 === m.t1, `painted on the stretch's first frame, the range kept: ${JSON.stringify(r4)}`);
  await ev(() => { if (window.__pawDev.groupsFor(app).on) app.commands.run('tracking.groups'); });
  await wait(300);
  await ev(() => app.commands.run('track.gridFrame'));
  await page.waitForFunction(() => { const tr = window.__pawDev.trackingFor(app); return tr.runs.length > 1 && !tr.busy; }, null, { timeout: 90000 }).catch(() => {});
  await wait(1000);
  const r5 = await ev(() => { const tr = window.__pawDev.trackingFor(app); return { runs: tr.runs.map((r) => [r.id, r.range.start, r.range.end]), lost: tr.lost.length, plays: (tr.liveOf('stroke')?.spans || []).map((s) => [s.id, s.t0, s.t1]) }; });
  const nr = r5.runs.at(-1);
  ok(r5.runs.length === 2 && Math.abs(nr[1] - m.t0) < 40 && Math.abs(nr[2] - m.t1) < 40, `T tracked only the stretch: ${JSON.stringify(r5.runs)}`);
  ok(r5.lost === 0, `the "?" is gone (the new run plays there): plays ${JSON.stringify(r5.plays)}`);
  await page.screenshot({ path: `${out}/lostparts-after.png` });
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

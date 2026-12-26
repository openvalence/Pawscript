// dev/track-range-check.mjs -- paw-qkji in YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints), on a generated
// clip (dev/make-loop-clip.mjs <clip> --secs 60). The owner: "tracking seems to completely ignore the selected range". Five shots
// (0-10, 10-20, 20-30, 30-40, 40-60 s), one action over all of them (so the run under the
// playhead is the whole video), a Knotting 45-49 s, a free effect 52-56 s. The range is set the ways a person sets it (I / O keys, a
// ruler drag, a click on an action, an effect, a shot, Shift+click a second shot), with and without a
// shot or another item selected first; then T or the Track button. Each case: the span the tracker job was sent (the fake
// sidecar's track request) must equal the range. The grid tracker (TAPNext++) is not in the fake sidecar: the store's gridTracker
// is pointed at the fake whole-frame tracker, so T runs its real path (gridFrame -> track -> runTrack -> job).
//   node dev/track-range-check.mjs <clip.mp4> <out dir>
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/track-range-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
let browser, page;
for (let k = 0; ; k++) { try { ({ browser, page } = await connectTestApp()); break; } catch (e) { if (k > 150) throw e; await new Promise((r) => setTimeout(r, 2000)); } }
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const rows = [];
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const rect = (sel) => ev((s) => { const c = document.querySelector(s); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const ACT = '[data-tl-lane="actions"] canvas', RU = '[data-tl-lane="ruler"] canvas', SC = '[data-tl-lane="scenes"] canvas', FX = '[data-tl-lane="fx"] canvas';
let D = 60000;
const xAt = (b, t) => b.x + (t / D) * b.w;
const fmt = (s) => (s ? `${(s.t0 / 1000).toFixed(1)}-${(s.t1 / 1000).toFixed(1)} s` : 'none');

/** Clear every selection and the range, the playhead at t. */
const reset = (t = 5000) => ev((t) => { app.timelineSel.clear(); app.doc.range = null; app.player.seek(t); }, t);
const seekTo = async (t) => { await ev((t) => app.player.seek(t), t); await wait(250); };
/** Press Track (key T or the button), wait for the job: -> the span of the first track request, the label the button named. */
async function track(how) {
  const label = await ev(() => app.timelineSel.track().label);
  await ev(() => { window.__jobs = []; });
  if (how === 'key') { await page.mouse.move(5, 5); await page.keyboard.press('t'); }
  else await page.click('[data-btn="track"]');
  for (let k = 0; k < 6; k++) { await wait(300); await answer(); }
  await page.waitForFunction(() => window.__jobs.length > 0 && !window.__pawDev.trackingFor(app).busy, null, { timeout: 30000 }).catch(() => {});
  const jobs = await ev(() => window.__jobs);
  return { label, jobs, span: jobs.length ? { t0: Math.min(...jobs.map((j) => j.t0)), t1: Math.max(...jobs.map((j) => j.t1)) } : null, n: jobs.length };
}
async function check(name, how, want) {
  const r = await ev(() => app.doc.range);
  const got = await track(how);
  const same = got.span && want && Math.abs(got.span.t0 - want.t0) <= 40 && Math.abs(got.span.t1 - want.t1) <= 40;
  rows.push([name, fmt(r), fmt(got.span), got.label]);
  if (got.n > 1) console.log('  jobs:', JSON.stringify(got.jobs));
  ok(same, `${name}: range ${fmt(r)}, tracked ${fmt(got.span)} (${got.n} job${got.n === 1 ? '' : 's'}; Track named "${got.label}"), want ${fmt(want)}`);
}
const ruler = async (t0, t1) => {   // a drag on the ruler's band: a new range
  // the band is y >= 16 (ruler.js BAND_Y); the row splitter covers the ruler's last 4 px, and a short timeline squeezes the ruler
  // under its 28 px (areas.js fit: 22 px in Refine with the Tracker row open), so h - 8 can land above the band (a scrub)
  const R = await rect(RU), y = R.y + 17;
  await page.mouse.move(xAt(R, t0), y); await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(xAt(R, t0 + ((t1 - t0) * k) / 8), y); await wait(30); }
  await page.mouse.up(); await wait(300);
};
const clickAt = async (sel, t, dy, mods = []) => { const b = await rect(sel); for (const m of mods) await page.keyboard.down(m); await page.mouse.click(xAt(b, t), b.y + dy); for (const m of mods) await page.keyboard.up(m); await wait(400); };

try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__pawDev.trackingFor(app).trackers.some((x) => x.id === 'fake.none'), null, { timeout: 60000 });
  D = await ev(() => app.durationMs);
  await ev((D) => {
    app.player.pause(); app.setMode('track'); app.settings.set('timeline.actionsExpanded', false); app.setView({ start: 0, span: D });
    app.transact('setup', () => {
      app.doc.marks = []; app.doc.fx = [];
      app.doc.shots = [{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: 20000 }, { start_ms: 20000, end_ms: 30000 },
        { start_ms: 30000, end_ms: 40000 }, { start_ms: 40000, end_ms: D }];
    });
    const pick = (p, t) => app.commands.run('timeline.add.pick', { pick: p, t });
    pick({ type: 'base', tag: 'AN1' }, 0);
    pick({ type: 'mod', tag: 'knotting', t1: 49000 }, 45000);
    app.transact('a free effect', () => { app.doc.fx = [...app.doc.fx, { id: 'fx-free', kind: 'patch', t0: 52000, t1: 56000, params: {} }]; });
    window.__pawDev.tl.openMark = null;
    const T = window.__pawDev.trackingFor(app);
    T.selectTracker('fake.none', false);
    Object.defineProperty(T, 'gridTracker', { get: () => T.trackers.find((x) => x.id === 'fake.none'), configurable: true });
    const job = (T.__job ??= T.job.bind(T));   // once: a second run of this script on the same instance wraps the original
    T.job = (label, req, o) => { if (label === 'track') window.__jobs.push({ t0: req.start_ms, t1: req.end_ms }); return job(label, req, o); };
  }, D);
  await wait(800);
  console.log('marks:', JSON.stringify(await ev(() => app.doc.marks.map((m) => [m.kind, m.tag, m.t0, m.t1 ?? null]))), 'fx:', JSON.stringify(await ev(() => app.doc.fx.map((e) => [e.kind, e.t0, e.t1]))));
  console.log('lanes:', JSON.stringify({ act: await rect(ACT), ru: await rect(RU), sc: await rect(SC), fx: await rect(FX) }));
  await page.screenshot({ path: `${out}/setup.png` });

  // 1. nothing set: the shots under the playhead (the action run: the whole video here)
  await reset(5000);
  await check('no range, nothing selected', 'key', { t0: 0, t1: D });

  // 2. I / O keys, nothing selected
  await reset(5000); await page.mouse.move(5, 5);
  await seekTo(12000); await page.keyboard.press('i'); await seekTo(25000); await page.keyboard.press('o'); await wait(200);
  await check('I/O keys', 'key', { t0: 12000, t1: 25000 });

  // 3. a shot clicked first, then I / O
  await reset(5000);
  await clickAt(SC, 15000, (await rect(SC)).h * 0.75);
  console.log('  shot click ->', JSON.stringify(await ev(() => ({ shots: [...window.__pawDev.tl.shots], range: app.doc.range }))));
  await page.mouse.move(5, 5);
  await seekTo(12000); await page.keyboard.press('i'); await seekTo(25000); await page.keyboard.press('o'); await wait(200);
  await check('shot 2 clicked, then I/O keys', 'key', { t0: 12000, t1: 25000 });

  // 4. a ruler drag, nothing selected; then with a shot selected first
  await reset(5000); await ruler(22000, 33000);
  await check('ruler drag', 'key', { t0: 22000, t1: 33000 });
  await reset(5000); await clickAt(SC, 15000, (await rect(SC)).h * 0.75); await ruler(22000, 33000);
  await check('shot 2 clicked, then ruler drag', 'button', { t0: 22000, t1: 33000 });

  // 5. a click on an action (the Actions row): its span, the playhead on its start; with a shot selected first
  await reset(30000); await clickAt(ACT, 30000, (await rect(ACT)).h / 2);
  await check('action clicked', 'key', { t0: 0, t1: D });
  await reset(5000); await clickAt(SC, 15000, (await rect(SC)).h * 0.75); await clickAt(ACT, 30000, (await rect(ACT)).h / 2);
  await check('shot 2 clicked, then action clicked', 'key', { t0: 0, t1: D });

  // 7. a shot clicked (no range before); Shift+click a second one
  await reset(5000); await clickAt(SC, 25000, SCb.h * 0.75);
  await check('shot 3 clicked', 'key', { t0: 20000, t1: 30000 });
  await reset(5000); await clickAt(SC, 15000, SCb.h * 0.75); await clickAt(SC, 25000, SCb.h * 0.75, ['Shift']);
  await check('shot 2, Shift+click shot 3', 'key', { t0: 10000, t1: 30000 });

  // 8. a click on an effect (the Hand edits row, Refine tab), then the Track button
  await reset(5000); await ev(() => app.setMode('refine')); await wait(600);
  const FXb = await rect(FX);
  if (FXb) {
    await clickAt(FX, 54000, FXb.h / 2);
    console.log('  effect click ->', JSON.stringify(await ev(() => ({ fx: window.__pawDev.tl.fx, range: app.doc.range }))));
    await check('effect clicked (Refine), Track button', 'button', { t0: 52000, t1: 56000 });
  } else console.log('  (no Hand edits row in Refine)');
  // 9. an effect selected, then a ruler drag elsewhere
  if (FXb) {
    await reset(5000); await clickAt(FX, 54000, FXb.h / 2); await ruler(12000, 18000);
    await check('effect clicked, then ruler drag', 'button', { t0: 12000, t1: 18000 });
  }
  await ev(() => app.setMode('track')); await wait(400);
  await page.screenshot({ path: `${out}/end.png` });
} finally {
  console.log('\n| how the range was set | range | tracked | Track named |\n|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.join(' | ')} |`);
  console.log(fails ? `${fails} FAILED` : 'all ok');
  await browser.close().catch(() => {});
  process.exitCode = fails ? 1 : 0;
}

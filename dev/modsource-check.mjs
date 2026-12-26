// dev/modsource-check.mjs -- paw-ck1m: a modifier's Track uses what is already there, headless Edge on dev/shell.html (its own
// vite, random port) over the synthetic clip dev/assets/cfr2997.mp4 (make-clips.sh). The tracker is stubbed in the page (no
// sidecar, no GPU): tr.job records each request and answers with made-up channels.
//   1. a TAPNext run over the scene carries Top penis and balls scale channels; adding a Throbbing over part of it sources
//      the Throbbing from that run in the same action (its src, one toast, no new job), and it acts as tracked;
//   2. no run, the scene's own Top penis and balls painted on 0:03.2: the Throbbing's Track makes its seed from them and
//      tracks in one step (the job's groups are those parts on 3200 ms, the range reaches back to it), one toast;
//   3. nothing painted or tracked: the modifier's menu, Track the penis (pressed), opens the Groups tool to paint, on the playhead's frame, and the toast says why.
//   node dev/modsource-check.mjs     exits 1 on any FAIL
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';

if (!existsSync(new URL('./assets/cfr2997.mp4', import.meta.url))) { console.error('dev/assets/cfr2997.mp4 is missing: bash dev/assets/make-clips.sh'); process.exit(2); }
const port = await new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32', windowsHide: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
// a lane that throws is unmounted by Timeline.svelte's boundary, which only logs it
page.on('console', (m) => { if (m.type() === 'error' && m.text().startsWith('[lane ')) { fails++; console.log('FAIL', m.text().slice(0, 300)); } });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
try {
  for (let k = 0; k < 60; k++) { try { await page.goto(`http://localhost:${port}/dev/shell.html?mode=track&video=/dev/assets/cfr2997.mp4`); break; } catch { await wait(1000); } }
  await page.waitForFunction(() => window.app?.doc?.media, null, { timeout: 60000 });
  await ev(async () => {
    const { trackingFor } = await import('/src/features/tracking/tracking.svelte.js');
    window.__mt = await import('/src/features/tracking/mod-track.js');
    window.__cf = await import('/src/features/timeline/commands-fx.js');
    const tr = trackingFor(app);
    app.doc.axes = { stroke: [] }; app.doc.ghosts = []; app.doc.fx = []; app.doc.marks = [];
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 20000, tags: ['penetration'] }]);
    tr.trackers = [{ id: 'sam2_mask', name: 'SAM 2 mask', roi: 'box', params: [] }, { id: 'tapnext_points', name: 'TAPNext++', roi: 'box_or_points', params: [{ key: 'sem_groups' }] }];
    tr.trackerId = 'tapnext_points'; tr.listed = true;
    window.__jobs = []; window.__toasts = [];
    const toast = app.toast.bind(app);
    app.toast = (m, k, o) => { window.__toasts.push(String(m)); return toast(m, k, o); };
    // a penis / balls that swell every 800 ms (a beat a Throbbing reads)
    const beat = (a, b) => { const out = []; for (let t = a; t < b; t += 40) out.push([t, 1 - 0.2 * Math.max(0, Math.sin((t / 400) * Math.PI))]); return out; };
    tr.job = async (label, req) => {
      window.__jobs.push({ label, tracker: req.tracker, start: req.start_ms, end: req.end_ms, roi: req.roi, groups: (req.groups || []).map((g) => ({ name: g.name, t_ms: g.t_ms, poly: g.poly })) });
      if (label !== 'track') return { canceled: true };
      const ts = []; for (let t = req.start_ms; t < req.end_ms; t += 100) ts.push(t);
      const names = (req.groups || []).map((g) => g.name), parts = names.length ? names : ['c2_penis', 'c2_balls'];
      return { result: { samples: ts.map((t) => [t, 0.5]), points: [], scenes: [{ start_ms: req.start_ms, end_ms: req.end_ms, sign: 1 }], notes: [],
        channels: Object.fromEntries(parts.map((n) => [`sem_${n}_scale`, beat(req.start_ms, req.end_ms)])) } };
    };
    window.__tr = tr;
  });
  await wait(500);

  // ---- 1. a run already tracks Top penis and balls: adding a Throbbing is sourced from it, no job ----
  const run6 = await ev(async () => { const r = await __tr.runTrack(__tr.trackers[1], { start: 0, end: 20000 }, {}, { kind: 'box', x: 0, y: 0, w: 1, h: 1, t_ms: 0 }, [], { check: false, scenes: 'one' }); return r.run ? { id: r.run.id, n: r.run.n, chans: Object.keys(r.run.channels || {}) } : { error: String(r.error) }; });
  ok(!!run6.id && run6.chans.includes('sem_c2_penis_scale'), `the existing run: #${run6.n} with ${JSON.stringify(run6.chans)}`);
  const jobs0 = await ev(() => __jobs.length);
  await ev(() => { __toasts.length = 0; app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag: 'throbbing', t1: 9000 }, t: 5000 }); });
  await wait(300);
  const s1 = await ev(() => { const m = app.doc.fx.find((e) => e.kind === 'throbbing'), by = m && __cf.trackedOf(app).by.get(m.id); return { m, by: by && { run: by.run, ch: by.ch, auto: !!by.auto }, jobs: __jobs.length, toasts: [...__toasts], undo: app.history?.undoLabel }; });
  ok(s1.m?.src?.run === run6.id && /penis/.test(s1.m.src.ch || ''), `added and sourced in one action: src ${JSON.stringify(s1.m?.src)}`);
  ok(s1.jobs === jobs0, `no new run (jobs ${jobs0} -> ${s1.jobs})`);
  ok(s1.by?.run === run6.id && !s1.by.auto, `it acts as tracked by run #${run6.n}: ${JSON.stringify(s1.by)}`);
  ok(s1.toasts.some((t) => new RegExp(`^Throbbing uses run #${run6.n}'s Top penis$`).test(t)), `the toast: ${JSON.stringify(s1.toasts)}`);
  ok(/Throbbing/.test(s1.undo || ''), `one undo step ("${s1.undo}")`);

  // ---- 2. no run; the scene's Top penis and balls painted on 0:03.2: Track seeds from them and tracks in one step ----
  await ev(() => {
    __tr.runs = []; app.doc.ghosts = []; app.doc.runRanges = []; app.doc.fx = []; app.doc.marks = [];
    const G = (name, x) => { const [who, part] = name.split('_'); return { name, who, part, poly: [[x, 0.3], [x + 0.2, 0.3], [x + 0.2, 0.6], [x, 0.6]], t_ms: 3200, source: 'user' }; };
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 20000, tags: ['penetration'], groups: [G('c2_penis', 0.3), G('c2_balls', 0.55), G('c1_hand', 0.05)] }]);
    app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag: 'throbbing', t1: 9000 }, t: 5000 });
  });
  await wait(300);
  const id2 = await ev(() => { const m = app.doc.fx.find((e) => e.kind === 'throbbing'); return m && !m.src ? m.id : null; });
  ok(!!id2, 'no run: the added Throbbing has no source yet');
  await ev(async (id) => { __jobs.length = 0; __toasts.length = 0; await __mt.trackMod(app, id); }, id2);
  await wait(300);
  const s2 = await ev((id) => { const m = app.doc.fx.find((e) => e.id === id), own = __tr.runs.filter((r) => r.mod === id); return { seeds: m.seeds?.map((s) => [s.t_ms, s.groups.map((g) => g.name)]), src: m.src, own: own.map((r) => r.id), jobs: __jobs.filter((j) => j.label === 'track'), toasts: [...__toasts], groupsOn: !!document.querySelector('[data-testid="groups-tools"]') }; }, id2);
  const j = s2.jobs[0];
  ok(s2.jobs.length === 1 && j.tracker === 'sam2_mask', `one SAM job: ${JSON.stringify(s2.jobs.map((x) => x.tracker))}`);
  ok(j && JSON.stringify(j.groups.map((g) => [g.name, g.t_ms])) === '[["c2_penis",3200],["c2_balls",3200]]', `the job carries the painted parts on their frame: ${JSON.stringify(j?.groups.map((g) => [g.name, g.t_ms]))}`);
  ok(j && j.groups[0].poly[0][0] === 0.3 && j.roi?.t_ms === 3200, `with their masks, seeded on 3200 ms (roi ${JSON.stringify(j?.roi)})`);
  ok(j && j.start === 3200 && j.end === 9000, `the run reaches back to the seed frame (${j?.start}-${j?.end})`);
  ok(JSON.stringify(s2.seeds) === '[[3200,["c2_penis","c2_balls"]]]', `its seed is the scene's parts: ${JSON.stringify(s2.seeds)}`);
  ok(s2.own.length === 1 && s2.src?.run === s2.own[0], `its own run, assigned: ${JSON.stringify(s2.src)}`);
  ok(!s2.groupsOn, 'no painting: the Groups tool stays closed');
  ok(s2.toasts.includes('Throbbing tracked from your painted frame at 0:03.2'), `the toast: ${JSON.stringify(s2.toasts)}`);

  // ---- 3. nothing painted or tracked: paint, on the playhead's frame, and the toast says why ----
  await ev(async () => {
    __tr.runs = []; app.doc.ghosts = []; app.doc.runRanges = []; app.doc.fx = []; app.doc.marks = [];
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 20000, tags: ['penetration'] }]);
    app.commands.run('timeline.add.pick', { pick: { type: 'mod', tag: 'throbbing', t1: 9000 }, t: 5000 });
    await app.player.seek(6000, { exact: true });
  });
  await wait(500);
  // its menu's Track the penis, as he presses it
  await ev(() => { __jobs.length = 0; __toasts.length = 0; });
  const rail = await page.locator('[data-tl-lane="actions"]').boundingBox(), vw = await ev(() => app.view);
  await page.mouse.click(rail.x + ((7000 - vw.start) / vw.span) * rail.width, rail.y + rail.height * 0.6, { button: 'right' }); await wait(300);
  await page.locator('[role="menuitem"]', { hasText: /^\s*Pulses from/ }).first().hover().catch(() => {}); await wait(500);
  const prompt = page.locator('[role^="menuitem"]', { hasText: /Track the penis/ });
  ok((await prompt.count()) >= 1, `its menu offers Track the penis (${await prompt.count()} found)`);
  await prompt.first().click({ timeout: 5000 }).catch((e) => ok(false, `pressing it: ${e.message.split('\n')[0]}`));
  await page.waitForFunction(() => !!document.querySelector('[data-testid="groups-tools"]') && Math.abs(app.player.timeMs - 6000) < 40, null, { timeout: 8000 }).catch(() => {});   // a busy machine: the seek and the tool take a moment
  const s3 = await ev(() => ({ jobs: __jobs.length, toasts: [...__toasts], t: app.player.timeMs, tool: !!document.querySelector('[data-testid="groups-tools"]') }));
  ok(s3.jobs === 0, 'no job');
  ok(s3.tool, 'the Groups tool opens to paint');
  ok(Math.abs(s3.t - 6000) < 40, `on the playhead's frame (${s3.t.toFixed(0)} ms)`);
  ok(s3.toasts.some((t) => /^Throbbing: paint the Top penis and Top balls at 0:06\.0 \(the playhead is inside it\), then T tracks it \(SAM\)$/.test(t)), `the toast: ${JSON.stringify(s3.toasts)}`);
} catch (e) {
  fails++; console.log('FAIL', e.message);
} finally {
  await browser.close();
  try { process.platform === 'win32' ? spawnSync('taskkill', ['/T', '/F', '/PID', String(vite.pid)], { windowsHide: true }) : vite.kill(); } catch { /* gone */ }
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

// dev/run-strip-check.mjs -- paw-o3o6t in YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints), on a generated
// clip (node dev/make-index-clip.mjs <out.mp4> 20 30 600) and the fake sidecar (Track as dev/tracklane-check.mjs does). Asserts on what
// is painted:
//   1. the run piece's controls are one row under the run strip; nothing is drawn over the stroke lane's points;
//   2. the lane buttons stand in a column on the left of the lane's header cell;
//   3. a double-click on a run piece shows its controls in the Inspector (nothing over the video);
//   4. Make loop (the toolbar toggle) changes the end of the stroke as drawn, not its start; undo brings it back.
//   node dev/run-strip-check.mjs <clip> [--shot <dir>]
import { resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';
const argv = process.argv.slice(2), clip = argv[0], shots = argv.includes('--shot') ? argv[argv.indexOf('--shot') + 1] : null;
if (!clip) { console.error('usage: node dev/run-strip-check.mjs <clip> [--shot dir]'); process.exit(2); }
const { browser: b, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });

try {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.reload(); await page.waitForFunction(() => window.app?.project, null, { timeout: 30000 }); await wait(1500);
  for (let k = 0; k < 3; k++) {
    await ev(async (p) => {
      clearInterval(window.__noRecover);
      window.__noRecover = setInterval(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : /changed outside/.test(t) ? 'project' : /Save changes/.test(t) ? 'discard' : 'cancel'); }, 100);
      app.settings.set('lanes.hoverScrub', false);
      await app.project.openVideo(p, { force: true });
    }, resolve(clip));
    if (await page.waitForFunction(() => app.doc.media && (app.player.error || (app.player.ready && app.player.vw > 0)), null, { timeout: 20000 }).then(() => true, () => false)) break;
  }
  await wait(800);
  await ev(() => {
    app.transact('check shots', () => { window.__pawDev.setScenes([{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: Math.round(app.durationMs) }]); app.doc.axes.stroke = []; });
    const tr = window.__pawDev.trackingFor(app); tr.runs = []; app.doc.ghosts = []; tr.select('');
    app.setMode('track'); app.player.pause(); app.player.seek(4000);
    app.layout.reset();
    app.setView({ start: 0, span: app.durationMs });
  });
  // a run over shot 1 (built here, as dev/run-editor-check.mjs does: the fake sidecar has no point tracker)
  await ev(() => {
    const P = window.__pawDev, tr = P.trackingFor(app), ts = Array.from({ length: 300 }, (_, i) => Math.round((i * 1000) / 30));
    const ch = { proj: ts.map((t) => [t, 0.5 + 0.45 * Math.sin(t / 160)]) };
    const run = P.makeRun({ n: 1, tracker: { id: 'cotracker_points', name: 'CoTracker3' }, params: {}, range: { start: 0, end: 10000 }, roi: null,
      result: { samples: ch.proj, points: [{ at: 100, pos: 0 }, { at: 9000, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 10000, sign: 1 }], channels: ch, notes: [] }, frames: P.newFrames(), runs: [] });
    run.points = run.points0 = P.pointsFromChannel(run, 'proj');
    tr.runs = [run];
    app.doc.runRanges = [{ id: 'rr1', run: run.id, t0: 0, t1: 10000, layer: 0 }];
    app.doc.ghosts = [...(app.doc.ghosts || []), tr.ghostOf(run)];
    tr.select(run.id);
  });
  await wait(1200);
  // his points over shot 2, ending mid-stroke (a stub at the end): what Make loop joins to the start
  await ev(() => {
    const D = Math.round(app.durationMs), pts = [];
    for (let t = 10000, k = 0; t < D - 300; t += 400) pts.push({ at: t, pos: k++ % 2 ? 95 : 5 });
    pts.push({ at: D - 120, pos: 45 });
    app.transact('check points', () => { app.doc.axes.stroke = pts; app.doc.range = null; });
    window.__pawDev.trackingFor(app).rangeSel = '';
    app.player.seek(4000);
  });
  await page.mouse.move(2, 2); await wait(900);

  // ---- 1. the control row under the run strip; nothing over the points ----
  const lay = await ev(() => {
    const R = (el) => { const r = el?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right } : null; };
    const lane = document.querySelector('.lrow[aria-label="stroke lane"] [data-tracklane]'), strip = document.querySelector('[data-testid="run-strip"]'), row = document.querySelector('[data-testid="run-controls"]');
    const edge = document.querySelector('[data-testid="lane-edge"]'), cv = lane?.querySelector('canvas');
    const plot = cv && edge ? { x0: R(cv).x, x1: R(cv).r, y0: R(cv).y, y1: R(edge).y } : null;
    let over = [];
    if (plot) for (let i = 1; i < 30; i++) for (let j = 1; j < 8; j++) {
      const x = plot.x0 + ((plot.x1 - plot.x0) * i) / 30, y = plot.y0 + ((plot.y1 - plot.y0) * j) / 8, el = document.elementFromPoint(x, y);
      if (el?.closest('.k-runbar, [data-testid="run-controls"], [data-testid="run-tray"], .pick')) over.push(`${Math.round(x)},${Math.round(y)} ${el.className}`);
    }
    const dock = row?.closest('[data-testid="dock-home"]');   // the row sits in its 30 px dock row (DockSlot: grip, then the controls)
    return { strip: R(strip), row: R(dock || row), lane: R(lane), plot, over, label: row?.querySelector('[data-testid="run-controls-label"]')?.textContent || '', groups: [...(row?.querySelectorAll(':scope > .g') || [])].map((g) => g.dataset.group),
      color: row && getComputedStyle(row.querySelector('[data-testid="run-controls-label"]') || row).color, tray: !!document.querySelector('[data-testid="run-tray"]'), lband: !!document.querySelector('.lband'),
      cur: !!document.querySelector('[data-testid="run-range"].cur, .rg.cur') };
  });
  ok(!!lay.row && !!lay.strip && lay.row.y >= lay.strip.b - 1 && lay.row.y >= lay.plot.y1 && lay.row.x >= lay.lane.x - 1 && Math.abs(lay.row.h - 30) < 2, `the control row (a 30 px dock row) is under the run strip and the lane's points (plot bottom ${lay.plot?.y1}, strip bottom ${lay.strip?.b}, row top ${lay.row?.y}, ${lay.row?.h} px high)`);
  ok(/^#\d+ · shot 1$/.test(lay.label.trim()) && ['src', 'pair', 'vs', 'where', 'size'].every((k) => lay.groups.includes(k)), `it starts with the piece's label "${lay.label}" (${lay.color}) and holds the run's controls: ${lay.groups.join(' ')}`);
  ok(lay.cur, 'the piece it acts on is outlined on the run strip');
  ok(!lay.tray && !lay.lband && lay.over.length === 0, `nothing drawn over the stroke lane's points (${lay.over.length} hits${lay.over.length ? ': ' + lay.over.slice(0, 3).join(' | ') : ''}); no tray, no band`);
  const h0 = lay.row.h;
  await ev(() => app.player.seek(15000)); await wait(500);
  const none = await ev(() => { const r = document.querySelector('[data-testid="run-controls"]'), d = r?.closest('[data-testid="dock-home"]') || r; return { h: d?.getBoundingClientRect().height, text: r?.innerText.trim() }; });
  ok(Math.abs(none.h - h0) < 1 && /No run plays/.test(none.text), `no run at the playhead: the dock row keeps its height (${h0} -> ${none.h} px) and says so: "${none.text}"`);
  await ev(() => app.player.seek(4000)); await wait(400);
  if (shots) await page.screenshot({ path: `${shots}/run-strip-row.png` });

  // ---- 2. the lane buttons in a column on the left ----
  const head = page.locator('.lrow[aria-label="stroke lane"] .lhead').first();
  await head.hover(); await wait(300);
  const btns = await ev(() => {
    const cell = document.querySelector('.lrow[aria-label="stroke lane"] .lhead'), c = cell.getBoundingClientRect();
    const bs = [...cell.querySelectorAll('.btns button')].map((x) => { const r = x.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), vis: getComputedStyle(x).visibility, label: x.getAttribute('aria-label') }; });
    const name = cell.querySelector('.name')?.getBoundingClientRect();
    return { cell: { l: c.left, r: c.right, w: c.width }, nameB: name?.bottom, bs };
  });
  const lefts = new Set(btns.bs.map((x) => x.l)), tops = btns.bs.map((x) => x.t);
  ok(btns.bs.length >= 3 && lefts.size === 1 && tops.every((t, i) => !i || t > tops[i - 1]) && btns.bs[0].l < btns.cell.l + btns.cell.w / 2 && btns.bs[0].t >= btns.nameB - 1 && btns.bs.every((x) => x.vis === 'visible'),
    `the lane buttons stand in a column on the left under the name: ${btns.bs.map((x) => `${x.label}@${x.l},${x.t}`).join(' ')}`);
  if (shots) await page.screenshot({ path: `${shots}/run-strip-header.png`, clip: { x: 0, y: btns.bs[0]?.t - 60 || 0, width: 400, height: 260 } });
  // a lane too short for the column: a row again, and no button outside its own header cell (never over the next lane)
  await ev(() => { app.commands.run('lanes.addAxis', { axis: 'twist' }); const l = app.settings.get('lanes.layout') || {}; app.settings.set('lanes.layout', { ...l, h: { ...(l.h || {}), twist: 40 } }); });
  await wait(600);
  await page.locator('.lrow[aria-label="twist lane"] .lhead').first().hover(); await wait(300);
  const short = await ev(() => {
    const out = {};
    for (const ax of ['stroke', 'twist']) {
      const cell = document.querySelector(`.lrow[aria-label="${ax} lane"] .lhead`), c = cell?.getBoundingClientRect();
      const bs = [...(cell?.querySelectorAll('.btns button') || [])].map((x) => x.getBoundingClientRect());
      out[ax] = { h: Math.round(c?.height || 0), rows: new Set(bs.map((r) => Math.round(r.top))).size, n: bs.length, inside: bs.every((r) => r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5), fits: bs.every((r) => r.left >= c.left - 0.5 && r.right <= c.right + 0.5) };
    }
    return out;
  });
  ok(short.twist?.n >= 3 && short.twist.rows === 1 && short.twist.inside && short.twist.fits && short.stroke.inside, `a ${short.twist?.h} px lane: its buttons in one row inside its cell; every button inside its own cell (${JSON.stringify(short)})`);
  if (shots) await page.screenshot({ path: `${shots}/run-strip-short-lane.png` });
  await ev(() => { app.commands.run('lanes.removeAxis', { axis: 'twist' }); }); await wait(400);

  // ---- 3. a double-click on a run piece shows its controls in the Inspector ----
  ok(!(await ev(() => !!document.querySelector('.insp[data-kind="run"]'))), 'no run piece in the Inspector before');
  const body = page.locator('[data-testid="run-range"] .body').first(), bb = await body.boundingBox();
  await page.mouse.dblclick(bb.x + Math.min(bb.width / 2, 120), bb.y + bb.height / 2); await wait(700);
  const ed = await ev(() => { const e = document.querySelector('.insp[data-kind="run"] [data-testid="run-editor"]'), r = e?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height), groups: [...e.querySelectorAll('.g')].map((g) => g.dataset.group), inset: app.player.inset } : null; });
  ok(!!ed && ed.w > 100 && ed.h > 100 && ed.groups.includes('src') && !ed.inset, `the double-click shows the piece's controls in the Inspector, nothing over the video (${JSON.stringify(ed)})`);
  if (shots) await page.screenshot({ path: `${shots}/run-strip-editor.png` });
  await ev(() => app.timelineSel.clear()); await wait(400);

  // ---- 4. Make loop changes the end of the stroke as drawn ----
  await ev(() => { app.player.seek(app.durationMs / 2); app.setView({ start: 0, span: app.durationMs }); }); await page.mouse.move(2, 2); await wait(800);
  const plot = await ev(() => { const cv = document.querySelector('.lrow[aria-label="stroke lane"] [data-tracklane] canvas'), e = document.querySelector('[data-testid="lane-edge"]'), r = cv.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: e.getBoundingClientRect().y - r.y }; });
  const D = await ev(() => app.durationMs), xOf = (t) => plot.x + (plot.w * t) / D;
  const clipOf = (t0, t1) => ({ x: Math.round(xOf(t0)), y: Math.round(plot.y) + 3, width: Math.round(xOf(t1) - xOf(t0)), height: Math.round(plot.h) - 6 });   // inside the plot: not the lane's top hairline (its hover shade)
  const once = async () => ({ end: await page.screenshot({ clip: clipOf(D - 2500, D - 20) }), start: await page.screenshot({ clip: clipOf(200, 2500) }) });
  const shoot = async () => {   // the picture once it has settled (a recompose can land a few frames later): two equal shots in a row
    let prev = await once();
    for (let k = 0; k < 20; k++) { await wait(300); const cur = await once(); if (cur.end.equals(prev.end) && cur.start.equals(prev.start)) return cur; prev = cur; }
    return prev;
  };
  const before = await shoot();
  const btn = page.locator('[data-testid="make-loop"]');
  ok((await btn.count()) === 1 && (await btn.getAttribute('aria-pressed')) === 'false', 'Make loop is in the toolbar, off');
  await btn.click(); await page.mouse.move(2, 2); await wait(900);
  const after = await shoot();
  const st = await ev(() => ({ loop: !!app.doc.finish?.loop, pressed: document.querySelector('[data-testid="make-loop"]').getAttribute('aria-pressed') }));
  ok(st.loop && st.pressed === 'true', `on: saved in the project's finish (${JSON.stringify(st)})`);
  ok(!after.end.equals(before.end), 'the end of the stroke is drawn differently (it runs into the start)');
  if (shots) { const { writeFileSync } = await import('node:fs'); writeFileSync(`${shots}/start-before.png`, before.start); writeFileSync(`${shots}/start-after.png`, after.start); writeFileSync(`${shots}/end-before.png`, before.end); writeFileSync(`${shots}/end-after.png`, after.end); }
  ok(after.start.equals(before.start), 'its start (the first strokes) is drawn the same');
  if (shots) { await page.screenshot({ path: `${shots}/run-strip-loop.png` }); }
  await ev(() => app.undo()); await page.mouse.move(2, 2); await wait(900);
  const undone = await shoot();
  if (shots) { const { writeFileSync } = await import('node:fs'); writeFileSync(`${shots}/end-undone.png`, undone.end); }
  const u = await ev(() => ({ loop: !!app.doc.finish?.loop, pressed: document.querySelector('[data-testid="make-loop"]').getAttribute('aria-pressed') }));
  ok(!u.loop && u.pressed === 'false' && undone.end.equals(before.end), `undo: off again, the end drawn as before (${JSON.stringify(u)}, end same as before: ${undone.end.equals(before.end)}, same as on: ${undone.end.equals(after.end)})`);
} catch (e) {
  fails++; console.log('FAIL', e.stack || e);
} finally {
  console.log(fails ? `${fails} FAILED` : 'all ok');
  await b.close().catch(() => {});
  process.exit(fails ? 1 : 0);
}

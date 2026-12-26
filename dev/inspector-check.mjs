// dev/inspector-check.mjs -- paw-igadz in YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env it prints), on a generated
// clip (node dev/make-index-clip.mjs <out.mp4> 20 30 600). Clicks each kind in the timeline and asserts on the painted Inspector:
//   a shot (its menu's items, Track this shot, its numbers), an action (its mode), an effect (its curve editor), a run piece (its facts
//   and every control of the shot; again by a double-click; the video keeps its full width; with the playhead in another shot, Detail
//   and the direction still act on the piece's shot), a cut (both sides, its Join), nothing (the
//   project: length, scripted share, the counts that select). A screenshot of the Inspector for each.
//   node dev/inspector-check.mjs <clip> [--shot <dir>]
import { resolve, join } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';
const argv = process.argv.slice(2), clip = argv[0], shots = argv.includes('--shot') ? argv[argv.indexOf('--shot') + 1] : null;
if (!clip) { console.error('usage: node dev/inspector-check.mjs <clip> [--shot dir]'); process.exit(2); }
const { browser: b, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });

/** What the Inspector paints: its kind, its text, whether its middle is on top (not covered), the stage's width and the player inset. */
const painted = () => ev(() => {
  const e = document.querySelector('.insp'), r = e?.getBoundingClientRect(), st = document.querySelector('[data-testid="video-stage"]')?.getBoundingClientRect();
  const hit = r && r.width > 0 && r.height > 0 ? document.elementFromPoint(r.x + Math.min(r.width / 2, 120), r.y + 12) : null;
  return { kind: e?.dataset.kind ?? null, text: (e?.innerText || '').replace(/\s+/g, ' ').trim(), seen: !!hit && e.contains(hit), w: Math.round(r?.width || 0), h: Math.round(r?.height || 0),
    stageW: Math.round(st?.width || 0), inset: app.player.inset ? { ...app.player.inset } : null,
    testids: [...(e?.querySelectorAll('[data-testid]') || [])].map((x) => x.dataset.testid) };
});
const snap = async (name) => {
  if (!shots) return;
  const r = await ev(() => { const p = document.querySelector('.insp')?.closest('.panel-body, [role="tabpanel"], section') || document.querySelector('.insp'); const q = p?.getBoundingClientRect(); return q && q.width > 0 ? { x: q.x, y: q.y, width: q.width, height: Math.min(q.height, 1080 - q.y) } : null; });
  await page.screenshot({ path: join(shots, `inspector-${name}.png`), ...(r ? { clip: r } : {}) });
};
const lane = (l) => ev((l) => { const c = document.querySelector(`[data-tl-lane="${l}"] canvas`); const r = c?.getBoundingClientRect(); return r && r.width > 0 ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; }, l);
const xOf = async (bx, t) => { const v = await ev(() => ({ s: app.view.start, sp: app.view.span })); return bx.x + ((t - v.s) / v.sp) * bx.w; };
const clickLane = async (l, t, opt = {}) => {   // a hover first (a lane finds a cut or an end on a move); opt.y = the height in the lane, 0-1
  const bx = await lane(l); if (!bx) return false;
  const x = await xOf(bx, t), y = bx.y + bx.h * (opt.y ?? 0.5);
  const { y: _, ...o } = opt; await page.mouse.move(x, y); await wait(250); await page.mouse.click(x, y, o); await wait(500); return true;
};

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
  // two shots (a cut at 10 s), his points over both, an action, an effect, a run over shot 1
  await ev(() => {
    const D = Math.round(app.durationMs), pts = [];
    for (let t = 200, k = 0; t < D - 300; t += 400) pts.push({ at: t, pos: k++ % 2 ? 95 : 5 });
    pts.splice(10, 0, { at: pts[9].at + 30, pos: 50 });   // one move far too fast for any device
    app.transact('check setup', () => {
      window.__pawDev.setScenes([{ start_ms: 0, end_ms: 10000 }, { start_ms: 10000, end_ms: D }]);
      app.doc.axes.stroke = pts;
      app.doc.marks = [{ id: 'mk1', kind: 'second', tag: 'thigh', t0: 2000, t1: 6000, mode: 'blend' }, { id: 'mk2', kind: 'mod', tag: 'shape', t0: 12000, t1: 16000, mode: 'blend' }];
      app.doc.fx = [{ id: 'fxk1', kind: 'shape', t0: 12000, t1: 16000, on: 'mk2', params: {} }];
    });
    const P = window.__pawDev, tr = P.trackingFor(app), ts = Array.from({ length: 300 }, (_, i) => Math.round((i * 1000) / 30));
    const ch = { proj: ts.map((t) => [t, 0.5 + 0.45 * Math.sin(t / 160)]) };
    const run = P.makeRun({ n: 1, tracker: { id: 'cotracker_points', name: 'CoTracker3' }, params: { box_points: 256 }, range: { start: 0, end: 10000 }, roi: null,
      result: { samples: ch.proj, points: [{ at: 100, pos: 0 }, { at: 9000, pos: 100 }], scenes: [{ start_ms: 0, end_ms: 10000, sign: 1 }], channels: ch, notes: [] }, frames: P.newFrames(), runs: [] });
    run.points = run.points0 = P.pointsFromChannel(run, 'proj');
    tr.runs = [run]; tr.rangeSel = '';
    app.doc.runRanges = [{ id: 'rr1', run: run.id, t0: 0, t1: 10000, layer: 0 }];
    app.doc.ghosts = [tr.ghostOf(run)];
    app.timelineSel.clear();
    app.setMode('track'); app.player.pause(); app.player.seek(4000);
    app.layout.reset();
    app.showPanel('timeline.inspector');
    app.setView({ start: 0, span: app.durationMs });
  });
  await page.mouse.move(2, 2); await wait(1500);
  const stage0 = (await painted()).stageW;

  // ---- nothing selected: the project ----
  const p0 = await painted();
  ok(p0.kind === 'project' && p0.seen && /\d+ strokes/.test(p0.text) && /% scripted/.test(p0.text) && p0.testids.includes('insp-unreachable'),
    `nothing selected: the project's numbers, scripted share and the too-fast count ("${p0.text.slice(0, 160)}")`);
  await snap('nothing');
  await page.click('.insp [data-testid="insp-unreachable"]'); await wait(300);
  const selN = await ev(() => app.doc.selection.ats.size);
  ok(selN > 0, `a click on the too-fast count selects those points (${selN})`);
  await page.keyboard.press('Escape'); await wait(200);

  // ---- a shot ----
  await clickLane('scenes', 5000);
  const ps = await painted();
  ok(ps.kind === 'scene' && ps.seen && /Shot 1/.test(ps.text) && ps.testids.includes('insp-shot-controls') && ps.testids.includes('insp-track-shot') && /Fusion track/.test(ps.text) && /Static/.test(ps.text) && /X-ray/.test(ps.text),
    `a shot: its span, its menu's items, Track and what it tracks ("${ps.text.slice(0, 200)}")`);
  await snap('shot');
  const h0 = await ev(() => app._history.index);
  await page.click('.insp [data-testid="insp-shot-controls"] [data-item="type-static"]'); await wait(300);
  ok((await ev(() => [app.doc.shots[0].type, app._history.index])).join() === ['static', h0 + 1].join(), 'Static in the Inspector sets the shot\'s type, one undo step');
  await ev(() => app.undo()); await wait(200);

  // ---- an action ----
  await clickLane('actions', 4000);
  const pa = await painted();
  ok(pa.kind === 'mark' && pa.seen && /Blend/.test(pa.text) && /Override/.test(pa.text) && pa.testids.includes('insp-mark-kind'), `an action: its kind and its mode ("${pa.text.slice(0, 200)}")`);
  await snap('action');
  await page.click('.insp [data-item="override"], .insp button:has-text("Override")'); await wait(300);
  ok((await ev(() => app.doc.marks.find((m) => m.id === 'mk1')?.mode)) === 'override', 'Override in the Inspector sets the action\'s mode');
  await ev(() => app.undo()); await wait(200);

  // ---- a modifier (a Reshape, on the Actions row in every tab) ----
  await ev(() => { app.timelineSel.clear(); app.setMode('refine'); }); await wait(1200); await ev(() => app.showPanel('timeline.inspector')); await wait(300);
  const fxOk = await clickLane('actions', 14000, { y: 0.6 });
  const pf = await painted();
  ok(fxOk && pf.seen && pf.testids.includes('insp-numbers') && /Reshape/.test(pf.text), `an effect: its curve editor and its numbers ("${pf.text.slice(0, 200)}")`);
  await snap('effect');
  await ev(() => { app.timelineSel.clear(); app.setMode('track'); }); await wait(1200); await ev(() => app.showPanel('timeline.inspector')); await wait(300);

  // ---- a run piece: a click, then a double-click ----
  await page.click('[data-testid="run-range"] .body', { force: true }); await wait(600);
  const pr = await painted();
  ok(pr.kind === 'run' && pr.seen && pr.testids.includes('insp-run-facts') && /256 points/.test(pr.text) && pr.testids.includes('run-editor'), `a run piece: tracker, points, source, then its controls ("${pr.text.slice(0, 220)}")`);
  await snap('run-piece');
  await ev(() => app.timelineSel.clear()); await wait(300);
  await page.dblclick('[data-testid="run-range"] .body', { force: true }); await wait(800);
  const pd = await painted();
  const groups = await ev(() => [...document.querySelectorAll('.insp [data-testid="run-bar"] > .g')].map((g) => g.dataset.group));
  ok(pd.kind === 'run' && ['src', 'pair', 'vs', 'where', 'size'].every((k) => groups.includes(k)) && pd.testids.includes('derive-strip'),
    `a double-click: every control of the shot in the Inspector, Adjust unfolded for the piece's shot with the playhead in another (${groups.join(', ')}; ${pd.kind}: ${pd.testids.join(' ')})`);
  ok(!pd.inset && pd.stageW === stage0 && stage0 > 0, `the video keeps its full width with a piece selected (${stage0} -> ${pd.stageW} px, inset ${JSON.stringify(pd.inset)})`);
  await snap('run-piece-dblclick');
  // the playhead in shot 2 (no run plays there): Detail and the direction still act on the piece's shot 1
  await ev(() => app.player.seek(15000)); await page.mouse.move(2, 2); await wait(600);
  const at2 = await ev(() => { const tr = window.__pawDev.trackingFor(app), pol = document.querySelector('.insp [data-testid="run-polarity"]');
    return { cur: tr.currentScene, edit: tr.editScene, detail: !!document.querySelector('.insp [data-testid="detail-chip"]'), pol: pol ? !pol.disabled : false, flips: [...(tr.runs[0]?.flips || [])] }; });
  ok(at2.cur === 1 && at2.edit === 0 && at2.detail && at2.pol, `the playhead in shot 2: Detail and the direction are the piece's shot 1's (${JSON.stringify(at2)})`);
  await page.click('.insp [data-testid="run-polarity"]'); await wait(400);
  const fl = await ev(() => [...(window.__pawDev.trackingFor(app).runs[0]?.flips || [])]);
  ok(fl.includes(0) && !at2.flips.includes(0), `the direction button flips #1's shot 1, not the playhead's (${JSON.stringify(fl)})`);
  await page.click('.insp [data-testid="run-polarity"]'); await wait(400);   // back (flips are not undo steps)
  await snap('run-piece-playhead-elsewhere');
  await page.keyboard.press('Escape'); await wait(300);
  if ((await painted()).kind === 'run') await ev(() => app.timelineSel.clear());
  await wait(300);

  // ---- a cut ----
  await ev(() => { app.timelineSel.clear(); app.doc.range = null; app.setView({ start: 0, span: app.durationMs }); }); await page.mouse.move(2, 2); await wait(500);   // the effect's I-O range off
  await clickLane('scenes', 10000);   // on the Shots row the cut line takes the press (the cursor turns col-resize)
  const pc = await painted();
  ok(pc?.kind === 'cut' && pc.seen && pc.testids.includes('insp-cut-sides') && pc.testids.includes('insp-cut-join') && /Plays .*(on both sides| before, .* after)/.test(pc.text), `a cut: both sides and its Join ("${pc?.text.slice(0, 200)}")`);
  await snap('cut');

  // ---- nothing again ----
  await ev(() => app.timelineSel.clear()); await wait(400);
  const pn = await painted();
  ok(pn.kind === 'project' && pn.seen, 'cleared: the project again');
} catch (e) { fails++; console.log('FAIL ' + (e?.stack || e)); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await b.close();
process.exit(fails ? 1 : 0);

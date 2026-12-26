// timeline-check.mjs -- headless: the timeline rows (Actions, Shots) on a synthetic clip, a project with
// marks (an Orgasm modifier among them), a POV shot with a tilt and a defocus, a cutaway, a swaying shot with a pan from its start (the pan inset
// carries the shot's number and chip), a timing cutaway, an untyped shot with a detected POV (its chip muted) and a defocus at
// its start too narrow for the number (the label goes after it); screenshots of the rows
// collapsed and with the Actions row expanded (Task 3.5). Synthetic clip dev/assets/cfr2997.mp4 (bash dev/assets/make-clips.sh).
//   node dev/timeline-check.mjs [outDir]
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chromium } from 'playwright';
const out = process.argv[2] || '.';
const port = await new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', shell: process.platform === 'win32', windowsHide: true, env: { ...process.env, VITE_TEST_ID: 'timeline' } });
let fails = 0, browser = null, page = null;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
/** The two rows' box (Actions top to Shots bottom), padded. */
const rowsClip = () => ev(() => {
  const r = ['timeline.actions', 'timeline.scenes'].map((id) => document.querySelector(`[data-row="${id}"]`)?.getBoundingClientRect());
  return r[0] && r[1] ? { x: 0, y: Math.max(0, r[0].top - 4), width: innerWidth, height: r[1].bottom - r[0].top + 8 } : null;
});
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true });   // inside the try: vite dies whatever fails
  page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
  for (let k = 0; k < 60; k++) { try { await page.goto(`http://localhost:${port}/dev/shell.html?mode=track&video=/dev/assets/cfr2997.mp4`); break; } catch { await wait(1000); } }
  await page.waitForFunction(() => window.app?.doc?.media, null, { timeout: 60000 });
  await ev(() => {
    app.settings.set('timeline.hiddenKinds', []);
    app.settings.set('timeline.actionsExpanded', false);
    app.doc.shots = [
      { start_ms: 0, end_ms: 20000, type: 'povTop' },
      { start_ms: 20000, end_ms: 28000, cutaway: 'scene' },
      { start_ms: 28000, end_ms: 45000, type: 'moving' },
      { start_ms: 45000, end_ms: 52000, cutaway: 'timing' },
      { start_ms: 52000, end_ms: 60000, camera: [{ kind: 'pov', t0: 52000, t1: 60000 }] },
    ];
    app.doc.marks = [
      { id: 'b1', kind: 'base', tag: 'presenting', t0: 0 },
      { id: 'b2', kind: 'base', tag: 'AN1', t0: 10000 },
      { id: 's1', kind: 'second', tag: 'thigh', t0: 33000, t1: 38000, mode: 'blend' },
      { id: 'mo1', kind: 'moment', tag: 'spurt', t0: 50000 },
      { id: 'mo2', kind: 'mod', tag: 'orgasm', t0: 50000, t1: 60000, mode: 'blend' },
    ];
    app.setView({ start: 0, span: 60000 });
  });
  await wait(800);
  const st = await ev(async () => {
    const { shotInsets } = await import('/src/features/timeline/shot-insets.js');
    const el = document.querySelector('[data-row="timeline.scenes"]');
    return { shots: app.doc.shots.length, rowH: el?.getBoundingClientRect().height ?? 0, insets: shotInsets(app.doc.shots, { view: app.view, w: 1000, h: 44 }).map((q) => q.label) };
  });
  ok(st.shots === 5, `five shots stored (${st.shots})`);
  ok(st.rowH >= 30, `the Shots row is on the track tab (${st.rowH} px)`);
  ok(['Bridged', 'Tracked'].every((l) => st.insets.includes(l)), `the insets: ${st.insets.join(', ')}`);
  const c1 = await rowsClip();
  ok(!!c1, 'the three rows are on the page');
  await page.screenshot({ path: join(out, 'task-3.5-rows-collapsed.png'), ...(c1 ? { clip: c1 } : {}) });
  await ev(() => app.settings.set('timeline.actionsExpanded', true));
  await wait(600);
  const c2 = await rowsClip();
  await page.screenshot({ path: join(out, 'task-3.5-rows-expanded.png'), ...(c2 ? { clip: c2 } : {}) });
  await ev(() => { app.settings.set('timeline.hiddenKinds', []); app.settings.set('timeline.actionsExpanded', false); });
  await page.screenshot({ path: join(out, 'task-3.5-page.png') });

  // Task 4.7, paw-5r5s: a tie brings its knot's handles onto the stroke lane (ModHandles: window.__modHandles, in its layer's px);
  // a drag on one writes the effect's params only
  const box = (sel) => ev((s) => { const c = document.querySelector(s); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
  const lane = () => box('[data-tl-lane="actions"] canvas'), mods = () => box('canvas.mods');
  await ev(() => app.commands.run('timeline.add.pick', { pick: { type: 'moment', tag: 'tie' }, t: 30000 }));
  await wait(600);
  const k0 = await ev(() => { const m = app.doc.marks.find((q) => q.tag === 'tie'), e = app.doc.fx.find((q) => q.on === m?.id); return { m, e, h: window.__modHandles }; });
  ok(!!k0.e && k0.h?.sel === k0.e.id, `the tie's knot is shown on the stroke lane (${k0.h?.sel})`);
  const ids = (k0.h?.at || []).map((q) => q.id);
  ok(['popAt', 'knotIn', 'press', 'knotOut'].every((id) => ids.includes(id)) && !ids.includes('t0') && !ids.includes('t1'), `its handles, no span edges: ${ids.join(', ')}`);
  const L = await lane(), M = await mods(), hp = k0.h?.at.find((q) => q.id === 'press');
  ok(!!M, 'the stroke lane has the handles layer');
  if (hp && M) {
    await page.mouse.move(M.x + hp.x, M.y + hp.y); await page.mouse.down();
    for (let k = 1; k <= 5; k++) await page.mouse.move(M.x + hp.x + 2 * k, M.y + hp.y - 2 * k);
    await page.mouse.up(); await wait(300);
  }
  const k1 = await ev((id) => ({ e: app.doc.fx.find((q) => q.id === id), m: app.doc.marks.find((q) => q.tag === 'tie') }), k0.e?.id);
  ok(k1.e && k1.e.params?.press !== k0.e.params?.press, `the drag set its press (${k0.e?.params?.press} -> ${k1.e?.params?.press})`);
  ok(k1.e && k1.e.t0 === k0.e.t0 && k1.e.t1 === k0.e.t1 && k1.m?.t0 === 30000, 'its times and the tie stayed where they were');
  await page.screenshot({ path: join(out, 'task-4.7-knot-handles.png'), ...(c1 ? { clip: await rowsClip() } : {}) });

  await page.mouse.click(L.x + 40, L.y + L.h / 2);   // the first base (it owns no effect): the tie's knot goes
  await wait(600);
  ok(await ev(() => !window.__modHandles?.sel && !window.__modHandles?.at.length), 'a mark that owns no effect: no handles');
} finally {
  await browser?.close();
  try { process.platform === 'win32' ? spawnSync('taskkill', ['/T', '/F', '/PID', String(vite.pid)], { windowsHide: true }) : vite.kill(); } catch { /* gone */ }
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

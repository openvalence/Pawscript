// dev/refs-check.mjs -- paw-hci9m: references in YOUR test instance (node dev/test-app.mjs start [--rig]; the CDP_* env it prints).
// <dir> holds a synthetic clip.mp4 with clip.funscript, clip.OG.funscript (another tempo) and clip.PS.funscript (clip inverted)
// beside it (on the rig: node dev/rig.mjs --app put). Answers the open dialog (plain = Edit), hides each reference by the lane
// menu and the Track panel eye and compares the painted lane pixels, diffs both at once (agreement strips, tooltip, a click on
// a gap seeks, I-O counts, Enter on a focused strip seeks, Remove + its toast's Undo), saves, reopens: eye, diff and color held, no dialog, no toast. Removes clip.pawproj first.
//   node dev/refs-check.mjs <dir> <out-dir>      writes PNGs and after-results.json to out-dir; exits 1 on any FAIL
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const [dir, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const P = (n) => dir + '/' + n, clip = P('clip.mp4');
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const R = { checks: [] }, log = (...a) => console.log(...a);
const check = (name, ok, detail = '') => { R.checks.push({ name, ok: !!ok, detail }); log(ok ? 'PASS' : 'FAIL', name, detail); };
page.on('pageerror', (e) => log('[pageerror]', String(e.message).slice(0, 300)));
const refs = () => ev(() => app.doc.ghosts.filter((g) => g.source?.kind === 'reference').map((g) => ({ id: g.id, name: g.name, path: g.source.path, vis: g.visible !== false, diff: !!g.diff, color: g.color, pinned: !!g.pinned, compare: !!g.source.compare })));
const laneSel = 'canvas.over[aria-label^="stroke lane"]';
const laneBox = () => ev((s) => { const r = [...document.querySelectorAll(s)].find((c) => c.clientWidth > 0).parentElement.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, laneSel);
/** pixels of the stroke lane's base canvas near each color (rgb 0..255), counted */
const colorCounts = (cols) => ev(([s, cols]) => {
  const c = [...document.querySelectorAll(s)].find((x) => x.clientWidth > 0).parentElement.querySelector('canvas.base');
  const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data, n = cols.map(() => 0);
  for (let i = 0; i < d.length; i += 4) cols.forEach((q, k) => { if (Math.abs(d[i] - q[0]) + Math.abs(d[i + 1] - q[1]) + Math.abs(d[i + 2] - q[2]) < 60) n[k]++; });
  return n;
}, [laneSel, cols]);
const pix = () => ev((s) => { const c = [...document.querySelectorAll(s)].find((x) => x.clientWidth > 0).parentElement.querySelector('canvas.base');
  return Array.from(c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data); }, laneSel);
const changed = (a, b) => { if (a.length !== b.length) return Infinity; let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n; };
/** the lane's pixels with the references matching `drop` taken out of the document for a moment (put back after) */
const without = async (drop = '') => {
  await ev((d) => { window.__keep = app.doc.ghosts; app.doc.ghosts = app.doc.ghosts.filter((g) => !(g.source?.kind === 'reference' && (!d || g.id === d))); }, drop); await wait(600);
  const p = await pix(); await ev(() => { app.doc.ghosts = window.__keep; }); await wait(600); return p;
};
const rgbOf = (key) => ev((k) => { const v = getComputedStyle(document.documentElement).getPropertyValue('--series-' + k).trim(); const e = document.createElement('i'); e.style.color = v; document.body.append(e); const m = getComputedStyle(e).color.match(/\d+/g).map(Number); e.remove(); return m.slice(0, 3); }, key);
const shot = async (name) => { const b = await laneBox(); await page.screenshot({ path: join(out, name + '.png'), clip: { x: b.x, y: b.y - 2, width: b.width, height: b.height + 4 } }); };
const toastTexts = () => ev(() => [...document.querySelectorAll('[role="status"], [role="alert"]')].map((e) => e.textContent.trim().replace(/\s+/g, ' ')).filter(Boolean));
async function menuClick(path) {
  const b = await laneBox();
  await page.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.4, { button: 'right' }); await wait(300);
  for (const [i, name] of path.entries()) {
    const it = page.locator('[role^="menuitem"]').filter({ hasText: new RegExp('^\\s*' + name.replace(/[.()]/g, '\\$&') + '\\s*') }).first();
    if (i < path.length - 1) { await it.hover(); await wait(350); } else await it.click();
  }
  await wait(500);
}
const panelRow = (name) => page.locator('[data-group="ref"] [data-testid="run-row"]').filter({ has: page.locator('.nm', { hasText: new RegExp('^' + name.replace(/[.()]/g, '\\$&') + '$') }) }).first();

try {
  await page.reload();
  await page.waitForFunction(() => window.app?.doc && window.__pawDev, null, { timeout: 60000 });
  await ev(async () => { for (const c of (await app.backend.autosaveList()) || []) await app.backend.autosaveClear(c.id); });
  // a clean start: no project beside the clip from an earlier run
  await ev(async (d) => { await app.project.close?.(); for (const n of ['clip.pawproj', 'clip.pawhistory']) await app.backend.removeFile(d + '/' + n).catch(() => {}); }, dir);
  await wait(500); if (await ev(() => !!app.dialog)) await ev(() => app.dialog.resolve('discard'));
  // ---- 1. the dialog ----
  const opening = ev((p) => app.project.openVideo(p, { force: true }), clip);
  await page.waitForFunction(() => app.dialog?.rows, null, { timeout: 30000 });
  await page.waitForSelector('[data-testid="dialog-rows"]', { timeout: 10000 }); await wait(500);
  const rows = await ev(() => app.dialog.rows.map((r) => [r.label, r.value, r.note]));
  log('dialog rows', JSON.stringify(rows));
  check('dialog: one row per file beside the video', rows.length === 3 && ['clip.OG.funscript', 'clip.PS.funscript', 'clip.funscript'].every((n) => rows.some((r) => r[0] === n)), JSON.stringify(rows));
  check('dialog: someone else\'s files default to Reference', rows.every((r) => r[1] === 'reference'));
  await page.screenshot({ path: join(out, '01-dialog.png') });
  const plainRow = page.locator('[data-testid="dialog-rows"] .row').filter({ has: page.locator('.nm', { hasText: /^clip\.funscript$/ }) });
  await plainRow.getByRole('radio', { name: 'Edit' }).click(); await wait(300);
  await page.screenshot({ path: join(out, '01-dialog-answered.png') });
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await opening;
  await page.waitForFunction(() => (app.doc.media?.durationMs || 0) > 20000 && app.player.ready, null, { timeout: 60000 });
  await ev(() => { app.layout?.reset?.(); app.setMode('refine'); app.setActiveAxis('stroke'); app.doc.range = null; app.setView({ start: 0, span: 30000 }); });
  await wait(1000);
  let G = await refs();
  log('refs after open', JSON.stringify(G));
  check('open: the plain file is the script, not also a reference', (await ev(() => app.doc.axes.stroke?.length)) === 56 && !G.some((g) => /\/clip\.funscript$/.test(g.path)));
  check('open: .OG and .PS are references, unpinned, each its own series color', G.length === 2 && G.every((g) => !g.pinned && g.vis) && G[0].color !== G[1].color, JSON.stringify(G.map((g) => [g.name, g.color])));
  check('open: no "Show them as ghosts" toast', !(await toastTexts()).some((t) => /as ghosts/.test(t)));
  await shot('02-open-lane');

  // ---- 2. hide each reference: menu for .OG, Track panel eye for .PS; the painted pixels ----
  const og = G.find((g) => /OG/.test(g.name)), ps = G.find((g) => /PS/.test(g.name));
  const cols = [await rgbOf(og.color), await rgbOf(ps.color)];
  const P0 = await pix(), none = await without(), noOG = await without(og.id);
  check('both references painted', changed(P0, none) > 300, `${changed(P0, none)} px differ from the lane with no reference`);
  await menuClick(['References', og.name, 'Show']);
  const P1 = await pix();
  check('lane menu: hiding .OG paints the lane exactly as without .OG; .PS still painted', !(await refs()).find((g) => g.id === og.id).vis && changed(P1, noOG) < 20 && changed(P1, none) > 300,
    `${changed(P1, noOG)} px differ from the lane without .OG, ${changed(P1, none)} from the lane with no reference`);
  await shot('03-og-hidden');
  await ev(() => app.setMode('track')); await wait(1200);
  await panelRow(ps.name).locator('[data-ctl="run eye"]').click(); await wait(400);
  const refGroup = await page.locator('[data-group="ref"]').first().boundingBox().catch(() => null);
  if (refGroup) await page.screenshot({ path: join(out, '04-panel-ref-rows.png'), clip: { x: refGroup.x - 4, y: refGroup.y - 4, width: refGroup.width + 8, height: Math.min(300, refGroup.height + 8) } });
  await ev(() => app.setMode('refine')); await wait(900);
  const P2 = await pix();
  check('Track panel eye: hiding .PS too paints the lane exactly as with no reference', !(await refs()).find((g) => g.id === ps.id).vis && changed(P2, none) < 20, `${changed(P2, none)} px differ`);
  await shot('05-both-hidden');
  // back on via the other path each
  await menuClick(['References', ps.name, 'Show']);
  await ev(() => app.setMode('track')); await wait(1200);
  await panelRow(og.name).locator('[data-ctl="run eye"]').click(); await wait(300);
  await ev(() => app.setMode('refine')); await wait(900);
  const P3 = await pix();
  check('both shown again', changed(P3, P0) < 20, `${changed(P3, P0)} px differ from before`);
  await ev(() => app.setMode('track')); await wait(1200);
  // ---- 3. diff both at once (Track panel diff toggles) ----
  await panelRow(og.name).locator('[data-ctl="ref diff"]').click(); await wait(200);
  await panelRow(ps.name).locator('[data-ctl="ref diff"]').click(); await wait(300);
  if (refGroup) { const b = await page.locator('[data-group="ref"]').first().boundingBox(); await page.screenshot({ path: join(out, '06-panel-ref-rows-diffed.png'), clip: { x: b.x - 4, y: b.y - 4, width: b.width + 8, height: Math.min(300, b.height + 8) } }); }
  await ev(() => app.setMode('refine')); await wait(1000);
  const strips = await ev(() => [...document.querySelectorAll('[data-testid="agree-strip"]')].filter((e) => e.offsetParent).map((e) => ({ ref: e.dataset.ref, counts: e.dataset.counts, h: e.getBoundingClientRect().height, solid: [...e.querySelectorAll('i:not(.bad)')].length, gaps: [...e.querySelectorAll('i.bad')].length, color: getComputedStyle(e.querySelector('i') || e).backgroundColor })));
  log('strips', JSON.stringify(strips));
  check('two strips, one per diffed reference', strips.length === 2 && strips.some((s) => s.ref === og.id) && strips.some((s) => s.ref === ps.id));
  const sPS = strips.find((s) => s.ref === ps.id), sOG = strips.find((s) => s.ref === og.id);
  check('.PS (inverted): diffed flipped, all turns agree, "flipped" in its tooltip', sPS && /flipped/.test(sPS.counts) && /0 missing, 0 extra/.test(sPS.counts) && sPS.gaps === 0, sPS?.counts);
  check('.OG (another tempo): gaps where turns differ', sOG && sOG.gaps >= 1 && !/ 0 missing/.test(sOG.counts), `${sOG?.gaps} gaps: ${sOG?.counts}`);
  check('strip colors are the references\' colors', sOG && sPS && sOG.color.includes(cols[0].join(', ')) && sPS.color.includes(cols[1].join(', ')), `${sOG?.color} ${sPS?.color} vs ${JSON.stringify(cols)}`);
  const words = await ev((s) => [...document.querySelectorAll(s)].find((c) => c.clientWidth > 0).getAttribute('aria-label'), laneSel);
  check('no summary text over the curve', !/vs reference|matched/.test(words), words);
  await shot('07-strips');
  await ev(() => app.setView({ start: 4000, span: 6000 })); await wait(600);
  await shot('07-strips-zoom');
  // the tooltip, by hovering the .OG strip
  const ogStrip = page.locator(`[data-testid="agree-strip"][data-ref="${og.id}"]`);
  const sb = await ogStrip.boundingBox();
  await page.mouse.move(sb.x + sb.width * 0.6, sb.y + sb.height / 2); await wait(900);
  const tip = await ev(() => document.querySelector('.k-tip')?.textContent?.trim() || '');
  check('strip tooltip holds the whole-script counts (60 characters at most)', tip === sOG.counts && tip.length <= 60, tip);
  await page.screenshot({ path: join(out, '08-strip-tooltip.png'), clip: { x: sb.x, y: Math.max(0, sb.y - 160), width: sb.width, height: 200 } });
  // a click on a gap moves the playhead to its turn
  const gap = await ev((id) => { const e = document.querySelector(`[data-testid="agree-strip"][data-ref="${id}"] i.bad`); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, og.id);
  const t0 = await ev(() => app.player.timeMs);
  await page.mouse.click(gap.x, gap.y); await wait(700);
  const t1 = await ev(() => app.player.timeMs), tAt = await ev(([x]) => { const v = app.view, c = [...document.querySelectorAll('canvas.over[aria-label^="stroke lane"]')].find((e) => e.clientWidth > 0).getBoundingClientRect(); return v.start + ((x - c.x) / c.width) * v.span; }, [gap.x]);
  check('a click on a gap seeks there', Math.abs(t1 - t0) > 50 && Math.abs(t1 - tAt) < 400, `playhead ${Math.round(t0)} -> ${Math.round(t1)} ms, gap at ${Math.round(tAt)} ms`);
  // the I-O range: counts cover it
  await ev(() => { app.doc.range = { t0: 5000, t1: 15000 }; }); await wait(400);
  const ioCounts = await ev((id) => document.querySelector(`[data-testid="agree-strip"][data-ref="${id}"]`).dataset.counts, og.id);
  check('with an I-O range the counts cover it', /^I-O: /.test(ioCounts) && ioCounts !== sOG.counts, ioCounts);
  await ev(() => { app.doc.range = null; app.setView({ start: 0, span: 30000 }); });
  // review 9: a focused strip takes Enter: the playhead goes to the next gap's turn after it, then the one after
  await ev(() => app.player.seek(0, { exact: true })); await wait(500);
  await ogStrip.focus(); await page.keyboard.press('Enter'); await wait(600);
  const k1 = await ev(() => app.player.timeMs);
  await page.keyboard.press('Enter'); await wait(600);
  const k2 = await ev(() => app.player.timeMs), focused = await ev(() => document.activeElement?.dataset?.testid === 'agree-strip');
  check('keyboard: a focused strip\'s Enter seeks to the next gap', focused && k1 > 0 && k2 > k1, `focused ${focused}, playhead 0 -> ${Math.round(k1)} -> ${Math.round(k2)} ms`);
  // review 4: Remove says so, and the toast's Undo puts the row back with its eye, diff and color
  await ev(() => app.setMode('track')); await wait(1200);
  await panelRow(og.name).locator('[data-ctl="ref remove"]').click(); await wait(500);
  const rmToast = page.locator('.k-toast').filter({ hasText: 'Removed ' + og.name }).last();
  check('Remove: the row goes, a toast says so', !(await refs()).some((g) => g.id === og.id) && (await rmToast.count()) === 1);
  await page.screenshot({ path: join(out, '11-removed-toast.png') });
  await rmToast.getByRole('button', { name: 'Undo', exact: true }).click(); await wait(500);
  const backOG = (await refs()).find((g) => g.id === og.id);
  check('Remove: Undo puts the row back, its eye, diff and color kept', backOG && backOG.vis && backOG.diff && backOG.color === og.color, JSON.stringify(backOG));
  await ev(() => app.setMode('refine')); await wait(900);
  // a color change, then save
  await ev((id) => { app.doc.ghosts = app.doc.ghosts.map((g) => (g.id === id ? { ...g, visible: false } : g)); }, ps.id);   // .PS hidden but diffed
  await wait(300);
  const before = await refs();
  // ---- 4. save, reopen ----
  check('save', await ev(() => app.project.save()));
  await ev(() => app.project.close()); await wait(800);
  let dlg = false;
  const reopening = ev((p) => app.project.openPaths([p]), clip);
  for (let k = 0; k < 10; k++) { await wait(400); if (await ev(() => !!app.dialog)) { dlg = true; await ev(() => app.dialog.resolve(null)); } }
  await reopening;
  await page.waitForFunction(() => (app.doc.media?.durationMs || 0) > 20000 && app.player.ready, null, { timeout: 60000 });
  await ev(() => { app.setMode('refine'); app.setView({ start: 0, span: 30000 }); }); await wait(1200);
  const after = await refs();
  log('refs before', JSON.stringify(before)); log('refs after', JSON.stringify(after));
  check('reopen: no dialog', !dlg);
  check('reopen: eye, diff and color held', JSON.stringify(after.map((g) => [g.id, g.vis, g.diff, g.color])) === JSON.stringify(before.map((g) => [g.id, g.vis, g.diff, g.color])));
  const tt = await toastTexts();
  check('reopen: no toast about the scripts', !tt.some((t) => /changed outside|beside the video|ghost/i.test(t)), JSON.stringify(tt));
  const s2 = await ev(() => [...document.querySelectorAll('[data-testid="agree-strip"]')].filter((e) => e.offsetParent).map((e) => e.dataset.ref));
  check('reopen: both strips back (the hidden .PS still diffed)', s2.length === 2, JSON.stringify(s2));
  // the strips take height from the lane; compare the curves with the diffs off (the flags were checked above)
  await ev(() => { app.doc.ghosts = app.doc.ghosts.map((g) => ({ ...g, diff: false })); }); await wait(700);
  const P4 = await pix(), noPS4 = await without(ps.id), none4 = await without();
  check('reopen: the hidden .PS paints nothing, .OG is painted', changed(P4, noPS4) < 20 && changed(P4, none4) > 300, `${changed(P4, noPS4)} px differ from the lane without .PS, ${changed(P4, none4)} from none`);
  await shot('09-reopened');
  await page.screenshot({ path: join(out, '10-reopened-full.png') });
} catch (e) { log('ERROR', e?.stack || e); R.error = String(e?.stack || e); }
writeFileSync(join(out, 'after-results.json'), JSON.stringify(R, null, 1));
log(`${R.checks.filter((c) => c.ok).length}/${R.checks.length} checks passed`);
await browser.close().catch(() => {});
process.exitCode = R.checks.every((c) => c.ok) && !R.error ? 0 : 1;

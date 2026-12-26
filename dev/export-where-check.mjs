// dev/export-where-check.mjs -- paw-62ia2 in YOUR test instance (dev/test-app.mjs start, here or --rig): exports ask where.
//   node dev/export-where-check.mjs --make            makes two generated clips (run it where the app runs: on the rig,
//                                                     node dev/rig.mjs --app exec --dir <dir> -- node dev/export-where-check.mjs --make):
//                                                     one in <checkout>\Reference\_export_where_check (always read-only for
//                                                     Pawscript), one in a writable temp folder;
//                                                     prints their paths
//   node dev/export-where-check.mjs <ro clip> <rw clip> [<screenshot dir>]   the check, over CDP (files checked through the app)
// Read-only folder: File › Export paw document opens the dialog, Next to the video is off with its reason as the tip (a real
// hover), Choose… has the focus; With video (a real click) switches the message to the .paw; Choose… (the native dialog
// stubbed) writes where it says. Publish there still writes the funscripts beside the video (the shell exempts them).
// Writable folder: Next to the video has the focus and Enter writes <stem>.paw.json beside it; File › Pack project opens
// the dialog with With video on; Only roll writes <stem>.roll.funscript once; Device safe disables With video; Pack over an
// existing .paw asks first. Exits 1 on any FAIL.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

if (process.argv[2] === '--make') {
  const ro = join(process.cwd(), 'Reference', '_export_where_check'), rw = join(tmpdir(), 'export-where-check');
  const out = [];
  for (const [d, name] of [[ro, 'ro clip.mp4'], [rw, 'rw clip.mp4']]) {
    rmSync(d, { recursive: true, force: true });
    mkdirSync(d, { recursive: true });
    const clip = join(d, name);
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=8', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-threads', '4', '-an', clip], { stdio: 'inherit', windowsHide: true });
    if (r.status) process.exit(1);
    out.push(clip);
  }
  console.log(JSON.stringify(out));
  process.exit(0);
}

const { connectTestApp } = await import('./cdp-connect.mjs');
const [roClip, rwClip, shots = join(tmpdir(), 'export-where-shots')] = process.argv.slice(2);
if (!roClip || !rwClip) { console.error('usage: node dev/export-where-check.mjs <ro clip> <rw clip> [<screenshot dir>]'); process.exit(2); }
mkdirSync(shots, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
page.on('console', (m) => { if (m.type() === 'error' && !/ResizeObserver loop|Failed to load resource/.test(m.text())) { fails++; console.log('FAIL [console.error]', m.text().slice(0, 300)); } });
const shot = async (name) => { const p = join(shots, name + '.png'); await page.screenshot({ path: p }); console.log('     screenshot ' + p); };
const exists = (p) => ev(async (p) => !!(await app.backend.stat(p))?.exists, p);
const stem = (p) => p.replace(/\.[^.\\/]+$/, ''), dirOf = (p) => p.slice(0, Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')));

async function openClip(p) {
  await ev(async (p) => { app.dialog?.resolve?.(null); await app.project.openVideo(p, { force: true, mode: 'ignore' }); }, p);
  await page.waitForFunction(() => app.player.ready && app.player.vw > 0, null, { timeout: 60000 });
  await ev(() => app.transact('points', () => { app.doc.axes = { ...app.doc.axes, stroke: [{ at: 0, pos: 0 }, { at: 1000, pos: 100 }, { at: 2000, pos: 10 }, { at: 3000, pos: 90 }] }; }));
  await wait(500);
}
// the shown dialog as painted: title, message, detail, the switch, each button (label, disabled, focused)
const dialog = () => ev(() => {
  const d = [...document.querySelectorAll('dialog.k-dialog.choice[open], dialog.choice[open]')].at(-1);
  if (!d) return null;
  const txt = (s) => d.querySelector(s)?.innerText.trim() || '';
  return { title: txt('h2, .kit-dialog-title'), msg: txt('.msg'), det: txt('.det'), sw: d.querySelector('[role="switch"]')?.checked ?? null,
    swLabel: txt('.k-switch'),
    buttons: [...d.querySelectorAll('[data-choice]')].map((b) => ({ id: b.dataset.choice, label: b.innerText.trim(), off: b.disabled || b.getAttribute('aria-disabled') === 'true', focus: document.activeElement === b })) };
});
const menu = async (label) => {
  await page.locator('button', { hasText: /^File$/ }).first().click();
  await page.locator('[role="menu"]').first().waitFor({ timeout: 5000 });
  await page.locator('[role="menu"] [role^="menuitem"]', { hasText: label }).first().click();
  await page.waitForSelector('dialog.choice[open]', { timeout: 10000 });
  await wait(400);
};

// ---- the read-only folder ----
await ev(() => app.settings.set('export.withVideo', false));
await openClip(roClip);
const roNext = stem(roClip) + '.paw.json';
ok(await ev((p) => app.backend.writeRefusal(p), roNext) != null, 'the shell refuses ' + roNext);
await menu('Export paw document');
let d = await dialog();
ok(d?.title === 'Export paw document', 'dialog title: ' + d?.title);
ok(/^Writes ro clip\.paw\.json\.$/.test(d?.msg || ''), 'message: ' + d?.msg);
ok(/read-only for Pawscript\. Choose another place\./.test(d?.det || ''), 'detail: ' + d?.det);
const next = d?.buttons.find((b) => b.id === 'next'), choose = d?.buttons.find((b) => b.id === 'choose');
ok(next?.off, 'Next to the video is off');
ok(choose?.focus, 'Choose… has the focus (the default)');
ok(d?.sw === false && d?.swLabel === 'With video', `With video switch shown, off (${d?.swLabel})`);
await page.locator('dialog.choice[open] [data-choice="next"]').hover();
await wait(900);
const tip = await ev(() => document.querySelector('.k-tip[role="tooltip"]')?.innerText.trim() || '');
ok(tip === "The video's folder is read-only for Pawscript", 'its tip on hover: ' + tip);
await shot('1-readonly-paw');
await page.locator('dialog.choice[open] .k-switch').click();
await wait(300);
d = await dialog();
ok(d?.sw === true && /^Writes ro clip\.paw, one file with the video/.test(d?.msg || ''), 'With video on: ' + d?.msg);
ok(d?.buttons.find((b) => b.id === 'next')?.off, 'Next to the video still off for the pack');
await shot('2-readonly-with-video');
await page.locator('dialog.choice[open] .k-switch').click();   // back off
await wait(200);
const chosen = join(dirOf(rwClip), 'chosen.paw.json');
await ev((p) => { app.backend.__save ??= app.backend.saveDialog; app.backend.saveDialog = async (o) => { window.__saveAsked = o; return p; }; }, chosen);
await page.locator('dialog.choice[open] [data-choice="choose"]').click();
await page.waitForFunction(() => !document.querySelector('dialog.choice[open]') && !app.project.busy, null, { timeout: 30000 });
await wait(500);
ok(await exists(chosen), 'Choose… wrote ' + chosen);
ok(!(await exists(roNext)), 'nothing beside the read-only video');
ok(await ev(() => window.__saveAsked?.defaultPath), 'the save dialog started at ' + (await ev(() => window.__saveAsked?.defaultPath)));
ok(await ev(() => app.settings.get('export.withVideo')) === false, 'the switch is not remembered from a paw document');
await ev(() => app.project.publish());
await wait(500);
ok(await exists(stem(roClip) + '.funscript'), 'Publish there still writes the funscript beside the video (exempt) with no dialog');
ok(!(await dialog()), 'no dialog after Publish');

// ---- the writable folder ----
await openClip(rwClip);
await menu('Export paw document');
d = await dialog();
ok(d?.buttons.find((b) => b.id === 'next' && !b.off && b.focus), 'Next to the video is on and has the focus');
ok(!d?.det, 'no detail line');
await shot('3-writable-paw');
await page.keyboard.press('Enter');
await page.waitForFunction(() => !document.querySelector('dialog.choice[open]') && !app.project.busy, null, { timeout: 30000 });
await wait(500);
ok(await exists(stem(rwClip) + '.paw.json'), 'Enter wrote ' + stem(rwClip) + '.paw.json');
await menu('Pack project');
d = await dialog();
ok(d?.title === 'Pack project' && d?.sw === true && /^Writes rw clip\.paw,/.test(d?.msg || ''), `Pack project: the same dialog, With video on (${d?.title}, ${d?.msg})`);
await shot('4-pack-project');
await page.keyboard.press('Escape');
await wait(300);
ok(!(await dialog()), 'Escape closes it');
await menu('Export funscripts');
await page.locator('dialog.choice[open] [data-choice="all"]').click();
await page.waitForFunction(() => document.querySelector('dialog.choice[open] [data-choice="next"]'), null, { timeout: 10000 });
await wait(300);
d = await dialog();
ok(d?.title === 'Export funscripts' && /^Writes rw clip\.funscript\.$/.test(d?.msg || ''), 'Export funscripts: ' + d?.msg);
await shot('5-funscripts');
await page.keyboard.press('Escape');
await wait(300);
// review fixes: a roll-first export is named once (rw clip.roll.funscript); Device safe disables the switch and says why;
// Next with With video on asks before replacing a .paw already there
await ev(() => app.transact('points', () => { app.doc.axes = { ...app.doc.axes, roll: [{ at: 0, pos: 20 }, { at: 1500, pos: 80 }, { at: 3000, pos: 30 }] }; app.doc.activeAxis = 'roll'; }));
await wait(300);
await menu('Export funscripts');
await page.locator('dialog.choice[open] [data-choice="active"]').click();
await page.waitForFunction(() => document.querySelector('dialog.choice[open] [data-choice="next"]'), null, { timeout: 10000 });
await wait(300);
d = await dialog();
ok(/^Writes rw clip\.roll\.funscript\.$/.test(d?.msg || ''), 'Only roll: ' + d?.msg);
ok(await ev(() => document.querySelector('dialog.choice[open] [role="switch"]')?.disabled === true), 'Only roll: With video is disabled');
await page.keyboard.press('Enter');
await page.waitForFunction(() => !document.querySelector('dialog.choice[open]') && !app.project.busy, null, { timeout: 30000 });
await wait(500);
ok(await exists(stem(rwClip) + '.roll.funscript'), 'Only roll wrote ' + stem(rwClip) + '.roll.funscript');
ok(!(await exists(stem(rwClip) + '.roll.roll.funscript')), 'no .roll.roll.funscript');
await menu('Export funscripts');
await page.locator('dialog.choice[open] [data-choice="safe"]').click();
await page.waitForFunction(() => document.querySelector('dialog.choice[open] [data-choice="next"]'), null, { timeout: 10000 });
await wait(300);
d = await dialog();
ok(d?.sw === false && /A pack never applies a device profile, so With video is off for Device safe\./.test(d?.det || ''), 'Device safe: switch off, the line says why: ' + d?.det);
ok(await ev(() => document.querySelector('dialog.choice[open] [role="switch"]')?.disabled === true), 'Device safe: With video is disabled');
await shot('6-device-safe');
await page.keyboard.press('Escape');
await wait(300);
await ev((p) => app.backend.writeText(p, 'old'), stem(rwClip) + '.paw');
await menu('Pack project');
await page.keyboard.press('Enter');
await page.waitForFunction(() => /^Replace /.test([...document.querySelectorAll('dialog.choice[open]')].at(-1)?.querySelector('h2, .kit-dialog-title')?.innerText || ''), null, { timeout: 10000 }).catch(() => {});
d = await dialog();
ok(d?.title === 'Replace rw clip.paw?' && d?.msg === 'rw clip.paw is already next to the video.', `Pack over an existing .paw asks first (${d?.title} / ${d?.msg})`);
await shot('7-replace-pack');
await page.keyboard.press('Escape');
await wait(500);
ok(await ev((p) => app.backend.readText(p), stem(rwClip) + '.paw') === 'old', 'Escape left the .paw as it was');
await ev(() => { if (app.backend.__save) app.backend.saveDialog = app.backend.__save; });
await browser.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

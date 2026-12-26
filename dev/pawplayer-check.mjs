// dev/pawplayer-check.mjs -- paw-fjpp3 in the REAL window: Open in PawPlayer, with a stub in PawPlayer's place that writes its
// arguments to a file (never the real one). Off with its reason, the dialog when it is not there, Find it, the same file on the
// second click, nothing beside the video. The machine must have no PawPlayer installed: run it on the rig, whole:
//   node dev/rig.mjs --app exec --dir <scratch dir> -- node dev/pawplayer-check.mjs [folder for screenshots]
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { connectTestApp } from './cdp-connect.mjs';

const shots = process.argv[2] || null;
if (shots) mkdirSync(shots, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'pawplayer-check-')), clips = join(dir, "Tom's ♥ 🐾 clips"), tools = join(dir, 'tools ♥ (1)');
mkdirSync(clips); mkdirSync(tools);
const video = join(clips, "Tom's ♥ 🐾 100% & more.mp4"), stub = join(tools, 'pawplayer.exe'), said = join(tools, 'argv.txt');
copyFileSync(new URL('../sample/Pawscript sample.mp4', import.meta.url), video);
writeFileSync(join(dir, 'stub.cs'), 'class P { static void Main(string[] a) { string d = System.AppDomain.CurrentDomain.BaseDirectory; System.IO.File.WriteAllLines(d + "argv.tmp", a); System.IO.File.Delete(d + "argv.txt"); System.IO.File.Move(d + "argv.tmp", d + "argv.txt"); } }');
execFileSync(join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:winexe', '/out:' + join(dir, 'pawplayer.exe'), join(dir, 'stub.cs')]);
renameSync(join(dir, 'pawplayer.exe'), stub);

const { browser, page } = await connectTestApp();
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const btn = page.locator('.tx [data-command="file.openInPawPlayer"]');
const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, name + '.png') }); };
// anything that scrolls hides a tip until the pointer comes again (the timeline, while a video opens): hovered up to 5 times
const tip = async () => { for (let i = 0, t; i < 5; i++) { await page.mouse.move(700, 300); await wait(700); await btn.hover({ force: true }); await wait(1200); t = (await page.locator('.k-tip:popover-open').allInnerTexts()).join(' ').replace(/\s+/g, ' '); if (t) return t; } return ''; };
const argv = async () => { for (let i = 0; i < 50 && !existsSync(said); i++) await wait(100); const t = readFileSync(said, 'utf8').split(/\r?\n/).filter(Boolean); rmSync(said); return t; };
try {
  await page.waitForFunction(() => window.app?.project && app.commands.get('file.openInPawPlayer'), null, { timeout: 60000 });
  await ev((v) => app.project.openPaths([v]), video);
  await page.waitForFunction((v) => app.doc.media?.path === v && app.player.ready && app.doc.media.fps, video, { timeout: 60000 });
  await wait(1500);
  const row = () => ev(() => [...document.querySelectorAll('.tx .row button')].map((x) => Math.round(x.getBoundingClientRect().left)).join(' '));
  const at = await row();
  let t = await tip();
  ok(await btn.getAttribute('aria-disabled') === 'true' && /No script yet/.test(t), `no script: the button is off, "${t}"`);
  await shot('off');

  await ev(() => app.edit('Add points', 'stroke', Array.from({ length: 20 }, (_, i) => ({ at: 500 + i * 400, pos: i % 2 ? 85 : 15 }))));
  await wait(500);
  t = await tip();
  ok(await btn.getAttribute('aria-disabled') !== 'true' && (await row()) === at && /at the playhead/.test(t) && !/No script/.test(t), `a script: on, nothing in the row moved, "${t}"`);
  await shot('on');
  const beside = readdirSync(clips).join();

  await btn.click();
  const dlg = page.locator('dialog[open]');
  await dlg.waitFor({ timeout: 15000 });
  await wait(400);
  await shot('not-found');
  ok((await dlg.locator('[data-choice]').allInnerTexts()).join() === 'Find it…', `not installed: ${(await dlg.innerText()).replace(/\s+/g, ' ')}`);
  await page.keyboard.press('Escape');
  await wait(400);
  ok(!(await ev(() => app.settings.get('pawplayer.path'))) && !(await page.locator('dialog[open]').count()), 'Esc closes it, nothing kept');

  await ev((p) => { app.backend.openDialog = async () => p; app.player.play(); }, stub);   // the system's own file dialog is not driven
  await wait(600);
  await btn.click();
  await dlg.waitFor({ timeout: 15000 });
  await dlg.locator('[data-choice="find"]').click();
  const a = await argv();
  await wait(500);
  ok(a.length === 2 && a[0] === video, `the stub got the video and the bean: ${JSON.stringify(a)}`);
  ok(existsSync(a[1]) && a[1].endsWith("Tom's ♥ 🐾 100% & more.bean") && dirname(a[1]) !== clips, 'the bean is in the preview folder');
  ok(await ev(() => !app.player.playing), 'playback here paused');
  ok(await ev(() => app.settings.get('pawplayer.path')) === stub, 'the program is remembered');
  const one = readFileSync(a[1], 'utf8');
  ok(JSON.parse(one).documents[0].paw.channels.stroke.length === 20, 'the bean holds the 20 points');

  await ev(() => app.edit('Move a point', 'stroke', app.doc.axes.stroke.map((p, i) => (i === 3 ? { ...p, pos: 60 } : p))));
  await page.keyboard.press('Control+Alt+P');
  const b = await argv();
  ok(b[1] === a[1] && readFileSync(b[1], 'utf8') !== one && readdirSync(dirname(b[1])).length === 1, 'Ctrl+Alt+P after an edit: the same file, written again, the only one');
  const now = readdirSync(clips).filter((n) => !/\.(pawproj|pawruns|pawhistory)$/.test(n) && !n.startsWith('.')).join();
  ok(now === beside.split(',').filter((n) => !/\.(pawproj|pawruns|pawhistory)$/.test(n) && !n.startsWith('.')).join(), `nothing beside the video but the project: ${now}`);

  // the file goes: off, with the reason
  await ev(() => { app.player.missing = true; });
  t = await tip();
  ok(await btn.getAttribute('aria-disabled') === 'true' && /missing/.test(t), `a missing video: off, "${t}"`);
  await shot('missing');
  await ev(() => { app.player.missing = false; });

} catch (e) { fails++; console.log('FAIL [threw]', String(e?.message || e).slice(0, 400)); await shot('threw'); } finally {
  console.log(fails ? `${fails} FAILED` : 'all ok');
  await browser.close();
  process.exit(fails ? 1 : 0);
}

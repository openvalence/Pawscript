// dev/flow-script.mjs -- the untouched automatic script of a video: Detect shots, Describe all, Flow track, Publish, each the app's
// own command with its default settings and nothing by hand. For benchmarks.
//   node dev/test-app.mjs start --rig --real-tracker --dir <dir>;  node dev/rig.mjs --app put --dir <dir> -- video.mp4
//   node dev/flow-script.mjs <the video's path there> <out.funscript> [models folder there] [--live] [--no-describe] [--strokes=plain]      with the CDP_* values start printed
// --live: the project's Live action switch, turned on first; --no-describe: Detect and Flow track only; --strokes: what reads them there (Flow field's setting: picture model, flow strokes, plain)
import { writeFileSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';
const args = process.argv.slice(2), live = args.includes('--live'), strokes = args.find((a) => a.startsWith('--strokes='))?.slice(10), [clip, out, models] = args.filter((a) => !a.startsWith('--'));
if (!clip || !out) { console.error('usage: node dev/flow-script.mjs <video> <out.funscript>'); process.exit(2); }
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms), t0 = Date.now();
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(5)} s  ${s}`);
page.on('pageerror', (e) => say('[pageerror] ' + String(e.message).slice(0, 200)));
const die = async (s) => { say('FAILED: ' + s); await browser.close(); process.exit(1); };
/** Nothing running: the loop search that follows Detect holds the lock too, and a command run then is refused without a word. */
const idle = () => page.waitForFunction(() => { const t = window.__pawDev.trackingFor(app); return !t.busy && !t.batch && !t.locked && !t.loopSearching; }, null, { timeout: 2 * 3600e3, polling: 300 });
/** One command, awaited to the end of its job; done: what must be true after it. */
const step = async (id, label, done) => {
  await idle();
  await ev(async (id) => { await app.commands.run(id); }, id);
  await idle();
  const e = await ev(() => { const t = window.__pawDev.trackingFor(app); return t.error || t.sceneUi.map((s) => s?.error).filter(Boolean)[0] || ''; });
  if (e) await die(`${label}: ${e}`);
  if (!(await ev(done))) await die(`${label}: the command did nothing`);
  say(label);
};
await page.waitForFunction(() => window.app && window.__pawDev, null, { timeout: 60000 });
// the app starts its tracker with its own models folder (setting models.dir), whatever PAWTRACK_MODELS says: a rig slot's is empty
if (models) { await ev(async (m) => { app.settings.set('models.dir', m); await app.settings.flush?.(); await app.backend.modelsChanged?.(); }, models); await wait(1000); }
const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
for (let k = 0; k < 6; k++) { await wait(500); await ev(() => { const d = app.dialog; if (d) d.resolve(/^Recover/.test(d.title || '') ? 'discard' : d.choices?.[0]?.id ?? null); }); }
await op.catch(() => {});
await page.waitForFunction((c) => app.doc.media?.path?.replaceAll('\\', '/') === c.replaceAll('\\', '/') && app.player.ready, clip, { timeout: 60000 });
await page.waitForFunction(() => { const t = window.__pawDev.trackingFor(app); return t.listed && t.describeParams && t.flowTracker; }, null, { timeout: 120000 });
if (await ev(() => app.script.length > 0)) await die('this project has a script already');
say(`open, ${await ev(() => (app.durationMs / 1000).toFixed(1))} s of video`);
if (live) { await page.getByLabel('Live action').first().dispatchEvent('click'); await page.waitForFunction(() => !!app.doc.liveAction, null, { timeout: 5000 }); say('Live action on'); }
if (strokes) { await ev((v) => { const t = window.__pawDev.trackingFor(app); (t.paramsBy.flow_field ??= {}).flow_strokes = v; }, strokes); say(`strokes: ${await ev(() => window.__pawDev.trackingFor(app).paramsBy.flow_field.flow_strokes)}`); }
await step('track.detectScenes', 'shots detected', () => app.doc.shots.length > 0); say(`  ${await ev(() => app.doc.shots.length)} shots`);
if (!args.includes('--no-describe')) await step('track.describeAll', 'described', () => app.doc.shots.every((s) => s.describe));
say('  ' + await ev(() => { const n = {}; for (const m of app.doc.marks) { const k = m.kind + ':' + m.tag; n[k] = (n[k] || 0) + 1; } return JSON.stringify(n); }));
await step('track.flowPass', 'flow track', () => app.script.length > 1);
await ev(() => app.commands.run('file.publish')); await wait(1500);
const f = clip.replace(/\.[^.\\/]+$/, '.funscript'), text = await ev((f) => app.backend.readText(f), f).catch((e) => die('publish: ' + e));
const n = JSON.parse(text).actions.length; if (n < 2) await die('an empty script');
writeFileSync(out, text); say(`${n} points -> ${out}; shots ${await ev(() => JSON.stringify(app.doc.shots.map((s) => s.start_ms)))}; levels ${await ev(() => window.__pawDev.trackingFor(app).runs.at(-1)?.levels ?? 'none')}`);
await browser.close();

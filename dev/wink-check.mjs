// dev/wink-check.mjs -- paw-dq7nt: a Winking modifier in YOUR test instance (node dev/test-app.mjs start [--rig] ...), on the
// synthetic clip of trackers/tests/wink_clip.py (python trackers/tests/wink_clip.py <raw.mp4> prints its clench times; re-encode it
// to H.264 for WebView2). Start the instance with FAKE_WINK_MS=<those times> so the fake sidecar's `wink` answers them.
// The check paints Bottom's anus on the clip's ring (on a frame inside the first span), seeds a flat stroke, tags a Winking with Shift+A ("clench") over the clenches
// and a second one over a stretch with none, waits for the wink job, then reads: the pulses on the clench frames (the composed
// script, lib/finish.js finalScript on the app's own doc), the diamonds, the hover line, the right-click menu, and the even beat on
// the empty one with its toast. Screenshots: <out>/wink-*.png.
//   node dev/wink-check.mjs <clip.mp4 (a path the app can open)> <out dir> <clench ms,...>
import { mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';
import { finalScript } from '../src/lib/finish.js';

const [clip, out, times] = process.argv.slice(2);
if (!clip || !out || !times) { console.error('usage: node dev/wink-check.mjs <clip.mp4> <out dir> <clench ms,...>'); process.exit(2); }
const C = times.split(',').map(Number);
mkdirSync(out, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const box = () => ev(() => { const r = document.querySelector('[data-tl-lane="actions"] canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const shot = async (name) => { const b = await box(); await page.screenshot({ path: `${out}/${name}.png`, clip: { x: 0, y: Math.max(0, b.y - 330), width: 1600, height: b.h + 420 } }); };
const winks = () => ev(() => app.doc.fx.filter((e) => e.kind === 'winking').map((e) => ({ id: e.id, on: e.on, t0: e.t0, t1: e.t1, mask: e.mask ?? null, params: e.params })));
// the ring of wink_clip.py (640 x 360, center 310, 205, radius 2.6 x 12 px), as he would paint it
const POLY = Array.from({ length: 16 }, (_, k) => { const a = (2 * Math.PI * k) / 16; return [(310 + 31.2 * Math.cos(a)) / 640, (205 + 31.2 * Math.sin(a)) / 360]; });
let D = 0;
const xOf = (b, t) => b.x + (t / D) * b.w;
const menuPick = async (t, query) => {   // Shift+A adds at the playhead
  await ev((t) => app.player.seek(t, { exact: true }), t);
  await page.waitForFunction((t) => Math.abs(app.player.timeMs - t) < 40 && !app.player.el?.seeking, t, { timeout: 15000 });
  const b = await box();
  await page.mouse.move(xOf(b, t), b.y + b.h / 2); await wait(250);
  await ev(() => document.activeElement?.blur()); await page.keyboard.press('Shift+A'); await wait(400);
  if (await ev(() => /Search: A/.test(document.querySelector('[role="menu"]')?.textContent ?? ''))) await page.keyboard.press('Backspace');   // CDP's Shift+A types its A into the search
  await page.keyboard.type(query); await wait(300);
  await page.keyboard.press('Enter'); await wait(400);
};

try {
  await page.waitForFunction(() => window.app, null, { timeout: 30000 });
  // paw-dq7nt: a new Winking plays the even beat; switch the one starting near t0 to the mask (its menu's Pulses from › The
  // hole) -> the beat it had
  const toMask = (t0) => ev((t0) => {
    const e = app.doc.fx.find((x) => x.kind === 'winking' && Math.abs(x.t0 - t0) < 60), was = e?.params?.beat;
    if (e) app.commands.run('timeline.throb.beat', { id: e.id, beat: 'mask' });
    return was;
  }, t0);
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  D = await ev(() => app.durationMs);
  const FR = await ev(() => app.player.frameMs);
  console.log(`clip ${D} ms, frame ${FR.toFixed(2)} ms, clenches ${C.join(', ')}`);
  await ev(({ D, POLY }) => {
    app.player.pause(); app.settings.set('timeline.actionsExpanded', false); app.setView({ start: 0, span: D });
    app.edit('Seed stroke', 'stroke', [{ at: 0, pos: 50 }, { at: D, pos: 50 }]);
    app.transact('Paint anus', () => { app.doc.shots = [{ start_ms: 0, end_ms: D, groups: [{ name: 'c1_anus', who: 'c1', part: 'anus', poly: POLY, t_ms: 3000 }] }]; });
  }, { D, POLY });
  await wait(300);

  // 1. Shift+A "clench" over the clenches (from just before the second to the end), and over the gap between the first two
  const a = C[1] - 150, b = D - 200, ea = C[0] + 100, eb = C[1] - 200;
  await menuPick(a, 'clench');
  await ev((t) => app.commands.run('timeline.add.pick', { pick: { type: 'end' }, t }), b);
  const mark = await ev(() => app.doc.marks.filter((m) => m.tag === 'winking').map((m) => ({ kind: m.kind, t0: m.t0, t1: m.t1 })));
  ok(mark.length === 1 && mark[0].kind === 'mod', `Shift+A "clench" tags a Winking modifier (${JSON.stringify(mark)})`);
  ok((await toMask(a)) === 'even', 'a new Winking plays the even beat; Pulses from › The hole runs the job');
  const running = await page.waitForFunction(() => /Finding the winks/.test(document.body.innerText), null, { timeout: 5000 }).then(() => true, () => false);
  console.log(`status bar shows "Finding the winks": ${running}`);
  await page.waitForFunction(() => app.doc.fx.some((e) => e.kind === 'winking' && e.mask), null, { timeout: 30000 }).catch(() => {});
  const [w] = await winks();
  const inside = C.filter((t) => t >= w.t0 && t <= w.t1);
  ok(w?.mask?.twitches?.map((x) => x.at).join() === inside.join(), `the wink job answered its span ${w?.t0}..${w?.t1}: ${w?.mask?.twitches?.length} clenches (seed ${w?.mask?.seed})`);
  // the composed script: a dip on each clench's frame, nothing between
  const d = await ev(() => ({ stroke: app.doc.axes.stroke, fx: app.doc.fx, shots: app.doc.shots, finish: app.doc.finish, maxSpeed: +app.settings.get('lanes.speedMax', 400) || 400 }));
  const fin = finalScript({ axes: { stroke: d.stroke }, fx: d.fx, scenes: d.shots, finish: d.finish }, 'stroke', { maxSpeed: d.maxSpeed, grid: FR });
  const dips = fin.filter((p) => p.pos < 50 && p.at >= w.t0 && p.at <= w.t1).map((p) => p.at);
  const onFrame = inside.map((t) => dips.find((x) => Math.abs(x - t) <= FR / 2 + 1));
  ok(onFrame.every((x) => x != null) && dips.length === inside.length, `a pulse on each clench frame: dips at ${dips.join(', ')}`);
  const bx = await box();
  await page.mouse.move(xOf(bx, inside[2]), bx.y + bx.h / 2); await wait(600);
  const line = await ev(() => window.__pawDev?.tl?.hover?.text ?? null);
  ok(new RegExp(`${inside.length} pulses from the hole mask`).test(line || ''), `hover line: "${line}"`);
  await shot('wink-1-pulses');
  await page.mouse.click(xOf(bx, inside[2]), bx.y + bx.h / 2); await wait(300);
  const mode0 = await ev(() => app.mode);
  await ev(() => app.setMode('refine')); await wait(600);   // the handles are the stroke window's layer (stroke-overlay.js)
  console.log('selected:', JSON.stringify(await ev(() => ({ mark: window.__pawDev?.tl?.mark ?? null, sel: window.__modHandles?.sel ?? null, glyphs: (window.__modHandles?.at ?? []).map((q) => q.glyph) }))));
  const diamonds = await ev(() => (window.__modHandles?.at ?? []).filter((q) => q.glyph === 'diamond').length);
  ok(diamonds === inside.length, `${diamonds} pulse diamonds on the selected Winking`);
  await shot('wink-2-selected');
  await ev((m) => app.setMode(m), mode0); await wait(600);

  // 2. right-click: Pulses from, add a pulse here, delete the pulse here
  await page.mouse.click(xOf(bx, inside[2]), bx.y + bx.h / 2, { button: 'right' }); await wait(500);
  const items = await ev(() => [...document.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')].map((e) => e.textContent.trim()));
  ok(['Pulses from', 'Add a pulse here', 'Delete the pulse here'].every((s) => items.some((i) => i.includes(s))), `the menu: ${JSON.stringify(items.slice(0, 8))}`);
  await shot('wink-3-menu');
  await page.keyboard.press('Escape'); await wait(200);

  // 3. a Winking over a stretch with no clench: the even beat, and the toast and the hover say so
  await menuPick(ea, 'wink');
  const said = page.waitForFunction(() => /shows no clenches here, so it plays an even beat/.test(document.body.innerText), null, { timeout: 30000, polling: 50 }).then(() => true, () => false);
  await ev((t) => app.commands.run('timeline.add.pick', { pick: { type: 'end' }, t }), eb);
  await toMask(ea);
  await page.waitForFunction((ea) => app.doc.fx.some((e) => e.kind === 'winking' && e.t0 < ea + 50 && e.mask), ea, { timeout: 30000 }).catch(() => {});
  const empty = (await winks()).find((e) => e.t0 < ea + 50);
  const toast = await said;
  ok(empty?.mask?.twitches?.length === 0 && toast, `the empty span ${empty?.t0}..${empty?.t1}: no clenches, the toast says it plays an even beat (${toast})`);
  await page.mouse.move(xOf(bx, (ea + eb) / 2), bx.y + bx.h / 2); await wait(600);
  const line2 = await ev(() => window.__pawDev?.tl?.hover?.text ?? null);
  ok(/even beat: no clenches in the mask/.test(line2 || ''), `hover line: "${line2}"`);
  const fin2 = finalScript({ axes: { stroke: d.stroke }, fx: await ev(() => app.doc.fx), scenes: d.shots, finish: d.finish }, 'stroke', { maxSpeed: d.maxSpeed, grid: FR });
  const beat = fin2.filter((p) => p.pos < 50 && p.at >= empty.t0 && p.at <= empty.t1).length;
  ok(beat >= 1, `the even beat plays there: ${beat} dip(s)`);
  await shot('wink-4-even-beat');
} catch (e) {
  fails++; console.log('FAIL', e?.stack || e);
  await page.screenshot({ path: `${out}/wink-error.png` }).catch(() => {});
} finally {
  await browser.close().catch(() => {});
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);

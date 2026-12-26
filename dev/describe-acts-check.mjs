// dev/describe-acts-check.mjs -- Describe's sections on the Actions row (auto-acts.js), timing first, in YOUR test instance
// (node dev/test-app.mjs start ...) on a generated clip (dev/make-loop-clip.mjs <clip> --secs 60). Three shots (0-20 s, 20-35 s,
// 35 s-end); the fake tagger names an act before 20 s and none after (an explicit picture). Describe all, the real command: the row
// must PAINT a named section over exactly the first shot and a neutral "?" over exactly the other two (its 3 px edges --tx-mut,
// never a family's or the spurt's color), the hover says what a click does, a real click opens the act picker, a typed act names it
// in one undo step (the edge takes the act's color), undo puts the "?" back.
//   node dev/describe-acts-check.mjs <clip.mp4> <out dir>      (screenshots: <out>/described.png, <out>/named.png)
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';
import { familyOf, familySeries } from '../src/features/timeline/families.js';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/describe-acts-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const LANE = '[data-tl-lane="actions"] canvas';
const box = () => ev((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, LANE);
let D = 0;
const xOf = (b, t) => b.x + (t / D) * b.w;

/** Pixels the Actions canvas painted at times ts (mid-height, x px right of each time) and the theme colors. */
const painted = (pts) => ev(({ s, pts }) => {
  const c = document.querySelector(s), d = c.width / c.clientWidth, ctx = c.getContext('2d'), v = app.view, w = c.clientWidth;
  const X = (t) => ((t - v.start) / v.span) * w;
  const rgb = (k) => { const p = document.createElement('canvas').getContext('2d'); p.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(k).trim() || '#000'; p.fillRect(0, 0, 1, 1); return [...p.getImageData(0, 0, 1, 1).data]; };
  return { css: Object.fromEntries(['--tx-mut', '--series-vermilion', '--series-sky', '--series-anal', '--series-blue'].map((k) => [k, rgb(k)])),
    px: pts.map(([t, dx]) => [...ctx.getImageData(Math.floor((X(t) + dx) * d), Math.floor((c.clientHeight / 2) * d), 1, 1).data]) };
}, { s: LANE, pts });
const near = (a, b, tol = 30) => a[3] > 200 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= tol;
const hoverAt = async (t) => { const b = await box(); await page.mouse.move(xOf(b, t), b.y + b.h / 2); await wait(400); return ev(() => [...document.querySelectorAll('.k-tip .txt')].map((e) => e.textContent).join(' | ')); };
const bases = () => ev(() => app.doc.marks.filter((m) => m.kind === 'base').map((m) => ({ ...m })).sort((a, b) => a.t0 - b.t0));
const shot = async (name) => { const b = await box(); await page.screenshot({ path: `${out}/${name}.png`, clip: { x: 0, y: Math.max(0, b.y - 60), width: 1600, height: b.h + 120 } }); };

try {
  await page.waitForFunction(() => window.app && window.__pawDev, null, { timeout: 120000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await page.waitForFunction(() => !!window.__pawDev.trackingFor(app).describeParams, null, { timeout: 120000 });
  D = await ev(() => app.durationMs);
  await ev((D) => {
    app.player.pause(); app.settings.set('timeline.actionsExpanded', false); app.setView({ start: 0, span: D });
    app.transact('shots', () => { app.doc.marks = []; app.doc.shots = [{ start_ms: 0, end_ms: 20000 }, { start_ms: 20000, end_ms: 35000 }, { start_ms: 35000, end_ms: D }]; });
  }, D);
  await wait(300);

  // Describe all, the menu command a person runs
  await ev(() => app.commands.run('track.describeAll'));
  await page.waitForFunction(() => app.doc.shots.every((s) => s.describe) && !window.__pawDev.trackingFor(app).busy, null, { timeout: 60000 });
  await wait(500);
  const B = await bases();
  console.log('bases:', JSON.stringify(B.map((m) => [m.t0, m.t1 ?? null, m.tag, m.path ? 'path' : '', m.auto ? 'auto' : ''])));
  ok(B.length === 2, `two sections (${B.length})`);
  const [a, q] = B;
  ok(a?.t0 === 0 && q?.t0 === 20000, `the named one starts at 0, the "?" at the first cut 20000 (${a?.t0}, ${q?.t0})`);
  ok(q?.t1 === D || q?.t1 === undefined, `the "?" runs to the end of the last shot ${D} (${q?.t1 ?? 'open'})`);
  ok(a && a.tag !== 'act' && !!a.path, `the first is named (${a?.tag})`);
  ok(q?.tag === 'act' && !q.path, 'the second is unnamed: the "?"');
  ok(await ev(() => app._history.list().filter((e) => e.applied).at(-1)?.label) === 'Describe: actions', 'one undo step "Describe: actions"');

  await page.mouse.move(5, 5); await wait(400);
  const fam = familySeries(familyOf(a)), P = await painted([[0, 1.5], [20000, -1.5], [20000, 1.5], [D, -1.5], [27500, 0]]);
  const [aStart, aEnd, qStart, qEnd] = P.px, mut = P.css['--tx-mut'];
  console.log('painted:', JSON.stringify({ aStart, aEnd, qStart, qEnd, mut, fam, famInk: P.css['--series-' + fam], spurt: P.css['--series-vermilion'] }));
  ok(near(aStart, P.css['--series-' + fam] ?? [0, 0, 0, 0]) && near(aEnd, P.css['--series-' + fam] ?? [0, 0, 0, 0]), `the named section's start and end edges are its family color (${fam})`);
  ok(near(qStart, mut) && near(qEnd, mut), 'the "?" section\'s edges are painted --tx-mut at 20000 and at the end');
  ok(!near(qStart, P.css['--series-vermilion']), 'the "?" is not the spurt color');
  await shot('described');

  const tip = await hoverAt(27500);
  ok(tip.includes('Not sure what this is · click to pick the act') && tip.length <= 60, `hover on the "?": "${tip}"`);

  // a real click on the "?" body: the act picker
  const h0 = await ev(() => app._history.index);
  const b = await box();
  await page.mouse.move(xOf(b, 27500), b.y + b.h / 2); await page.mouse.down(); await page.mouse.up(); await wait(500);
  const card = await ev(() => !!document.querySelector('[data-testid="act-type"]'));
  ok(card, 'a click on the "?" opens the act picker');
  if (card) {
    await page.click('[data-testid="act-type"] input, input[data-testid="act-type"]').catch(() => {});
    await page.keyboard.type('Anal penetration'); await wait(300); await page.keyboard.press('Enter'); await wait(400);
    await page.keyboard.press('Escape'); await wait(300);
  }
  await ev(() => { window.__pawDev.tl.mark = null; });   // the selection outline (--reality) would cover the edge
  await page.mouse.move(5, 5); await wait(400);
  const named = (await bases()).find((m) => m.t0 === 20000);
  ok(named?.tag === 'AN1' && !!named.path, `picked: the section is anal penetration (${named?.tag})`);
  ok(await ev(() => app._history.index) - h0 === 1, 'naming it is one undo step');
  const P2 = await painted([[20000, 1.5]]);
  ok(near(P2.px[0], P2.css['--series-anal']), `its edge now paints the anal color (${JSON.stringify(P2.px[0])})`);
  await shot('named');

  await ev(() => app.undo()); await wait(400);
  const back = (await bases()).find((m) => m.t0 === 20000);
  ok(back?.tag === 'act' && !back.path, 'undo: the "?" is back');
  await ev(() => { window.__pawDev.tl.mark = null; });
  await page.mouse.move(5, 5); await wait(300);
  const P3 = await painted([[20000, 1.5]]);
  ok(near(P3.px[0], P3.css['--tx-mut']), 'and painted neutral again');
} finally {
  await ev(() => app.project.close?.({ force: true })).catch(() => {});
  await browser.close().catch(() => {});
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);

// dev/old-acts-check.mjs -- paw-ywgc: an older project (pawproj < 5) opens with its actions on the Actions row, in YOUR test instance
// (node dev/test-app.mjs start ...). Opens <project.pawproj> (an old-format file beside its clip; work on a COPY, the app saves it as
// v5), then checks the marks, the load toast and what the Actions canvas paints: a named action's left edge in its family's
// --series-* color, the "?" in none of them.
//   node dev/old-acts-check.mjs <project.pawproj> <out dir>      (screenshot: <out>/old-acts.png)
import { mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';
import { familyOf, familySeries } from '../src/features/timeline/families.js';

const [proj, out] = process.argv.slice(2);
if (!proj || !out) { console.error('usage: node dev/old-acts-check.mjs <project.pawproj> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : d.choices?.[0]?.id ?? null); });
const near = (a, b, tol = 24) => a[3] > 200 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= tol;

try {
  await page.waitForFunction(() => window.app, null, { timeout: 30000 });
  const op = ev((p) => app.project.openProject(p, { force: true }), proj);
  for (let k = 0; k < 6; k++) { await wait(500); await answer(); }
  await op.catch((e) => console.log('open:', e.message));
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  const D = await ev(() => app.durationMs);
  await ev((D) => { app.player.pause(); app.settings.set('timeline.actionsExpanded', false); app.setView({ start: 0, span: D }); }, D);
  await wait(600);
  const marks = await ev(() => app.doc.marks.map((m) => ({ ...m })));
  console.log(marks.map((m) => `${m.kind} ${m.tag} ${m.t0}-${m.t1 ?? ''}${m.mode ? ' ' + m.mode : ''}`).join('\n'));
  ok(marks.filter((m) => m.kind === 'base').length >= 2, 'the old actions are bases on the Actions row');
  ok(marks.every((m) => !('auto' in m)), 'none carries Describe\'s auto signature');
  const toast = await ev(() => document.body.innerText.match(/[^\n]*old actions? on the Actions row[^\n]*/)?.[0] ?? null);
  ok(!!toast, 'the load toast says what came across: ' + toast);
  ok(!(await ev(() => /mark the actions again/.test(document.body.innerText))), 'no "mark the actions again"');
  const px = await ev(() => {
    const c = document.querySelector('[data-tl-lane="actions"] canvas'), d = c.width / c.clientWidth, ctx = c.getContext('2d'), v = app.view, w = c.clientWidth;
    const css = (k) => { const p = document.createElement('canvas').getContext('2d'); p.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--series-' + k).trim() || '#000'; p.fillRect(0, 0, 1, 1); return [...p.getImageData(0, 0, 1, 1).data]; };
    return { css: Object.fromEntries(['blue', 'green', 'sky', 'lime', 'yellow', 'anal', 'pink', 'violet', 'gray', 'vermilion'].map((k) => [k, css(k)])),
      edges: app.doc.marks.filter((m) => m.kind === 'base').map((m) => ({ id: m.id, edge: [...ctx.getImageData(Math.floor((((m.t0 - v.start) / v.span) * w + 1.5) * d), Math.floor((c.clientHeight / 2) * d), 1, 1).data] })) };
  });
  for (const m of marks.filter((x) => x.kind === 'base')) {
    const e = px.edges.find((x) => x.id === m.id).edge;
    if (m.tag === 'act' && !m.path) ok(!Object.values(px.css).some((c) => near(e, c)), `"?" at ${m.t0} painted in no family color (${e})`);
    else ok(near(e, px.css[familySeries(familyOf(m))]), `${m.tag} at ${m.t0} painted in its family color ${familySeries(familyOf(m))} (${e})`);
  }
  const tl = await page.$('[data-tl-lane="actions"]');
  await (tl ?? page).screenshot({ path: `${out}/old-acts.png` });
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close().catch(() => {});
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);

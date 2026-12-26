// dev/flow-field-check.mjs -- paw-9nvi.8: the Flow field tracker in the Track panel, in YOUR test instance started with
// the REAL sidecar (node dev/test-app.mjs start ... --real-tracker --gb 1; PYTHONPATH=<this checkout>\trackers so its pawtrack
// is the one listed; the CDP_* env it prints), on a copy of a clip. Real CDP mouse.
//   1. the tracker list has flow_field; picked in the Tracker (Track ROI) fold, its controls show as rows, with its own
//      defaults (snap on, input levels off);
//   2. every row of that form (its own params and the shared ones) that has a hint shows it as a tooltip on hover of its label:
//      the tip is open (a popover: the top layer), on screen, visible, and painted (its screenshot region differs from the same region
//      once the pointer has left);
//   3. Ctrl+T tracks with it (no region needed): a run with script points, its params carrying snap_strokes 'on'.
//   node dev/flow-field-check.mjs <clip.mp4> [shot.png]     exits 1 on any FAIL
import { copyFileSync } from 'node:fs';
import { dirname, join, basename, resolve } from 'node:path';
import { connectTestApp } from './cdp-connect.mjs';

const src = process.argv[2], shot = process.argv[3];
if (!src) { console.error('usage: node dev/flow-field-check.mjs <clip.mp4> [shot.png]'); process.exit(2); }
const clip = join(dirname(resolve(src)), 'flowfield-' + basename(src));
copyFileSync(src, clip);
const { browser, page } = await connectTestApp();
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
try {
  await page.reload();
  await page.waitForFunction(() => window.app?.doc && window.__pawDev, null, { timeout: 60000 });
  await ev(async () => { for (const c of (await app.backend.autosaveList()) || []) await app.backend.autosaveClear(c.id); });
  const opening = ev((p) => app.project.openVideo(p, { force: true }), clip).catch(() => {});
  for (let k = 0; k < 8; k++) { await wait(500); await ev(() => { const d = app.dialog; if (d) d.resolve(/^Recover|Save changes/.test(d.title || '') ? 'discard' : /^Replace/.test(d.title || '') ? 'replace' : d.choices?.[0]?.id ?? null); }); }
  await opening;
  await page.waitForFunction(() => (app.doc.media?.durationMs || 0) > 1000 && app.player.ready, null, { timeout: 60000 });
  await page.waitForFunction(() => __pawDev.trackingFor(app).trackers.some((t) => t.id === 'flow_field'), null, { timeout: 90000 }).catch(() => {});

  // 1. picked in the panel
  const t = await ev(() => { const tr = __pawDev.trackingFor(app); tr.selectTracker('flow_field'); app.showPanel?.('tracking'); return tr.trackers.find((x) => x.id === 'flow_field') || null; });
  if (!ok(t && t.roi === 'none', `flow_field listed (roi ${t?.roi})`)) throw new Error('no flow_field: is the instance on the real sidecar with this checkout on PYTHONPATH?');
  await wait(600);
  // the fold's own header when it is shut (a shut kit Section keeps its rows in the DOM, inert: their presence says nothing)
  await ev(() => { document.querySelector('[data-fold="tracker"] > .kit-section-head .kit-section-trigger[aria-expanded="false"]')?.click(); });
  await wait(600);
  const vals = await ev(() => ({ ...__pawDev.trackingFor(app).paramsBy.flow_field }));
  ok(vals.snap_strokes === 'on' && vals.input_levels === 'off' && vals.flow_width === 160, `its defaults: snap ${vals.snap_strokes}, levels ${vals.input_levels}, width ${vals.flow_width}`);
  const rows = await ev(() => [...document.querySelectorAll('[data-fold="tracker"] .kit-pf-row')].map((r) => ({ key: r.dataset.key, label: r.querySelector('.kit-pf-label')?.textContent?.trim() || '' })));
  const own = t.params.filter((p) => /^(flow_|snap_)/.test(p.key)).map((p) => p.key);
  ok(own.every((k) => rows.some((r) => r.key === k)), `its controls are rows of the form: ${own.filter((k) => rows.some((r) => r.key === k)).length} / ${own.length}`);

  // 2. hints as painted tooltips (every hinted row the form shows)
  await wait(1500);
  const hinted = t.params.filter((p) => p.hint && rows.some((r) => r.key === p.key));
  let shown = 0;
  for (const p of hinted) {
    const lab = page.locator(`[data-fold="tracker"] .kit-pf-row[data-key="${p.key}"] .kit-pf-label`).first();
    await lab.scrollIntoViewIfNeeded();
    await wait(500);   // a scroll hides any tip: let it settle first
    const b = await lab.boundingBox();
    if (!b) { ok(false, `${p.key}: label not on screen`); continue; }
    await page.mouse.move(5, 5);
    await wait(150);
    await page.mouse.move(b.x + Math.min(20, b.width / 2), b.y + b.height / 2, { steps: 4 });
    for (let k = 0; k < 2; k++) {   // one more wiggle inside the label if the first hover did not open it (a layout still settling)
      if (await page.waitForFunction(() => document.querySelector('.k-tip')?.matches(':popover-open'), null, { timeout: 2500 }).then(() => true, () => false)) break;
      await page.mouse.move(b.x + Math.min(24, b.width / 2), b.y + b.height / 2 + 1, { steps: 2 });
    }
    await wait(400);   // its fade-in
    const tip = await ev(() => {
      const e = document.querySelector('.k-tip');
      if (!e || !e.matches(':popover-open')) { window.__why = [...document.querySelectorAll(':popover-open')].map((x) => x.className + ':' + (x.textContent || '').slice(0, 60)).join(' / ') || 'nothing open'; return null; }
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);   // a popover: the top layer (it never takes the pointer, so no elementFromPoint)
      return { text: e.textContent, x: r.x, y: r.y, w: r.width, h: r.height, vis: cs.visibility !== 'hidden' && +cs.opacity > 0.5,
        inView: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
    });
    const clip = tip && { x: Math.max(0, tip.x), y: Math.max(0, tip.y), width: Math.max(1, tip.w), height: Math.max(1, tip.h) };
    const on = clip ? await page.screenshot({ clip }) : null;
    if (shot && p.key === 'flow_window') await page.screenshot({ path: shot });
    await page.mouse.move(5, 5);
    await wait(400);
    const off = clip ? await page.screenshot({ clip }) : null;
    const painted = !!on && !!off && !on.equals(off);
    const good = !!tip && tip.text.includes(p.hint.slice(0, 40)) && tip.vis && tip.inView && tip.w > 120 && painted;
    shown += good;
    if (!good || p.key === 'flow_window') ok(good, `${p.key}: hint tooltip ${tip ? `${Math.round(tip.w)}x${Math.round(tip.h)} in view ${tip.inView} visible ${tip.vis} painted ${painted} text ${tip.text.includes(p.hint.slice(0, 40))}` : `not open (open popovers: ${await ev(() => window.__why)})`}`);
  }
  ok(hinted.length >= 10 && shown === hinted.length, `hint tooltips painted on hover: ${shown} / ${hinted.length} hinted rows`);

  // 3. Track with it
  const n0 = await ev(() => __pawDev.trackingFor(app).runs.length);
  await ev(() => document.activeElement?.blur?.());
  await page.mouse.click(5, 5);
  await page.keyboard.press('Control+KeyT');
  await page.waitForFunction((n) => { const tr = __pawDev.trackingFor(app); return !tr.busy && tr.runs.length > n; }, n0, { timeout: 180000 }).catch(() => {});
  const run = await ev(() => { const tr = __pawDev.trackingFor(app), r = tr.runs.at(-1); return r && { tracker: r.tracker, n: r.points.at.length, snap: r.params?.snap_strokes, err: tr.error }; });
  ok(run?.tracker === 'flow_field' && run.n > 4 && run.snap === 'on', `Ctrl+T: a flow_field run with ${run?.n} points, snap ${run?.snap}${run?.err ? `, error ${run.err}` : ''}`);
} catch (e) {
  fails++;
  console.log('FAIL', e.message);
}
await browser.close().catch(() => {});
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

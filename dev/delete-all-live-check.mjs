// dev/delete-all-live-check.mjs -- paw-q8jh: Ctrl+A then Delete on live pieces clears them in one go. dev/shell.html (mock backend)
// on its own vite, headless Edge. No clip: a synthetic run over two shots (a cut at 6 s), one point dragged first (a hand modifier on
// the piece, as in real use). Real keys on the page, asserted on the store and on what the page says:
//  1. one Ctrl+A + Delete: no point left, no live Patch, both pieces baked empty, the lane says empty;
//  2. a second Ctrl+A + Delete changes nothing.
//   node dev/delete-all-live-check.mjs <out dir>          (screenshots <out>/delete-all-live-*.png); exits 1 on any FAIL
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const out = process.argv[2];
if (!out) { console.error('usage: node dev/delete-all-live-check.mjs <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-delall-vite'), server: { port: 0 }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true }), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const END = 12000, CUT = 6000;
const state = () => ev(() => ({
  n: app.script.length,
  patches: (app.doc.fx || []).filter((e) => (e.kind === 'patch' || e.kind === 'nudge') && !e.baked).length,
  empty: (app.doc.bakedEmpty || []).length,
  fx: JSON.stringify(app.doc.fx || []),
}));
/** stroke lane: its rect; what the page says about the stroke (status bar, lane header) */
const lane = () => ev(() => {
  const o = [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')), r = o.getBoundingClientRect();
  const text = document.body.innerText;
  return { x: r.left, y: r.top, w: r.width, h: r.height, status: (text.match(/stroke\s*·\s*\d+ points?/) || [''])[0], empty: /STROKE\s*\n\s*empty/i.test(text) };
});
const selectAllDelete = async () => { await page.keyboard.press('Control+A'); await wait(200); await page.keyboard.press('Delete'); await wait(800); };

try {
  await page.goto(vite.resolvedUrls.local[0] + 'dev/shell.html?mode=refine');
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 60000 });
  await ev(async ({ END, CUT }) => {
    const [Dv, t, fs] = await Promise.all([import('/src/lib/runs.js'), import('/src/features/tracking/tracking.svelte.js'), import('/src/features/timeline/from-scenes.js')]);
    const tr = t.trackingFor(app);
    tr.runs = []; app.doc.ghosts = []; tr.select('');
    app.doc.axes = { stroke: [] }; app.doc.fx = [];
    app.doc.media = { ...app.doc.media, durationMs: END, width: 1920, height: 1080, hash: { algo: 'q1', value: 'delallcheck0001' } };
    fs.setScenes(app.doc, [{ start_ms: 0, end_ms: CUT }, { start_ms: CUT, end_ms: END }]);
    const T = Array.from({ length: 241 }, (_, i) => Math.round((i * END) / 240)), pts = [];
    for (let at = 200, k = 0; at < END; at += 400, k++) pts.push({ at, pos: k % 2 ? 85 : 15 });
    const run = Dv.makeRun({ n: 1, tracker: { id: 'flow_field', name: 'Flow field' }, params: { axis: 'auto' }, range: { start: 0, end: END }, roi: null,
      result: { samples: T.map((x) => [x, 0.5]), points: pts, scenes: [{ start_ms: 0, end_ms: END, sign: 1 }], channels: {}, notes: [] }, frames: Dv.newFrames(), runs: [] });
    tr.runs = [run]; app.doc.ghosts = [tr.ghostOf(run)]; tr.select(run.id);
    app.doc.runRanges = [{ id: 'rr1', run: run.id, t0: 0, t1: END, layer: 0 }];   // the run plays where its range is
    app.setActiveAxis('stroke');
    app.setView({ start: 0, span: END });
  }, { END, CUT });
  await page.waitForFunction(() => app.liveOf?.('stroke')?.spans?.length >= 2 && app.script.length > 20, null, { timeout: 20000 })
    .catch(async (e) => { console.log('live:', JSON.stringify(await ev(() => ({ spans: app.liveOf?.('stroke')?.spans?.map((s) => [s.t0, s.t1]), n: app.script.length, shots: app.doc.shots.map((s) => [s.start_ms, s.end_ms]), ghosts: app.doc.ghosts.length })))); throw e; });
  await wait(800);
  const spans = await ev(() => app.liveOf('stroke').spans.length);

  // a hand edit first: one point dragged down (a Nudge / Patch on the piece)
  const p = await ev(() => app.script.find((q) => q.at > 2000)), L = await lane(), v = await ev(() => app.view);
  const X = L.x + ((p.at - v.start) / v.span) * L.w, Y = L.y + 10 + (1 - p.pos / 100) * (L.h - 20);
  await page.mouse.move(X, Y); await page.mouse.down(); await page.mouse.move(X, Y + 25, { steps: 5 }); await page.mouse.up(); await wait(400);
  const s0 = await state(), l0 = await lane();
  ok(s0.n > 20 && s0.patches >= 1, `live: ${spans} pieces, ${s0.n} points, ${s0.patches} hand modifier(s); "${l0.status}"`);
  await page.screenshot({ path: `${out}/delete-all-live-before.png` });

  // 1.
  await selectAllDelete();
  const s1 = await state(), l1 = await lane();
  ok(s1.n === 0, `one Ctrl+A + Delete: ${s1.n} points left`);
  ok(s1.patches === 0, `no live Nudge / Patch left (${s1.patches})`);
  ok(s1.empty === spans, `the pieces baked empty: ${s1.empty} of ${spans}`);
  ok(/· 0 points/.test(l1.status) && l1.empty, `on screen: "${l1.status}", lane ${l1.empty ? 'empty' : 'not empty'}`);
  await page.screenshot({ path: `${out}/delete-all-live-after.png` });

  // 2.
  await selectAllDelete();
  const s2 = await state();
  ok(s2.n === 0 && s2.fx === s1.fx && s2.empty === s1.empty, `a second Ctrl+A + Delete changes nothing (${s2.n} points, ${s2.empty} marks, modifiers ${s2.fx === s1.fx ? 'same' : 'changed'})`);
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
await vite.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

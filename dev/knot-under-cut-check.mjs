// dev/knot-under-cut-check.mjs -- paw-tx09c in YOUR test instance (node dev/test-app.mjs start --rig ...; CDP_* env). No clip: a
// synthetic run over two shots (a cut at 6 s), its second shot's level set to knots with the first knot ON the cut (pos 50). Real CDP
// pointer on the Track tab's combined lane, asserted on the store:
//  1. a drag on the knot moves the knot (its pos), the cut stays where it was (the cut line yields to the knot, as to a point);
//  2. a drag on the cut line where no knot is moves the cut.
//   node dev/knot-under-cut-check.mjs <out dir>          (screenshot <out>/knot-under-cut.png)
//   node dev/knot-under-cut-check.mjs <out dir> --shell  the same in dev/shell.html (mock backend) on its own vite, headless Edge
//                                                        (no test instance: when the window cannot start)
import { mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [out, mode] = process.argv.slice(2);
if (!out) { console.error('usage: node dev/knot-under-cut-check.mjs <out dir> [--shell]'); process.exit(2); }
mkdirSync(out, { recursive: true });
let vite = null;
async function shell() {
  const [{ createServer }, { chromium }, { tmpdir }, { join }] = await Promise.all([import('vite'), import('playwright'), import('node:os'), import('node:path')]);
  vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-knotcut-vite'), server: { port: 0 }, logLevel: 'error' });
  await vite.listen();
  const browser = await chromium.launch({ channel: 'msedge', headless: true }), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(vite.resolvedUrls.local[0] + 'dev/shell.html?mode=track');
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 60000 });
  await page.evaluate(async () => {   // what start.js exposes with VITE_EXPOSE_APP
    const [r, t, fs] = await Promise.all([import('/src/lib/runs.js'), import('/src/features/tracking/tracking.svelte.js'), import('/src/features/timeline/from-scenes.js')]);
    window.__pawDev = { ...r, trackingFor: t.trackingFor, setScenes: (l, fx) => fs.setScenes(window.app.doc, l, fx) };
  });
  return { browser, page };
}
const { browser, page } = mode === '--shell' ? await shell() : await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const END = 20000, CUT = 6000;
/** the combined lane's pointer canvas and the screen px of (t, pos) on it (lanes/geom.js: PAD 10) */
const lanePx = (t, pos) => ev(({ t, pos }) => {
  const c = document.querySelector('[data-tracklane="combined"] canvas.over'), r = c.getBoundingClientRect(), v = app.view;
  return { x: r.x + ((t - v.start) / v.span) * r.width, y: r.y + 10 + (1 - pos / 100) * (r.height - 20), w: r.width, h: r.height };
}, { t, pos });
const state = () => ev(() => { const tr = window.__pawDev.trackingFor(app); return { cut: app.doc.shots[1]?.start_ms, knots: tr.whereOf(1, window.RID)?.knots, level: tr.whereOf(1, window.RID)?.level }; });
async function drag(x0, y0, dx, dy) {
  await page.mouse.move(x0, y0); await wait(150); await page.mouse.down();
  for (let k = 1; k <= 10; k++) await page.mouse.move(x0 + (dx * k) / 10, y0 + (dy * k) / 10);
  await page.mouse.up(); await wait(600);
}

try {
  if (!vite) await page.reload();
  await page.waitForFunction(() => window.app?.doc && window.__pawDev, null, { timeout: 30000 });
  await ev(({ END, CUT }) => {
    const Dv = window.__pawDev, tr = Dv.trackingFor(app);
    tr.runs = []; app.doc.ghosts = []; tr.select('');
    app.setMode('track');
    app.doc.media = { ...app.doc.media, width: 1920, height: 1080, hash: { algo: 'q1', value: 'knotcutcheck01' } };
    Dv.setScenes([{ start_ms: 0, end_ms: CUT }, { start_ms: CUT, end_ms: END }]);
    const T = Array.from({ length: 601 }, (_, i) => Math.round((i * END) / 600));
    const run = Dv.makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: { axis: 'auto' }, range: { start: 0, end: END }, roi: null,
      result: { samples: T.map((t) => [t, 0.5 + 0.4 * Math.sin(t / 300)]), points: [{ at: 100, pos: 10 }, { at: END - 100, pos: 90 }], scenes: [{ start_ms: 0, end_ms: END, sign: 1 }], channels: {}, notes: [] },
      frames: Dv.newFrames(), runs: [] });
    tr.runs = [run];
    app.doc.ghosts = [tr.ghostOf(run)];
    tr.select(run.id);
    window.RID = run.id;
    tr.setStrokes(1, { level: 'knots', knots: [[CUT, 50], [12000, 50], [END, 50]] }, { id: run.id });
    app.setView({ start: 0, span: END });
    app.player.seek(10000);
  }, { END, CUT });
  await page.waitForFunction(() => document.querySelector('[data-tracklane="combined"] canvas.over') && document.querySelector('[data-testid="lane-cut-lines"]'), null, { timeout: 15000 });
  await wait(1000);
  const s0 = await state();
  ok(s0.cut === CUT && s0.level === 'knots' && s0.knots?.[0]?.[0] === CUT && s0.knots[0][1] === 50, `a knot on the cut: ${JSON.stringify(s0)}`);

  // 1. the knot under the cut line
  const k = await lanePx(CUT, 50);
  await page.mouse.move(k.x, k.y); await wait(300);
  const cur = await ev(() => getComputedStyle(document.querySelector('[data-tracklane="combined"] canvas.over')).cursor);
  ok(cur !== 'col-resize', `hover on the knot: not the cut's cursor (${cur})`);
  await drag(k.x, k.y, 0, 40);
  const s1 = await state();
  ok(s1.knots?.[0]?.[1] < 45, `the knot moved down: pos ${s1.knots?.[0]?.[1]} (was 50)`);
  ok(s1.cut === CUT, `the cut stayed: ${s1.cut} ms`);
  await page.screenshot({ path: `${out}/knot-under-cut.png` });

  // 2. the cut line where no knot is (pos 90: the knot is at ~30 now, the auto line nowhere near the top)
  const c = await lanePx(CUT, 90);
  await drag(c.x, c.y, 60, 0);
  const s2 = await state();
  ok(s2.cut > CUT + 400, `the cut moved where no knot is: ${CUT} -> ${s2.cut} ms`);
  await page.screenshot({ path: `${out}/knot-under-cut-moved.png` });
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
await vite?.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

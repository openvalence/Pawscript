// dev/tracker-jobs-escape-check.mjs -- Esc and K in dev/shell.html (mock backend, its sidecar held by the page) on its own vite,
// headless Edge, real key presses:
//  1. Esc while the background seeder trains: the seeder keeps running (Esc is not the tracker's);
//  2. a Track runs, focus on the body: ` opens the real feedback note; what takes the focus in the next 1.2 s is logged; Esc
//     closes the note and the Track keeps running: with the note focused, with typed text and the focus gone, and after the
//     empty note closed by its blur rule (focus back on the body); then Esc with no note stops the Track;
//  3. K over a run it cannot split: a toast with the reason, the playhead does not move.
//   node dev/tracker-jobs-escape-check.mjs <out dir>     (screenshot <out>/split-why.png)
import { mkdirSync } from 'node:fs';

const [out] = process.argv.slice(2);
if (!out) { console.error('usage: node dev/tracker-jobs-escape-check.mjs <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const [{ createServer }, { chromium }, { tmpdir }, { join }] = await Promise.all([import('vite'), import('playwright'), import('node:os'), import('node:path')]);
const vite = await createServer({ root: new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), cacheDir: join(tmpdir(), 'pawscript-escape-vite'), server: { port: 0 }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true }), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const END = 20000;

try {
  await page.goto(vite.resolvedUrls.local[0] + 'dev/shell.html?mode=track');
  await page.waitForFunction(() => window.app?.doc, null, { timeout: 60000 });
  await ev(async (END) => {
    const [r, t] = await Promise.all([import('/src/lib/runs.js'), import('/src/features/tracking/tracking.svelte.js')]);
    const tr = t.trackingFor(app);
    window.TR = tr;
    // the sidecar holds every job until it is canceled
    window.PEND = [];
    app.backend.sidecar = (req, ctx) => new Promise((res) => window.PEND.push({ owner: ctx.owner, cmd: req.cmd, res, onEvent: ctx.onEvent }));
    // a held Track sends progress every 100 ms, as a real one does (the status-bar task, the lanes' band and the feed redraw)
    let n = 0;
    setInterval(() => { n++; for (const p of window.PEND) if (p.cmd === 'track') p.onEvent?.({ type: 'progress', done: n % 600, total: 600, stage: 'track', t_ms: ((n * 33) % END) }); }, 100);
    app.backend.cancelSidecar = (owner) => { for (const p of window.PEND.splice(0)) if (p.owner === owner) p.res({ result: null, error: null, canceled: true }); else window.PEND.push(p); };
    app.setMode('track');
    tr.runs = []; app.doc.ghosts = []; tr.select('');
    const T = Array.from({ length: 601 }, (_, i) => Math.round((i * END) / 600));
    const run = r.makeRun({ n: 1, tracker: { id: 'tapnext_points', name: 'TAPNext++' }, params: { axis: 'auto' }, range: { start: 0, end: END }, roi: null,
      result: { samples: T.map((x) => [x, 0.5 + 0.4 * Math.sin(x / 300)]), points: [{ at: 100, pos: 10 }, { at: END - 100, pos: 90 }], scenes: [{ start_ms: 0, end_ms: END, sign: 1 }], channels: {}, notes: [] },
      frames: r.newFrames(), runs: [] });
    tr.runs = [run];
    app.doc.ghosts = [tr.ghostOf(run)];
    app.doc.runRanges = [{ run: run.id, t0: 0, t1: END, layer: 0 }];
    app.doc.selection = { ...app.doc.selection, ats: new Set() }; app.doc.range = null;
    app.player.seek(10000);
  }, END);
  await wait(500);
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});

  // 1. the background seeder does not take Esc
  await ev(() => { window.SEED = TR.job('seed', { cmd: 'seed_train' }, { owner: 'seeder', task: false }).then((r) => (window.SEED_R = r)); });
  await page.waitForFunction(() => TR.busy === 'seed', null, { timeout: 5000 });
  await page.keyboard.press('Escape'); await wait(300);
  ok(await ev(() => TR.busy === 'seed' && !window.SEED_R), 'Esc while the seeder trains: it keeps running');
  await ev(() => TR.cancelOwner('seeder')); await page.waitForFunction(() => !TR.busy, null, { timeout: 5000 });

  // 2. a Track and the real feedback note (` and Esc are real key presses; the focus starts on the body)
  await ev(() => {
    window.FOCUS_LOG = [];
    const d = (el) => (!el ? 'null' : el === document.body ? 'body' : el.tagName.toLowerCase() + (el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''));
    document.addEventListener('focusout', (e) => window.FOCUS_LOG.push({ ms: Math.round(performance.now()), from: d(e.target), to: d(e.relatedTarget), stack: new Error().stack.split('\n').slice(2, 7).join(' | ') }), true);
    TR.job('track', { cmd: 'track' }, { range: { t0: 0, t1: 20000 } }).then((r) => (window.TRACK_R = r));
  });
  await page.waitForFunction(() => TR.busy === 'track', null, { timeout: 5000 });
  const bodyFocus = () => ev(() => { document.activeElement?.blur?.(); return document.activeElement === document.body; });
  const note = () => ev(() => { const el = document.querySelector('input[aria-label="Feedback note"]'); return { open: !!el, focused: !!el && document.activeElement === el, active: document.activeElement === document.body ? 'body' : document.activeElement?.tagName.toLowerCase() }; });
  const running = () => ev(() => TR.busy === 'track' && !window.TRACK_R);
  ok(await bodyFocus(), 'the focus starts on the body');
  // (a) ` then nothing for 1.2 s: does anything take the focus from the note?
  await page.keyboard.press('`');
  const t0 = await ev(() => Math.round(performance.now()));
  await wait(1200);
  let n = await note();
  const took = await ev((t0) => window.FOCUS_LOG.filter((x) => x.ms >= t0), t0);
  for (const x of took) console.log(`     focusout +${x.ms - t0} ms: ${x.from} -> ${x.to}  ${x.stack}`);
  ok(n.open && n.focused, `\` opens the note and it keeps the focus for 1.2 s during a Track (open ${n.open}, focus on ${n.active})`);
  await page.keyboard.press('Escape'); await wait(300);
  n = await note();
  ok(!n.open && await running(), 'Esc with the note focused: the note closes, the Track keeps running');
  // (b) typed text, the focus leaves the field (the note stays open): Esc closes it
  await page.keyboard.press('`'); await wait(200);
  await page.keyboard.type('abc');
  await bodyFocus(); await wait(200);
  n = await note();
  ok(n.open && !n.focused, 'typed text, focus on the body: the note stays open');
  await page.keyboard.press('Escape'); await wait(300);
  n = await note();
  ok(!n.open && await running(), 'Esc with the note open but not focused: the note closes, the Track keeps running');
  // (c) the empty note loses the focus: it closes by its blur rule
  await page.keyboard.press('`'); await wait(200);
  await bodyFocus(); await wait(200);
  n = await note();
  ok(!n.open, 'the empty note closes when it loses the focus');
  // (d) no note: Esc stops the Track
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !!window.TRACK_R, null, { timeout: 6000 }).catch(() => {});
  ok(await ev(() => window.TRACK_R?.canceled === true && !TR.busy), 'Esc with no note: the Track stops');

  // 3. K over a run with no point to cut at: the reason, as a toast
  await ev(() => { const g = app.doc.ghosts[0]; app.doc.ghosts = [{ ...g, script: [] }]; });
  await wait(300);
  const s = await ev(() => ({ run: TR.runAtTime(app.player.timeMs)?.id || null, why: TR.splitBlock(), t: app.player.timeMs }));
  console.log('     split here:', JSON.stringify(s));
  ok(!!s.run && !!s.why, 'a run plays here and cannot be split');
  await page.keyboard.press('k'); await wait(400);
  const text = await ev(() => document.body.innerText);
  ok(text.includes(s.why), `K: a toast with the reason ("${s.why}")`);
  ok(await ev((t) => app.player.timeMs === t, s.t), 'the playhead stayed');
  await page.screenshot({ path: `${out}/split-why.png` });
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
await vite.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

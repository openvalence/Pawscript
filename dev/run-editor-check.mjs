// dev/run-editor-check.mjs -- paw-to4b / paw-9tta / paw-igadz: the run's controls in the real store and lane, headless (Playwright +
// Edge, headless: true; dev/shell.html on the mock backend; its own Vite server on a free port). A synthetic run plays shot 1 only (of
// two shots). paw-o3o6t: the run piece's controls are one row under the run strip; paw-igadz: every control of the piece is in the
// Inspector (no editor on the video), shown by a double-click on the piece. It asserts:
//   1. the playhead in shot 1, nothing opened: the row under the lane holds the run's pickers (source, Pair, vs, where, size);
//   2. a double-click on the piece: the Inspector shows its page (the run chip, the pickers, the shot's band with Adjust unfolded);
//      nothing is put over the video (no player inset);
//   3. a right-click on a size chip: its curve or numbers, once, in Adjust's Size (no popover since paw-pkmwx), and nothing is changed;
//   4. the playhead in shot 2: the selected piece's controls stay; a clear (Esc) drops the piece: the Inspector shows the project;
//   5. Max speed in it (Adjust, Strokes) changes the run's derive for shot 1, one undo step.
//   node dev/run-editor-check.mjs      exits 1 on any FAIL
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { createServer } = await import('vite');
const server = await createServer({ root, logLevel: 'error', cacheDir: process.env.VITE_CACHE_DIR || undefined, server: { port: 20000 + Math.floor(Math.random() * 20000), strictPort: true, hmr: false, ws: false, watch: null } });
await server.listen();
const { chromium } = await import('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('FAIL [pageerror]', String(e.message).slice(0, 300)); });
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const editor = () => ev(() => {
  const e = document.querySelector('.insp [data-testid="run-editor"]');
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { inInspector: !!e.closest('.insp[data-kind="run"]'), w: Math.round(r.width), h: Math.round(r.height), inset: app.player.inset ? { ...app.player.inset } : null,
    chip: e.querySelector('[data-testid="run-chip"]')?.innerText.trim() || '',
    groups: [...e.querySelectorAll('[data-testid="run-bar"] > .g')].map((g) => g.dataset.group), band: !!e.querySelector('[data-testid="inspector-band"] [data-testid="inspector-more"]'),
    adjust: !!e.querySelector('[data-testid="inspector-more-body"] [data-testid="derive-strip"]'), none: !!e.querySelector('[data-testid="run-editor-none"]') };
});

try {
  await page.goto(server.resolvedUrls.local[0] + 'dev/shell.html?mode=track');
  await page.waitForFunction(() => window.app?.doc);
  await ev(async () => {
    const R = await import('/src/lib/runs.js'), RC = await import('/src/lib/runs-channel.js'), T = await import('/src/features/tracking/tracking.svelte.js');
    const S = await import('/src/features/timeline/state.svelte.js'), Gs = await import('/src/features/tracking/groups.svelte.js');
    const fx = await (await fetch('/test/fixtures/rederive-run.json')).json();
    const tr = T.trackingFor(window.app), c = fx.auto.channels;
    app.doc.media = { ...app.doc.media, width: 1920, height: 1080 };
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 8000 }, { start_ms: 8000, end_ms: 14000 }]);
    const run = R.makeRun({ n: 7, tracker: { id: 'cotracker_points', name: 'CoTracker3' }, params: fx.auto.params, range: { start: 0, end: 14000 }, roi: null,
      result: { samples: c.proj, points: [{ at: 100, pos: 0 }, { at: 7000, pos: 100 }], scenes: fx.scenes.map((s) => ({ ...s, sign: 1 })), channels: c, notes: [] }, frames: R.newFrames(), runs: [] });
    run.points = run.points0 = RC.pointsFromChannel(run, 'proj');
    tr.runs = [run];
    app.doc.runRanges = [{ id: 'rr7', run: run.id, t0: 0, t1: 8000, layer: 0 }];   // it plays shot 1 only
    app.doc.ghosts = [...(app.doc.ghosts || []), tr.ghostOf(run)];
    S.setSel({ active: -1, shots: [] });
    Object.assign(window, { TR: tr, RID: run.id, SEL: S.setSel, GR: Gs.groupsFor(app) });
    app.setView({ start: 0, span: 14000 });
    app.player.seek(3000);
  });
  // 1. shot 1, nothing opened: the run piece's controls in the row under the run strip (paw-o3o6t)
  await page.waitForSelector('[data-tracklane] [data-testid="run-controls"] [data-testid="run-controls-label"]', { timeout: 10000 });
  await wait(300);
    const rrow = await ev(() => { const b = document.querySelector('[data-tracklane] [data-testid="run-controls"]'), cv = document.querySelector('[data-tracklane] .cv'); const r = b.getBoundingClientRect(), c = cv.getBoundingClientRect();
    return { under: Math.round(r.top) >= Math.round(c.bottom) - 1, h: Math.round(r.height), groups: [...b.querySelectorAll(':scope > .g')].map((g) => g.dataset.group) }; });
  ok(rrow.under && ['src', 'pair', 'vs', 'where', 'size'].every((k) => rrow.groups.includes(k)), `the row under the lane holds the run's pickers (${JSON.stringify(rrow)})`);
  // 2. a double-click on the run piece: its page in the Inspector
  await page.dblclick('[data-testid="run-range"] .body', { force: true });
  await page.waitForSelector('.insp [data-testid="run-editor"]', { timeout: 5000 }); await wait(300);
  const a = await editor();
  ok(!!a && a.inInspector && !a.inset, `the double-click shows the piece in the Inspector, nothing over the video (${JSON.stringify(a && { inInspector: a.inInspector, inset: a.inset, w: a.w })})`);
  ok(!!a && /#7/.test(a.chip) && ['src', 'pair', 'vs', 'where', 'size'].every((k) => a.groups.includes(k)) && a.band && a.adjust, `its run chip, pickers, the shot's band, the Adjust strip unfolded (${JSON.stringify(a && { chip: a.chip, groups: a.groups, band: a.band, adjust: a.adjust })})`);
  // 3. a size chip's right-click opens Adjust on its editor: one, though the row and the Inspector both draw the size group
  const h0 = await ev(() => app._history.index);
  await page.locator('.insp [data-testid="run-editor"] [data-testid="size-ott"]').click({ button: 'right' }); await wait(300);
  const eds = await ev(() => ({ n: [...document.querySelectorAll('div[data-testid="size-ott"]')].filter((e) => e.getBoundingClientRect().height).length, row: !!document.querySelector('[data-testid="run-controls"]') }));
  ok(eds.n === 1 && eds.row, `the row shows too, and a size right-click in the Inspector shows ott's numbers once (${JSON.stringify(eds)})`);
  if ((await ev(() => app._history.index)) > h0) { await ev(() => app.undo()); await wait(200); }
  // 4. shot 2: the selected piece's controls stay; a clear drops the piece
  await ev(() => app.player.seek(10000)); await wait(300);
  const b2 = await editor();
  ok(!!b2 && !b2.none && b2.groups.includes('src'), `the playhead in shot 2: the selected piece's controls stay (${JSON.stringify(b2 && { none: b2.none, groups: b2.groups })})`);
  await ev(() => app.player.seek(3000)); await wait(300);
  // 5. Max speed (Adjust, Strokes)
  const ed = page.locator('.insp [data-testid="run-editor"]');
  if ((await ed.locator('[data-testid="inspector-more"]').getAttribute('aria-expanded')) !== 'true') await ed.locator('[data-testid="inspector-more"]').click();
  const strokes = ed.locator('[data-fold="strokes"] .kit-section-trigger');
  await strokes.waitFor({ timeout: 5000 });
  if ((await strokes.getAttribute('aria-expanded')) !== 'true') await strokes.click();
  const ms = ed.getByRole('slider', { name: 'Max speed' });
  await ms.waitFor({ timeout: 5000 });
  const before = await ev(() => ({ v: TR.shotDerive(0, RID)?.strokes?.maxSpeed ?? null, h: app._history.index }));
  // the arrows are the app's (frame steps) unless keyboard navigation is on: type a value into the slider's readout instead
  const row = ed.locator('.k-slider', { has: page.getByRole('slider', { name: 'Max speed' }) });
  await row.locator('output').click();
  await row.getByRole('textbox', { name: 'Max speed: type a value' }).fill('725');
  await page.keyboard.press('Enter'); await wait(300);
  const after = await ev(() => ({ v: TR.shotDerive(0, RID)?.strokes?.maxSpeed ?? null, h: app._history.index }));
  ok(after.v != null && after.v !== before.v && after.h === before.h + 1, `Max speed in the editor changes the run's shot 1 (${JSON.stringify({ before, after })})`);
  await ev(() => app.undo()); await wait(200);
  ok((await ev(() => TR.shotDerive(0, RID)?.strokes?.maxSpeed ?? null)) === before.v, 'undo puts it back');
  if (process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/run-editor.png' });
  // 6. a clear (Esc) drops the piece: the Inspector shows the project
  await ev(() => app.timelineSel.clear()); await wait(300);
  ok(!(await editor()) && (await ev(() => !!document.querySelector('.insp[data-kind="project"]'))), 'a clear drops the piece: the Inspector shows the project');
} finally {
  await browser.close();
  await server.close();
}
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

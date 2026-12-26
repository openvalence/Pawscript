// dev/run-bar.mjs -- paw-o3o6t: on the Track tab the run's controls (source, Pair, vs camera, the fusion pad and its pin, depth,
// where, size) are one fixed row under the run strip (TrackingLane `run-controls`), acting on the selected run piece, else the one at the
// playhead. A check reaches them with `await runCtl(page)` first: it moves the playhead into a run piece when none plays there and
// waits for the row's controls, so `.pick .src`, `[data-testid="fuse-pad"]`, ... are on screen. Nothing folds: the row scrolls.
const ROW = '[data-testid="run-controls"]';

export async function runCtl(page, { timeout = 10000 } = {}) {
  await page.waitForSelector('[data-testid="run-range"]', { timeout });
  const err = await page.evaluate(async () => {
    // the built app exposes trackingFor on __pawDev (VITE_EXPOSE_APP); dev/shell.html under Vite imports the module
    const tf = window.__pawDev?.trackingFor ?? (await import('/src/features/tracking/tracking.svelte.js')).trackingFor;
    const tr = tf(app), t = app.player.timeMs;
    const r = tr.runRanges.find((x) => t >= x.t0 && t < x.t1) || tr.runRanges[0];
    if (!r) return 'no run range (app.doc.runRanges)';
    if (!(t >= r.t0 && t < r.t1)) app.player.seek((r.t0 + r.t1) / 2);
    return '';
  });
  if (err) throw new Error('runCtl: ' + err);
  await page.waitForSelector(`${ROW} [data-testid="run-controls-label"]`, { timeout });
}

/** Kept for older checks: the row has nothing to fold. */
export async function runClose() {}

/** The row's controls: how many, and its groups in order. */
export async function runBarCount(page) {
  await runCtl(page);
  return page.evaluate((sel) => {
    const bar = document.querySelector(sel), ctl = (el) => (el ? el.querySelectorAll('button, [role="note"]').length : 0);
    const row = [...bar.querySelectorAll(':scope > .g')].reduce((a, g) => a + ctl(g), 0);
    return { fixed: 0, row, folded: 0, total: row, groups: [...bar.querySelectorAll(':scope > .g')].map((g) => g.dataset.group) };
  }, ROW);
}

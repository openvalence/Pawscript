// dev/range-handles-check.mjs -- paw-y9knm: Autorange's band handles in YOUR test instance (node dev/test-app.mjs start ...; the CDP_*
// env it prints) on a generated clip (made here with dev/make-loop-clip.mjs when missing). One scene, a synthetic stroke, Refine,
// Autorange on, the band split at 7 s from the Range menu; then every handle kind hovered and dragged diagonally:
//   edge     hover: it is the hot handle, ns-resize; drag: its level moves, no piece end moves (one "Range: edge" step)
//   end bar  hover: ew-resize; drag: that end in time (snapping onto the playhead, Scrub on hover off; Shift: no snap), no level moves; double-click:
//            the piece back to auto
//   key      double-click an edge: a key there, the edge where it was; over it the key wins (not the edge); drag: its level only;
//            Alt+drag: its time only (cursor move); double-click: deleted
//   point    a press on a point is the lane's (no hot handle, cursor grab)
// Also: 3 px of drift across a bar writes nothing; Esc mid-drag puts the end back; a key dragged past the top stops there and
// follows at once on the way back; a narrow piece's two bars both take a press (left half: start, right half: end).
// Screenshots of the band in <out dir>.
//   node dev/range-handles-check.mjs <clip.mp4> <out dir>      exits 1 on any FAIL
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/range-handles-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
if (!existsSync(clip)) spawnSync(process.execPath, [new URL('./make-loop-clip.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), clip, '--secs', '30'], { stdio: 'inherit' });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });

const V = { start: 2000, span: 10000 }, SPLIT = 7000, STEP = 350;
try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await ev((STEP) => {
    app.player.pause();
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 30000, tags: ['anal'] }]);
    const s = [];
    for (let t = STEP / 2, k = 0; t < 30000; t += STEP, k++) s.push({ at: t, pos: k % 2 ? 15 + (k % 3) * 3 : 85 - (k % 3) * 3 });
    app.transact('Synthetic strokes', () => { app.doc.axes = { ...app.doc.axes, stroke: s }; });
    app.setMode('refine');
    app.player.seek(500);   // the playhead out of view
    window.__pawDev.tl.mark = null; window.__pawDev.tl.fx = null; window.__pawDev.tl.cut = null;
  }, STEP);
  await ev(() => app.commands.run('timeline.autorange'));
  await ev((V) => app.setView(V), V);
  await page.mouse.move(5, 5); await wait(900);
  const lane = await ev(() => { const c = [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const X = (t) => lane.x + ((t - V.start) / V.span) * lane.w, posPx = 100 / (lane.h - 20);
  const free = (t) => Math.round((t - STEP / 2) / STEP) * STEP + STEP;   // the time halfway between two points (no point within 21 px)
  const hs = () => ev(() => window.__rangeHandles || []), hot = () => ev(() => window.__rangeHot);
  const edgeY = (id, t) => ev(([id, x]) => window.__rangeEdgeY?.(id, x), [id, X(t) - lane.x]).then((y) => (y == null ? null : lane.y + y));
  const cursor = () => ev(() => [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')).style.cursor);
  const st = () => ev(() => ({ undo: app.history.undoLabel, bands: app.doc.finish?.bands || [], keys: app.doc.finish?.keys || [] }));
  const wide = (name) => page.screenshot({ path: `${out}/${name}.png`, clip: { x: lane.x, y: lane.y - 4, width: lane.w, height: lane.h + 8 } });
  const hover = async (x, y) => { await page.mouse.move(x - 20, y - 10); await wait(80); await page.mouse.move(x, y); await wait(300); return { hot: await hot(), cur: await cursor() }; };
  const dragTo = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await wait(150); await page.mouse.down(); for (let k = 1; k <= 8; k++) { await page.mouse.move(x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8); await wait(30); } await wait(150); await page.mouse.up(); await wait(500); };
  const lv = (b) => JSON.stringify([b.dlo, b.dhi, b.dlo1, b.dhi1]);

  ok(await ev(() => !!app.doc.finish?.autorange), 'Autorange is on');
  let h0 = await hs();
  ok(h0.filter((q) => q.part === 'edge').length >= 2 && h0.filter((q) => q.part === 'end').length >= 1, `the band's edges and end bars: ${h0.map((q) => q.id).join(' ')}`);
  await wide('0-band');

  // the band split at 7 s from the Range menu (two pieces: an end bar each side of 7 s)
  await page.mouse.click(X(SPLIT), lane.y + lane.h / 2, { button: 'right' }); await wait(300);
  const items = page.locator('[role=menu] [role^=menuitem]'), texts = await items.allTextContents(), ri = texts.findIndex((s) => /^\s*Range\b/.test(s));
  ok(ri >= 0, `the stroke menu has Range (${texts.filter((t) => /Range/.test(t)).join(' | ')})`);
  await items.nth(ri).hover(); await wait(300);
  const sub = await page.locator('[role=menu] [role^=menuitem]').allTextContents();
  ok(sub.some((t) => /Strength/.test(t)) || (await ev(() => document.body.innerText.includes('Strength'))), 'the Range menu offers the strength (was Intensity)');
  await page.locator('[role=menu] [role^=menuitem]', { hasText: 'Split band here' }).first().click(); await wait(500);
  h0 = await hs();
  const pieces = (await st()).bands.map((b) => [b.t0, b.t1]);
  ok(pieces.length === 2 && pieces[1][0] === SPLIT, `split at 7 s: ${JSON.stringify(pieces)}`);
  await page.mouse.move(5, 5); await wait(300);
  await wide('1-split');

  // edge: the first piece's top edge
  const E1 = h0.find((q) => q.part === 'edge' && q.edge === 'hi' && q.x < X(SPLIT) - lane.x)?.id, te = free(4200);
  const ey = await edgeY(E1, te);
  let hv = await hover(X(te), ey);
  ok(hv.hot === E1 && hv.cur === 'ns-resize', `over the top edge: it is hot, cursor ${hv.cur} (${hv.hot})`);
  await wide('2-edge-hover');
  let s0 = await st();
  await dragTo(X(te), ey, X(te) + 60, ey + 25);
  let s1 = await st();
  const b1 = s1.bands.find((b) => b.t0 === s0.bands[0].t0);
  ok(s1.undo === 'Autorange: edge', `one step "${s1.undo}"`);
  ok(JSON.stringify(s1.bands.map((b) => [b.t0, b.t1])) === JSON.stringify(s0.bands.map((b) => [b.t0, b.t1])), 'dragged diagonally: no piece end moved');
  ok(b1 && Math.abs(b1.dhi - -25 * posPx) <= 2 && Math.abs(b1.dhi1 - -25 * posPx) <= 2 && !b1.dlo && !b1.dlo1, `the top moved down ${(25 * posPx).toFixed(1)} (dhi ${b1?.dhi} / ${b1?.dhi1}), the deep edge stayed (dlo ${b1?.dlo})`);
  await page.mouse.move(X(te), (await edgeY(E1, te)) ?? ey); await wait(300);
  await wide('3-edge-dragged');

  // end bar: the second piece's start bar at 7 s
  h0 = await hs();
  const bar = h0.find((q) => q.part === 'end' && q.side === 't0' && Math.abs(q.x - (X(SPLIT) - lane.x)) < 8);
  ok(!!bar, `a start bar at 7 s (${bar?.id})`);
  if (bar) {
    const bx = lane.x + bar.x, by = lane.y + (bar.y0 + bar.y1) / 2;
    hv = await hover(bx, by);
    ok(hv.hot === bar.id && hv.cur === 'ew-resize', `over the bar: it is hot, cursor ${hv.cur} (${hv.hot})`);
    await wide('4-bar-hover');
    // the playhead as a snap target: Scrub on hover off (on, the playhead is wherever the pointer presses)
    await ev(() => { app.settings.set('lanes.hoverScrub', false); app.player.seek(7600); }); await wait(300);
    s0 = await st();
    await dragTo(bx, by, bx + X(7600) - X(SPLIT) + 4, by - 30);   // 4 px past the playhead: the bar sits a few px inside its piece
    s1 = await st();
    const p2 = s1.bands.find((b) => b.t1 === s0.bands[1].t1);
    ok(s1.undo === 'Autorange: piece end' && p2?.t0 === 7600, `dragged diagonally near the playhead: snapped onto it (start ${p2?.t0}, "${s1.undo}")`);
    ok(lv(p2 || {}) === lv(s0.bands[1]) && lv(s1.bands[0]) === lv(s0.bands[0]), 'no level moved');
    await wide('5-bar-dragged');
    await ev(() => app.undo()); await wait(400);
    await page.keyboard.down('Shift');
    await dragTo(bx, by, bx + X(7600) - X(SPLIT) + 4, by);
    await page.keyboard.up('Shift');
    s1 = await st();
    const p2s = s1.bands.find((b) => b.t1 === s0.bands[1].t1);
    ok(p2s && p2s.t0 !== 7600 && Math.abs(p2s.t0 - 7600) < 120, `Shift: no snap (start ${p2s?.t0})`);
    await ev(() => app.undo()); await wait(400);
    await page.mouse.dblclick(bx, by); await wait(500);
    s1 = await st();
    ok(/back to auto/.test(s1.undo) && s1.bands.length < s0.bands.length, `double-click the bar: the piece back to auto ("${s1.undo}", ${s1.bands.length} hand pieces)`);
    await ev(() => app.undo()); await wait(400);
    // a wobble across the bar (a double-click's drift: 3 px up and down) writes nothing; Esc mid-drag puts it back
    s0 = await st();
    await page.mouse.move(bx, by); await wait(150); await page.mouse.down(); await page.mouse.move(bx, by + 3); await wait(40); await page.mouse.move(bx + 1, by - 3); await wait(150); await page.mouse.up(); await wait(400);
    s1 = await st();
    ok(s1.undo === s0.undo && JSON.stringify(s1.bands) === JSON.stringify(s0.bands), `3 px of drift across the bar: no undo step ("${s1.undo}"), no hand / merge written`);
    await page.mouse.move(bx, by); await wait(150); await page.mouse.down();
    for (let k = 1; k <= 6; k++) { await page.mouse.move(bx + 8 * k, by); await wait(30); }
    await wait(150);
    const mid = (await st()).bands;
    await page.keyboard.press('Escape'); await wait(200); await page.mouse.move(bx + 60, by); await page.mouse.up(); await wait(400);
    s1 = await st();
    ok(JSON.stringify(mid) !== JSON.stringify(s0.bands) && JSON.stringify(s1.bands) === JSON.stringify(s0.bands) && s1.undo === s0.undo, `Esc mid-drag: the end goes back (${mid[1]?.t0} -> ${s1.bands[1]?.t0}), no undo step`);
  }
  await ev(() => { app.settings.set('lanes.hoverScrub', true); app.player.seek(500); }); await wait(200);

  // keys: double-click the first piece's top edge
  const tk = free(3500), ky0 = await edgeY(E1, tk);
  s0 = await st();
  await page.mouse.dblclick(X(tk), ky0); await wait(500);
  s1 = await st();
  const k1 = s1.keys[0];
  ok(s1.undo === 'Autorange: add key' && s1.keys.length === s0.keys.length + 1 && k1?.edge === 'hi', `double-click the edge: a key (${JSON.stringify(k1)}, "${s1.undo}")`);
  const ky1 = await edgeY(E1, tk);
  ok(ky1 != null && Math.abs(ky1 - ky0) <= 1, `the edge stays where it was (${ky0?.toFixed(1)} -> ${ky1?.toFixed(1)})`);
  if (k1) {
    const kid = `k${k1.edge}:${k1.t}`, kx = X(k1.t), ky = (await hs()).find((q) => q.id === kid)?.y + lane.y;
    hv = await hover(kx, ky);
    ok(hv.hot === kid && hv.cur === 'ns-resize', `over the key on the edge: the key wins (${hv.hot}), cursor ${hv.cur}`);
    await wide('6-key-hover');
    await dragTo(kx, ky, kx + 50, ky + 20);
    s1 = await st();
    const k2 = s1.keys[0];
    ok(s1.undo === 'Autorange: key' && k2.t === k1.t && k2.d < k1.d - 5, `dragged diagonally: its level only (t ${k1.t} -> ${k2.t}, d ${k1.d} -> ${k2.d})`);
    await wide('7-key-dragged');
    const ky2 = (await hs()).find((q) => q.id === kid)?.y + lane.y;
    await page.keyboard.down('Alt');
    hv = await hover(kx, ky2);
    ok(hv.cur === 'move', `Alt over the key: cursor ${hv.cur}`);
    await dragTo(kx, ky2, kx + 50, ky2 + 20);
    await page.keyboard.up('Alt');
    s1 = await st();
    const k3 = s1.keys[0], dt = (50 / lane.w) * V.span;
    ok(k3.d === k2.d && Math.abs(k3.t - k2.t - dt) < 60, `Alt+drag: its time only (t ${k2.t} -> ${k3.t}, about +${Math.round(dt)}; d ${k2.d} -> ${k3.d})`);
    await wide('8-key-alt-dragged');
    const kid3 = `k${k3.edge}:${k3.t}`;
    let k3h = (await hs()).find((q) => q.id === kid3);
    if (k3h) {   // dragged far past the top, then back down in the same gesture: it stops at the top and comes back at once
      const kx3 = lane.x + k3h.x, ky3 = lane.y + k3h.y, top = lane.y + 10;
      await page.mouse.move(kx3, ky3); await wait(150); await page.mouse.down();
      for (let k = 1; k <= 6; k++) { await page.mouse.move(kx3, ky3 - ((ky3 - lane.y + 200) * k) / 6); await wait(30); }
      await wait(200);
      const yPast = await edgeY(E1, k3.t);
      await wide('8b-key-past-top');
      for (let k = 1; k <= 4; k++) { await page.mouse.move(kx3, lane.y - 200 + ((top + 20 - lane.y + 200) * k) / 4); await wait(30); }
      await wait(200); await page.mouse.up(); await wait(400);
      const yBack = await edgeY(E1, k3.t), kd = (await st()).keys[0];
      ok(Math.abs(yPast - top) <= 1.5, `past the top: the key stops at 100 (y ${yPast?.toFixed(1)}, the top at ${top})`);
      ok(Math.abs(yBack - (top + 20)) <= 1.5, `back down 20 px in the same drag: it follows at once (y ${yBack?.toFixed(1)}; d ${kd?.d})`);
      k3h = (await hs()).find((q) => q.id === kid3);
    }
    if (k3h) { await page.mouse.dblclick(lane.x + k3h.x, lane.y + k3h.y); await wait(500); }
    s1 = await st();
    ok(s1.undo === 'Autorange: delete key' && s1.keys.length === 0, `double-click the key: deleted ("${s1.undo}")`);
  }

  // a point: the lane's
  const pt = await ev((t) => app.doc.axes.stroke.find((p) => p.at > t), 5000);
  hv = await hover(X(pt.at), lane.y + 10 + (1 - pt.pos / 100) * (lane.h - 20));
  ok(hv.hot == null && hv.cur === 'grab', `over a point: no band handle (${hv.hot}), cursor ${hv.cur}`);
  await page.mouse.move(5, 5); await wait(300);
  await wide('9-final');

  // a narrow piece (150 ms, about 7 px zoomed out): its left half takes the start bar, its right half the end bar
  await page.mouse.click(X(7150), lane.y + lane.h / 2, { button: 'right' }); await wait(300);
  const it2 = page.locator('[role=menu] [role^=menuitem]'), r2 = (await it2.allTextContents()).findIndex((s) => /^\s*Range\b/.test(s));
  await it2.nth(r2).hover(); await wait(300);
  await page.locator('[role=menu] [role^=menuitem]', { hasText: 'Split band here' }).first().click(); await wait(500);
  await ev(() => app.setView({ start: 0, span: 30000 })); await page.mouse.move(5, 5); await wait(600);
  const nb = (await st()).bands.find((b) => b.t0 === SPLIT), bars = (await hs()).filter((q) => q.part === 'end' && (q.id === `e0@${nb?.t1}` || q.id === `e1@${SPLIT}`));
  ok(!!nb && nb.t1 - nb.t0 < 400 && bars.length === 2, `a narrow piece ${nb?.t0}-${nb?.t1}: both bars there (${bars.map((q) => `${q.id} at ${q.x.toFixed(1)}`).join(', ')})`);
  if (bars.length === 2) {
    const mx = lane.x + (bars[0].x + bars[1].x) / 2, my = lane.y + (bars[0].y0 + bars[0].y1) / 2;
    const left = await hover(mx - 2, my), right = await hover(mx + 2, my);
    ok(left.hot === `e0@${nb.t1}` && right.hot === `e1@${SPLIT}`, `left half: ${left.hot}; right half: ${right.hot}`);
    await wide('10-narrow-piece');
    s0 = await st();
    await dragTo(mx + 2, my, mx + 30, my);
    s1 = await st();
    const nb1 = s1.bands.find((b) => b.t0 === SPLIT);
    ok(nb1 && nb1.t1 > nb.t1 + 300, `its end bar dragged right: ${nb.t1} -> ${nb1?.t1}`);
  }
} catch (e) { fails++; console.log('ERROR', e.stack || e.message); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await browser.close().catch(() => {});
process.exit(fails ? 1 : 0);

// dev/stroke-overlap-check.mjs -- paw-7h8im. In YOUR test instance (node dev/test-app.mjs
// start ...; the CDP_* env it prints) on a generated clip (dev/make-loop-clip.mjs <clip> --secs 30). Three shots (cuts at 12 s and
// 20 s, a Join on each), a synthetic stroke whose bottoms sit on pos 0 (one point right on the 20 s cut), Refine, Autorange on:
//   1. the Range piece's start bar at the 12 s cut reaches past its deep edge onto the cut's foot: it is painted over the Join
//      diamond (the screenshot's pixels down its middle are the band's blue, not the Join's pink), and a press there drags the
//      piece end (one "Range: piece end" step), never selects the Join;
//   2. the point on the 20 s cut, under the Join diamond and the cut line: painted (its ring shows) and a drag moves it, the cut
//      and the Join stay as they were;
//   3. a click on the Join diamond's own spot still selects the Join; a spurt (U) on the cut, a Throbbing over it, the playhead on it:
//      screenshots of the foot of the cut with each.
//   node dev/stroke-overlap-check.mjs <clip.mp4> <out dir>      exits 1 on any FAIL
import { existsSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/stroke-overlap-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); return c; };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });

/** The page's painted pixels (a screenshot, decoded here: 8-bit RGB / RGBA PNG, no interlace) -> px(x, y) = [r, g, b] at CSS px (x, y); k = devicePixelRatio. */
function decodePng(buf, k = 1) {
  let p = 8, W = 0, H = 0, ct = 0;
  const idat = [];
  while (p < buf.length) {
    const n = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n);
    if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); ct = d[9]; }
    if (type === 'IDAT') idat.push(d);
    p += 12 + n;
  }
  const bpp = ct === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(idat)), row = W * bpp, img = Buffer.alloc(H * row);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (row + 1)], src = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)), o = y * row;
    for (let i = 0; i < row; i++) {
      const a = i >= bpp ? img[o + i - bpp] : 0, b = y ? img[o - row + i] : 0, c = y && i >= bpp ? img[o - row + i - bpp] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      img[o + i] = (src[i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255;
    }
  }
  return (x, y) => { const i = Math.round(y * k) * row + Math.round(x * k) * bpp; return [img[i], img[i + 1], img[i + 2]]; };
}
const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const near = (a, b, tol = 60) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= tol;
/** A glyph's sides at (cx, cy), r px out: per side (left, right, top, bottom) the pixel of a 3 px band along it nearest to color. */
const sides = (px, cx, cy, r, color) => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => {
  let best = null, bd = Infinity;
  for (let a = -2; a <= 2; a++) for (let o = -1; o <= 1; o++) { const c = px(cx + dx * (r + o) + dy * a, cy + dy * (r + o) + dx * a), d = Math.hypot(c[0] - color[0], c[1] - color[1], c[2] - color[2]); if (d < bd) { bd = d; best = c; } }
  return best;
});
/** Pixels of the box (cx +- r, cy +- r) near color. */
const count = (px, cx, cy, r, color, tol = 40) => { let n = 0; for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) if (near(px(cx + x, cy + y), color, tol)) n++; return n; };
const tok = (n) => ev((n) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }, n);

const CUT1 = 12000, CUT2 = 20000, V = { start: 8000, span: 16000 };
try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await ev(([C1, C2]) => {
    app.player.pause();
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: C1, tags: ['anal'] }, { start_ms: C1, end_ms: C2, tags: ['anal'] }, { start_ms: C2, end_ms: 30000, tags: ['anal'] }]);
    // bottoms on pos 0 (Range's deep edge sits on the lane's bottom), tops 80..90; one bottom exactly on the 20 s cut, none on the 12 s one
    const s = [];
    for (let t = 175, k = 0; t < 30000; t += 350, k++) s.push({ at: t, pos: k % 2 ? 0 : 80 + (k % 3) * 5 });
    s.push({ at: C2, pos: 0 });
    s.sort((a, b) => a.at - b.at);
    app.transact('Synthetic strokes', () => { app.doc.axes = { ...app.doc.axes, stroke: s.filter((p, i) => !i || p.at - s[i - 1].at > 100 || p.at === C2) }; });
    app.setMode('refine');
    app.settings.set('lanes.hoverScrub', false); app.player.seek(1000);   // the playhead out of view (Scrub on hover off): its 1 px line would cross the pixels checked
    window.__pawDev.tl.mark = null; window.__pawDev.tl.fx = null; window.__pawDev.tl.cut = null;
  }, [CUT1, CUT2]);
  await ev(() => app.commands.run('timeline.autorange'));
  await ev((V) => app.setView(V), V);
  await page.mouse.move(5, 5); await wait(900);
  const lane = await ev(() => { const c = [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const PAD = 10, X = (t) => lane.x + ((t - V.start) / V.span) * lane.w, Y = (pos) => lane.y + PAD + (1 - pos / 100) * (lane.h - 2 * PAD);
  const shot = (name, t, y) => page.screenshot({ path: `${out}/${name}.png`, clip: { x: Math.max(0, X(t) - 160), y: Math.max(0, y - 140), width: 320, height: 180 } });
  const wide = (name) => page.screenshot({ path: `${out}/${name}.png`, clip: { x: lane.x, y: lane.y - 4, width: lane.w, height: lane.h + 8 } });
  const st = () => ev(() => ({ undo: app.history.undoLabel, cut: window.__pawDev.tl.cut, fx: window.__pawDev.tl.fx, bands: JSON.stringify(app.doc.finish?.bands || []), shots: app.doc.shots.map((s) => s.start_ms), autorange: !!app.doc.finish?.autorange }));
  const s0 = await st();
  console.log('lane', JSON.stringify(lane), 'shots', s0.shots.join(' '), 'autorange', s0.autorange);
  ok(s0.autorange, 'Autorange is on');

  // 1. the owner's spot: the start bar of the piece right of the 12 s cut, at its foot (pos 0 is the deep edge here: the bar reaches
  //    BAR_PX below it, over the Join diamond)
  const barAt = async () => (await ev(() => window.__rangeHandles || [])).filter((q) => q.part === 'end' && q.side === 't0').map((q) => ({ ...q, X: lane.x + q.x, Y1: lane.y + q.y1 })).sort((a, b) => Math.abs(a.X - X(CUT1)) - Math.abs(b.X - X(CUT1)))[0];
  let bar = await barAt(), moved = false;
  const deep = bar && (await ev(() => window.__rangeHandles || [])).find((q) => q.part === 'edge' && q.edge === 'lo' && q.id.startsWith(`${bar.t}-`));
  if (deep && bar.Y1 < Y(0)) {   // the deep edge down onto pos 0 first (an edge follows the pointer), so the bar's foot is on the Join's
    const dx = lane.x + deep.x, dy = lane.y + deep.y;
    await page.mouse.move(dx, dy); await wait(300); await page.mouse.down();
    for (let k = 1; k <= 8; k++) { await page.mouse.move(dx, dy + ((Y(0) - dy + 20) * k) / 8); await wait(30); }
    await wait(150); await page.mouse.up(); await wait(500);
    console.log('set the deep edge to pos 0:', (await st()).undo); moved = true;
    bar = await barAt();
  }
  const s0b = await st(), joinX = X(CUT1);
  ok(!!bar && Math.abs(bar.X - joinX) <= 6 && bar.Y1 >= Y(0), `a start bar at the 12 s cut reaching pos 0 (${bar ? `${bar.id} at ${Math.round(bar.X)}, to ${Math.round(bar.Y1)}` : 'none'}; the cut at ${Math.round(joinX)}, pos 0 at ${Math.round(Y(0))})`);
  if (bar) {
    const by = Y(0) - 2;
    await page.mouse.move(bar.X, by); await wait(500);
    const cur = await ev(() => [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')).style.cursor);
    await shot('1-bar-hover', CUT1, by);
    await wide('1-lane');
    const px = decodePng(await page.screenshot(), await ev(() => devicePixelRatio));
    const blue = await tok('--reality'), pink = await tok('--highlight'), lit = blue.map((v) => Math.round(v + (255 - v) * 0.45));
    // the bar (5 px hovered) down its middle: the band's brightened blue over the Join's foot, no Join pink in it
    const mid = [-4, -2, 0, 2].map((d) => px(bar.X, by + d)), pinks = count(px, bar.X, by, 1, pink);
    console.log('bar middle', mid.map(hex).join(' '), 'lit', hex(lit), 'pink px', pinks);
    ok(mid.every((c) => near(c, lit, 50)) && pinks === 0, `the bar is painted on top over the Join's foot (${mid.map(hex).join(' ')}; ${pinks} pink px)`);
    ok(cur === 'ew-resize', `the cursor over the bar says sideways (${cur})`);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) { await page.mouse.move(bar.X + (40 * k) / 8, by); await wait(30); }
    await wait(150); await page.mouse.up(); await wait(500);
    const s1 = await st();
    ok(s1.undo === 'Range: piece end' && s1.bands !== s0b.bands, `a press on the bar drags the piece end (undo "${s1.undo}")`);
    ok(s1.cut == null, `the press never selected the Join (tl.cut ${s1.cut})`);
    if (s1.bands !== s0b.bands) { await ev(() => app.undo()); await wait(300); }
    if (s1.cut != null) { await ev(() => { window.__pawDev.tl.cut = null; }); await wait(200); }
  }
  if (moved) { await ev(() => app.undo()); await wait(300); }   // the deep edge back off pos 0: part 2 is the point vs the Join, not the band

  // 2. the point on the 20 s cut (pos 0): under the Join diamond and the cut line
  await page.mouse.move(X(CUT2), Y(0) - 30); await wait(300);
  await page.mouse.move(X(CUT2), Y(0)); await wait(500);
  const ptPx = decodePng(await page.screenshot(), await ev(() => devicePixelRatio)), pinkP = await tok('--highlight'), bg = ptPx(X(CUT2) + 40, Y(0) - 40);
  const ringPx = sides(ptPx, X(CUT2), Y(0), 3.5, [255, 255, 255]), pinksP = count(ptPx, X(CUT2), Y(0), 4, pinkP);
  await shot('2-point-on-cut', CUT2, Y(0));
  console.log('point ring sides (brightest)', ringPx.map(hex).join(' '), 'pink px', pinksP, 'bg', hex(bg));
  ok(pinksP === 0 && ringPx.every((c) => c[0] + c[1] + c[2] > bg[0] + bg[1] + bg[2] + 150), `the point on the cut shows: its ring on all four sides, no Join pink over it (${ringPx.map(hex).join(' ')}; ${pinksP} pink px)`);
  const curP = await ev(() => [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')).style.cursor);
  ok(curP === 'grab', `the cursor over the point on the cut says grab (${curP})`);
  const pt0 = await ev((C) => app.doc.axes.stroke.find((p) => p.at === C), CUT2), u0 = (await st()).undo;
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(X(CUT2), Y(0) - (40 * k) / 8); await wait(30); }
  await wait(150); await page.mouse.up(); await wait(500);
  const s2 = await st(), pt1 = await ev((C) => ({ edited: JSON.stringify(app.doc.fx || []).length, at: app.doc.axes.stroke.find((p) => p.at === C) }), CUT2);
  ok(s2.cut == null && s2.shots.join() === s0.shots.join(), `a press on the point on the cut never selects or moves the cut (tl.cut ${s2.cut}, shots ${s2.shots.join(' ')})`);
  ok(s2.undo !== u0 && !/cut|Join/i.test(s2.undo), `the point moved (undo "${s2.undo}", pos ${pt0?.pos} -> ${pt1.at?.pos ?? '(a hand edit)'})`);
  if (s2.undo !== u0) { await ev(() => app.undo()); await wait(300); }

  // 3. the Join diamond itself where no handle is (Autorange off: no end bar there; the 12 s cut has no point on it)
  await ev(() => { window.__pawDev.tl.cut = null; app.commands.run('timeline.autorange'); }); await page.mouse.move(5, 5); await wait(500);
  await page.mouse.move(X(CUT1) - 30, lane.y + lane.h - 9); await wait(200);
  await page.mouse.move(X(CUT1), lane.y + lane.h - 9); await wait(400);
  await shot('3-join-hover', CUT1, lane.y + lane.h - 8);
  await page.mouse.down(); await page.mouse.up(); await wait(500);
  const s3 = await st();
  ok(s3.cut === CUT1 && s3.fx == null, `a click on the Join diamond's own tip selects the Join (tl.cut ${s3.cut})`);
  await wide('3-join-selected');
  await ev(() => { window.__pawDev.tl.cut = null; app.commands.run('timeline.autorange'); }); await wait(300);

  // 3b. a spurt on the cut (U at the playhead), selected: its diamond and the Join's
  await ev((C) => { app.player.seek(C); }, CUT1); await wait(400);
  await ev(() => app.commands.run('timeline.add.spurt')); await wait(500);
  await page.mouse.move(5, 5); await wait(300);
  await wide('3b-spurt-on-cut');
  await shot('3b-spurt-on-cut-foot', CUT1, lane.y + lane.h - 10);
  await ev(() => app.undo()); await wait(300);
  // 3c. the playhead on the cut, nothing selected, the pointer near the foot
  await ev(() => { window.__pawDev.tl.fx = null; window.__pawDev.tl.cut = null; }); await page.mouse.move(X(CUT1) + 14, Y(0) - 14); await wait(500);
  await shot('3c-playhead-on-cut', CUT1, Y(0));
  await ev(() => app.settings.set('lanes.hoverScrub', true));
} catch (e) { fails++; console.log('ERROR', e.stack || e.message); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await browser.close().catch(() => {});
process.exit(fails ? 1 : 0);

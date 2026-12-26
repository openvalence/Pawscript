// dev/tie-move-check.mjs -- the owner: "tie and untie can't be moved, they have no handle". In YOUR test instance (node dev/test-app.mjs
// start ...; the CDP_* env it prints) on a generated clip (dev/make-loop-clip.mjs <clip> --secs 40). A stroking base with a Tie at
// 10 s and an Untie at 18 s (the add pick, so each owns its knot), then real pointer drags where he would grab them:
//   - the Tie's diamond on the Actions row, collapsed and expanded: the Tie moves, on a frame, its knot follows, ONE "Move Tie" step;
//   - the Tied band between them (the stripes): its start edge moves the Tie, its end edge the Untie, never the base under it;
//   - the selected Tie's knot on the stroke lane: its pop handle (on the moment) moves the Tie in time, the knot's shape kept.
//   node dev/tie-move-check.mjs <clip.mp4> <out dir>
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/tie-move-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const rect = (sel) => ev((s) => { const c = document.querySelector(s); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
const ACT = '[data-tl-lane="actions"] canvas';
const V = { start: 4000, span: 20000 };
const xAt = (b, t) => b.x + ((t - V.start) / V.span) * b.w;
const state = () => ev(() => ({ marks: app.doc.marks.map((m) => ({ ...m })), fx: app.doc.fx.map((e) => ({ id: e.id, on: e.on, kind: e.kind, t0: e.t0, t1: e.t1, params: e.params })), undo: app.history.undoLabel, frame: app.player.frameMs }));
const mark = (s, tag) => s.marks.find((m) => m.tag === tag);
const knotOf = (s, m) => s.fx.find((e) => e.on === m?.id);
const onFrame = (t, f) => Math.abs(t / f - Math.round(t / f)) < 0.02 || Math.abs(t - Math.round(Math.round(t / f) * f)) <= 1;
const drag = async (x0, y0, x1, y1 = y0) => {
  await page.mouse.move(x0, y0); await wait(150); await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8); await wait(30); }
  await wait(150); await page.mouse.up(); await wait(400);
};
const undo = async () => { await ev(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(400); };
/** One drag of the Tie's diamond on the row, judged: moved by about dt, on a frame, the knot centered on it, one "Move Tie" step. */
async function diamondDrag(where, y) {
  const s0 = await state(), tie0 = mark(s0, 'tie'), A = await rect(ACT), x = xAt(A, tie0.t0), dt = 2000;
  ok(await ev(([x, y, s]) => document.elementFromPoint(x, y) === document.querySelector(s), [x, y, ACT]), `${where}: the Tie's diamond is on screen, on the row (${Math.round(x)}, ${Math.round(y)})`);
  await page.mouse.move(x, y); await wait(200);
  const cur = await ev((s) => document.querySelector(s).style.cursor, ACT);
  await drag(x, y, xAt(A, tie0.t0 + dt));
  const s1 = await state(), tie1 = mark(s1, 'tie'), k1 = knotOf(s1, tie1);
  ok(cur === 'grab', `${where}: the cursor over the Tie's diamond says it can be grabbed (${cur})`);
  ok(Math.abs(tie1.t0 - (tie0.t0 + dt)) <= 2 * s1.frame, `${where}: the Tie dragged ${dt} ms moved (${tie0.t0} -> ${tie1.t0})`);
  ok(onFrame(tie1.t0, s1.frame), `${where}: on a frame (${tie1.t0}, frame ${s1.frame.toFixed(2)} ms)`);
  ok(k1 && k1.t0 === Math.round(tie1.t0 - 1500) && k1.t1 === Math.round(tie1.t0 + 1500), `${where}: its knot follows, centered (${k1?.t0}..${k1?.t1})`);
  ok(s1.undo === 'Move Tie', `${where}: one undo step "${s1.undo}"`);
  if (tie1.t0 !== tie0.t0) { await undo(); const s2 = await state(); ok(mark(s2, 'tie').t0 === tie0.t0 && knotOf(s2, mark(s2, 'tie')).t0 === knotOf(s0, tie0).t0, `${where}: Ctrl+Z puts it and its knot back`); }
}

try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  await ev(() => {
    app.player.pause();
    const s = [];
    for (let t = 0, k = 0; t < 40000; t += 350, k++) s.push({ at: t, pos: k % 2 ? 85 - (k % 3) * 4 : 12 + (k % 4) * 3 });
    app.transact('Synthetic strokes', () => { app.doc.axes = { ...app.doc.axes, stroke: s }; });
    app.setMode('refine');
    app.settings.set('timeline.actionsExpanded', false);
    app.layout.size('timeline', 620);   // room for the expanded row's four lanes in the rig's 1000 px window (fixed rows give way when short)
    const pick = (p, t) => app.commands.run('timeline.add.pick', { pick: p, t });
    pick({ type: 'base', tag: 'stroking' }, 0);
    pick({ type: 'moment', tag: 'tie' }, 10000);
    pick({ type: 'moment', tag: 'untie' }, 18000);
    window.__pawDev.tl.openMark = null; window.__pawDev.tl.mark = null;
  });
  await ev((V) => app.setView(V), V);
  await page.mouse.move(5, 5); await wait(800);
  const s0 = await state();
  console.log('marks:', JSON.stringify(s0.marks.map((m) => [m.kind, m.tag, m.t0, m.t1 ?? null])), 'fx:', JSON.stringify(s0.fx.map((e) => [e.kind, e.on, e.t0, e.t1])));
  ok(knotOf(s0, mark(s0, 'tie')) && knotOf(s0, mark(s0, 'untie')), 'the Tie and the Untie each own a knot');
  const TLR = await rect('[data-tl-lane="ruler"]');
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png`, clip: { x: 0, y: Math.max(0, (TLR?.y ?? 500) - 300), width: 1600, height: 560 } });
  await shot('before');

  // 1. collapsed: the diamond (the row's middle, action-rail.js ys)
  let A = await rect(ACT);
  await diamondDrag('collapsed row', A.y + A.h / 2);
  // 2. the Tied band's edges (its stripes run tie..untie): the start edge near the top of the band, clear of the diamond
  const tie0 = mark(await state(), 'tie'), un0 = mark(await state(), 'untie');
  const bandY = A.y + 12;   // collapsed: the band is y 10..34, the diamond 15..29
  await page.mouse.move(xAt(A, tie0.t0), bandY); await wait(200);
  const bandCur = await ev((s) => document.querySelector(s).style.cursor, ACT);
  await drag(xAt(A, tie0.t0), bandY, xAt(A, tie0.t0 + 1000));
  let s = await state();
  ok(mark(s, 'stroking').t0 === 0, `the Tied band's start edge never moves the base under it (stroking t0 ${mark(s, 'stroking').t0}, undo "${s.undo}", cursor ${bandCur})`);
  ok(Math.abs(mark(s, 'tie').t0 - (tie0.t0 + 1000)) <= 2 * s.frame, `the Tied band's start edge moves the Tie (${tie0.t0} -> ${mark(s, 'tie').t0})`);
  if (s.undo !== 'Synthetic strokes' && s.undo !== '' && (mark(s, 'tie').t0 !== tie0.t0 || mark(s, 'stroking').t0 !== 0)) await undo();
  await drag(xAt(A, un0.t0), bandY, xAt(A, un0.t0 + 1000));
  s = await state();
  ok(Math.abs(mark(s, 'untie').t0 - (un0.t0 + 1000)) <= 2 * s.frame && mark(s, 'stroking').t0 === 0, `the Tied band's end edge moves the Untie (${un0.t0} -> ${mark(s, 'untie').t0}, undo "${s.undo}")`);
  if (mark(s, 'untie').t0 !== un0.t0 || mark(s, 'stroking').t0 !== 0) await undo();

  // 3. expanded: the diamond low in the moments lane (base 44 + secondary 30 + modifiers 30, then the moments lane: y1 = lane end - 2)
  await ev(() => app.settings.set('timeline.actionsExpanded', true)); await page.mouse.move(5, 5); await wait(600);
  await ev((s) => document.querySelector(s).scrollIntoView({ block: 'nearest' }), ACT); await wait(400);   // the rig's 1000 px window: the row's lower lanes scroll
  A = await rect(ACT);
  await shot('expanded');
  await diamondDrag('expanded row', A.y + 134 - 2 - 7);

  // 4. the selected Tie's knot on the stroke lane: a handle at the moment that moves it
  await ev(() => app.settings.set('timeline.actionsExpanded', false)); await wait(400);
  await ev((s) => document.querySelector(s).scrollIntoView({ block: 'nearest' }), ACT); await wait(400);
  A = await rect(ACT);
  const t1 = mark(await state(), 'tie');
  await page.mouse.click(xAt(A, t1.t0), A.y + A.h / 2); await wait(600);
  await page.mouse.move(5, 5); await wait(400);
  const where = await ev(() => ({ sel: window.__modHandles?.sel ?? null, at: window.__modHandles?.at ?? [], mark: window.__pawDev.tl.mark }));
  const ML = await ev(() => { for (const c of document.querySelectorAll('canvas.mods')) { const r = c.getBoundingClientRect(); if (r.height > 40) return { x: r.x, y: r.y, w: r.width, h: r.height }; } return null; });
  console.log('stroke-lane handles:', JSON.stringify(where.at.map((q) => [q.id, q.glyph, Math.round(q.x), Math.round(q.y)])));
  await shot('tie-selected');
  ok(where.mark === t1.id && where.sel === knotOf(await state(), t1)?.id, 'a click selects the Tie, its knot on the stroke lane');
  const h = where.at.find((q) => q.id === 'popAt');   // the knot pops on the moment (owned-fx.js spanOf): that pill is the moment
  ok(!!h && ML && Math.abs(ML.x + h.x - xAt(A, t1.t0)) <= 2, `the knot has a handle on the Tie's moment (${h ? Math.round(ML.x + h.x) + ' vs ' + Math.round(xAt(A, t1.t0)) : 'none'})`);
  if (h && ML) {
    const x = ML.x + h.x, y = ML.y + h.y;
    await page.mouse.move(x, y); await wait(200); await page.mouse.down();
    for (let k = 1; k <= 8; k++) { await page.mouse.move(x + (xAt(A, t1.t0 + 1500) - xAt(A, t1.t0)) * k / 8, y); await wait(40); }
    await wait(150); await page.mouse.up(); await wait(500);
    s = await state();
    const t2 = mark(s, 'tie'), k2 = knotOf(s, t2);
    ok(Math.abs(t2.t0 - (t1.t0 + 1500)) <= 2 * s.frame && onFrame(t2.t0, s.frame), `the knot's moment handle moves the Tie (${t1.t0} -> ${t2.t0}), on a frame`);
    ok(k2.t0 === Math.round(t2.t0 - 1500) && (k2.params?.popAt ?? 0.5) === 0.5, `its knot follows, still popping on the moment (${k2.t0}..${k2.t1}, popAt ${k2.params?.popAt})`);
    ok(s.undo === 'Move Tie', `one undo step "${s.undo}"`);
    await shot('after-stroke-drag');
  }
} catch (e) { fails++; console.log('ERROR', e.message); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await browser.close().catch(() => {});

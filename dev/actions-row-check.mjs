// dev/actions-row-check.mjs -- the owner's Actions row reports after the unified timeline merge ("actions don't snap and don't have
// color", "no end handle on actions", "no way to move to secondary, items overlap weird"), in YOUR test
// instance (node dev/test-app.mjs start ...) on a generated clip (dev/make-loop-clip.mjs <clip> --secs 30). Adds actions the ways a
// person does: Shift+A over the Actions row and a typed search, the named act through the add pick, Shift+K and the act picker,
// then reads what the Actions canvas PAINTS: each base's 3 px left edge must be its family's --series-* color (families.js). Then
// real pointer drags: a base's end handle (cursor, painted edge, a gap, snapped back onto the next start), a start snapped onto a cut
// and onto the playhead with the guide up, Shift: no snap; the right-click "Make it a secondary action", undo, delete.
//   node dev/actions-row-check.mjs <clip.mp4> <out dir>      (screenshots of the timeline: <out>/action-colors.png, <out>/row-*.png)
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';
import { familyOf, familySeries } from '../src/features/timeline/families.js';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/actions-row-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const box = () => ev(() => { const r = document.querySelector('[data-tl-lane="actions"] canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const xOf = (b, t) => b.x + (t / D) * b.w;
let D = 0;

/** Every base's painted left edge (2 px in, mid-height, device px) and the color its family should have. */
const painted = () => ev(() => {
  const c = document.querySelector('[data-tl-lane="actions"] canvas'), d = c.width / c.clientWidth, ctx = c.getContext('2d'), v = app.view, w = c.clientWidth;
  const css = (k) => { const p = document.createElement('canvas').getContext('2d'); p.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--series-' + k).trim() || '#000'; p.fillRect(0, 0, 1, 1); return [...p.getImageData(0, 0, 1, 1).data]; };
  return { marks: app.doc.marks.map((m) => ({ ...m })), px: (t, y) => null, read: app.doc.marks.filter((m) => m.kind === 'base').map((m) => {
    const x = ((m.t0 - v.start) / v.span) * w + 1.5, p = [...ctx.getImageData(Math.floor(x * d), Math.floor(c.clientHeight / 2 * d), 1, 1).data];
    const f = [...ctx.getImageData(Math.floor((x + 60) * d), Math.floor(6 * d), 1, 1).data];   // the fill, above the label
    return { id: m.id, t0: m.t0, edge: p, fill: f };
  }), css: Object.fromEntries(['blue', 'green', 'sky', 'lime', 'yellow', 'anal', 'pink', 'violet', 'gray', 'vermilion'].map((k) => [k, css(k)])) };
});
const near = (a, b, tol = 24) => a[3] > 200 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) <= tol;
const menuPick = async (t, query) => {
  const b = await box();
  await page.mouse.move(xOf(b, t), b.y + b.h / 2); await wait(250);
  await ev(() => document.activeElement?.blur()); await page.keyboard.press('Shift+A'); await wait(400);
  if (await ev(() => /Search: A/.test(document.querySelector('[role="menu"]')?.textContent ?? ''))) await page.keyboard.press('Backspace');   // CDP's Shift+A types its A into the search
  await page.keyboard.type(query); await wait(300);
  await page.keyboard.press('Enter'); await wait(400);
};

try {
  await page.waitForFunction(() => window.app, null, { timeout: 30000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  // the drags seek to 20 s and move stroking's start there and back: a shorter clip ends at the playhead (a 20 s one did)
  const dur = await ev(() => app.durationMs);
  if (dur < 25000) { console.log(`FAIL the clip is ${(dur / 1000).toFixed(1)} s: make a 30 s one (dev/make-loop-clip.mjs <clip> --secs 30)`); process.exit(1); }
  D = await ev(() => app.durationMs);
  await ev((D) => { app.player.pause(); app.settings.set('timeline.actionsExpanded', false); app.setView({ start: 0, span: D }); }, D);
  await wait(300);

  // 1. Shift+A over the row, typed search, Enter
  await menuPick(1000, 'Fellatio');
  await menuPick(6000, 'Anal penetration');
  // 2. a named act (the add pick the menu and the right-click menu run)
  await ev(() => app.commands.run('timeline.add.pick', { pick: { type: 'base', tag: 'stroking' }, t: 11000 }));
  // 3. Shift+K at the playhead, then the act picker: typed, Enter
  await ev(() => { app.player.seek(16000, { exact: true }); });
  await page.waitForFunction(() => Math.abs(app.player.timeMs - 16000) < 40 && !app.player.el?.seeking, null, { timeout: 15000 });
  await ev(() => document.activeElement?.blur()); await page.keyboard.press('Shift+K'); await wait(500);
  const card = await ev(() => !!document.querySelector('[data-testid="act-type"]'));
  ok(card, 'Shift+K opens the act picker');
  const kOnly = await painted();   // the bare action Shift+K made, before the pick
  if (card) { await page.click('[data-testid="act-type"] input, input[data-testid="act-type"]').catch(() => {}); await page.keyboard.type('Vaginal penetration'); await wait(300); await page.keyboard.press('Enter'); await wait(400); await page.keyboard.press('Escape'); await wait(300); }
  await ev(() => { window.__pawDev?.tl && (window.__pawDev.tl.mark = null); });
  await page.mouse.move(10, 10); await wait(400);

  const p = await painted();
  console.log('marks:', JSON.stringify(p.marks.map((m) => [m.kind, m.tag, m.t0, m.family ?? null, m.path ? 'path' : null])));
  console.log('Shift+K bare action edge:', JSON.stringify(kOnly.read.find((r) => r.t0 === 16000 || Math.abs(r.t0 - 16000) < 40)));
  for (const r of p.read) {
    const m = p.marks.find((x) => x.id === r.id), series = familySeries(familyOf(m)), want = p.css[series];
    ok(near(r.edge, want), `${m.tag} @${m.t0}: family ${familyOf(m)} -> ${series} ${JSON.stringify(want.slice(0, 3))}, edge painted ${JSON.stringify(r.edge)}, fill ${JSON.stringify(r.fill)}`);
  }
  const b = await box();
  await page.screenshot({ path: `${out}/action-colors.png`, clip: { x: 0, y: b.y - 60, width: 1600, height: b.h + 140 } });

  // ---- the row as a person works it ----
  const tl = () => ev(() => window.__pawDev.tl.snap), marks = () => ev(() => app.doc.marks.map((m) => ({ ...m })));
  const cursorAt = async (t) => { const b = await box(); await page.mouse.move(xOf(b, t), b.y + b.h / 2); await wait(200); return ev(() => document.querySelector('[data-tl-lane="actions"] canvas').style.cursor); };
  const px = (t) => ev((t) => { const c = document.querySelector('[data-tl-lane="actions"] canvas'), d = c.width / c.clientWidth, v = app.view; return [...c.getContext('2d').getImageData(Math.floor((((t - v.start) / v.span) * c.clientWidth) * d), Math.floor(c.clientHeight / 2 * d), 1, 1).data]; }, t);
  const drag = async (t0, t1, { shift = false, peek = null } = {}) => {
    const b = await box(), y = b.y + b.h / 2;
    await page.mouse.move(xOf(b, t0), y); await page.mouse.down();
    if (shift) await page.keyboard.down('Shift');
    for (let k = 1; k <= 6; k++) await page.mouse.move(xOf(b, t0 + ((t1 - t0) * k) / 6), y);
    await wait(150);
    const seen = peek ? await peek() : null;
    await page.mouse.up(); if (shift) await page.keyboard.up('Shift');
    await wait(300);
    return seen;
  };
  await ev(() => { app.player.pause(); app.settings.set('timeline.actionsExpanded', false); app.transact('reset', () => { app.doc.marks = [{ id: 'p', kind: 'base', tag: 'presenting', t0: 0 }, { id: 's', kind: 'base', tag: 'stroking', t0: 10000 }]; }); window.__pawDev.tl.mark = null; });
  await page.mouse.move(5, 5); await wait(300);
  const msPx = D / (await box()).w;
  // the end handle: just inside presenting's end (its start belongs to the next one from the boundary on)
  const endT = 10000 - 2 * msPx;
  ok((await cursorAt(endT)) === 'ew-resize', `the end of a base takes a resize cursor (${await cursorAt(endT)})`);
  const blue = (await painted()).css.blue;
  await page.mouse.move(5, 5); await wait(200);
  ok(near(await px(10000 - 1.5 * msPx), blue), `presenting's end handle is painted in its blue (${JSON.stringify(await px(10000 - 1.5 * msPx))})`);
  await drag(endT, 7000);
  let m = await marks();
  ok(m.find((x) => x.id === 'p').t1 === 7000, `a drag of its end ends it there, a gap before the next (t1 ${m.find((x) => x.id === 'p').t1})`);
  const snapBack = await drag(7000, 10000 - 3 * msPx, { peek: tl });
  m = await marks();
  ok(m.find((x) => x.id === 'p').t1 === undefined && snapBack?.label === 'action', `dragged back near the next start: snapped onto it (guide "${snapBack?.label}"), joined again (t1 ${m.find((x) => x.id === 'p').t1})`);
  // snapping a start onto a cut and onto the playhead; Shift: frames only
  await ev(() => { app.player.seek(14000, { exact: true }); }); await wait(600);
  await ev(() => app.commands.run('timeline.shot.split')); await wait(300);
  const cut = await ev(() => app.doc.shots[1]?.start_ms);
  await ev(() => { app.player.seek(20000, { exact: true }); }); await wait(600);
  const onCut = await drag(10000 + 2 * msPx, cut + 4 * msPx, { peek: tl });
  m = await marks();
  ok(m.find((x) => x.id === 's').t0 === cut && onCut?.label === 'cut', `stroking's start dragged 4 px past the cut lands on it (${m.find((x) => x.id === 's').t0} vs ${cut}, guide "${onCut?.label}")`);
  await ev(() => { app.player.seek(20000, { exact: true }); }); await wait(600);   // the cut drag left the playhead on the cut
  const head = await ev(() => Math.round(app.player.timeMs));
  const onHead = await drag(cut + 2 * msPx, head - 5 * msPx, { peek: tl });
  m = await marks();
  ok(Math.abs(m.find((x) => x.id === 's').t0 - head) <= 34 && onHead?.label === 'playhead', `onto the playhead (${m.find((x) => x.id === 's').t0} vs ${head}, guide "${onHead?.label}")`);
  ok((await tl()) === null, 'the guide goes on release');
  const free = await drag(head + 2 * msPx, cut + 4 * msPx, { shift: true, peek: tl });
  m = await marks();
  ok(m.find((x) => x.id === 's').t0 !== cut && !free, `Shift: no snap (${m.find((x) => x.id === 's').t0}, cut ${cut})`);
  await page.screenshot({ path: `${out}/row-dragged.png`, clip: { x: 0, y: b.y - 60, width: 1600, height: b.h + 140 } });
  // right-click a base: Make it a secondary action; undo; select + Delete; undo
  const sT = m.find((x) => x.id === 's').t0 + 10000, bb = await box();
  await page.mouse.click(xOf(bb, sT), bb.y + bb.h / 2, { button: 'right' }); await wait(400);
  const item = page.getByRole('menuitem', { name: 'Make it a secondary action' });
  ok(await item.count() === 1, 'the right-click menu on a base has "Make it a secondary action"');
  if (await item.count()) { await item.click(); await wait(400); }
  m = await marks();
  ok(m.some((x) => x.kind === 'second' && x.tag === 'stroking') && !m.some((x) => x.kind === 'base' && x.tag === 'stroking'), `stroking is a secondary now: ${JSON.stringify(m.map((x) => [x.kind, x.tag, x.t0, x.t1 ?? null]))}`);
  await page.screenshot({ path: `${out}/row-secondary.png`, clip: { x: 0, y: b.y - 60, width: 1600, height: b.h + 140 } });
  await ev(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(400);
  m = await marks();
  ok(m.some((x) => x.kind === 'base' && x.tag === 'stroking'), 'Ctrl+Z: a base again');
  await page.mouse.click(xOf(bb, sT), bb.y + bb.h / 2); await wait(300);
  await page.keyboard.press('Delete'); await wait(300);
  m = await marks();
  ok(!m.some((x) => x.tag === 'stroking'), 'click + Delete removes it');
  await ev(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(300);
  ok((await marks()).some((x) => x.tag === 'stroking'), 'Ctrl+Z brings it back');
} catch (e) { fails++; console.log('ERROR', e.message); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await browser.close().catch(() => {});
process.exit(fails ? 1 : 0);

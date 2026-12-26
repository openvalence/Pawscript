// dev/one-home-check.mjs -- paw-bmlb6.3: the modifiers' one home (the Actions row) in YOUR Tauri test instance (node dev/test-app.mjs
// start ...; the CDP_* env it prints), with real mouse and key events: add in every tab (Shift+A, typed), by a drag on the row and by
// Shift+Q; click / Shift+click / box; drag, resize, arrows; copy / paste, Shift+D, M, split, Delete; undo names; an old project's
// Effects row on open; the Hand edits row. Then screenshots of the row with 1, 3 and 6 overlapping modifiers, collapsed and
// expanded, at 1600 and 2560 px.   node dev/one-home-check.mjs <a video over 40 s> [out-dir] [walk | look]
// --shell instead of the video: the same on dev/shell.html in a headless browser of its own (dev/assets/t41.mp4, 41 s), no window needed.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connectTestApp } from './cdp-connect.mjs';

const [media, out = '.', only = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const shell = media === '--shell';
let vite = null;
const { browser, page } = shell ? await (async () => {
  vite = await (await import('vite')).createServer({ root: fileURLToPath(new URL('..', import.meta.url)), logLevel: 'error', server: { port: 5480, hmr: false, ws: false }, define: { 'import.meta.env.VITE_TEST_ID': '"shell"', 'import.meta.env.VITE_EXPOSE_APP': '"1"' } });
  await vite.listen();
  const browser = await (await import('playwright')).chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] }), page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(`${vite.resolvedUrls.local[0]}dev/shell.html`);
  await page.waitForFunction(() => window.app?.load);
  await page.evaluate(async () => { const s = await import('/src/features/timeline/state.svelte.js'); window.__pawDev = { ...window.__pawDev, tl: s.tl, tlFor: s.tlFor }; });
  return { browser, page };
})() : await connectTestApp();
let bad = 0;
const ok = (c, what) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); if (!c) bad++; };
const J = JSON.stringify, same = (a, b, what) => ok(J(a) === J(b), `${what}${J(a) === J(b) ? '' : `: ${J(a)}, wanted ${J(b)}`}`);
page.on('pageerror', (e) => { bad++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const wait = (ms) => page.waitForTimeout(ms), key = async (k, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(k); await wait(150); };
const row = (lane = 'actions') => page.evaluate((l) => { const e = document.querySelector(`[data-tl-lane="${l}"]`)?.getBoundingClientRect(); return e && { x: e.x, y: e.y, w: e.width, h: e.height }; }, lane);
const X = async (t, lane) => { const r = await row(lane), v = await page.evaluate(() => window.app.view); return r.x + ((t - v.start) / v.span) * r.w; };
/** A point on a mark: its middle in time (or at `t`), its row in the drawn layout. */
const at = async (id, t) => { const g = await page.evaluate((i) => window.__rail?.().find((x) => x.id === i), id), r = await row(); if (!g) throw new Error(`${id} is not drawn`); return { x: t != null ? await X(t) : r.x + (g.x0 + g.x1) / 2, y: r.y + (g.y0 + g.y1) / 2, l: r.x + g.x0, r: r.x + g.x1 }; };
const doc = () => page.evaluate(() => { const a = window.app; return { marks: a.doc.marks.map((m) => ({ id: m.id, kind: m.kind, tag: m.tag, t0: m.t0, t1: m.t1 })), fx: a.doc.fx.map((e) => ({ id: e.id, kind: e.kind, t0: e.t0, t1: e.t1, on: e.on, muted: !!e.muted })), last: (a.history ?? a._history).entries.findLast((e) => e.applied !== false)?.label }; });
const mods = async () => (await doc()).marks.filter((m) => m.kind === 'mod');
const sel = () => page.evaluate(() => { const T = window.__pawDev.tlFor ? window.__pawDev.tlFor(window.app) : window.__pawDev.tl; return T.markSel.length ? [...T.markSel] : T.mark ? [T.mark] : []; });
const drag = async (a, b, { keys = [], shot: s } = {}) => { for (const k of keys) await page.keyboard.down(k); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, b.y, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); if (s) await shot(s); await page.mouse.up(); for (const k of keys) await page.keyboard.up(k); await wait(200); };
const shot = async (name, clip) => { await wait(300); await page.screenshot({ path: `${out}/${name}.png`, ...(clip && { clip }) }); console.log('shot', `${out}/${name}.png`); };
const menuOpen = () => page.locator('[role="menu"]').count();
const mode = async (m) => { await page.evaluate((m) => window.app.setMode(m), m); await wait(500); };
const seek = async (t) => { await page.evaluate((t) => { window.app.doc.range = null; window.app.player.pause?.(); window.app.player.seek(t); }, t); await wait(350); };
/** An empty timeline of three actions (0-8, 8-26, 26-32 s and on) with strokes, no modifiers. */
const fresh = (fx = [], marks = []) => page.evaluate(([fx, marks]) => {
  const a = window.app, end = a.durationMs;
  a.transact('Test scene', () => {
    a.doc.axes = { ...a.doc.axes, stroke: Array.from({ length: Math.floor((end - 500) / 300) }, (_, k) => ({ at: 200 + k * 300, pos: k % 2 ? 82 - (k % 5) * 3 : 14 + (k % 7) * 2 })) };
    a.doc.marks = [{ id: 'b1', kind: 'base', tag: 'teasing', t0: 0 }, { id: 'b2', kind: 'base', tag: 'stroking', t0: 8000 }, { id: 'b3', kind: 'base', tag: 'presenting', t0: 26000 }, ...marks];
    a.doc.fx = fx;
  });
  const T = window.__pawDev.tlFor ? window.__pawDev.tlFor(a) : window.__pawDev.tl;
  T.mark = null; T.markSel = []; T.fx = null; T.fxSel = []; T.openMark = null; a.doc.range = null;
  a.setView({ start: -500, span: 41000 });
}, [fx, marks]);

try {
  if (shell) await page.evaluate(() => window.app.load({ axes: { stroke: [] }, activeAxis: 'stroke', media: { path: '/dev/assets/t41.mp4', name: 't41', durationMs: 41000, fps: 30, isVfr: false, width: 640, height: 360 } }));
  else {
    await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
    await page.evaluate((p) => window.app.project.openVideo(p, { force: true }), media);
  }
  await page.waitForFunction(() => window.app.doc.media && window.app.durationMs > 39000, null, { timeout: 90000 });
  await wait(1500); await key('Escape');
  console.log('window', await page.evaluate(() => [innerWidth, innerHeight]));

  if (!only || only === 'walk') {
    // ---- add, in every tab, by typing ----
    for (const [m, q, tag] of [['scenes', 'smooth', 'smooth'], ['track', 'shake', 'shudder'], ['refine', 'deeper', 'offset'], ['review', 'knot, cy', 'knotting']]) {
      await mode(m); await fresh(); await seek(12000);
      await page.mouse.move(await X(12000), (await row()).y + 6);
      await key('Shift+A');
      if (m === 'scenes') await shot('menu-1-add');
      await page.keyboard.type(q, { delay: 20 }); await wait(200);
      if (m === 'scenes') await shot('menu-2-typed');
      await key('Enter');
      const l = await mods(), d = await doc();
      ok(l.length === 1 && l[0].tag === tag && Math.abs(l[0].t0 - 12000) < 40 && Math.abs(l[0].t1 - 16000) < 40, `${m}: Shift+A, "${q}", Enter adds a ${tag} for 4 s (${J(l)}; ${d.last})`);
      ok(d.fx.length === 1 && d.fx[0].on === l[0]?.id, `${m}: it owns its effect`);
      if (m === 'scenes') { await seek(20000); await key('Shift+Q'); ok((await mods()).length === 2 && (await mods()).every((x) => x.tag === 'smooth'), `Shift+Q: another Smooth at 20 s (${J(await mods())})`); await key('Control+z'); same((await mods()).length, 1, 'one undo'); }
    }
    await mode('scenes'); await fresh();
    // ---- the short action, the range ----
    await seek(28000); await key('Shift+Q');
    { const m = (await mods())[0]; ok(m && Math.abs(m.t0 - 28000) < 40, `a long last action: from the playhead (${J(m)})`); }
    await fresh(); await seek(3000); await key('Shift+Q');
    { const m = (await mods())[0]; ok(m && m.t0 === 0 && m.t1 === 8000, `the 8 s action here: all of it (${J(m)})`); }
    // ---- the Modifier submenu by hovering, and the drag menu ----
    await fresh(); await seek(12000); await page.mouse.move((await X(12000)), (await row()).y + 6);
    await key('Shift+A'); await page.locator('[role="menuitem"]', { hasText: /^\s*Modifier/ }).first().hover(); await wait(600); await shot('menu-3-modifiers'); await key('Escape', 2);
    await page.evaluate(() => window.app.settings.set('timeline.actionsExpanded', true)); await wait(400);   // the expanded row's Modifiers lane is empty space
    { const r = await row(); await drag({ x: await X(20000), y: r.y + r.h * 0.7 }, { x: await X(24000), y: r.y + r.h * 0.7 }); }
    await shot('menu-4-drag'); ok((await menuOpen()) > 0, 'a drag on the row opens the add menu');
    await page.keyboard.type('flick'); await wait(150); await key('Enter');
    { const m = (await mods())[0]; ok(m?.tag === 'flick' && Math.abs(m.t0 - 20000) < 120 && Math.abs(m.t1 - 24000) < 120, `... over the span dragged (${J(m)})`); }
    await page.evaluate(() => window.app.settings.set('timeline.actionsExpanded', false)); await wait(300);
    // ---- the grammar ----
    const M = (id, tag, t0, t1) => ({ id, kind: 'mod', tag, t0, t1, mode: 'blend' }), F = (id, kind, t0, t1, on, o = {}) => ({ id, kind, t0, t1, on, params: {}, ...o });
    const three = async () => { await fresh([F('e1', 'smooth', 9000, 13000, 'm1'), F('e2', 'tremolo', 15000, 18000, 'm2'), F('e3', 'offset', 20000, 24000, 'm3')], [M('m1', 'smooth', 9000, 13000), M('m2', 'tremolo', 15000, 18000), M('m3', 'offset', 20000, 24000)]); await wait(300); };
    await three();
    const click = async (id, mods_ = []) => { const p = await at(id); await page.keyboard.down('Escape').catch(() => {}); await page.keyboard.up('Escape'); for (const k of mods_) await page.keyboard.down(k); await page.mouse.click(p.x, p.y); for (const k of mods_) await page.keyboard.up(k); await wait(450); };
    { const p = await at('m1'); await page.mouse.click(p.x, p.y); await wait(500); same(await sel(), ['m1'], 'click selects'); }
    { const p = await at('m3'); await page.keyboard.down('Shift'); await page.mouse.click(p.x, p.y); await page.keyboard.up('Shift'); await wait(500); console.log('     Shift+click ->', J(await sel())); }
    { const p = await at('m2'); await page.keyboard.down('Control'); await page.mouse.click(p.x, p.y); await page.keyboard.up('Control'); await wait(500); console.log('     Ctrl+click ->', J(await sel())); }
    await shot('walk-1-multi');
    await key('Escape'); same(await sel(), [], 'Esc drops the selection');
    { const r = await row(); await drag({ x: await X(8500), y: r.y + r.h - 6 }, { x: await X(19000), y: r.y + 20 }, { keys: ['Alt'] }); same((await sel()).filter((i) => i[0] === 'm').sort(), ['m1', 'm2'], 'Alt+drag boxes the two it covers'); }
    await key('Escape');
    { const p = await at('m2'); await page.mouse.click(p.x, p.y); await wait(500); await drag(p, { x: p.x + (await X(1500)) - (await X(0)), y: p.y }); const m = (await mods()).find((x) => x.id === 'm2'), e = (await doc()).fx.find((x) => x.on === 'm2'); ok(Math.abs(m.t0 - 16500) < 130 && m.t1 - m.t0 === 3000 && e.t0 === m.t0, `a drag moves it and its effect (${J(m)}); ${(await doc()).last}`); }
    { const p = await at('m2'); await drag({ x: p.r - 2, y: p.y }, { x: p.r + (await X(1000)) - (await X(0)), y: p.y }); const m = (await mods()).find((x) => x.id === 'm2'); ok(m.t1 - m.t0 > 3500, `its end resizes (${J(m)}); ${(await doc()).last}`); }
    { const was = (await mods()).find((x) => x.id === 'm2').t0; await key('ArrowRight', 2); const now = (await mods()).find((x) => x.id === 'm2').t0; console.log(`     ArrowRight x2: ${was} -> ${now}; ${(await doc()).last}`); }
    await key('m'); ok((await doc()).fx.find((e) => e.on === 'm2').muted, `M mutes it (${(await doc()).last})`); await shot('walk-2-muted'); await key('m'); ok(!(await doc()).fx.find((e) => e.on === 'm2').muted, 'M again unmutes');
    await key('Control+c'); await seek(33000); { const r = await row(); await page.mouse.move(await X(33000), r.y + 6); } await key('Control+v');
    { const l = await mods(); ok(l.length === 4 && l.some((m) => m.tag === 'tremolo' && Math.abs(m.t0 - 33000) < 60), `Ctrl+C, Ctrl+V at the playhead (${(await doc()).last})`); }
    { await key('Shift+D'); const p = await X(36000), r = await row(); await page.mouse.move(p, r.y + 30, { steps: 5 }); await key('Enter'); const l = await mods(); ok(l.length === 5, `Shift+D: a copy grabbed (${(await doc()).last}; ${l.length})`); }
    await key('x'); ok((await mods()).length === 4, `X deletes it (${(await doc()).last})`);
    { const p = await at('m3', 22000); await page.mouse.click(p.x, p.y, { button: 'right' }); await wait(400); await shot('menu-5-row'); const s = page.locator('[role="menuitem"]', { hasText: /^\s*Split here/ }).first(); ok((await s.count()) === 1, 'its menu has Split here'); await s.click(); await wait(300); const l = (await mods()).filter((m) => m.tag === 'offset'); ok(l.length === 2 && l[0].t1 === l[1].t0, `split in two (${J(l)}); ${(await doc()).last}`); }
    for (let k = 0; k < 40 && (await doc()).last !== 'Test scene'; k++) await key('Control+z');
    same((await mods()).map((m) => [m.id, m.t0, m.t1]), [['m1', 9000, 13000], ['m2', 15000, 18000], ['m3', 20000, 24000]], 'undo takes it all back');
    // ---- the Hand edits row: only while there are any; no Effects row ----
    ok(!(await row('fx')), 'no Effects row');
    await mode('refine'); await fresh([{ id: 'p1', kind: 'patch', t0: 9000, t1: 11000, params: { pts: [{ at: 9500, pos: 30 }, { at: 10200, pos: 70 }] } }]); await wait(400);
    const hr = await row('fx'); ok(hr && hr.h <= 24, `the Hand edits row (${J(hr)})`); await shot('walk-3-hand-edits');
    if (hr) { await page.mouse.click(await X(10000, 'fx'), hr.y + hr.h / 2); await wait(400); await key('Delete'); same((await doc()).fx.length, 0, `Delete takes the hand edit (${(await doc()).last})`); ok(!(await row('fx')), 'and the row goes'); }
    // ---- the Modifiers panel: a click adds a mark where Shift+A would, a drop where it lands; one undo step each; no row jumps meanwhile ----
    await fresh(); await page.evaluate(() => window.app.showPanel('timeline.library')); await wait(700); await seek(12000);
    const tile = async (id) => { const l = page.locator(`.tile[data-look="${id}"]`).last(); await l.scrollIntoViewIfNeeded(); await wait(200); return l; };
    await (await tile('tremolo/shake')).locator('.look-hit').click({ position: { x: 20, y: 20 } }); await page.mouse.move(800, 300); await wait(500);
    { const l = await mods(), d = await doc(); ok(l.length === 1 && l[0].tag === 'tremolo' && d.fx[0]?.on === l[0].id, `a tile's click: a mark that owns it (${J(l)}; ${d.last})`); }
    await shot('walk-4-panel'); await key('Control+z'); same((await mods()).length, 0, 'one undo');
    for (const id of ['tremolo/shake', 'nudge/deeper']) {
      await fresh(); const b = await (await tile(id)).boundingBox(), r = await row(), y0 = r.y;
      await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await page.mouse.move(r.x + 300, y0 + 180, { steps: 8 }); await page.mouse.move(r.x + 500, y0 + 200, { steps: 8 }); await wait(300);
      ok((await row()).y === y0 && !(await row('fx')) && (await doc()).fx.length === 1, `${id}: plays while it is dragged, no row jumps`); await shot(`walk-5-drag-${id.split('/')[0]}`);
      await page.mouse.up(); await wait(500);
      const l = await mods(), d = await doc();
      if (id.startsWith('nudge')) ok(!l.length && d.fx.length === 1 && !!(await row('fx')), `a Nudge dropped: a hand edit on its row (${d.last})`);
      else ok(l.length === 1 && d.fx[0]?.on === l[0].id && !(await row('fx')), `a tile dropped: a mark on the Actions row (${J(l)}; ${d.last})`);
    }
  }

  // ---- the looks ----
  if (!only || only === 'look') {
    const K = [['humanize', 0, 40000], ['amplitude', 9000, 24000], ['tremolo', 11000, 19000], ['offset', 13000, 23000], ['smooth', 14000, 17500], ['knotting', 15000, 22000]];
    const sets = { 1: K.slice(1, 2), 3: K.slice(0, 3), 6: K };
    await mode('scenes');
    for (const W of [1600, 2560]) {
      await page.setViewportSize({ width: W, height: W === 1600 ? 1000 : 1440 }); await wait(700);
      for (const [n, l] of Object.entries(sets)) for (const ex of [false, true]) {
        await fresh(l.map(([kind, t0, t1], i) => ({ id: `e${i}`, kind, t0, t1, on: `m${i}`, params: {}, ...(n === '6' && i === 2 && { muted: true }) })), l.map(([tag, t0, t1], i) => ({ id: `m${i}`, kind: 'mod', tag, t0, t1, mode: 'blend' })));
        await page.evaluate((v) => window.app.settings.set('timeline.actionsExpanded', v), ex); await page.mouse.move(5, 5); await wait(500);
        const r = await row(); await shot(`look-${W}-${n}-${ex ? 'expanded' : 'collapsed'}`, { x: 0, y: Math.max(0, r.y - 60), width: W, height: r.h + 110 });
        if (n === '6') await shot(`full-${W}-${ex ? 'expanded' : 'collapsed'}`);
      }
      await page.evaluate(() => window.app.settings.set('timeline.actionsExpanded', false)); await wait(400);
    }
    await page.setViewportSize({ width: 1600, height: 1000 });
  }
} catch (e) { bad++; console.log('FAIL', e.stack?.split('\n').slice(0, 4).join('\n')); await shot('error').catch(() => {}); }
console.log(bad ? `${bad} failed` : 'all ok');
await browser.close();
await vite?.close();
process.exit(bad ? 1 : 0);

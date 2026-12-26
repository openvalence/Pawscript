// dev/actchip-check.mjs -- paw-s1mb9: the act chip in YOUR test instance (FAKE_GRID=64 FAKE_GRID_SEM=1 FAKE_SUGGEST_HAND=1
// node dev/test-app.mjs start --rig ...; T's grid stubbed to fake.grid, which returns every group sent as healthy; Suggest proposes
// a hand on the Bottom), on a generated two-shot clip of 10 s or longer (a longer one is idle at its shot's middle: paw-t09g; ffmpeg here, then `rig.mjs --app put`). A handjob from 2 s to 9 s,
// nothing tracked. Real CDP pointer, asserted on the DOM and the store:
//  1. one "Track the hand" chip on the Actions row, its tip names the Top's hand; nothing tracks by itself;
//  2. a click: Track tab, the I-O range over the action, painting open, the proposed hand given to the Top (c2_hand_r), one undo step;
//  2b. accept, click the chip again: the hand selected, no second hand;
//  3. paint the Bottom's penis, T: one new run over the action only; the chip is gone;
//  4. undo the run's step(s) back to the chip, right-click it: dismissed in one undo step; undo brings it back.
//   node dev/actchip-check.mjs <clip.mp4> <out dir>      (screenshots <out>/actchip-row.png, actchip-paint.png, actchip-after.png)
import { existsSync, rmSync, mkdirSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/actchip-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
for (const f of [clip.replace(/\.[^.]+$/, '.pawproj'), clip.replace(/\.[^.]+$/, '.pawruns')]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const A = 2000, B = 9000;
const chip = () => ev(() => { const e = document.querySelector('[data-testid="act-chip"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { text: e.innerText.trim(), x: r.x + 30, y: r.y + r.height / 2, xx: r.x + r.width - 8 }; });

try {
  await page.waitForFunction(() => window.app && window.__pawDev?.groupsFor, null, { timeout: 30000 });
  const op = ev((c) => app.project.openVideo(c, { force: true }), clip);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
  const D = await ev(() => app.durationMs);
  await ev(({ D, A, B }) => {
    app.player.pause();
    window.__pawDev.setScenes([{ start_ms: 0, end_ms: 4000 }, { start_ms: 4000, end_ms: D }]);
    for (const [k, v] of [['tracking.groups.snap', false], ['tracking.groups.circle', false], ['tracking.groups.grow', false], ['tracking.groups.brush', 0.04], ['tracking.scenes', 'document']]) app.settings.set(k, v);
    const tr = window.__pawDev.trackingFor(app);
    app.doc.axes = { ...app.doc.axes, stroke: [] };
    app.doc.marks = [{ id: 'i0', kind: 'base', t0: 0, tag: 'idle' }, { id: 'hj', kind: 'base', t0: A, tag: 'HA1', path: { rw: 'c1', rp: 'penis', gw: 'c2', gp: 'hand' } }, { id: 'i1', kind: 'base', t0: B, tag: 'idle' }];
    tr.selectTracker('fake.grid');
    if (!Object.getOwnPropertyDescriptor(tr, 'gridTracker')) Object.defineProperty(tr, 'gridTracker', { get: () => tr.trackers.find((x) => x.id === 'fake.grid') });
    app.setMode('edit');
    app.setView({ start: 0, span: Math.min(D, 20000) });   // a longer clip: the action still wide enough for its chip
  }, { D, A, B });
  await wait(800);

  // 1. the chip, its tip, nothing tracked
  let c = await chip();
  ok(c?.text === 'Track the hand', `one chip on the Actions row: ${JSON.stringify(c?.text)}`);
  const st = await ev(() => window.__pawDev.trackingFor(app).actChips.map((x) => [x.t0, x.t1, x.part, x.who]));
  ok(JSON.stringify(st) === JSON.stringify([[A, B, 'hand', 'c2']]), `the store: ${JSON.stringify(st)}`);
  await page.mouse.move(c.x, c.y); await wait(900);
  const tip = await ev(() => { const s = document.body.innerText, i = s.indexOf("Paint the Top's hand"); return i < 0 ? '' : s.slice(i, i + 60); });
  ok(/^Paint the Top's hand, then T tracks only this action/.test(tip), `hover tip: "${tip}"`);
  await page.screenshot({ path: `${out}/actchip-row.png` });
  ok((await ev(() => { const tr = window.__pawDev.trackingFor(app); return [tr.runs.length, !!tr.busy]; })).join() === '0,false', 'nothing tracked by itself');

  // 2. a click
  const h0 = await ev(() => app._history.index);
  await ev(() => { window.__toasts = []; const t = app.toast; app.toast = (s, k) => { window.__toasts.push(s); return t.call(app, s, k); }; });
  await page.mouse.click(c.x, c.y);
  await page.waitForFunction(() => window.__pawDev.groupsFor(app).on && (app.doc.shots[1]?.groups || []).length, null, { timeout: 15000 }).catch(() => {});
  await wait(800);
  const s2 = await ev(() => ({ mode: app.mode, range: app.doc.range, at: Math.round(app.player.timeMs), groups: window.__pawDev.groupsFor(app).on, take: (app.doc.shots[1]?.groups || []).map((g) => g.name), steps: app._history.index, toast: window.__toasts.at(-1) }));
  ok(s2.mode === 'track' && s2.groups && s2.range?.t0 === A && s2.range?.t1 === B, `Track tab, painting open, the range over the action: ${JSON.stringify(s2)}`);
  ok(s2.at > 4000 && s2.at < B, `on the middle of the action's longest shot: ${s2.at} ms`);
  ok(JSON.stringify(s2.take) === '["c2_hand_r"]', `only the hand, given to the Top: ${JSON.stringify(s2.take)}`);
  ok(s2.steps === h0 + 1, `one undo step (${h0} -> ${s2.steps})`);
  await page.screenshot({ path: `${out}/actchip-paint.png` });

  // 2b. accept, then a second click on the chip: the hand is there already, selected and never proposed twice (review 1)
  await ev(() => { window.__pawDev.groupsFor(app).accept(); app.setMode('edit'); }); await wait(500);
  c = await chip();
  await page.mouse.click(c.x, c.y);
  await page.waitForFunction(() => app.mode === 'track' && /tracks this action with/.test(window.__toasts.at(-1) || ''), null, { timeout: 15000 }).catch(() => {});
  const s2b = await ev(() => ({ take: (app.doc.shots[1]?.groups || []).map((g) => g.name), toast: window.__toasts.at(-1), sel: (() => { const g = window.__pawDev.groupsFor(app); return g.groups[g.active]?.name; })() }));
  ok(JSON.stringify(s2b.take) === '["c2_hand_r"]' && s2b.sel === 'c2_hand_r' && /^T tracks this action with the Top's hand painted here/.test(s2b.toast), `a second click: one hand, selected: ${JSON.stringify(s2b)}`);

  // 3. accept, paint the penis, T
  await ev(() => { const g = window.__pawDev.groupsFor(app); g.accept(); g.setWho('c1'); g.pickPart('penis'); });
  const b = await ev(() => { const r = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.move(b.x + 0.62 * b.w, b.y + 0.4 * b.h); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(b.x + (0.62 + 0.006 * k) * b.w, b.y + (0.4 + 0.004 * k) * b.h);
  await page.mouse.up(); await wait(600);
  await ev(() => { if (window.__pawDev.groupsFor(app).on) app.commands.run('tracking.groups'); });
  await wait(300);
  await ev(() => app.commands.run('track.gridFrame'));
  await page.waitForFunction(() => { const tr = window.__pawDev.trackingFor(app); return tr.runs.length > 0 && !tr.busy; }, null, { timeout: 90000 }).catch(() => {});
  await wait(1200);
  const r3 = await ev(() => { const tr = window.__pawDev.trackingFor(app); return { runs: tr.runs.map((r) => [r.range.start, r.range.end, Object.keys(r.channels || {}).filter((k) => /^sem_.+_n$/.test(k))]), chips: tr.actChips.map((x) => x.part), dom: !!document.querySelector('[data-testid="act-chip"]'),
    plays: (tr.liveOf('stroke')?.spans || []).map((x) => [x.kind, x.id, x.t0, x.t1]), rr: app.doc.runRanges, gh: tr.ghosts.map((g) => [g.id, g.axis, g.script?.length]), base: app.doc.axes.stroke?.length, mode: app.mode, n: Object.fromEntries(Object.entries(tr.runs.at(-1)?.channels || {}).filter(([k]) => /^sem_.+_n$/.test(k)).map(([k, c]) => [k, [c.t.length, Array.from(c.v.slice(0, 3))]])) }; });
  ok(r3.runs.length === 1 && Math.abs(r3.runs[0][0] - A) < 40 && Math.abs(r3.runs[0][1] - B) < 40, `T tracked only the action: ${JSON.stringify(r3.runs)}`);
  ok(r3.chips.length === 0 && !r3.dom, `the chip is gone (the hand and the penis are followed): ${JSON.stringify(r3)}`);
  await ev(() => app.setMode('edit')); await wait(400);
  await page.screenshot({ path: `${out}/actchip-after.png` });

  // 4. back to before the click, then dismiss with a right-click
  while ((await ev(() => app._history.index)) > h0) await ev(() => app.undo());
  await ev(() => { const tr = window.__pawDev.trackingFor(app); tr.runs = []; app.doc.runRanges = []; app.doc.ghosts = []; });
  await wait(800);
  c = await chip();
  ok(!!c, 'undone: the chip is back');
  const h1 = await ev(() => app._history.index);
  await page.mouse.click(c.x, c.y, { button: 'right' }); await wait(500);
  ok(!(await chip()) && (await ev(() => app._history.index)) === h1 + 1, 'right-click: dismissed in one undo step');
  ok(JSON.stringify(await ev(() => app.doc.cleared)) === JSON.stringify([{ kind: 'chip', act: 'base', t0: A, t1: B }]), 'kept in doc.cleared');
  await ev(() => app.undo()); await wait(500);
  ok(!!(await chip()), 'undo: the chip is back');
} catch (e) { fails++; console.log('FAIL', e.message); }
await browser.close();
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);

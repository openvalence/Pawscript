// dev/knot-cycles-check.mjs -- paw-x11iy (owner: "if it's one knot I am gonna use tie or untie, knotting is knotting"), in YOUR test
// instance (node dev/test-app.mjs start ...; the CDP_* env it prints) on a generated clip (dev/make-loop-clip.mjs <clip> --secs 40).
// Synthetic strokes (a turn every 350 ms), then:
//   1. Shift+A over the Actions row, "Knotting", Enter: a 4 s Knotting (the old 8 s rule made that One knot) plays knot cycles in the
//      published funscript (Ctrl+Alt+S): a turn on every tracked turn under it, a knot's catch and press between;
//   2. a Tie (the add pick) plays one knot over its 3 s: a handful of turns where the strokes had 8 or more;
//   3. an old project (the saved .pawproj with the old modes written into it) loads with its 8 s rule One knot as cycles, its hand-set
//      One knot as a Tie at its pop, its picked Unknot as an Untie, its push as it was, and the toast's note says so.
//   node dev/knot-cycles-check.mjs <clip.mp4> <out dir>      exits 1 on any FAIL
import { existsSync, rmSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connectTestApp } from './cdp-connect.mjs';

const [clip, out] = process.argv.slice(2);
if (!clip || !out) { console.error('usage: node dev/knot-cycles-check.mjs <clip.mp4> <out dir>'); process.exit(2); }
mkdirSync(out, { recursive: true });
const proj = clip.replace(/\.[^.]+$/, '.pawproj'), fun = clip.replace(/\.[^.]+$/, '.funscript');
for (const f of [proj, clip.replace(/\.[^.]+$/, '.pawruns'), fun]) if (existsSync(f)) rmSync(f);
const { browser, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + msg); };
page.on('pageerror', (e) => { fails++; console.log('[pageerror]', String(e.message).slice(0, 300)); });
const answer = () => ev(() => { const d = app.dialog; if (!d) return; const t = d.title || ''; d.resolve(/^Recover/.test(t) ? 'discard' : /^Replace/.test(t) ? 'replace' : d.choices?.[0]?.id ?? null); });
const box = () => ev(() => { const r = document.querySelector('[data-tl-lane="actions"] canvas').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const V = { start: 0, span: 40000 };
const xOf = (b, t) => b.x + ((t - V.start) / V.span) * b.w;
/** Turning points of [{at, pos}] with at in [a, b] (every sign change, a plateau once). */
const turnsIn = (s, a, b) => { let n = 0, dir = 0; for (let i = 1; i < s.length; i++) { const d = Math.sign(s[i].pos - s[i - 1].pos); if (!d) continue; if (dir && d !== dir && s[i - 1].at >= a && s[i - 1].at <= b) n++; dir = d; } return n; };
const publish = async () => { await ev(() => document.activeElement?.blur()); await page.keyboard.press('Control+Alt+s'); await page.waitForFunction(() => !app.project.busy, null, { timeout: 30000 }); await wait(800); return existsSync(fun) ? JSON.parse(readFileSync(fun, 'utf8')).actions : null; };
const open = async (how, f) => {
  const op = ev(([h, f]) => (h === 'video' ? app.project.openVideo(f, { force: true }) : app.project.openProject(f, { force: true })), [how, f]);
  for (let k = 0; k < 8; k++) { await wait(500); await answer(); }
  await op.catch(() => {});
  await page.waitForFunction(() => app.doc.media && app.player.ready, null, { timeout: 60000 });
};
const STROKES = []; for (let t = 0, k = 0; t < 40000; t += 350, k++) STROKES.push({ at: t, pos: k % 2 ? 85 : 15 });

try {
  await page.waitForFunction(() => window.app?.project, null, { timeout: 180000 });
  await open('video', clip);
  await ev((S) => {
    app.player.pause();
    app.transact('Synthetic strokes', () => { app.doc.axes = { ...app.doc.axes, stroke: S }; });
    app.setMode('refine');
    app.settings.set('timeline.actionsExpanded', false);
    app.commands.run('timeline.add.pick', { pick: { type: 'base', tag: 'stroking' }, t: 0 });
    window.__pawDev.tl.openMark = null; window.__pawDev.tl.mark = null;
  }, STROKES);
  await ev((V) => app.setView(V), V); await page.mouse.move(5, 5); await wait(600);

  // 1. Shift+A over the row at 10 s, "Knotting"
  const b = await box();
  await page.mouse.move(xOf(b, 10000), b.y + b.h / 2); await wait(250);
  await ev(() => document.activeElement?.blur()); await page.keyboard.press('Shift+A'); await wait(400);
  if (await ev(() => /Search: A/.test(document.querySelector('[role="menu"]')?.textContent ?? ''))) await page.keyboard.press('Backspace');   // CDP's Shift+A types its A into the search
  await page.keyboard.type('Knotting'); await wait(300); await page.keyboard.press('Enter'); await wait(500);
  await ev(() => { window.__pawDev.tl.openMark = null; window.__pawDev.tl.mark = null; });
  // 2. a Tie at 30 s
  await ev(() => app.commands.run('timeline.add.pick', { pick: { type: 'moment', tag: 'tie' }, t: 30000 }));
  await wait(400);
  const s = await ev(() => ({ marks: app.doc.marks.map((m) => ({ ...m })), fx: app.doc.fx.map((e) => ({ ...e })) }));
  const km = s.marks.find((m) => m.kind === 'mod' && m.tag === 'knotting'), kfx = km && s.fx.find((e) => e.on === km.id);
  const tm = s.marks.find((m) => m.kind === 'moment' && m.tag === 'tie'), tfx = tm && s.fx.find((e) => e.on === tm.id);
  console.log('marks:', JSON.stringify(s.marks.map((m) => [m.kind, m.tag, m.t0, m.t1 ?? null])), 'fx:', JSON.stringify(s.fx.map((e) => [e.kind, e.t0, e.t1, e.params])));
  ok(!!kfx, `Shift+A › Knotting made a Knotting mark with its effect (${km ? `${km.t0}..${km.t1}` : 'none'})`);
  ok(kfx && !kfx.params?.mode, `the Knotting stores no mode: cycles (${JSON.stringify(kfx?.params)})`);
  ok(tfx?.params?.mode === 'single', `the Tie's knot is a One knot (${JSON.stringify(tfx?.params)})`);
  await page.screenshot({ path: `${out}/timeline.png` });
  const A = await publish();
  ok(!!A, `Ctrl+Alt+S published ${fun}`);
  if (A && kfx) {
    const base = turnsIn(STROKES, kfx.t0 + 300, kfx.t1 - 300), got = turnsIn(A, kfx.t0 + 300, kfx.t1 - 300);
    ok(base >= 8 && got >= base, `the Knotting plays knot cycles: ${got} turns over ${kfx.t1 - kfx.t0} ms where the strokes have ${base}`);
  }
  if (A && tfx) {
    const base = turnsIn(STROKES, tfx.t0, tfx.t1), got = turnsIn(A, tfx.t0 + 50, tfx.t1 - 50);
    ok(base >= 8 && got <= 4, `the Tie plays one knot: ${got} turns over its 3 s where the strokes have ${base}`);
  }

  // 3. an old project: the saved file with the old modes in it
  await ev(() => document.activeElement?.blur()); await page.keyboard.press('Control+s'); await page.waitForFunction(() => !app.project.busy, null, { timeout: 30000 }); await wait(800);
  ok(existsSync(proj), `Ctrl+S saved ${proj}`);
  const j = JSON.parse(readFileSync(proj, 'utf8')), marks = j.marks?.list ?? j.marks, base = marks.find((m) => m.kind === 'base');
  const M = (id, t0, t1) => ({ id, kind: 'mod', tag: 'knotting', t0, t1, mode: 'blend' });
  const old = [M('o1', 5000, 9000), M('o2', 14000, 16000), M('o3', 20000, 22000), M('o4', 25000, 27000), M('o5', 30000, 32000)];
  delete j.knots;   // a file from before paw-x11iy: a Knotting with no mode was the old auto rule's
  const fx = [{ id: 'k1', kind: 'knotting', t0: 5000, t1: 9000, params: { mode: 'single' }, on: 'o1' },   // the old 8 s rule's
    { id: 'k2', kind: 'knotting', t0: 14000, t1: 16000, params: { mode: 'single', popAt: 0.6, push: 0.4 }, on: 'o2' },   // a hand-set One knot
    { id: 'k3', kind: 'knotting', t0: 20000, t1: 22000, params: { mode: 'unknot' }, on: 'o3' },   // a picked Unknot
    { id: 'k4', kind: 'knotting', t0: 25000, t1: 27000, params: { mode: 'none', to: 0 }, on: 'o4' },   // an old Insertion
    { id: 'k5', kind: 'knotting', t0: 30000, t1: 32000, params: { push: 0.3 }, on: 'o5' }];   // auto, its knot-in set by hand
  if (Array.isArray(j.marks?.list)) j.marks.list = [base, ...old]; else j.marks = [base, ...old];
  j.modifiers = fx;
  writeFileSync(proj, JSON.stringify(j));
  await open('project', proj);
  await wait(800);
  const L = await ev(() => ({ marks: app.doc.marks.map((m) => ({ ...m })), fx: app.doc.fx.map((e) => ({ ...e })), note: app.doc.project?.converted ?? app.project?.converted ?? null, toasts: [...document.querySelectorAll('[role="status"], .toast')].map((x) => x.textContent).join(' | ') }));
  const by = (id) => L.fx.find((e) => e.id === id), owner = (e) => L.marks.find((m) => m.id === e?.on);
  console.log('loaded marks:', JSON.stringify(L.marks.map((m) => [m.kind, m.tag, m.t0, m.t1 ?? null])), 'fx:', JSON.stringify(L.fx.map((e) => [e.id, e.t0, e.t1, e.params])));
  ok(by('k1') && !by('k1').params?.mode && owner(by('k1'))?.tag === 'knotting', `the 8 s rule's One knot loads as a Knotting playing cycles (${JSON.stringify(by('k1')?.params)})`);
  ok(owner(by('k2'))?.kind === 'moment' && owner(by('k2')).tag === 'tie' && owner(by('k2')).t0 === 15200 && by('k2').params.mode === 'single', `the hand-set One knot loads as a Tie at its pop (${owner(by('k2'))?.tag} ${owner(by('k2'))?.t0}, ${JSON.stringify(by('k2')?.params)})`);
  ok(owner(by('k3'))?.tag === 'untie' && by('k3').params.mode === 'unknot', `the picked Unknot loads as an Untie (${owner(by('k3'))?.tag} ${owner(by('k3'))?.t0})`);
  ok(JSON.stringify(by('k4')?.params) === JSON.stringify(fx[3].params) && by('k4').t0 === 25000 && by('k4').t1 === 27000, `the push loads as it was (${JSON.stringify(by('k4')?.params)})`);
  ok(owner(by('k5'))?.tag === 'tie' && owner(by('k5')).t0 === 30980 && by('k5').params.mode === 'single', `the auto knot with a hand-set push loads as a Tie (${owner(by('k5'))?.tag} ${owner(by('k5'))?.t0})`);
  ok(!L.marks.some((m) => ['o2', 'o3', 'o5'].includes(m.id)), 'the converted knots\' Knotting marks are gone');
  console.log('note / toasts:', L.note, '|', L.toasts);
  ok(/Knotting modifiers? plays? a knot cycle on every stroke now/.test(`${L.note} ${L.toasts}`) && /hand-set knot are 3 s Ties or Unties/.test(`${L.note} ${L.toasts}`), 'the load note says what changed');
  await page.screenshot({ path: `${out}/old-project.png` });
  const B = await publish();
  if (B) {
    ok(turnsIn(B, 5300, 8700) >= turnsIn(STROKES, 5300, 8700), `the old One knot now plays cycles (${turnsIn(B, 5300, 8700)} turns, strokes ${turnsIn(STROKES, 5300, 8700)})`);
    ok(turnsIn(B, 13800, 16600) <= 4, `the Tie it became plays one knot (${turnsIn(B, 13800, 16600)} turns)`);
  }
} catch (e) { fails++; console.log('ERROR', e.message); }
console.log(fails ? `${fails} FAILED` : 'all ok');
await browser.close().catch(() => {});
process.exit(fails ? 1 : 0);

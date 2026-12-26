// dev/groups-fit-check.mjs -- paw-q3ad: on a stage shorter than the Groups bar the bar wraps into more columns (no hidden scroll,
// every button inside the stage), and the first-run hint, the bar and what is beside it (the seed bar -- 44fa0c1, paw-s7lh: off the
// seed frame it is what says where the groups are; the notes card no longer opens by itself --, the notes card, the labels button,
// the armed chip; two groups, one armed) never overlap (the hint goes to the stage's foot while the tool is open; what does not fit
// beside the bar scrolls there: a real wheel over the column brings the armed chip into view and never zooms the picture; with the
// first-run hint at its 'name' step, as two unnamed groups put it). The labels button itself (a Kit Button: no scope class) takes
// the pointer: a wheel over it scrolls the column (never the brush, never the zoom), a click cycles the labels. At 900x600 with the
// hint (the column scrolls) and 1280x720 without, keyboard focus from above and from below: the labels button's and the armed
// chip's focus rings fit inside the column's clip. The seed bar keeps its width (the column's padding is outside its caps). The
// picture's view is set to fit first and again after each wheel (a red run left it zoomed, and the next run failed on good code).
// In YOUR test instance (node dev/test-app.mjs start ...; the CDP_* env), a 30 s video open, first-run hints on (a new profile):   node dev/groups-fit-check.mjs [shots dir]      exits 1 when a check fails
import { connectTestApp } from './cdp-connect.mjs';
const [out] = process.argv.slice(2);
const { browser: b, page } = await connectTestApp();
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const cdp = await page.context().newCDPSession(page);
const mouse = (type, x, y, extra = {}) => cdp.send('Input.dispatchMouseEvent', { type, x, y, ...extra });
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const meet = (a, c) => !!a && !!c && a.x < c.x + c.w - 0.5 && c.x < a.x + a.w - 0.5 && a.y < c.y + c.h - 0.5 && c.y < a.y + a.h - 0.5;
const geo = () => ev(() => {
  const R = (e) => { if (!e) return null; const q = e.getBoundingClientRect(); return q.width ? { x: q.x, y: q.y, w: q.width, h: q.height } : null; };
  const d = document.querySelector('[data-testid="groups-tools"]'), st = R(document.querySelector('[data-testid="video-stage"]'));
  const kids = d ? [...d.children].map(R).filter(Boolean) : [];
  // what of each thing beside the bar can be seen: cut to the side column when it clips (it scrolls what does not fit)
  const side = document.querySelector('.gside'), sr = R(side), clips = side && getComputedStyle(side).overflowY !== 'visible';
  const cut = (q) => { if (!q || !clips || !sr) return q; const x = Math.max(q.x, sr.x), y = Math.max(q.y, sr.y), w = Math.min(q.x + q.w, sr.x + sr.w) - x, h = Math.min(q.y + q.h, sr.y + sr.h) - y; return w > 0 && h > 0 ? { x, y, w, h } : null; };
  const one = (id) => cut(R(document.querySelector(`[data-testid="${id}"]`)));
  return { st, dock: R(d), scroll: d ? d.scrollHeight - d.clientHeight : 0, outside: kids.filter((k) => k.y + k.h > st.y + st.h + 0.5 || k.x + k.w > st.x + st.w + 0.5).length,
    hint: R(document.querySelector('[data-testid="onboard-hint"]')), step: document.querySelector('[data-testid="onboard-hint"]')?.dataset.step ?? null, side: sr,
    armed: R(document.querySelector('[data-testid="groups-armed"]')), view: JSON.stringify(app.player.view), bar: side ? side.offsetWidth - side.clientWidth : 0,
    beside: { 'notes card': one('groups-notes-card'), 'seed bar': one('groups-seeds'), 'labels button': one('groups-labels'), 'armed chip': one('groups-armed') } };
});
const fit = () => ev(() => { app.player.view = { ...app.player.view, mode: 'fit', zoom: 1, panX: 0, panY: 0 }; });
await fit();
await ev(() => { app.settings.set('onboard.hints', true); app.settings.set('onboard.dismissed', []); window.__pawDev.setScenes([{ start_ms: 0, end_ms: 15000, tags: ['anal'] }, { start_ms: 15000, end_ms: 30000, tags: ['anal'] }]); app.setMode('track'); app.player.seek(3000, { exact: true }); });
const clear = (g, w, h, where) => {
  const on = Object.entries(g.beside).filter(([, r]) => r), hits = on.filter(([, r]) => meet(g.hint, r) || meet(g.dock, r)).map(([k]) => k);
  ok(!hits.length && !meet(g.hint, g.dock), `${w}x${h} ${where}: the hint ${g.hint ? `(${Math.round(g.hint.y)}..${Math.round(g.hint.y + g.hint.h)})` : '(not shown)'}, the bar and ${on.map(([k]) => k).join(', ') || 'nothing'} beside it apart${hits.length ? ` (${hits.join(', ')} on the hint or the bar)` : ''}`);
};
for (const [w, h] of [[900, 600], [1100, 700], [1600, 1000]]) {
  const { windowId } = await cdp.send('Browser.getWindowForTarget'); await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: w, height: h } }); await wait(800);
  await ev(() => { app.player.seek(3000, { exact: true }); window.__pawDev.groupsFor(app).toggle(true); }); await wait(1000);
  await ev(() => { const G = window.__pawDev.groupsFor(app); G.disarm(); if (G.groups.some((g) => !/^unassigned_\d+$/.test(g.name))) while (G.groups.length) G.remove(0); });   // unarmed strokes make unnamed groups; a named one (an earlier run) puts the hint past 'name'
  if (!(await ev(() => window.__pawDev.groupsFor(app).groups.length))) {   // one stroke: a take, so the seed bar lists its frame
    const r = await ev(() => { const q = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; });
    const px = (nx, ny) => [r.x + nx * r.w, r.y + ny * r.h];
    let [x, y] = px(0.6, 0.5); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 12; k++) { [x, y] = px(0.6 + k * 0.01, 0.5 + k * 0.005); await mouse('mouseMoved', x, y, { button: 'left', buttons: 1 }); await wait(14); }
    await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 }); await wait(1200);
  }
  if ((await ev(() => window.__pawDev.groupsFor(app).groups.length)) < 2) {   // a second group (the labels button), then one armed (its chip)
    await ev(() => window.__pawDev.groupsFor(app).newGroup('c1_penis'));
    const r = await ev(() => { const q = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect(); return { x: q.x, y: q.y, w: q.width, h: q.height }; });
    const px = (nx, ny) => [r.x + nx * r.w, r.y + ny * r.h];
    let [x, y] = px(0.4, 0.3); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 12; k++) { [x, y] = px(0.4 + k * 0.01, 0.3 + k * 0.005); await mouse('mouseMoved', x, y, { button: 'left', buttons: 1 }); await wait(14); }
    await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 }); await wait(1200);
  }
  await ev(() => window.__pawDev.groupsFor(app).armGroup(0)); await wait(400);
  let g = await geo();
  ok(g.scroll <= 1 && !g.outside, `${w}x${h}: stage ${Math.round(g.st.h)} px tall, bar ${Math.round(g.dock.w)} x ${Math.round(g.dock.h)} px, no hidden scroll (${g.scroll}), every button inside the stage (${g.outside} out)`);
  ok(await ev(() => !!document.querySelector('[data-testid="groups-labels"]') && !!document.querySelector('[data-testid="groups-armed"]')), `${w}x${h}: two groups, one armed: the labels button and the armed chip are up (seen or scrolled to)`);
  ok(g.step === 'name', `${w}x${h}: the first-run hint is at its 'name' step (${g.step}): two unnamed groups`);
  clear(g, w, h, 'on the groups\' frame');
  const sw = await ev(() => { const s = document.querySelector('.gside'), e = document.querySelector('[data-testid="groups-seeds"]'); if (!s || !e) return null;
    const c = getComputedStyle(s), cap = parseFloat(c.maxWidth), gcol = getComputedStyle(s.closest('[data-gcols]') || s).getPropertyValue('--gcol-r').trim();
    return { w: e.getBoundingClientRect().width, want: Math.min(236, cap), gcol }; });   // .gside's caps are its content's: its focus-ring padding never narrows the seed bar
  ok(!!sw && Math.abs(sw.w - sw.want) <= 0.5, `${w}x${h}: the seed bar ${sw ? sw.w.toFixed(1) : '?'} px wide, as its 236 px under the column's cap (${sw ? sw.want.toFixed(1) : '?'}${sw?.gcol ? `, --gcol-r ${sw.gcol}` : ''}): the column's padding takes none of it`);
  // the wheel, as a person scrolls it: over the lowest thing the column shows (not a gap between its cards: that is the picture)
  const over = () => ev(() => {
    const s = document.querySelector('.gside'), r = s.getBoundingClientRect();
    for (const c of [...s.children].reverse()) {
      const q = c.getBoundingClientRect(), y0 = Math.max(q.top, r.top), y1 = Math.min(q.bottom, r.bottom), x = (Math.max(q.left, r.left) + Math.min(q.right, r.right)) / 2;
      for (let y = y1 - 2; y > y0; y -= 2) { const e = document.elementFromPoint(x, y); if (e && e !== s && s.contains(e)) return [x, y]; }
    }
    return null;
  });
  const wheel = async (dy) => { const at = await over(); if (!at) return false; await mouse('mouseMoved', at[0], at[1]);
    for (let k = 0; k < 6; k++) { await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at[0], y: at[1], deltaX: 0, deltaY: dy }); await wait(250); }
    await wait(400); return true; };
  const radius0 = await ev(() => window.__pawDev.groupsFor(app).radius);
  const at = await wheel(120);
  ok(at, `${w}x${h}: something of the side column under the pointer to wheel over`);
  if (at) {
    const a = await geo(), r = a.armed, sr = a.side;
    ok(!!r && r.y >= sr.y - 0.5 && r.y + r.h <= sr.y + sr.h + 0.5 && r.x >= sr.x - 0.5 && r.x + r.w <= sr.x + sr.w + 0.5,
      `${w}x${h}: wheeled over the column, the armed chip is in its visible box (chip ${r ? `${Math.round(r.y)}..${Math.round(r.y + r.h)}` : 'gone'}, column ${Math.round(sr.y)}..${Math.round(sr.y + sr.h)})`);
    ok(a.view === g.view, `${w}x${h}: the wheel over the column leaves the picture's zoom alone`);
    ok(!a.bar, `${w}x${h}: no scroll bar takes the column's width (${a.bar} px): the seed bar keeps its width, the column never widens`);
    await wheel(-120);   // and back to the top
  }
  // the labels button itself: where it shows in the column (by geometry, never by a hit-test: that skipped it while it let the pointer through)
  {
    const lb = await ev(() => {
      const s = document.querySelector('.gside'), e = document.querySelector('[data-testid="groups-labels"]'); if (!s || !e) return null;
      s.scrollTop = 0; let q = e.getBoundingClientRect(), r = s.getBoundingClientRect();
      if (Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) < 4) { e.scrollIntoView({ block: 'nearest' }); q = e.getBoundingClientRect(); }
      const y0 = Math.max(q.top, r.top), y1 = Math.min(q.bottom, r.bottom);
      return { x: (Math.max(q.left, r.left) + Math.min(q.right, r.right)) / 2, y: (y0 + y1) / 2, top: s.scrollTop, room: s.scrollHeight - s.clientHeight, mode: app.settings.get('tracking.groups.labels'),
        r: window.__pawDev.groupsFor(app).radius };   // the brush now: the wheels above may have crossed a gap between the cards (that reaches the picture)
    });
    ok(!!lb, `${w}x${h}: the labels button is in the column`);
    if (lb) {
      await mouse('mouseMoved', lb.x, lb.y);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: lb.x, y: lb.y, deltaX: 0, deltaY: lb.top < lb.room - 1 ? 120 : -120 }); await wait(500);
      const a = await ev(() => ({ top: document.querySelector('.gside').scrollTop, r: window.__pawDev.groupsFor(app).radius, view: JSON.stringify(app.player.view) }));
      ok(a.r === lb.r && a.view === g.view && (lb.room <= 1 || Math.abs(a.top - lb.top) > 1),
        `${w}x${h}: a wheel over the labels button ${lb.room > 1 ? `scrolls the column (${lb.top.toFixed(1)} -> ${a.top.toFixed(1)} of ${lb.room.toFixed(1)})` : '(nothing to scroll)'}, the brush (${lb.r.toFixed(4)} -> ${a.r.toFixed(4)}) and the zoom untouched`);
      const lb2 = await ev(() => {   // the wheel may have scrolled it out: back in view, then where it shows
        const s = document.querySelector('.gside'), e = document.querySelector('[data-testid="groups-labels"]'), r = s.getBoundingClientRect();
        let q = e.getBoundingClientRect(); if (Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) < 4) { e.scrollIntoView({ block: 'nearest' }); q = e.getBoundingClientRect(); }
        return [(Math.max(q.left, r.left) + Math.min(q.right, r.right)) / 2, (Math.max(q.top, r.top) + Math.min(q.bottom, r.bottom)) / 2];
      });
      await mouse('mouseMoved', lb2[0], lb2[1]); await mouse('mousePressed', lb2[0], lb2[1], { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', lb2[0], lb2[1], { button: 'left', buttons: 0, clickCount: 1 }); await wait(400);
      const m = await ev(() => app.settings.get('tracking.groups.labels'));
      ok(m !== lb.mode, `${w}x${h}: a click on the labels button cycles the labels (${lb.mode} -> ${m})`);
      await ev((v) => { app.settings.set('tracking.groups.labels', v); document.querySelector('.gside').scrollTop = 0; }, lb.mode);
    }
  }
  await fit(); await ev((r) => window.__pawDev.groupsFor(app).setRadius(r), radius0);   // after the last wheel: a wheel let through (a red run) must not leave the next run zoomed
  await ev(() => app.player.seek(6000, { exact: true })); await wait(900);
  g = await geo();
  ok(!!g.beside['seed bar'], `${w}x${h}: off the groups' frame the seed bar is up (paw-s7lh: it, not the notes card, names their seed frame)`);
  clear(g, w, h, 'off their frame');
  if (out) await page.screenshot({ path: `${out}/groups-fit-${w}x${h}.png` });
  await ev(() => window.__pawDev.groupsFor(app).toggle(false)); await wait(400);
}
// keyboard focus: the rings of the column's own children are not cut by its clip, focused with the column at its top and at its
// end (900x600 with the hint: the column scrolls; 1280x720 hint off)
for (const [w, h, hints] of [[900, 600, true], [1280, 720, false]]) {
  const { windowId } = await cdp.send('Browser.getWindowForTarget'); await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: w, height: h } }); await wait(800);
  await ev((hints) => { app.settings.set('onboard.hints', hints); app.player.seek(3000, { exact: true }); window.__pawDev.groupsFor(app).toggle(true); }, hints); await wait(1000);
  await ev(() => window.__pawDev.groupsFor(app).armGroup(0)); await wait(400);
  for (const id of ['groups-labels', 'groups-armed']) for (const from of ['above', 'below']) {
    await ev(([id, from]) => {
      document.documentElement.dataset.input = 'keys'; document.activeElement?.blur?.();
      const e = document.querySelector(`[data-testid="${id}"]`), s = document.querySelector('.gside'); if (!e || !s) return;
      s.scrollTop = from === 'above' ? 0 : s.scrollHeight;
      e.focus({ focusVisible: true });
    }, [id, from]); await wait(150);
    const f = await ev((id) => {
      const e = document.querySelector(`[data-testid="${id}"]`), s = document.querySelector('.gside'); if (!e || !s) return null;
      const c = getComputedStyle(e), q = e.getBoundingClientRect(), r = s.getBoundingClientRect();
      const o = c.outlineStyle === 'none' ? 0 : parseFloat(c.outlineWidth) + parseFloat(c.outlineOffset);
      return { vis: e.matches(':focus-visible'), o, top: s.scrollTop, hint: document.querySelector('[data-testid="onboard-hint"]')?.dataset.step ?? null,
        cut: Math.max(0, r.x - (q.x - o), r.y - (q.y - o), q.right + o - r.right, q.bottom + o - r.bottom) };
    }, id);
    ok(!!f && f.vis && f.o > 0 && f.cut <= 0.5, `${w}x${h}${hints ? ` hint ${f?.hint}` : ', hint off'} keyboard, from ${from}: the ${id === 'groups-labels' ? 'labels button' : 'armed chip'}'s focus ring (${f ? f.o : '?'} px out, column at ${f ? f.top.toFixed(1) : '?'}) inside the column's clip${f && f.cut > 0.5 ? ` (cut by ${f.cut.toFixed(1)} px)` : ''}`);
    if (out) await page.screenshot({ path: `${out}/groups-ring-${w}x${h}-${id}-${from}.png` });
  }
  await ev(() => { document.activeElement?.blur(); window.__pawDev.groupsFor(app).toggle(false); }); await wait(300);
}
await b.close();
process.exit(fails ? 1 : 0);

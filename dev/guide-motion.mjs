// dev/guide-motion.mjs -- takes the guide's films (docs/guide/img/loop-*.mp4, each with its poster .webp) and pictures again, from
// the real app and the real tracker in a test window on the rig (docs/dev-rig.md):
//
//   node dev/guide-motion.mjs [name ...]        all films and pictures, or the ones named (the keys of FILMS in dev/guide-films.mjs and of
//                                               SHOTS in dev/guide-shots.mjs; films / shots: all of one kind)
//        --out <folder>                         somewhere else than docs/guide/img
//        --dir <folder>                         the instance of a dev/test-app.mjs start --rig --real-tracker --dir <folder>, left running
//        --sheet                                a contact sheet of each film beside it (name.sheet.png), to look at
//
// The app and the sample are those of the commit you are on (dev/guide-sample.mjs names the sample); these scripts go along as they
// are on the disk. A film is a short script over the stage (class Stage): the pointer moves at a hand's speed, and the pointer,
// the ring of a click and the key caps are drawn in the page from the real events it gets, so they show what the app got.
// The picture is Page.startScreencast: 55 to 60 frames a second from the window without a display, each with its time, while the app
// runs at its own speed (captureScreenshot takes 160 ms a frame). It takes the 30 a second of the film from those. Waiting for
// the tracker is cut out (cut) or runs faster with its factor in the corner (roll(8)); nothing on the screen is made up.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FPS = 30, FADE = 12, REST = 0.6;   // the last FADE frames go over into the first one: a loop without a jump
const MAX_MB = 1.5, POSTER_KB = 120;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ the stage
/** The page's part: a layer over everything (a popover in the top layer, shown again when the app opens one of its own) that draws the pointer, clicks
 *  and keys from the events the page gets. window.__film: {box(x, y, w, h) the part in the picture, badge(text), drop(), at}. */
function layer(user) {
  const el = document.createElement('div'), css = (e, s) => (Object.assign(e.style, s), e);
  el.popover = 'manual'; el.setAttribute('aria-hidden', 'true');
  css(el, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', margin: '0', padding: '0', border: '0', background: 'none', overflow: 'hidden', pointerEvents: 'none' });
  el.innerHTML = '<svg width="24" height="30" viewBox="-2 -2 24 30" style="position:absolute;left:-2px;top:-2px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.55))"><path d="M0 0V19.6L4.7 15.3 7.9 22.6 11 21.2 7.9 14.1 14.2 13.8Z" fill="#fff" stroke="#0b0d12" stroke-width="1.3" stroke-linejoin="round"/></svg>';
  const ptr = el.firstChild, keys = css(document.createElement('div'), { position: 'absolute', display: 'flex', gap: '5px', opacity: '0' }), badge = css(document.createElement('div'), { position: 'absolute', font: '600 13px "Chakra Petch", sans-serif', color: '#14100c', background: '#e76624', borderRadius: '4px', padding: '2px 8px', opacity: '0' });
  el.append(keys, badge); document.body.append(el); el.showPopover();
  let held = null, ghost = null, hide = 0;
  // no name of a person, private path or address may be in a picture
  const no = new RegExp(String.raw`\b${user.replace(/\W/g, '\\$&')}\b|[A-Z]:[\\/](?!Videos\b)\w+|\b(?:192\.168|10\.\d+)\.\d+\.\d+`);
  setInterval(() => { F.said ??= no.exec(document.body.innerText)?.[0] ?? null; }, 300);
  const F = window.__film = {
    at: [0, 0], said: null,
    move(x, y) { F.at = [x, y]; ptr.style.transform = `translate(${x}px,${y}px)`; if (held) held.style.translate = `${x}px ${y}px`; if (ghost) ghost.style.transform = `translate(${x + 10}px,${y + 8}px)`; },
    box(x, y, w, h) { css(keys, { left: x + 14 + 'px', top: y + h - 48 + 'px' }); css(badge, { left: x + w - 60 + 'px', top: y + 12 + 'px' }); },
    badge(text) { badge.textContent = text; badge.style.opacity = text ? '1' : '0'; },
    pointer(on) { ptr.style.opacity = on ? '1' : '0'; },
  };
  const ring = (x, y, grow) => {
    const r = css(document.createElement('div'), { position: 'absolute', left: '-15px', top: '-15px', width: '30px', height: '30px', borderRadius: '50%', border: '2px solid #ff8a3d', boxSizing: 'border-box', translate: `${x}px ${y}px` });
    el.append(r);
    if (grow) r.animate([{ scale: '0.35', opacity: 1 }, { scale: '1.25', opacity: 0 }], { duration: 480, easing: 'ease-out' }).finished.then(() => r.remove());
    else css(r, { scale: '0.6', background: 'rgba(255,138,61,.28)' });
    return r;
  };
  const down = (e) => { if (e.isTrusted) { held?.remove(); held = ring(e.clientX, e.clientY, false); } }, up = (e) => { if (e.isTrusted && held) { held.remove(); held = null; ring(e.clientX, e.clientY, true); } };
  addEventListener('pointermove', (e) => { if (e.isTrusted) F.move(e.clientX, e.clientY); }, true);
  addEventListener('pointerdown', down, true); addEventListener('pointerup', up, true);
  // what Windows draws under the pointer while something is dragged out of the page: the thing itself
  addEventListener('dragstart', (e) => {
    const s = e.target.closest?.('[draggable="true"]') ?? e.target, b = s.getBoundingClientRect();
    ghost = css(s.parentElement.cloneNode(false), { position: 'absolute', left: '0', top: '0', width: b.width + 'px', height: b.height + 'px', opacity: '.8', margin: '0' });
    ghost.append(s.cloneNode(true));
    const from = s.querySelectorAll('canvas'); ghost.querySelectorAll('canvas').forEach((c, i) => { c.width = from[i].width; c.height = from[i].height; try { c.getContext('2d').drawImage(from[i], 0, 0); } catch { /* an empty canvas */ } });
    el.insertBefore(ghost, ptr); F.move(...F.at);
  }, true);
  addEventListener('dragover', (e) => F.move(e.clientX, e.clientY), true);
  for (const t of ['drop', 'dragend']) addEventListener(t, (e) => { ghost?.remove(); ghost = null; if (held) { held.remove(); held = null; ring(...(e.clientX ? [e.clientX, e.clientY] : F.at), true); } }, true);
  // keys: caps for a shortcut, nothing for a letter typed into a field
  const NAMES = { ' ': 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Control: 'Ctrl', Delete: 'Del', PageDown: 'PgDn', PageUp: 'PgUp' };
  addEventListener('keydown', (e) => {
    if (!e.isTrusted || ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    const field = e.target.closest?.('input:not([type=checkbox]), textarea, [contenteditable]');
    if (field && e.key.length === 1 && !e.ctrlKey && !e.altKey) return;
    const k = /^Digit|^Key/.test(e.code) ? e.code.at(-1) : NAMES[e.key] ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    keys.replaceChildren(...[e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).map((t) => { const c = css(document.createElement('kbd'), { font: '600 17px "Chakra Petch", sans-serif', color: '#ECEFF4', background: '#1b2130', border: '1px solid #56617a', borderBottomWidth: '3px', borderRadius: '6px', padding: '3px 11px 2px', minWidth: '14px', textAlign: 'center', boxShadow: '0 2px 10px rgba(0,0,0,.6)' }); c.textContent = t; return c; }));
    keys.getAnimations().forEach((a) => a.cancel());
    keys.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 90 }); keys.style.opacity = '1';
    clearTimeout(hide); hide = setTimeout(() => { keys.style.opacity = '0'; keys.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250 }); }, 1100);
  }, true);
  // the camera costs the decoder a frame now and then: not the app's doing
  const st = document.createElement('style'); st.textContent = '.chip.k-num.warn.live { display: none !important; }'; document.head.append(st);
  const top = () => { el.hidePopover(); el.showPopover(); };
  addEventListener('toggle', (e) => { if (e.target !== el && e.newState === 'open') top(); }, true);
}

class Stage {
  constructor(page, cdp, files) { Object.assign(this, { page, cdp, files, x: 0, y: 0, frames: [], takes: [], posterAt: null }); cdp.on('Page.screencastFrame', (f) => { this.frames.push({ t: f.metadata.timestamp, b64: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); }); }
  ev(f, a) { return this.page.evaluate(f, a); }
  wait(ms) { return sleep(ms); }
  until(f, a, timeout = 300000) { return this.page.waitForFunction(f, a, { timeout, polling: 60 }); }
  async cmd(...ids) { for (const id of ids) { await this.ev((id) => app.commands.run(id), id); await sleep(150); } }

  /** The window's size in css px and how many pixels of the film one of them gets. */
  async size(w, h, k = 1280 / w) {
    this.w = w; this.h = h; this.k = k;
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: k, mobile: false });
    await sleep(500); await this.crop(0, 0, w, h);
  }
  /** What of the window the film shows, at k pixels each (the page itself does not notice). */
  async crop(x, y, w, h, k = this.k) {
    const even = (v) => 2 * Math.round((v * k) / 2) / k;   // H.264 takes even sizes only
    this.view = { x: Math.round(x), y: Math.round(y), w: even(w), h: even(h), k };
    const v = this.view;
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: this.w, height: this.h, deviceScaleFactor: k, mobile: false, viewport: { x: v.x, y: v.y, width: v.w, height: v.h, scale: 1 } });
    await this.ev((v) => window.__film.box(v.x, v.y, v.w, v.h), v);
    await sleep(400);
  }

  // ---- the camera
  async start() {
    const v = this.view;
    this.frames.length = 0; this.takes = []; this.posterAt = null;
    await this.cdp.send('Page.startScreencast', { format: 'png', maxWidth: Math.round(v.w * v.k), maxHeight: Math.round(v.h * v.k), everyNthFrame: 1 });
    for (let i = 0; i < 100 && !this.frames.length; i++) await sleep(50);
  }
  /** From here on it is in the film, at this speed; a speed over 1 shows as a factor in the corner. */
  async roll(speed = 1) { if (this.takes.length && !this.takes.at(-1).b) await this.cut(); await this.ev((s) => window.__film.badge(s > 1 ? `×${s}` : ''), speed); await sleep(60); this.takes.push({ a: Date.now() / 1000, speed }); }
  cut() { const t = this.takes.at(-1); if (t && !t.b) t.b = Date.now() / 1000; }
  get length() { return this.takes.reduce((s, t) => s + ((t.b ?? Date.now() / 1000) - t.a) / t.speed, 0); }
  /** This moment is the poster. */
  poster() { this.posterAt = Date.now() / 1000; }
  async stop() { await sleep(REST * 1000); this.cut(); await sleep(100); await this.cdp.send('Page.stopScreencast'); }

  // ---- the hand
  async at(target, fx = 0.5, fy = 0.5) {
    if (Array.isArray(target)) return target;
    const b = await (typeof target === 'string' ? this.page.locator(target).first() : target).boundingBox();
    if (!b) throw new Error('not on the page: ' + target);
    return [b.x + b.width * fx, b.y + b.height * fy];
  }
  /** To a point or an element, along a slightly bent line, slow at both ends (minimum jerk), the time by the distance. */
  async move(target, { ms, fx, fy, bend = 0.06, mods } = {}) {
    const [x1, y1] = await this.at(target, fx, fy), { x: x0, y: y0 } = this, dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    ms ??= Math.min(950, 260 + d * 1.1);
    const t0 = performance.now(), b = Math.min(26, d * bend) * (dx >= 0 ? -1 : 1);
    for (let u = 0; u < 1;) {
      u = Math.min(1, (performance.now() - t0) / ms);
      const e = u * u * u * (10 - 15 * u + 6 * u * u), o = Math.sin(Math.PI * e) * b;
      await this.page.mouse.move(x0 + dx * e - (dy / d) * o, y0 + dy * e + (dx / d) * o);
      await sleep(4);
    }
    this.x = x1; this.y = y1;
  }
  async down() { await sleep(110); await this.page.mouse.down(); await sleep(90); }
  async up() { await sleep(90); await this.page.mouse.up(); }
  async click(target, o = {}) { if (target) await this.move(target, o); await sleep(120); await this.page.mouse.down({ button: o.button }); await sleep(70); await this.page.mouse.up({ button: o.button }); await sleep(o.then ?? 200); }
  async dbl(target, o) { await this.move(target, o); await sleep(120); for (const n of [1, 2]) { await this.page.mouse.down({ clickCount: n }); await sleep(45); await this.page.mouse.up({ clickCount: n }); await sleep(60); } }
  /** Press at the first point, go through the others, let go. */
  async drag(points, { ms, hold = 0, bend = 0 } = {}) { const [a, ...rest] = points; await this.move(a); await this.down(); for (const p of rest) { await this.move(p, { ms, bend }); if (hold) await sleep(hold); } await this.up(); }
  /** Press, follow a line of points at an even speed (px a second), let go. */
  async trace(P, speed = 900) {
    await this.move(P[0]); await this.down();
    const at = [0]; for (let i = 1; i < P.length; i++) at.push(at[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const all = at.at(-1), ms = (all / speed) * 1000, t0 = performance.now();
    for (let u = 0, i = 1; u < 1;) {
      u = Math.min(1, (performance.now() - t0) / ms);
      const d = all * (u + 0.04 * Math.sin(2 * Math.PI * (1 - u)));   // a little slower at both ends
      while (i < P.length - 1 && at[i] < d) i++;
      const f = Math.min(1, Math.max(0, (d - at[i - 1]) / (at[i] - at[i - 1] || 1)));
      await this.page.mouse.move(this.x = P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, this.y = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f);
      await sleep(4);
    }
    await this.up();
  }
  async key(k, then = 250) { await this.page.keyboard.press(k, { delay: 60 }); await sleep(then); }
  async type(text, ms = 75) { for (const c of text) { await this.page.keyboard.type(c); await sleep(ms * (0.7 + 0.6 * ((c.charCodeAt(0) * 7) % 10) / 10)); } }
  /** The pointer somewhere at once, before the camera runs. */
  async put(x, y) { await this.page.mouse.move(x, y); this.x = x; this.y = y; await sleep(100); }

  // ---- the app
  /** Every message put away. */
  async quiet() { await this.ev(() => { for (const t of document.querySelectorAll('.k-toast')) [...t.querySelectorAll('button')].at(-1).click(); }); await sleep(400); }
  /** A tab, its docks open or folded, the timeline's height in px, and the rows left out of the timeline. */
  async tab(mode, { left, right, timeline, without = [] } = {}) {
    await this.cmd('mode.' + mode);
    await this.ev(({ left, right, timeline, without }) => {
      if (left != null) app.layout.toggle('left', left); if (right != null) app.layout.toggle('right', right);
      app.layout.size('timeline', timeline ?? Math.round(innerHeight * 0.5));
      if (without.length) app.layout.setRows(Object.fromEntries(without.map((id) => [id, { collapsed: true }])));
    }, { left, right, timeline, without });
    await sleep(500);
  }
  async box(sel) { const b = await this.page.locator(sel).first().boundingBox(); if (!b) throw new Error('not on the page: ' + sel); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.x + b.width, b: b.y + b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }; }
  row(id) { return this.box(`[data-lane="${id}"], [data-row="${id}"]`); }
  /** The stroke lane's plot: x of a time, y of a position. */
  async lane() {
    const L = await this.ev(() => { const c = [...document.querySelectorAll('canvas.over')].find((e) => /^stroke lane/.test(e.getAttribute('aria-label') || '')).getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height, v0: app.view.start, vn: app.view.span }; });
    return { ...L, X: (t) => L.x + ((t - L.v0) / L.vn) * L.w, Y: (p) => L.y + 10 + (1 - p / 100) * (L.h - 20) };
  }
  /** The place on the video of a point given in shares of the picture. */
  async pic(px, py) { const b = await this.ev(() => { const r = document.querySelector('[data-testid="video-stage"] video').getBoundingClientRect(), v = app.doc.media.width / app.doc.media.height, w = Math.min(r.width, r.height * v), h = w / v; return { x: r.x + (r.width - w) / 2, y: r.y + (r.height - h) / 2, w, h }; }); return [b.x + px * b.w, b.y + py * b.h]; }
  /** Where the handle of the selected modifier, or of Autorange's band, is on the lane (test builds say so). */
  async handle(id) { const L = await this.lane(), at = await this.ev(() => window.__modHandles?.at ?? []), h = at.find((q) => q.id === id); if (!h) throw new Error(`no handle ${id} (${at.map((q) => q.id).join(' ')})`); return [L.x + h.x, L.y + h.y]; }
  /** (A neighbor's edge may run on over the time asked for: the widest band's counts.) */
  async edge(which, t) { const L = await this.lane(), x = L.X(t) - L.x, y = await this.ev(([w, x]) => { const y = (window.__rangeHandles ?? []).filter((q) => q.part === 'edge' && q.edge === w).map((q) => window.__rangeEdgeY(q.id, x)).filter((y) => y != null); return y.length ? Math[w === 'lo' ? 'max' : 'min'](...y) : null; }, [which, x]); if (y == null) throw new Error('no band there'); return [L.x + x, L.y + y]; }
  /** Until the tracker's job is done; its error is ours. */
  async tracked(timeout) { await this.until(() => !window.__pawDev.trackingFor(app).busy, null, timeout); const e = await this.ev(() => window.__pawDev.trackingFor(app).error); if (e) throw new Error(e.split('\n')[0]); }
  seek(t) { return this.ev((t) => app.player.seek(t), t); }
  /** On to a frame with the arrow key, from a few before it. */
  async step(t) { const f = Math.round(t / (await this.ev(() => app.player.frameMs))); for (let i = 0; i < 8 && (await this.ev(() => app.player.frame)) < f; i++) await this.key('ArrowRight', 140); }
  view_(start, span) { return this.ev((v) => app.setView(v), { start, span }); }
}

// ------------------------------------------------------------------ on the rig
async function record(names, files) {
  const { connectTestApp } = await import('./cdp-connect.mjs'), G = await import('./guide-sample.mjs');
  const { FILMS } = await import('./guide-films.mjs');
  const { browser, page } = await connectTestApp(), cdp = await page.context().newCDPSession(page), out = join(files, 'out');
  rmSync(files, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const S = new Stage(page, cdp, files);
  // nine made-up projects for the Projects page, when a film asks for them (dev/guide-shots.mjs makes them)
  S.shelf = () => (S.made ??= (() => { const r = spawnSync(process.execPath, [fileURLToPath(new URL('guide-shots.mjs', import.meta.url)), '--files'], { encoding: 'utf8', windowsHide: true }); if (r.status) throw new Error('guide-shots --files: ' + r.stderr); return r.stdout.trim().split(/\r?\n/).at(-1); })());
  let bad = 0, waits = 0;
  try {
    for (let q = 0; q < names.length; q++) {
      const name = names[q], film = FILMS[name], dir = join(files, `${Date.now()}`, 'Videos');   // a folder of its own: the app has never seen these files
      try {
        // every film starts from a fresh app and the same project, copied again, in a window of its own size
        await S.ev(async () => { await app.tabs.closeAll({ quit: false }); app.settings.reset(Object.keys(app.settings.values)); });
        await page.reload();
        await S.until(() => window.app?.project && window.app?.tabs && window.__pawDev, null, 120000);
        await S.ev(layer, userInfo().username);
        S.dir = dir; S.project = join(dir, G.NAME + '.pawproj'); S.video = join(dir, G.CLIP_NAME + '.mp4');
        rmSync(join(files, '../../app/library'), { recursive: true, force: true });   // the instance's own (PAWSCRIPT_LIBRARY_DIR): a second project of a name gets a number
        if (film.open === 'video') {   // a video the app has never seen: it knows one by its size and hash, so this one gets a box of random bytes more
          const box = Buffer.concat([Buffer.from([0, 0, 0, 40]), Buffer.from('free'), randomBytes(32)]);
          mkdirSync(dir, { recursive: true }); writeFileSync(S.video, Buffer.concat([readFileSync(film.clip ? new URL(film.clip + '.mp4', import.meta.url) : join(G.DIR, G.NAME + '.mp4')), box]));
        } else { cpSync(G.DIR, dir, { recursive: true }); const d = JSON.parse(readFileSync(S.project, 'utf8')); d.media.path = join(dir, G.NAME + '.mp4'); writeFileSync(S.project, JSON.stringify(d)); }   // else it says where it found its video
        await S.size(...(film.size ?? [1280, 800]));
        await S.ev((o) => { app.settings.set('onboard.hints', false); app.settings.set('onboard.card', false); for (const [k, v] of Object.entries(o)) app.settings.set(k, v); }, { 'tracking.trails': 'blobs', 'tracking.shaftOverlay': true, ...film.settings });
        await S.put(S.w / 2, 3);
        if (film.open !== false) {
          await S.ev(([p, v]) => (v ? app.project.openVideo(p, { force: true }) : app.project.openProject(p, { force: true })), film.open === 'video' ? [S.video, true] : [S.project, false]);
          await S.until((v) => app.player.ready && (v || app.script.length > 20), film.open === 'video', 60000);
          await S.ev(() => { if (app.player.ui.sim) app.commands.run('video.sim'); });
          await sleep(film.settle ?? 2500);
        }
        await film.ready?.(S, G);
        await sleep(400);
        await S.quiet(); await S.ev(() => { window.__film.said = null; });
        await S.start(); await S.roll();
        await film.run(S, G);
        await S.stop();
        const said = await S.ev(() => window.__film.said);
        const r = encode(name, S, out, film);
        const notes = [...r.notes, ...(said ? [`the window shows "${said}"`] : [])];
        if (notes.length) bad++;
        console.log(`${notes.length ? 'LOOK' : 'ok  '} ${name}.mp4  ${r.w} x ${r.h}  ${r.secs.toFixed(1)} s  ${r.kb} KB (crf ${r.crf}), poster ${r.posterKb} KB, camera ${r.rate.toFixed(0)} frames/s, longest wait ${r.gap.toFixed(0)} ms${notes.map((n) => '\n     ' + n).join('')}`);
      } catch (e) {
        // the rig's card is shared: another window's tracker may hold its memory
        if (/graphics memory/.test(e?.message) && waits++ < 40) { console.log(`     ${name}: ${e.message.split('\n')[0]} Again in 30 s.`); await cdp.send('Page.stopScreencast').catch(() => {}); await sleep(30000); q--; continue; }
        bad++; console.log(`FAIL ${name}: ${String(e?.stack ?? e).split('\n').slice(0, 6).join('\n     ')}`);
        await cdp.send('Page.stopScreencast').catch(() => {});
        await page.screenshot({ path: join(out, name + '.fail.png') }).catch(() => {});
        await page.mouse.up().catch(() => {});
      }
    }
  } finally { await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {}); await browser.close(); }
  return bad;
}

/** The film out of the frames: every 1/30 s the last picture that was there, the end going over into the first. */
function encode(name, S, out, film) {
  const pics = [], { frames, takes } = S, secs = S.length, n = Math.round(secs * FPS);
  let i = 0, len = 0, posterK = null;
  for (const t of takes) {
    for (; pics.length / FPS < len + (t.b - t.a) / t.speed;) {
      const wall = t.a + (pics.length / FPS - len) * t.speed;
      while (i + 1 < frames.length && frames[i + 1].t <= wall) i++;
      if (S.posterAt != null && posterK == null && wall >= S.posterAt) posterK = pics.length;
      pics.push(i);
    }
    len += (t.b - t.a) / t.speed;
  }
  const raw = pics.map((k) => Buffer.from(frames[k].b64, 'base64')), w = raw[0].readUInt32BE(16), h = raw[0].readUInt32BE(20), notes = [];
  if (raw.some((b) => b.readUInt32BE(16) !== w)) notes.push('the picture changed its size');
  const N = raw.length, ff = (args, input) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, windowsHide: true, maxBuffer: 1 << 28 }); if (r.status) throw new Error('ffmpeg: ' + r.stderr); return r.stdout; };
  // pictures as one lossless file first: x264 may need several tries for the size
  const mid = join(out, name + '.mkv'), mp4 = join(out, name + '.mp4');
  ff(['-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-c:v', 'ffv1', '-pix_fmt', 'gbrp', mid], Buffer.concat(raw));
  const seam = `[0:v]split[a][b];[b]trim=end_frame=1,loop=${FADE}:1:0,setpts=N/${FPS}/TB,fps=${FPS}[f];[a]fps=${FPS}[m];[m][f]xfade=transition=fade:duration=${FADE / FPS}:offset=${(N - FADE) / FPS},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`;
  let crf = 19, kb = 0;
  for (; ; crf += 2) {
    ff(['-i', mid, '-filter_complex', seam, '-map', '[v]', '-frames:v', String(N), '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', String(crf), '-r', String(FPS), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-an', mp4]);
    kb = Math.round(statSync(mp4).size / 1024);
    if (kb <= MAX_MB * 1024 || crf >= 33) break;
  }
  if (kb > MAX_MB * 1024) notes.push(`${kb} KB is over ${MAX_MB} MB`);
  const [lo, hi] = film.secs ?? [4, 12.5];
  if (N / FPS < lo || N / FPS > hi) notes.push(`${(N / FPS).toFixed(1)} s long, wanted ${lo} to ${hi}`);
  // the seam: the last picture against the first, small and gray
  const gray = ff(['-i', mp4, '-vf', `select='eq(n,0)+gte(n,${N - 1})',scale=160:100,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']), half = gray.length / 2;
  let off = 0; for (let k = 0; k < half; k++) off += Math.abs(gray[k] - gray[k + half]);
  if (off / half > 6) notes.push(`the end does not meet the start (${(off / half).toFixed(1)} of 255)`);
  const poster = join(out, name + '.webp');
  let q = 88, posterKb = 0;
  for (; ; q -= 8) { ff(['-f', 'png_pipe', '-i', '-', '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(q), poster], raw[posterK ?? N - 1 - FADE]); posterKb = Math.round(statSync(poster).size / 1024); if (posterKb <= POSTER_KB || q < 40) break; }
  rmSync(mid);
  const used = [...new Set(pics)].map((k) => frames[k].t), gaps = used.slice(1).map((t, k) => (t - used[k]) * 1000);
  return { w, h, secs: N / FPS, kb, crf, posterKb, notes, rate: frames.length / (frames.at(-1).t - frames[0].t), gap: Math.max(0, ...gaps) };
}

// ------------------------------------------------------------------ this PC
async function main() {
  const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf('--' + k); return i < 0 ? null : argv.splice(i, 2)[1]; }, flag = (k) => { const i = argv.indexOf('--' + k); return i >= 0 && !!argv.splice(i, 1); };
  const rig = opt('rig');
  if (rig) process.exit((await record(argv, rig)) ? 1 : 0);
  const root = fileURLToPath(new URL('..', import.meta.url)), at = (p) => join(root, p), out = resolve(opt('out') ?? at('docs/guide/img')), given = opt('dir'), sheet = flag('sheet');
  const { FILMS } = await import('./guide-films.mjs'), shots = [...readFileSync(at('dev/guide-shots.mjs'), 'utf8').split('const SHOTS = {')[1].matchAll(/^ {2}async '?([\w-]+)'?\(name\)/gm)].map((m) => m[1]);
  const want = argv.length ? argv.flatMap((a) => (a === 'films' ? Object.keys(FILMS) : a === 'shots' ? shots : [a])) : [...Object.keys(FILMS), ...shots];
  const odd = want.filter((n) => !FILMS[n] && !shots.includes(n));
  if (odd.length) { console.error(`no such film or picture: ${odd.join(', ')}\nfilms: ${Object.keys(FILMS).join(', ')}\npictures: ${shots.join(', ')}`); process.exit(2); }
  const node = (args, o = {}) => spawnSync(process.execPath, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, ...o });
  const dir = given ?? join(tmpdir(), 'pawscript-guide-motion'), rigApp = (op, ...rest) => node([at('dev/rig.mjs'), '--app', op, '--dir', dir, '--', ...rest], op === 'put' ? { stdio: ['ignore', 'ignore', 'inherit'] } : {});
  mkdirSync(out, { recursive: true });
  if (!given && node([at('dev/test-app.mjs'), 'start', '--rig', '--real-tracker', '--dir', dir]).status) process.exit(1);
  let code = 1;
  try {
    const st = JSON.parse(readFileSync(join(dir, 'test-app.json'), 'utf8')), F = st.files, films = want.filter((n) => FILMS[n]), stills = want.filter((n) => !FILMS[n]);
    const clips = [...new Set(films.map((n) => FILMS[n].clip).filter(Boolean))].map((c) => { const f = at(`dev/sample/clips/${c}.mp4`); if (!existsSync(f)) node([at('dev/sample/make-clips.mjs'), c]); return f; });
    if (rigApp('put', ...clips, ...['guide-motion.mjs', 'guide-films.mjs', 'guide-sample.mjs', 'guide-shots.mjs', 'cdp-connect.mjs'].map((f) => at('dev/' + f))).status) process.exit(1);
    code = 0;
    if (films.length) code |= rigApp('exec', `node ${F}/guide-motion.mjs --rig ${F}/motion ${films.join(' ')}`).status;
    if (stills.length) code |= rigApp('exec', `(if not exist ${F.replaceAll('/', '\\')}\\motion\\out mkdir ${F.replaceAll('/', '\\')}\\motion\\out) && node ${F}/guide-shots.mjs --files && node ${F}/guide-shots.mjs ${F}/guide --out ${F}/motion/out ${stills.join(' ')}`).status;
    rigApp('exec', `node ${F}/guide-shots.mjs --clean`);
    const got = spawnSync('scp', ['-q', '-o', 'LogLevel=ERROR', `pawscript-rig:${F}/motion/out/*`, out], { stdio: ['ignore', 'inherit', 'inherit'] });
    code |= got.status ?? 1;
    if (sheet) for (const n of films) { const f = join(out, n + '.mp4'); if (existsSync(f)) contactSheet(f); }
  } finally { if (!given) node([at('dev/test-app.mjs'), 'stop', '--dir', dir]); }
  process.exit(code);
}

/** Two pictures a second, with their times, beside each other. */
function contactSheet(mp4) {
  const secs = +spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4], { encoding: 'utf8', windowsHide: true }).stdout, rows = Math.ceil((secs * 2) / 3);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `fps=2,scale=640:-2,tile=3x${rows}:padding=4:color=0x444444`, '-frames:v', '1', '-update', '1', mp4.replace(/\.mp4$/, '.sheet.png')], { windowsHide: true });
  if (r.status) console.log('no contact sheet: ' + r.stderr);
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === resolve(process.argv[1]).toLowerCase()) await main();

// playback.svelte.js -- the one Playback instance per app (playbackFor(app), also app.playback): the device bridge's
// reactive mirror (server status, scan, devices, the selected one), the Valence hub link, the 5 ms timer that feeds
// the scheduler from app.player, the range preview, the live readout and panic stop. Pure parts: scheduler.js,
// bridge.js, src/lib/valence/link.js.
//
// Settings (app.settings, never the .pawproj): playback.offsetMs (-500..500), playback.range ([lo, hi] %),
// playback.invert, playback.scrub (follow paused seeks), playback.device (name of the last device picked).
// The device profile and the stroke window are the app's shared ones (review.profile, review.strokeMm), so
// Review's problems, the machine preview and the device all run one profile.
// Valence (playback.valence.host / .port, .instanceId = this install's 8-byte identity, .tokens = {host:port: hex}
// paired tokens): a LIVE link with a granted segments stream is the output, ahead of a buttplug device. The hub plans
// and limits (SPEC §9.6): no client speed clamp, one command per grant slot, lead = the link's latencyMs (its stamp
// lead + the grant's schedule_latency_us), the user offset trims on top. Any change of output (the hub up or down,
// another device, a device gone or back) turns playback off and forgets the position, so nothing moves by itself: a
// dropped hub never fails over to a stroker and a reconnect never resumes motion (SPEC §6.8). Panic also latches the
// hub's PAUSE (role-exempt); resume is the user's.
// Not persisted on purpose: connected and enabled. A launch never moves a toy until the user connects and turns
// playback on.
// Safety: every position goes through scheduler.js toDevice (clamped) and bridge.js toSteps (clamped to the
// feature's range); a pause sends a stop segment; off / panic stop a toy with StopAll (Rust holds a stroker where it is)
// and a hub with a stop segment, and forget the position, so the next start is eased; a device that disappears or refuses
// a command turns playback off; the app's close (writing.svelte.js closeApp) and the page's unload turn it off (Rust also
// stops every toy when the window is destroyed). What runs when this page dies: a toy, buttplug/src/lib.rs; a hub ends the
// one segment it has and rests (SPEC §11.3).
// Late (paw-wjpsx): moves are only as fresh as the 5 ms timer. A tick that comes more than LATE_MS after the one before (the
// page hung, its timers were slowed) stops the device, and nothing is sent until the ticks have been on time for LATE_MS; the
// video's clock standing still that long while it plays (or 1.5 frames, when stepped play is slower) is a pause. Reverse play is followed as a paused scrub. While no tick comes at all Rust stops a toy: it is told
// every BEAT_MS that the page is alive, and answers whether it had to stop. (Measured Dec 2026: WebView2 does not slow the timer of a minimized Pawscript.)

import { rooted } from '../../lib/rooted.svelte.js';
import { createScheduler } from './scheduler.js';
import { tauriBridge, noBridge, toSteps } from './bridge.js';
import { configFor } from './config.js';
import { activeProfile } from '../review/logic/profiles.js';
import { listProfiles, limitsMode } from '../../lib/analyze/profiles.js';
import { playScript, interpolationOf, feedStepMs } from '../../lib/analyze/device-model.js';
import { createValenceLink, toHex, fromHex } from '../../lib/valence/link.js';
import { finalOf } from '../../lib/finish.js';
import { playedAxis } from '../../lib/script-of.js';   // paw-x7w7: baked + live
import { playheadFrameStart } from '../../lib/lane.js';
import { onLinux } from '../../lib/system.js';

export { rangeOf } from './config.js';

const instances = new WeakMap();
const TICK_MS = 5, READOUT_MS = 33, METER_MS = 2000;
const LATE_MS = 900, BEAT_MS = 200;   // buttplug/src/lib.rs LATE is longer than both together
const STOP_WAIT_MS = 1500;   // a stop with no answer by then counts as not sent
const orLate = (stop) => { let t; return Promise.race([stop, new Promise((r) => { t = setTimeout(() => r('no answer'), STOP_WAIT_MS); })]).finally(() => clearTimeout(t)); };

/** opts.bridge: a fakeBridge() for harnesses; otherwise the embedded server in Tauri, else noBridge(). opts.WebSocketImpl:
 *  the Valence link's socket (tests). */
// paw-shgb: ONE per window (keyed by the tabs every tab's app shares): one device link, driven by the shown tab's player and
// script (a hidden tab is paused and never moves the device)
const keyOf = (app) => app.tabs ?? app;
export function playbackFor(app, opts = {}) {
  let p = instances.get(keyOf(app));
  // under its own root (paw-b7da): made by a component, its effects and deriveds would die with that component
  if (!p) { p = rooted(() => new Playback(app, opts.bridge, opts.WebSocketImpl)); instances.set(keyOf(app), p); }
  if (app.playback !== p) { try { app.playback = p; } catch { /* frozen app */ } }
  return p;
}
export const peekPlayback = (app) => instances.get(keyOf(app)) || null;

class Playback {
  status = $state('off');         // off | starting | on
  error = $state('');
  lost = $state('');              // paw-wfd2.3: the device that was linked left or stopped answering (its name, or the error); '' = fine. The health slot's "Device not responding"
  scanning = $state(false);
  devices = $state.raw([]);
  deviceIndex = $state(null);
  #on = $state(false);
  get enabled() { return this.#on; }
  set enabled(on) { if (on !== this.#on) { this.#on = on; this.#stopKey(on); } }
  previewing = $state(false);
  pos = $state(null);             // commanded position now, 0..1 (the live readout)
  meter = $state.raw([null, null]);   // [min, max] commanded over the last 2 s
  valence = $state.raw(null);         // the Valence link's status (link.js), null with no link
  sent = 0;
  #root; #bridge; #sched; #timer = 0; #lastReadout = 0; #samples = []; #preview = null; #off = []; #link = null; #ws;
  #down = null;     // the last server closing: a new one starts after it
  #flying = null;   // the last position command a toy has not answered yet
  #tickAt = 0; #beatAt = 0; #holdTo = 0; #media = null; #mediaAt = 0;   // when the timer last ran, the last beat, nothing is sent before; the video's clock and when it last moved
  #out = '';   // the output the scheduler's position belongs to (#syncOutput)
  #of = null; #loads = 0;   // the app and which of its documents the switch was turned on for (#syncOutput)

  /** The app it plays: the shown tab's (paw-shgb). */
  get #app() { return this.#root.tabs?.current ?? this.#root; }

  constructor(app, bridge, WebSocketImpl) {
    this.#root = app;
    this.#ws = WebSocketImpl;
    this.#bridge = bridge || (app.backend?.isTauri ? tauriBridge() : noBridge());
    this.#sched = createScheduler({ send: (c) => this.#send(c) });
    this.#off.push(this.#bridge.onDevices((l) => this.#setDevices(l)), this.#bridge.onScanning((s) => (this.scanning = !!s)));
    this.#bridge.onStopKey?.(() => this.panic());
    this.#bridge.stopKey?.(false)?.catch(() => null);   // a page that crashed while playback was on left it held
    if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => { this.setEnabled(false); this.#bridge.stopAll().catch(() => null); });
  }

  get settings() { return this.#app.settings; }
  get profile() { return activeProfile(this.#app.settings); }
  get profiles() { return listProfiles(this.#app.settings.get('review.profiles', [])); }
  get device() { return this.devices.find((d) => d.index === this.deviceIndex) || null; }
  /** Drops the link and makes it again (the health slot's Reconnect). */
  async reconnect() { await this.disconnect(); await this.connect(); }
  get connected() { return this.status === 'on'; }
  get valenceReady() { return !!this.valence?.canPlay; }
  get ready() { return this.valenceReady || (this.connected && !!this.device?.linear.length); }
  get active() { return this.ready && this.enabled; }   // the switch alone: nothing else moves the device (paw-wjpsx)
  get outputName() { return this.valenceReady ? this.valence.hubName || 'Valence hub' : this.device?.name || ''; }
  get config() {
    const c = configFor(this.#app.settings, this.profile, this.device), v = this.valence;
    return this.valenceReady ? { ...c, maxSpeed: 0, minIntervalMs: v.rateHz > 0 ? 1000 / v.rateHz : 0, latencyMs: v.latencyMs } : c;
  }
  /** Effective lead (ms): the profile's latency less the user's offset. */
  get leadMs() { const c = this.config; return c.latencyMs - c.offsetMs; }

  set(key, value) { this.#app.settings.set('playback.' + key, value); }
  setProfile(id) { this.#app.settings.set('review.profile', id); }
  setStrokeMm(mm) {
    const id = this.profile.id;
    this.#app.settings.set('review.strokeMm', { ...this.#app.settings.get('review.strokeMm', {}), [id]: Math.round(mm) });
  }

  async connect() {
    if (this.status !== 'off') return;
    this.status = 'starting'; this.error = ''; this.lost = '';
    try {
      await this.#down;
      await this.#bridge.start();
      if (this.status === 'off') { await this.#bridge.shutdown().catch(() => null); return; }   // disconnected while it started
      this.status = 'on';
      this.#setDevices(await this.#bridge.devices());
      this.#runTimer();
      await this.scan(true);
    } catch (e) {
      this.error = e?.message || String(e);
      this.status = 'off';
      this.#app.toast?.('Device: ' + this.error, 'warn');
    }
  }
  async disconnect() {
    const was = this.enabled, stopped = this.stop(false);
    if (!this.valenceReady) this.enabled = false;   // before the wait: the timer would send the next move behind the stop
    const why = await stopped;
    if (why && was) this.#notStopped(why);
    this.status = 'off'; this.scanning = false;
    if (!this.valenceReady) { this.enabled = false; this.previewing = false; }
    this.#runTimer();
    this.#setDevices([]);
    this.lost = '';   // paw-5vp4: after #setDevices, which takes the device going as lost: the user's own Disconnect is not a fault
    await (this.#down = this.#bridge.shutdown().catch(() => null));
  }
  toggleConnection() { return this.status === 'off' ? this.connect() : this.disconnect(); }

  get valenceLinked() { return !!this.#link; }
  /** Connect to the Valence hub at playback.valence.host:port (its paired token, if any, rides the HELLO). */
  connectValence() {
    if (this.#link) return;
    const S = this.#app.settings, host = String(S.get('playback.valence.host', '') || '').trim();
    const port = Math.round(+S.get('playback.valence.port', 82)) || 82;
    if (!host) { this.#app.toast?.('Valence: enter the hub address', 'warn'); return; }
    let iid = fromHex(S.get('playback.valence.instanceId', ''));
    if (iid?.length !== 8) { iid = crypto.getRandomValues(new Uint8Array(8)); S.set('playback.valence.instanceId', toHex(iid)); }
    const key = `${host}:${port}`;
    const link = createValenceLink({
      host, port, instanceId: iid, token: fromHex((S.get('playback.valence.tokens', {}) || {})[key]) || undefined,
      WebSocketImpl: this.#ws,
      onChange: (st) => { if (link === this.#link) this.#valenceChanged(st); },   // a closed link's last words are not news
      onToken: (t) => S.set('playback.valence.tokens', { ...(S.get('playback.valence.tokens', {}) || {}), [key]: toHex(t) }),
    });
    this.#link = link;
    this.valence = link.status;
    link.connect();
    this.#runTimer();
  }
  disconnectValence() {
    const l = this.#link;
    if (!l) return;
    if (this.valenceReady && this.active) this.#stopOutput();
    this.#link = null;
    l.close();
    this.valence = null;
    this.#syncOutput();
    this.#runTimer();
  }
  toggleValence() { return this.#link ? this.disconnectValence() : this.connectValence(); }
  /** Knock for control tier (SPEC §12.3): granted by the hub's owner, or at once in a push-to-pair window. */
  pairValence() {
    if (this.#link?.pair()) this.#app.toast?.('Valence: control requested. Approve it on the hub or its app.', 'info');
  }
  /** Safety ops on the hub. pause is role-exempt; resume and release are the user's acts, never sent unprompted. */
  valenceOp(op) {
    const l = this.#link;
    if (!l) return null;
    return Promise.resolve().then(() => l[op]()).catch((e) => { this.#app.toast?.(`Valence ${op}: ${e?.message || e}`, 'warn'); });
  }
  async scan(on = !this.scanning) {
    try { await this.#bridge.scan(on); this.scanning = on; } catch (e) { this.error = e?.message || String(e); }
  }
  select(index) {
    const d = this.devices.find((x) => x.index === index);
    if (!d?.linear.length) return;
    if (this.deviceIndex !== index) { this.stop(false); this.#sched.reset(true); }
    this.deviceIndex = index;
    this.set('device', d.name);
  }
  setEnabled(on) {
    this.#syncOutput();
    if (on && !this.ready) { this.#app.toast?.(this.connected ? 'Pick a device with a position axis' : 'Connect a device first', 'warn'); return; }
    if (!on && this.enabled) this.stop(false).then((why) => { if (why) this.#notStopped(why); });
    this.enabled = !!on;
  }
  toggle() { this.setEnabled(!this.enabled); }

  /** Stop the device; ends a preview. pausePlayer: also pause the video (panic). Resolves to '' or why no stop reached it. */
  stop(pausePlayer = true) {
    this.#preview = null; this.previewing = false;
    if (pausePlayer) this.#app.player.pause?.();
    return this.#stopOutput();
  }
  /** The stop itself, at once (the hub's segment goes out before this returns). The position is unknown after it: the next
   *  move is eased. */
  async #stopOutput() {
    // the scheduler's position is the output's it was sent to: a hub that has only just become ready gets no stop meant for a toy
    if (this.#out === 'valence' && this.valenceReady) this.#sched.stop(performance.now(), { script: this.#script(), rate: 1, mediaMs: this.#app.player.timeMs });
    const n = this.sent, flying = this.#flying;
    this.#sched.reset(true);
    return orLate((async () => {
      try {
        await this.#bridge.stopAll();
        // a command still on its way may land after the stop: stopped once more, unless playback has moved on
        if (flying && (await flying, this.sent === n)) await this.#bridge.stopAll();
        return '';
      } catch (e) { return e?.message || String(e); }
    })());
  }
  /** Pause stops the device whatever window is in front, while playback is on (paw-wjpsx); not when the user took the key off it. */
  #saidKey = false;
  #stopKey(on) {
    const mine = this.#app.commands?.keysFor('playback.panic')?.includes('Pause');
    this.#bridge.stopKey?.(on && !!mine)?.then((held) => {
      if (!mine || !on || held || !this.enabled || this.#saidKey) return;
      this.#saidKey = onLinux();   // Linux has no key for the whole PC yet (paw-xapo8): said once, not at every start
      this.#app.toast?.(onLinux() ? 'On Linux, the Pause key stops the device only while Pawscript is in front' : 'Another program holds the Pause key: here it stops the device only inside Pawscript', 'warn');
    }).catch(() => null);
  }
  #notStopped(why) { this.#app.toast?.(`Could not stop the device: ${why}. Turn it off`, 'error'); }
  /** Panic: playback off, video paused, device stopped. Works whatever the state, and says what came of it (paw-wjpsx). */
  async panic() {
    const link = this.#link, had = link || this.lost || this.devices.length;
    const stopped = this.stop(true);
    this.enabled = false;
    const hub = !link ? '' : this.valence?.phase !== 'live' ? 'the hub is not connected' : Promise.resolve().then(() => link.pause()).then(() => '', (e) => e?.message || String(e));
    const why = await orLate(Promise.all([stopped, hub]).then((all) => (this.lost && !this.device ? this.lost + ' left' : all.find(Boolean) || '')));
    if (why) this.#notStopped(why);
    else this.#app.toast?.(had ? 'Device stopped' : 'No device is connected', 'warn');
  }

  /** The span to preview: the I/O range, else the selected points' span; null when neither has length. */
  previewSpan() {
    const d = this.#app.doc;
    if (d.range && d.range.t1 > d.range.t0) return { t0: d.range.t0, t1: d.range.t1 };
    const ats = d.selection?.ats;
    if (!ats || ats.size < 2) return null;
    let t0 = Infinity, t1 = -Infinity;
    for (const t of ats) { if (t < t0) t0 = t; if (t > t1) t1 = t; }
    return t1 > t0 ? { t0, t1 } : null;
  }
  /** Play the span once on the device, which is on, then park the playhead where it was. */
  preview() {
    const s = this.previewSpan();
    this.#syncOutput();
    if (!s || !this.active) return false;
    const p = this.#app.player, back = playheadFrameStart(p);
    const native = typeof p.playRange === 'function' && !!p.el;
    const T = (this.#preview = { ...s, back, native, started: false });
    this.previewing = true;
    if (native) p.playRange(s.t0, s.t1, back).then((went) => { if (!went && this.#preview === T) this.#endPreview(); });   // a click won the seek: nothing plays, the preview is over
    else Promise.resolve(p.seek(s.t0)).then(() => p.play());
    return true;
  }

  #endPreview() { this.#preview = null; this.previewing = false; }

  /** The speed the video runs at: the stepped play's own (L doubles it, below 0.1x), else the player's. */
  get #rate() { const p = this.#app.player; return p.shuttle > 0 ? p.shuttle : p.rate || 1; }
  #script() { const app = this.#app; return this.#fed(finalOf(app, playedAxis(app))); }   // the final (lib/finish.js over lib/script-of.js: baked + live, paw-x7w7): what exports
  #feed = { s: null, key: '', out: null };
  /** paw-fdryc: what the device is sent: the profile's command script (PCHIP sub-steps at its command interval, longer at rates over 1x, as the lanes draw
   *  it; device-model.js playScript); the script itself for a planner profile (the Capstan) and for the Valence hub, which plan. */
  #fed(s) {
    const p = this.profile;
    if (this.valenceReady || limitsMode(p) === 'planner' || !s?.length) return s;
    const gap = this.device?.gap_ms || 0, rate = this.#rate, key = `${interpolationOf(p)}|${feedStepMs(p, gap, rate)}`, F = this.#feed;
    if (F.s !== s || F.key !== key) { F.s = s; F.key = key; F.out = playScript(s, p, gap, rate); }
    return F.out;
  }
  #setDevices(list) {
    const was = this.device;
    this.devices = Array.isArray(list) ? list : [];
    if (was && !this.device) { this.deviceIndex = null; this.lost = was.name || 'device'; }   // the device left
    // the last device picked, else the first with a position axis; the one picked may show up after another, and is taken while nothing plays
    const name = this.#app.settings.get('playback.device', ''), mine = this.devices.find((x) => x.linear.length && x.name === name);
    if (this.deviceIndex == null || (mine && !this.enabled && this.device.name !== name)) {
      const d = mine || this.devices.find((x) => x.linear.length);
      if (d) { this.deviceIndex = d.index; if (this.lost) this.lost = this.error = ''; }
    }
    this.#syncOutput();
  }
  /** The output changed (the hub up or down, another device, the device gone or back): playback off and the position
   *  forgotten, so nothing moves until the user turns it on again, and then from a slow first move (scheduler.js). */
  #syncOutput(msg = 'Device playback off: the output changed') {
    const d = this.device, app = this.#app;
    // the project closed, another tab or another document shown: its script and playhead are not what the user turned this on for
    if (this.#of?.deref() !== app || this.#loads !== app.loads) {
      this.#of = new WeakRef(app); this.#loads = app.loads;
      this.#halt('Device playback off: the project changed');
    }
    const k = this.valenceReady ? 'valence' : this.connected && d?.linear.length ? `bp:${d.index}:${d.name}` : '';
    if (k === this.#out) return;
    this.#halt(msg);   // while #out is still the output it leaves
    this.#out = k;
  }
  /** Playback off, the preview ended, the position forgotten; msg is toasted when something was playing. */
  #halt(msg) {
    if (msg && (this.enabled || this.previewing)) this.#app.toast?.(msg, 'warn');
    if (this.enabled) this.#stopOutput().then((why) => { if (why) this.#notStopped(why); });   // the output it leaves, or a device that refused a command, may still be moving
    this.enabled = false; this.previewing = false; this.#preview = null; this.#sched.reset(true);
  }
  #send({ pos, durMs, endVel }) {
    if (this.valenceReady) {
      const r = this.#link.segment(pos, durMs, endVel);
      if (r.ok) this.sent++;
      const e = r.ok ? '' : 'Valence: ' + r.reason;
      if (e !== this.error) this.error = e;
      return;
    }
    const d = this.device, lin = d?.linear[0];
    if (!lin || !this.connected) return;
    const { position, ms } = toSteps(lin, pos, durMs);
    this.sent++;
    // refused (a BLE write timing out, the device not answering): it may or may not have run, so the position is unknown;
    // playback goes off as for a device that left, so a device that answers again never moves by itself
    const sent = this.#bridge.linear(d.index, lin.feature, position, ms).then(() => { if (this.lost && this.deviceIndex === d.index) this.lost = this.error = ''; }).catch((e) => {
      this.error = this.lost = e?.message || String(e);
      if (this.deviceIndex === d.index && !this.valenceReady) this.#halt(`Device not responding: ${d.name}. Playback off`);
    });
    this.#flying = sent;
    sent.then(() => { if (this.#flying === sent) this.#flying = null; });
  }
  #late() { this.#holdTo = performance.now() + LATE_MS; this.#stopOutput(); this.#sched.reset(true, true); }
  #tick() {
    const app = this.#app, p = app.player, now = performance.now();
    this.#syncOutput();   // catches an output change no event reported (a device picked, the link's status read below)
    const late = now - this.#tickAt > LATE_MS;
    this.#tickAt = now;
    if (this.active) {   // first, so the tick that sees the pause still sends the stop segment
      this.#sched.configure(this.config);
      if (late) this.#late();
      if (!this.valenceReady && now - this.#beatAt >= BEAT_MS) { this.#beatAt = now; this.#bridge.beat?.()?.then((cut) => { if (cut) this.#late(); }).catch(() => null); }
      const mediaMs = typeof p.now === 'function' ? p.now() : p.timeMs;
      if (mediaMs !== this.#media) { this.#media = mediaMs; this.#mediaAt = now; }
      const rate = this.#rate, back = !!p.playing && p.shuttle < 0, still = Math.max(LATE_MS, 1.5 * (p.frameMs || 0) / rate);   // at 0.025x a frame stands for 1.3 s
      if (now >= this.#holdTo) this.#sched.tick(now, { script: this.#script(), playing: !!p.playing && !back && now - this.#mediaAt <= still, back, rate, mediaMs, loop: p.loop });
    }
    const T = this.#preview;
    if (T) {   // the preview ends when its span has played (or the user stopped it)
      if (!T.started) T.started = !!p.playing;
      else if (!T.native && p.playing && p.timeMs >= T.t1) { p.pause(); p.seek(T.back); }
      else if (!p.playing) this.#endPreview();
    }
    if (now - this.#lastReadout >= READOUT_MS) {
      this.#lastReadout = now;
      if (this.#link) this.valence = this.#link.status;   // staleness moves with the clock, not only with frames
      const v = this.#sched.posAt(now);
      if (v !== this.pos) this.pos = v;
      const S = this.#samples;
      if (v != null) S.push([now, v]);
      while (S.length && S[0][0] < now - METER_MS) S.shift();
      let lo = Infinity, hi = -Infinity;
      for (const [, x] of S) { if (x < lo) lo = x; if (x > hi) hi = x; }
      const m = S.length ? [lo, hi] : [null, null];
      if (m[0] !== this.meter[0] || m[1] !== this.meter[1]) this.meter = m;
    }
  }
  #valenceChanged(st) {
    const was = this.valence;
    this.valence = st;
    const gone = was?.canPlay && !st.canPlay;
    this.#syncOutput(gone ? (st.phase !== 'live' ? `Valence hub disconnected: ${was.hubName || 'hub'}` : `Valence: ${st.why}. Playback off`) : undefined);
  }
  #runTimer() {
    const want = this.status === 'on' || !!this.#link;
    if (want && !this.#timer) { this.#tickAt = performance.now(); this.#timer = setInterval(() => this.#tick(), TICK_MS); }
    if (!want && this.#timer) { clearInterval(this.#timer); this.#timer = 0; }
  }
  destroy() { clearInterval(this.#timer); this.#link?.close(); for (const f of this.#off) f(); }
}

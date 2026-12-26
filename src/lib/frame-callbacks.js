// frame-callbacks.js -- requestVideoFrameCallback where the engine has it and never calls it: WebKitGTK without its DMABUF renderer, which
// NVIDIA's driver needs off on X11 (src-tauri/src/lib.rs, __PAW_POLL_FRAMES__), and 2.50 with GStreamer 1.20 on an NVIDIA card (found out
// while it plays: watchFrames). The same calls from animation
// frames: one per frame the video showed. mediaTime is the element's clock at that moment, somewhere inside the frame and not its start;
// the player's frame table finds the frame (player.svelte.js #present).

/** The same setting, another gap (WebKitGTK 2.54.2 and 2.54.6): VideoDecoder.isConfigSupported ends the page's process (setGstElementGLContext)
 *  unless something has used the card before it. A WebGL context does; where there is none, the app goes without a frame decoder. */
export function openGlFirst(win) {
  const gl = win.document.createElement('canvas').getContext('webgl');
  if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
  else delete win.VideoDecoder;
}

/** proto: HTMLVideoElement.prototype; raf / caf: for the test. */
export function pollFrames(proto, raf = requestAnimationFrame, caf = cancelAnimationFrame) {
  const waiting = new Map(), shown = new WeakMap();   // id -> its animation frame; video -> {key, n}: the frame told last
  let ids = 0;
  proto.requestVideoFrameCallback = function (fn) {
    const id = ++ids, look = (now) => {
      const t = this.currentTime, last = shown.get(this);
      // playing, a frame is new when the count of shown frames moved; at rest (a seek landed) when the time did
      const key = this.paused ? 't' + t : 'n' + (this.getVideoPlaybackQuality?.().totalVideoFrames ?? t);
      // two callbacks waiting for one frame both get it: told in the same animation frame
      if (this.readyState < 2 || this.seeking || (last && last.key === key && last.now !== now)) { waiting.set(id, raf(look)); return; }
      const n = last?.now === now ? last.n : (last?.n ?? 0) + 1;
      shown.set(this, { key, n, now }); waiting.delete(id);
      fn(now, { mediaTime: t, presentedFrames: n, presentationTime: now, expectedDisplayTime: now, width: this.videoWidth, height: this.videoHeight });
    };
    waiting.set(id, raf(look));
    return id;
  };
  proto.cancelVideoFrameCallback = (id) => { caf(waiting.get(id)); waiting.delete(id); };
}

/** The engine's own calls for as long as they come. When a video has played on for LATE seconds without one, pollFrames takes over for good,
 *  with the callbacks that still wait. The first call that does come ends the watch. */
const LATE = 0.25;
export function watchFrames(proto, poll = pollFrames, every = (f) => setInterval(f, 100), stop = clearInterval) {
  const ask = proto.requestVideoFrameCallback, drop = proto.cancelVideoFrameCallback, open = new Map();   // id -> {el, fn, t: its clock}
  if (!ask) return poll(proto);
  let timer = null;
  const done = () => { stop(timer); timer = null; };
  const look = () => {
    for (const o of open.values()) if (o.el.paused || o.el.seeking) o.t = o.el.currentTime;
    if (![...open.values()].some((o) => o.el.currentTime - o.t > LATE)) return;
    done();
    for (const [id, o] of open) drop.call(o.el, id);
    poll(proto);
    for (const o of open.values()) o.el.requestVideoFrameCallback(o.fn);
    open.clear();
  };
  proto.requestVideoFrameCallback = function (fn) {
    const id = ask.call(this, (now, m) => {
      open.clear(); done();
      proto.requestVideoFrameCallback = ask; proto.cancelVideoFrameCallback = drop;   // they come
      fn(now, m);
    });
    open.set(id, { el: this, fn, t: this.currentTime });
    timer ??= every(look);
    return id;
  };
  proto.cancelVideoFrameCallback = function (id) { open.delete(id); drop.call(this, id); };
}

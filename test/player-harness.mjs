// Shared bits for tests that drive the real video Player (features/video/player.svelte.js) without a webview: the .svelte.js
// modules compile for the server on import (runes become plain fields), a fake <video> that records where it is sent, and the
// frame table of an owner-style clip (paw-kxz4). Import this module before importing the Player.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

const noGlob = (s) => s.replace(/import\.meta\.glob\(/g, '((..._) => ({}))(');
registerHooks({
  load(url, ctx, next) {
    if (!url.startsWith('file:') || url.includes('node_modules')) return next(url, ctx);
    const file = fileURLToPath(url), src = () => readFileSync(file, 'utf8');
    if (url.endsWith('.svelte.js')) return { format: 'module', shortCircuit: true, source: noGlob(compileModule(src(), { filename: file, generate: 'server' }).js.code) };
    if (url.endsWith('.js') && src().includes('import.meta.glob')) return { format: 'module', shortCircuit: true, source: noGlob(src()) };
    return next(url, ctx);
  },
});
globalThis.requestAnimationFrame ??= (f) => setTimeout(() => f(performance.now()), 0);
globalThis.cancelAnimationFrame ??= (id) => clearTimeout(id);
globalThis.document ??= { hidden: true, addEventListener() {}, removeEventListener() {} };   // hidden: seeks settle on the 120 ms fallback

export const tick = () => new Promise((r) => setTimeout(r, 0));
export const settle = async (n = 10) => { for (let i = 0; i < n; i++) await tick(); };
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** An off-grid clip (dev/make-loop-clip.mjs --pts '(N+2+gte(N,40))/(30*TB)'): frame N at (N + 2 + [N >= 40]) / 30 s, so the
 *  first frame is 66.7 ms in and frame 40's slot is empty; ffprobe's average rate 9000/301. As media.rs frame_times gives them (ms). */
export const OFFGRID = { fps: 9000 / 301, fpsRational: { num: 9000, den: 301 }, isVfr: false, durationMs: 10099, width: 640, height: 360,
  times: Array.from({ length: 300 }, (_, n) => ((n + 2 + (n >= 40)) * 1000) / 30) };

/** A fake <video>: records currentTime writes and play() calls; its listeners are kept so the test fires the events. */
export function fakeVideo() {
  const on = {};
  const el = { paused: true, playbackRate: 1, error: null, _t: 0, sets: [], plays: 0, videoWidth: 640, videoHeight: 360, duration: NaN,
    get currentTime() { return this._t; }, set currentTime(v) { this._t = v; this.sets.push(v); },
    load() {}, removeAttribute() {},
    play() { this.plays++; this.paused = false; on.play?.(); return Promise.resolve(); },
    pause() { if (this.paused) return; this.paused = true; on.pause?.(); },
    addEventListener(t, f) { on[t] = f; }, removeEventListener() {} };
  return { el, on };
}

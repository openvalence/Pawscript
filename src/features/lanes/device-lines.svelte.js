// device-lines.svelte.js -- paw-fdryc: the lines between the points of every lane (setting view.lines): the PCHIP curve through
// them (the default), straight lines, or the way the active device moves through them (lib/analyze/device-model.js: the
// profile's interpolation, then its limits; the Capstan's Kinetic2 on the raw points).
//
// Planned in tiles of TILE ms of media time, each from the points it needs (windowSlice: a lead-in before it, one point
// past it). A tile's key is its profile model plus a hash of those points, not the script object: an edit re-plans only
// the tiles whose points changed, a scroll only the tiles coming on screen, and a ghost that shares a stretch with the
// script shares its tiles. Planning stops after BUDGET_MS a paint; what is left is planned between frames and
// `lines.rev` bumps when it lands (LaneView repaints); a pending tile draws straight meanwhile. A planner's tile (the
// Capstan's Kinetic2, up to ~25 ms) is always left to the pump, never planned inside a paint. A line that needs more
// than MAX_TILES tiles draws straight: at that zoom the curve and its chords look the same. The cache never evicts a
// tile the latest paint uses, so a paint and the pump cannot evict each other's tiles in a loop.
import { windowSlice, planSlice, modelKey } from '../../lib/analyze/device-model.js';
import { pchipAt } from '../../../packages/device/feed.js';
import { lowerBound, posAt } from '../../lib/core/script.js';
import { playedAxis } from '../../lib/script-of.js';
import { limitsMode } from '../../lib/analyze/profiles.js';
import { kineticLoaded, loadKinetic } from '../../lib/analyze/kinetic/driver.js';
import { profileOf } from './deps.js';

export const TILE = 8000, MAX_TILES = 24;
const CAP = 160, BUDGET_MS = 12;
export const lines = $state({ rev: 0 });
const tiles = new Map();   // key -> {base, pos, paint}; insertion order = LRU
const queue = new Map();   // key -> job
let timer = 0, paint = 0, cur = 0, kick = null;

/** FNV-1a over the slice's times and positions. */
function hashOf(s, i0, i1) {
  let h = 0x811c9dc5;
  for (let i = i0; i < i1; i++) {
    h = Math.imul(h ^ (s[i].at | 0), 16777619);
    h = Math.imul(h ^ Math.round(s[i].pos * 1000), 16777619);
  }
  return `${i1 - i0}:${h >>> 0}`;
}
function put(key, v) {
  tiles.set(key, v);
  for (const [k, t] of tiles) {   // the least recently used first; a tile of the latest paint stays
    if (tiles.size <= CAP) break;
    if (t.paint !== cur) tiles.delete(k);
  }
}
export const stats = { planned: 0, get queued() { return queue.size; }, get cached() { return tiles.size; } };   // (tests)
function run(job) {   // a tile that throws is cached as failed (drawn straight), so it is not queued and re-planned every paint
  stats.planned++;
  let t;
  try { t = { ...planSlice(job.slice, job.profile, job.ta, job.b), paint: job.paint }; } catch (e) { console.warn('[device-lines]', e); t = { failed: true, paint: job.paint }; }
  put(job.key, t);
}
function pump() {
  timer = 0;
  const end = performance.now() + BUDGET_MS;
  let planned = false;
  for (const [k, job] of queue) {
    queue.delete(k);
    if (!tiles.has(k)) { run(job); planned = true; }
    if (performance.now() > end) break;
  }
  if (queue.size) timer = setTimeout(pump, 0);
  if (planned) lines.rev++;   // a repaint only when a tile was planned
}

/**
 * (t) -> the device's position at media ms t over [a, b] of `script` under `profile`, undefined where its tile is not
 * planned yet; null when the line needs more than MAX_TILES tiles. deadline: performance.now() past which tiles are
 * queued instead of planned here. id: the paint (deviceLineOf).
 */
export function deviceSampler(script, profile, a, b, deadline = performance.now() + BUDGET_MS, id = ++paint) {
  if (!(script?.length >= 2)) return null;
  const k0 = Math.floor(a / TILE), k1 = Math.floor(b / TILE);
  if (k1 - k0 + 1 > MAX_TILES) return null;
  if (id !== cur) { cur = id; queue.clear(); }   // a new paint: what an older view queued is not needed
  const mk = modelKey(profile), inline = limitsMode(profile) !== 'planner', got = [];
  for (let k = k0; k <= k1; k++) {
    const ta = k * TILE, tb = ta + TILE, [i0, i1] = windowSlice(script, profile, ta, tb);
    if (i1 - i0 < 2) { got.push(null); continue; }
    const key = `${mk}|${k}|${hashOf(script, i0, i1)}`;
    let t = tiles.get(key);
    const job = () => ({ key, slice: script.slice(i0, i1), profile, ta, b: tb + 1, paint: id });
    if (t) { tiles.delete(key); t.paint = id; tiles.set(key, t); }   // LRU touch
    else if (inline && performance.now() < deadline) { run(job()); t = tiles.get(key); }
    else if (!queue.has(key)) { queue.set(key, job()); if (!timer) timer = setTimeout(pump, 0); }
    got.push(t && !t.failed ? t : null);
  }
  return (t) => {
    const g = got[Math.floor(t / TILE) - k0];
    if (!g) return undefined;
    const i = Math.round(t - g.base);
    return g.pos[i < 0 ? 0 : i >= g.pos.length ? g.pos.length - 1 : i];
  };
}

const CURVE = { id: 'curve', interpolation: 'pchip', maxSpeed: 1e9, minIntervalMs: 0 };   // no device's limits: the curve meets every point
/** The profile the lines are drawn with; null: straight lines. Reactive. */
function modelOf(app, played) {
  const how = app.settings.get('view.lines', 'curve');
  if (how === 'straight') return null;
  const p = how === 'device' && played ? profileOf(app) : CURVE;
  lines.rev;
  if (!p) return null;
  if (limitsMode(p) === 'planner' && !kineticLoaded() && !kick) kick = loadKinetic().then((v) => { if (v) lines.rev++; else kick = null; }, () => (kick = null));   // its tiles re-key on load
  return p;
}
/** The lanes' line hook for one paint: null for straight lines, else (script, a, b) -> sampler. played: this lane's axis is the one
 *  the device plays (the others draw the curve). Reactive. */
export function deviceLineOf(app, played = true) {
  const p = modelOf(app, played);
  if (!p) return null;
  const end = performance.now() + BUDGET_MS, id = ++paint;   // one budget for the whole paint (the script and its ghosts)
  return (s, a, b) => deviceSampler(s, p, a, b, end, id);
}
/** The PCHIP curve at t from the four points around it (all its slopes read), so a lookup costs the same in a long script. */
export function curveAt(s, t) {
  const i = lowerBound(s, t);
  return pchipAt(s.slice(Math.max(0, i - 2), i + 2), t);
}
/** paw-r7ps5: where the lines are at t, for everything else that shows the script between its points (the stroke panel, the position
 *  bar, SR6 view, a card's strokes): (script, t, axis) -> pos, posAt itself for straight lines. axis: the script's (none: the one the
 *  device plays). For the eye only: what is sent and what is saved never comes from here. Reactive: call it in a $derived. */
export function lineAt(app) {
  const p = modelOf(app, true);
  if (!p) return posAt;
  if (p === CURVE) return curveAt;
  const played = playedAxis(app), got = new WeakMap();   // script -> {k, f}: the last tile asked for
  return (s, t, axis = played) => {
    if (axis !== played) return curveAt(s, t);
    const k = Math.floor(t / TILE);
    let g = got.get(s);
    if (g?.k !== k) {
      g = { k, f: deviceSampler(s, p, t, t, performance.now() + BUDGET_MS, cur) };   // cur: as part of the latest paint, whose queue stays
      if (g.f?.(t) !== undefined) got.set(s, g);   // (a tile still to be planned is asked for again)
    }
    return g.f?.(t) ?? posAt(s, t);
  };
}
/** Test hook: drop every planned tile. */
export const clearDeviceLines = () => { tiles.clear(); queue.clear(); };

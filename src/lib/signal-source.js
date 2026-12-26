// signal-source.js -- what a run's signal is made from: per shot (derive.source / derive.against), paw-9qm, and the spans
// spliced into it (camera ranges, secondaries, a modifier's measure: splice). Pure (test/signal-source.test.mjs).
// paw-o3o6t: the document's range overrides (`signal`) are gone: part of a run is set by splitting it.
//
// Per shot (rederive.js deriveClean, saved on the shot like the camera settings, undoable):
//   source   a channel id: 'fused' | 'shaft' (the shaft's measured entry: lib/shaft-source.js) | 'rel:<a>:<b>' (a pair: a's motion against b's) | any channel of the run
//            ('sem_c1_hips_proj', 'proj_cam', ...). Wins over the scene link's channel. Absent = the link / the run's own.
//   against  what the signal is measured against: absent = the camera (the camera removal as set: derive.cam) |
//            'none' (no camera removal: image positions) | a group key ('sem_c2_hips'): the source relative to that
//            part (a single part A -> rel:A:part; fused -> every part's center minus that part's; a pair keeps its own).
import { sceneAt } from './runs.js';
import { lowerBound } from './lane.js';
import { shaftNames, partNames, partOf } from './shaft.js';
import { cameraPath, unwarp, deriveBlock, withAgainst, AGAINST_KEY } from './rederive.js';

const fin = Number.isFinite;
export const BLEND_MS = 300;
export { AGAINST_KEY, withAgainst };
const REL = /^rel:([^:]+):([^:]+)$/;

/** 'rel:a:b' -> {a, b} (a !== b), else null. */
export function pairOf(id) {
  const m = REL.exec(id || '');
  return m && m[1] !== m[2] && AGAINST_KEY.test(m[1]) && AGAINST_KEY.test(m[2]) ? { a: m[1], b: m[2] } : null;
}

// ---- resolving a source ----
const groupKey = (c) => { const s = /^(sem_[a-z0-9_]+?)_(proj|rel)$/.exec(c || ''); return s ? s[1] : ''; };
/** Can run build channel `name` (fused needs two parts with centers; a pair both centers)? canFuse is passed in (no
 *  import of fusion.js here: fusion imports nothing back, but runs-channel wires both). */
export function canSource(run, name, canFuse = () => false) {
  if (!name || !run) return false;
  if (name === 'primary') return true;
  if (name === 'fused') return canFuse(run);
  if (name === 'flow') return !!run.flow?.length;   // paw-2lwvl: flow's timing (lib/flow-timing.js)
  if (name === 'shaft') return shaftNames(run).length > 0;   // paw-4c48.10: per run scene, runs-channel.js decides (lib/shaft-source.js)
  if (partOf(name)) return partNames(run).includes(partOf(name));   // paw-4c48.19: a depth part, the same way
  const p = pairOf(name);
  if (p) return !!(run.channels?.[p.a + '_x'] && run.channels?.[p.b + '_x']);
  return !!run.channels?.[name];
}
/** The channel to build for source `name` measured against `against`: a single part against another part = the pair
 *  rel:part:against; anything else unchanged (fused: fusionInput moves its centers; a pair names its own other part;
 *  a channel with no center cannot be measured against a part). */
export function resolveSource(run, name, against) {
  if (!against || !AGAINST_KEY.test(against) || !run?.channels?.[against + '_x']) return name;
  const k = groupKey(name);
  return k && k !== against && run.channels[k + '_x'] && run.channels[k + '_y'] ? `rel:${k}:${against}` : name;
}

/**
 * The run with its pinned groups' centers (sem_*_x / _y: what fusion.js reads) handled per run scene as its derive
 * says: a camera override (or against 'none') re-handles the camera like rederive.js deriveChannels does for the
 * projected channels; against a part = every other part's center minus that part's (that part itself absent there).
 * Scenes with neither keep the stored centers; nothing to do anywhere: the same run object.
 * The moved centers are kept while what they are made from is the same: fusion keeps its analysis and its half-made turns per
 * center (fusion.js CACHE), so new ones each time made a released pad start over every turn, for good, and the stroke never
 * changed (owner 2026-12-26, a 48 s shot whose camera rides the stroke; 0.3.0 had it on every such, POV and turntable shot, and where `cam` is set).
 */
const MOVED = new WeakMap();   // the first center's channel -> the last few [{key, from, made}]
export function fusionInput(run, derives = [], aspect = 16 / 9) {
  const ch = run?.channels || {}, keys = Object.keys(ch).filter((k) => /^sem_[a-z0-9_]+_x$/.test(k) && ch[k.slice(0, -2) + '_y']).map((k) => k.slice(0, -2));
  if (keys.length < 2) return run;
  const dOf = (k) => withAgainst(derives[k] ?? (k < 0 ? derives[0] : null) ?? null);
  const camOk = !deriveBlock(run), T = ch[keys[0] + '_x'].t, scenes = run.scenes || [], per = new Map();
  for (let j = 0; j < T.length; j++) { const k = sceneAt(scenes, T[j]); if (!per.has(k)) per.set(k, []); per.get(k).push(j); }
  const key = JSON.stringify([aspect, camOk, [...per.keys()].map((k) => { const d = dOf(k); return [k, (camOk && d?.cam) || 0, d?.against || '']; })]);
  const from = [run.scenes, run.frames, ...Object.keys(ch).filter((k) => /^(sem_.*_[xy]|cam_.*|centroid_[xy])$/.test(k)).map((k) => ch[k])];   // all the centers and the camera's path (rederive.js cameraPath) are read from
  const had = MOVED.get(ch[keys[0] + '_x']) || [], kept = had.find((x) => x.key === key && x.from.length === from.length && x.from.every((v, i) => v === from[i]));
  if (kept) return kept.made ? { ...run, channels: { ...ch, ...kept.made } } : run;
  const out = {};
  const val = (c, j) => (c && c.t[j] === T[j] ? c.v[j] : NaN);   // channels share the frame times (one entry per frame)
  for (const [k, idx] of per) {
    const d = dOf(k), cam = camOk && d?.cam ? d.cam : null, P = d?.against && AGAINST_KEY.test(d.against) && keys.includes(d.against) ? d.against : '';
    if (!cam && !P) continue;
    const path = cam ? cameraPath(run, idx, cam, aspect) : null;
    const pos = (key) => idx.map((j, q) => {
      const x = val(ch[key + '_x'], j), y = val(ch[key + '_y'], j);
      if (x == null || y == null || !fin(x) || !fin(y)) return [NaN, NaN];
      if (!cam) return [x, y];
      const [px, py] = unwarp(path, q, x * aspect + val(ch.cam_x, j) * aspect, y + val(ch.cam_y, j), aspect);
      return [px / aspect, py];
    });
    const ref = P ? pos(P) : null;
    for (const key of keys) {
      const p = key === P ? null : pos(key);
      for (const ax of ['_x', '_y']) {
        const name = key + ax, c = ch[name];
        if (!out[name]) out[name] = Float32Array.from(T, (_, j) => val(c, j));
        idx.forEach((j, q) => {
          const v = p ? p[q][ax === '_x' ? 0 : 1] : NaN;
          out[name][j] = ref ? v - ref[q][ax === '_x' ? 0 : 1] + 0.5 : v;
        });
      }
    }
  }
  const made = Object.keys(out).length ? Object.fromEntries(Object.entries(out).map(([name, v]) => [name, { t: T, v }])) : null;
  MOVED.set(ch[keys[0] + '_x'], [{ key, from, made }, ...had.slice(0, 2)]);
  return made ? { ...run, channels: { ...ch, ...made } } : run;
}

// ---- splicing a range override into the base signal ----
/** Channel c at time t (linear between samples; NaN outside / across a NaN). */
function at(c, t) {
  const n = c.t.length, j = lowerBound(c.t, t);
  if (j < n && c.t[j] === t) return c.v[j];
  if (j <= 0 || j >= n) return NaN;
  const a = c.v[j - 1], b = c.v[j];
  return a === a && b === b ? a + ((b - a) * (t - c.t[j - 1])) / (c.t[j] - c.t[j - 1] || 1) : NaN;
}
const smooth = (x) => x * x * (3 - 2 * x);
/** The range overrides with `cut` = [start, end]: which of their ends sit on a cut of the shot list (splice fades none there, also
 *  where the run was tracked before the cut was put in, so its run scene goes over it). */
export function onCuts(spans, shots = []) {
  const cuts = new Set(shots.flatMap((s) => [Math.round(s.start_ms), Math.round(s.end_ms)]));
  return spans.map((s) => {
    const cut = [cuts.has(Math.round(s.t0)), cuts.has(Math.round(s.t1))], key = s.toJSON;
    return cut[0] || cut[1] ? { ...s, cut, ...(key ? { toJSON: () => ({ ...key(), cut }) } : {}) } : s;
  });
}
/**
 * base (a channel {t, v, conf?, timing?}) with each override spliced in over its span: [{t0, t1, ch}] (ch = the
 * override's channel, any time grid). Inside [lo, hi) (the run scene) each override is mapped onto the base's range
 * there (min..max), its sign aligned with the base's (their correlation over the scene), and cross-faded in / out over
 * blendMs at its ends (smoothstep; at most half the span), except an end at a cut: the run scene's own edge (nothing of the base plays past
 * it), or one o.cut = [start, end] says is on a cut inside it (paw-4507m). paw-719pb: a secondary's span (o.sec) keeps its own sign and
 * takes the timing only where its weight leads. Outside every span: the base, sample for sample.
 * -> {t, v, min, max, scaled, conf?, timing?} on the base's grid.
 */
export function splice(base, overrides, { lo = -Infinity, hi = Infinity, blendMs = BLEND_MS } = {}) {
  const t = base.t, n = t.length, v = Float32Array.from(base.v), conf = base.conf ? Float32Array.from(base.conf) : null, timing = base.timing ? Float32Array.from(base.timing) : null;
  let bLo = Infinity, bHi = -Infinity;
  let tA = Infinity, tB = -Infinity;   // the scene's first and last sample (the run's first and last scene are open-ended)
  for (let j = 0; j < n; j++) if (t[j] >= lo && t[j] < hi) { tA = Math.min(tA, t[j]); tB = Math.max(tB, t[j]); }
  for (let j = 0; j < n; j++) if (t[j] >= lo && t[j] < hi && base.v[j] === base.v[j]) { bLo = Math.min(bLo, base.v[j]); bHi = Math.max(bHi, base.v[j]); }
  for (const o of overrides) {
    if (!o?.ch?.t?.length) continue;
    const s0 = Math.max(lo, o.t0), s1 = Math.min(hi, o.t1);
    if (!(s1 > s0)) continue;
    const alt = new Float64Array(n).fill(NaN);
    let aLo = Infinity, aHi = -Infinity, sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0, m = 0;
    for (let j = 0; j < n; j++) {
      if (t[j] < lo || t[j] >= hi) continue;
      const y = at(o.ch, t[j]);
      alt[j] = y;
      if (y !== y) continue;
      aLo = Math.min(aLo, y); aHi = Math.max(aHi, y);
      const x = base.v[j];
      if (x === x) { m++; sx += x; sy += y; sxy += x * y; sxx += x * x; syy += y * y; }
    }
    if (!(aHi >= aLo)) continue;
    const r = m > 2 ? (sxy - (sx * sy) / m) / Math.sqrt(Math.max(1e-24, (sxx - (sx * sx) / m) * (syy - (sy * sy) / m))) : 1;
    const flip = !o.sec && r < 0, L =   // paw-719pb: a secondary's own part pair keeps its own sign (it is not the base's motion)
      bHi >= bLo ? bLo : aLo, H = bHi >= bLo ? bHi : aHi, span = aHi - aLo;
    const map = (y) => { const u = span > 1e-12 ? (y - aLo) / span : 0.5; return L + (flip ? 1 - u : u) * (H - L); };
    const B = Math.max(1, Math.min(blendMs, (s1 - s0) / 2)), in0 = o.t0 > tA && !o.cut?.[0], out1 = o.t1 <= tB && !o.cut?.[1];   // which ends fade
    for (let j = 0; j < n; j++) {
      if (t[j] < s0 || t[j] >= s1 || alt[j] !== alt[j]) continue;
      const ow = o.ch.w ? at({ t: o.ch.t, v: o.ch.w }, t[j]) : 1;   // paw-ef73.26: a measure's own weight (its confidence): weak = the base
      const w = smooth(Math.min(1, in0 ? (t[j] - s0) / B : 1, out1 ? (s1 - t[j]) / B : 1)) * (ow === ow ? smooth(Math.min(1, Math.max(0, ow))) : 0), y = map(alt[j]), x = v[j];
      v[j] = x === x ? x + w * (y - x) : y;
      if (conf) conf[j] = w >= 0.5 ? (o.ch.conf ? at({ t: o.ch.t, v: o.ch.conf }, t[j]) : 1) : conf[j];
      // fusion's timing series belongs to the base: inside a span the spliced signal times itself (paw-719pb: a secondary's is
      // blended by its weight, as v is, so it never steps at a ramp or a quiet gap's edge)
      if (timing) { const ti = timing[j]; timing[j] = o.sec && ti === ti ? ti + w * (y - ti) : v[j]; }
    }
  }
  let min = Infinity, max = -Infinity;
  for (const y of v) if (y === y) { min = Math.min(min, y); max = Math.max(max, y); }
  if (min > max) min = max = 0;
  return { t, v, min, max, scaled: Float32Array.from(v, (y) => (y - min) / (max - min || 1)), ...(conf ? { conf } : {}), ...(timing ? { timing } : {}) };
}

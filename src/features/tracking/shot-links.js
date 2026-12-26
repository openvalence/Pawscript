// shot-links.js -- the tracking store's part that finds shots showing the same picture (lib/crop-match.js): crops of one another and loops
// matched as whole cycles, from small stills, off the main thread and only while nothing else runs (shot-scan.js).
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { gridOf } from '../../lib/lane.js';
import { printTimes } from '../../lib/scenes-continue.js';
import { createScrubber } from '../video/scrub.js';
import { linkShots, linkBox, printSize, cycleOk, spotPicks, counterpart, loopShotLinks, mergeLinks, LOOP_MATCH, CROP_MATCH, framePrint } from '../../lib/crop-match.js';
import { offMain, scanCacheGet, scanCachePut } from './shot-scan.js';
import { loopGroup } from '../timeline/loop-info.js';
import { autoLoops } from '../timeline/repeat-scenes.js';
import { repeatsOf } from '../timeline/repeats.svelte.js';

/** Link nearby shots that are the same footage re-framed (paw-3uyu: 4 frames a shot, crop-match.js) and the loops they
 *  join, cached per video. */
export function queueScan(tr) { clearTimeout(tr.timers.continues); tr.timers.continues = setTimeout(() => scan(tr), 600); }
// The saved results' key. SCAN_ALG: bump when lib/crop-match.js, printTimes or what the scan keeps change (older
// results are then ignored). ponytail: the video is known by its path and size; another file put at the same path keeps
// the old results (key on media.hash if that ever happens)
function scanKey(tr, path) { const SCAN_ALG = 1, m = tr.app.doc.media; return `${SCAN_ALG}|${path}|${m?.width}x${m?.height}`; }
/** Resolves in a background-priority task (after input and painting) once the video is not playing and no pointer is down
 *  (polls every 200 ms meanwhile). -> live() */
function idle(tr, live = () => true) {
  return new Promise((r) => {
    const go = () => (live() && (tr.app.player?.playing || tr._down) ? setTimeout(go, 200) : r(live()));
    if (globalThis.scheduler?.postTask) globalThis.scheduler.postTask(go, { priority: 'background' }); else setTimeout(go, 0);
  });
}
/** The frame reader and everything read with it belong to video `path` (another video's prints are keyed by ms too). */
export function framesFor(tr, path) {
  tr._prints.clear(); tr._links = new Map(); tr._loopsAt = new Map(); tr._partial = new Set(); tr._cacheKey = null; tr._printsPath = path; tr._scrub?.then((x) => x?.dispose()); tr._scrub = null; tr._scrubRe = 0; tr.framesWhy = '';
  if (tr.shotLinks.links.length || tr.shotLinks.scanned) tr.shotLinks = { links: [] };   // paw-o60v.1: the other video's, not shown while this one's scan runs (it may wait for playback)
}
async function scan(tr) {
  const list = tr.scenes, path = tr.videoPath, live = () => tr.scenes === list && tr.videoPath === path, t0 = performance.now();
  if (tr._printsPath !== path) framesFor(tr, path);
  if (list.length < 3 || !path) { if (tr.shotLinks.links.length || !!tr.shotLinks.scanned !== !!path) tr.shotLinks = { links: [], scanned: !!path }; return; }
  const farNow = farLinks(tr, list, path);   // paw-0zwb: the saved loop links are there before anything is decoded
  if (farNow.length && !tr.shotLinks.links.length) tr.shotLinks = { links: farNow };
  const ck = scanKey(tr, path);
  if (tr._cacheKey !== ck) {   // this video's saved results, read once
    const got = await scanCacheGet(ck);
    if (!live()) return;
    tr._cacheKey = ck;
    for (const [mine, saved] of [[tr._links, got?.links], [tr._loopsAt, got?.loops]]) if (saved instanceof Map) for (const [k, v] of saved) if (!mine.has(k)) mine.set(k, v);
  }
  const key = (i) => `${list[i].start_ms}-${list[i].end_ms}`, pk = (i, j) => `${key(i)}|${key(j)}`, pairs = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j <= Math.min(list.length - 1, i + CROP_MATCH.gap); j++) pairs.push([i, j]);
  const known0 = tr._links.size + tr._loopsAt.size, need = new Set();
  for (const [i, j] of pairs) if (!tr._links.has(pk(i, j))) need.add(i).add(j);
  const frames = [];
  for (let i = 0; i < list.length; i++) {
    if (!need.has(i)) { frames.push([]); continue; }   // every pair it is in is known
    const got = [];
    for (const t of printTimes(list[i], 4)) {
      const f = await print(tr, t, path);
      if (!live() || f === undefined) return;   // edited meanwhile (the next run takes over) / no frame access
      got.push(f);
    }
    if (!got.every(Boolean)) tr._partial.add(key(i));
    frames.push(got.filter(Boolean).map((f) => f.pyr));
  }
  const links = await linkShots(frames, { key, cache: tr._links, step: () => idle(tr, live), match: (a, b, o) => offMain('cropLink', [a, b, o]) });
  if (!links || !live()) return;
  const out = await linkLoops(tr, list, links, path, live);
  if (!out || !live()) return;
  if (tr._links.size + tr._loopsAt.size !== known0) {   // something new compared: saved for the next session
    const bad = (k) => k.split(/[|#]/).some((s) => tr._partial.has(s)), keep = (m) => new Map([...m].filter(([k]) => !bad(k)));
    scanCachePut(ck, { links: keep(tr._links), loops: keep(tr._loopsAt) });
  }
  tr.shotLinks = { links: mergeLinks(out, farLinks(tr, list, path)) };
  const far = await loopCrops(tr, list, path, live);   // paw-0zwb
  if (!far || !live()) return;
  tr.shotLinks = { links: mergeLinks(out, far), scanned: true };
  // paw-o60v.1: how long the scan took (wall time, its waits for playback / a drag included) and how much it had to read
  tr.scanInfo = { ms: Math.round(performance.now() - t0), shots: list.length, decoded: need.size, compared: tr._links.size + tr._loopsAt.size - known0 };
  if (need.size) tr.app.usage?.note?.('tracking:shotScan', tr.scanInfo);
}
/** The saved / found loop links whose two shots are still shots of `list`. */
function farLinks(tr, list, path) {
  const F = tr._far;
  if (F.path !== path && F.path !== '') return [];
  const has = (sp) => list.some((s) => Math.abs(s.start_ms - sp.start_ms) < 1 && Math.abs(s.end_ms - sp.end_ms) < 1);
  return loopShotLinks(F.pairs.filter((p) => has(p.A.shot) && has(p.B.shot)));
}
/** Every pair of automatic loops of one period in different shots (not the same footage), matched once per pair (cached
 *  by the loops' identity), the matches spot-checked. -> the loop links (shotLinks.links entries, via 'loops') | null. */
async function loopCrops(tr, list, path, live) {
  const F = tr._far;
  if (F.path !== path) { if (F.path !== '') Object.assign(F, { pairs: [], done: new Set(), cache: new Map() }); F.path = path; }
  const ix = repeatsOf(tr.app), grid = gridOf(tr.app.player), fm = tr.app.player?.frameMs || 1000 / (tr.app.doc.media?.fps || 30);
  if (!ix) return farLinks(tr, list, path);
  const span = (s) => ({ start_ms: s.start_ms, end_ms: s.end_ms });
  const L = autoLoops(ix, fm, grid).map((l) => {
    const f0 = Math.round(l.t0 / fm), shot = list.find((s) => l.t0 + fm / 2 >= s.start_ms && l.t0 + fm / 2 < s.end_ms);
    return { l, key: l.key, id: `${l.key}@${f0}`, P: Math.round((l.t1 - l.t0) / fm), shot, fam: loopGroup(ix, { auto: { key: l.key } }, fm) };
  }).filter((x) => x.shot && x.P >= LOOP_MATCH.minFrames && x.P <= LOOP_MATCH.maxFrames);
  // ponytail: the first passes of a run's loops stay in memory for that run (~50 KB a frame; ~40 MB on the owner's video)
  const pyrAt = async (X, k) => { const f = await print(tr, Math.round(X.l.t0 + k * fm + fm / 2), path, false); return !live() || f === undefined ? undefined : f?.pyr || null; };
  const firstPass = async (X) => {
    if (X.first) return X.first;
    const fr = [];
    for (let k = 0; k < X.P; k++) { const p = await pyrAt(X, k); if (p === undefined) return undefined; if (!p) return (X.first = []); fr.push(p); }
    return (X.first = fr);
  };
  const found = [];
  for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
    const A = L[a], B = L[b], k = `${A.id}|${B.id}`;
    if (A.P !== B.P || A.shot === B.shot || (A.fam >= 0 && A.fam === B.fam)) continue;
    if (!F.cache.has(k)) {
      if (F.done.has(A.id) && F.done.has(B.id)) { F.cache.set(k, null); continue; }   // compared before (saved): no link
      if (!(await idle(tr, live))) return null;   // paw-o60v.1
      const PA = await firstPass(A), PB = PA && await firstPass(B);
      if (PA === undefined || PB === undefined) return null;
      let r = PA.length === A.P && PB.length === B.P ? await offMain('matchCycles', [PA, PB]) : null;
      if (!live()) return null;
      if (cycleOk(r)) {   // seeded frames of every later pass of both loops vs their counterparts in the other's first pass
        const pairs = [];
        for (const [X, Y, ofA] of [[A, B, true], [B, A, false]]) {
          for (const { pass, k: q } of spotPicks(X.id, X.l.n, X.P, { ok: (p, q2) => X.l.t0 + (p * X.P + q2 + 1) * fm <= X.l.end + fm / 2 })) {
            const me = await pyrAt(X, pass * X.P + q);
            if (me === undefined) return null;
            const other = (ofA ? PB : PA)[counterpart(q, r.shift, X.P, ofA)];
            if (me && other) pairs.push(ofA ? { A: me, B: other } : { A: other, B: me });
          }
        }
        const c = await offMain('spotCheck', [r, pairs]);
        if (!live()) return null;
        tr.app.usage?.note?.('loops:cropPair', { n: A.P, score: Math.round(r.score * 100), margin: Math.round(r.margin * 100), spot: `${c.ok}/${c.n}` });
        r = c.agree ? { ...r, checks: { n: c.n, ok: c.ok } } : null;
      } else r = null;
      F.cache.set(k, r);
    }
    const r = F.cache.get(k);
    if (r) found.push({ A: { key: A.key, id: A.id, shot: span(A.shot) }, B: { key: B.key, id: B.id, shot: span(B.shot) }, r });
  }
  for (const X of L) F.done.add(X.id);
  F.pairs = found;
  return loopShotLinks(found);
}
/** The crop links as data (shotLinks.links), with the loops each joins (the repeats' back-to-back loops inside each
 *  shot, one period of frames each, crop-match.js loopLinks). -> [...] | null (stopped). */
async function linkLoops(tr, list, links, path, live) {
  const ix = repeatsOf(tr.app), fm = tr.app.player?.frameMs || 1000 / (tr.app.doc.media?.fps || 30), loops = ix ? autoLoops(ix, fm, gridOf(tr.app.player)) : [];
  const inShot = (s) => loops.filter((l) => l.t0 >= s.start_ms && l.t1 <= s.end_ms && l.t1 - l.t0 <= 48 * fm).slice(0, 3);
  const sk = (s) => `${s.start_ms}-${s.end_ms}`, ids = (Ls) => Ls.map((L) => `${L.key}@${L.t0}-${L.t1}`).join(',');
  const framesOf = async (s) => {
    const out = [];
    for (const L of inShot(s)) {
      const fr = [];
      for (let t = L.t0; t < L.t1 - fm / 2; t += fm) { const f = await print(tr, Math.round(t + fm / 2), path); if (!live() || f === undefined) return null; if (f) fr.push(f.pyr); else tr._partial.add(sk(s)); }
      out.push({ key: L.key, frames: fr });
    }
    return out;
  };
  const out = [], cache = tr._loopsAt;   // paw-o60v.1: per linked pair and the loops in its shots
  for (const [k, m] of links) {
    const [i, j] = k.split(':').map(Number), ck = `${sk(list[i])}|${sk(list[j])}#${fm}#${ids(inShot(list[i]))}#${ids(inShot(list[j]))}`;
    if (!cache.has(ck)) {
      const LA = await framesOf(list[i]), LB = LA && await framesOf(list[j]);
      if (!LB || !(await idle(tr, live))) return null;
      const lp = await offMain('loopLinks', [m, LA, LB]);
      if (!live()) return null;
      cache.set(ck, lp);
    }
    const span = (s) => ({ start_ms: s.start_ms, end_ms: s.end_ms });
    out.push({ a: span(list[i]), b: span(list[j]), kind: 'crop', score: m.score, scale: m.scale, tighter: m.tighter, box: linkBox(m), loops: cache.get(ck) });
  }
  return out;
}
/** The frame shown at ms (WebCodecs scrubber, cached): {pyr (crop-match.js pyramid of its PRINT_W print)}; null = not decoded, undefined = frames cannot be read. */
export async function print(tr, ms, path, keep = true) {
  if (tr._prints.has(ms)) return tr._prints.get(ms);
  await idle(tr);   // paw-o60v.1: not while the video plays or a pointer is down
  if (path !== tr.videoPath) return undefined;   // the video changed meanwhile: the caller stops
  if (tr._prints.has(ms)) return tr._prints.get(ms);
  const why = (e) => String(e?.message || e).replace(/^scrub: /, '').slice(0, 120);
  const app = tr.app;
  // paw-b88b: a WebM / VP8 source reads the scrub cache or a proxy, else a transcode; why it could not stays out of the toast
  // paw-hmbj: the file playing (a proxy while one plays); a proxy chosen or left is another decoder, the prints stay (the same frames)
  const fs = app.player?.frameSource?.(path) || { url: app.backend.mediaUrl?.(path) || path, path, alts: [] };
  if (tr._scrubKey !== (fs.url || path)) { tr._scrub?.then((x) => x?.dispose()); tr._scrub = null; tr._scrubRe = 0; tr.framesWhy = ''; tr._scrubKey = fs.url || path; }
  tr._scrub ??= createScrubber({ ...fs, fps: app.doc.media?.fps || 30, ringS: 0.5, backend: app.backend, task: (l, o) => app.task?.(l, o) })
    .catch((e) => { console.info('[tracking] shot links read the player stills:', e?.message || e); tr.framesWhy = why(e); app.usage?.note('tracking:framesFailed', { why: tr.framesWhy, src: 'create' }); return null; });
  let s = await tr._scrub;
  if (s?.error && tr._scrubRe < 3) {   // paw-trxk: a decoder that died mid-session (an error, the browser reclaimed it) is made again, 3 times at most
    tr.app.usage?.note('tracking:framesFailed', { why: why(s.error), src: 'decoder', again: ++tr._scrubRe });
    s.dispose(); tr._scrub = null;
    return print(tr, ms, path, keep);
  }
  if (s?.error) s = null;
  let p = null;
  try {
    // paw-trxk: no WebCodecs decoder for this file (or it keeps dying): the player's stills (the scrub cache's decoder, else
    // the hidden <video>): slower, never "no frames" (an editor's '©TIM' box once cost a video all its links)
    const pl = tr.app.player, f = s ? await s.frameAt(ms) : await Promise.resolve(pl?.still?.(pl.clock?.frameAt ? pl.clock.frameAt(ms) : Math.floor(ms / (pl.frameMs || 1000 / 30)), 180)).catch(() => null);
    if (!s && !f && !pl?.url) return undefined;   // nothing can read frames
    if (f) {
      // paw-o60v.1: a decoded frame is drawn and read in the Worker (a clone, transferred: the ring keeps its own); a still here
      const { w, h } = printSize(tr.app.doc.media?.width, tr.app.doc.media?.height), vf = typeof VideoFrame !== 'undefined' && f instanceof VideoFrame ? f.clone() : null;
      const r = vf ? await offMain('framePrint', [vf, w, h, true], [vf]) : framePrint(f, w, h);
      p = { pyr: r.pyr };
    }
  } catch { p = null; }
  if (keep && (p || s) && path === tr._printsPath) tr._prints.set(ms, p);   // paw-0zwb: a loop pass's frames are not kept (the pair cache is); a still that did not come (superseded) is asked again
  return p;
}

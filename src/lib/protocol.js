// protocol.js -- the sidecar contract, JS side: line parsing, requests, param schema helpers, frame batching.
// Pure (no DOM, no tauri) so test/protocol.test.mjs can run it under node.

/** One stdout line -> event object. Garbage becomes {type:'bad'} so one stray print never kills a run. */
export function parseLine(line) {
  let e;
  try { e = JSON.parse(line); } catch { return { type: 'bad', raw: String(line).slice(0, 200) }; }
  for (const k of ['message', 'error']) if (typeof e?.[k] === 'string') e[k] = e[k].replace(/^RuntimeError: /, '');   // the sidecar's own words, for a person
  return e && typeof e === 'object' && typeof e.type === 'string' ? e : { type: 'bad', raw: String(line).slice(0, 200) };
}

export const listRequest = () => ({ cmd: 'list' });
export const probeRequest = (video) => ({ cmd: 'probe', video });
export const loopRequest = (video, start_ms, end_ms, params) => ({ cmd: 'loop', video, start_ms: Math.round(start_ms), end_ms: Math.round(end_ms), params });
export const describeRequest = (video, start_ms, end_ms, params) => ({ cmd: 'describe', video, start_ms: Math.round(start_ms), end_ms: Math.round(end_ms), params });
/** v4.2: several ranges ([[start_ms, end_ms], ...]) in one request, one model load: `described` events per range. */
export const describeAllRequest = (video, ranges, params) => ({ cmd: 'describe', video, ranges: ranges.map(([a, b]) => [Math.round(a), Math.round(b)]), params });
/** vNEXT (paw-059jm): the penis's twitches over a Throbbing modifier's span [start_ms, end_ms] (<= 60 s); seed = his painted
 *  penis {poly, t_ms} or null (the tagger's penis box). */
export const throbRequest = (video, start_ms, end_ms, seed = null, params = {}, cmd = 'throb') => ({ cmd, video, start_ms: Math.round(start_ms), end_ms: Math.round(end_ms), seed, params });
/** vNEXT (paw-dq7nt): a hole's clenches over a Winking modifier's span, as throbRequest; seed = his painted anus / vulva or null. */
export const winkRequest = (video, start_ms, end_ms, seed = null, params = {}) => throbRequest(video, start_ms, end_ms, seed, params, 'wink');
/** vNEXT (paw-5q927): how much `part` grows or stretches over a modifier's span (its strength follows a mask), as throbRequest. */
export const growRequest = (video, start_ms, end_ms, part, seed = null, params = {}) => throbRequest(video, start_ms, end_ms, seed, { ...params, part }, 'grow');
export const scenesRequest = (video, params) => ({ cmd: 'scenes', video, params });
/** vNEXT (paw-25np): the pixel pass (Fold held frames) over [start_ms, end_ms] (no ML): per-frame differences, camera, cuts, held, cadence, style changes. */
export const pixelPassRequest = (video, start_ms, end_ms, params) => ({ cmd: 'pixel_pass', video, start_ms: Math.round(start_ms), end_ms: Math.round(end_ms), params });
export const trackRequest = ({ video, tracker, start_ms, end_ms, roi, params, spans, tags, xray, cuts, groups, groups_only = false, live = false, flowStrokes = null }) =>
  ({ cmd: 'track', video, tracker, start_ms: Math.round(start_ms), end_ms: Math.round(end_ms), roi: roi || null, params, ...(spans?.length ? { spans } : {}), ...(tags?.length ? { tags } : {}),
    ...(xray?.length ? { xray } : {}), ...(Array.isArray(cuts) ? { cuts } : {}), ...(groups?.length ? { groups } : {}),   // vNEXT (paw-8sy52) xray: the X-ray shots [[t0, t1]] (the shaft's visible part is the part inside)
    ...(live ? { live: true } : {}),   // vNEXT (paw-bu73p): the project is live action (the Flow pass' strokes from a model)
    ...(flowStrokes?.spans.length ? { flow_strokes: flowStrokes } : {}),   // vNEXT (paw-bu73p) {how, spans}: the shots of a grid Track whose flow timing is that model's strokes
    ...(groups_only && groups?.length ? { groups_only: true } : {}) });   // v4.45: only the groups' own points, both ways from their frame, stopping where lost
/** v4.11: the groups the points trackers would pin on a frame (t_ms), or on the seed frame params.seed_frame picks in
 *  [start_ms, end_ms) -> {t_ms, frame, groups: [{name, poly, score, source, outline, pinned}], frame_wh, ms}. */
export const suggestGroupsRequest = ({ video, image = '', t_ms = null, start_ms, end_ms, roi = null, params = {}, prior = null, seed = null, candidates = null, candidateBonus = null, ignore = null, cards = null, painted = null, trace = false }) =>
  ({ cmd: 'suggest_groups', ...(image ? { image } : { video }), ...(ignore?.length ? { ignore } : {}), ...(cards && Object.keys(cards).length ? { cards } : {}),   // vNEXT: the roster's character cards {who: {present, absent}}   // v4.31: ignore regions [{w, h, rle}] of the picture: blanked first, nothing proposed inside
     ...(image ? {} : t_ms != null ? { t_ms: Math.round(t_ms) } : { start_ms: Math.round(start_ms), end_ms: Math.round(end_ms) }), ...(roi?.kind === 'box' ? { roi } : {}), params,
    ...(trace ? { trace: true } : {}),   // vNEXT: the answer also says how it got there (the heat per part, every blob thrown out and why)
    ...(painted?.length ? { painted } : {}),   // vNEXT: the owner's named regions of that picture [{w, h, rle, part, who?, side?}]: context, never changed
    ...(prior?.length ? { prior } : {}),   // v4.13: the previous shot's groups, re-found under the same names (unconfirmed)
    ...(seed?.dir ? { seed: { dir: seed.dir, ...(seed.dataset ? { dataset: seed.dataset } : {}), ...(seed.key ? { key: seed.key } : {}), ...(seed.features === 'hydra' ? { features: 'hydra' } : {}) } } : {}),   // v4.18: the learned part head (seed_train) + the video's key; v4.28: features 'hydra' = forced
    ...(t_ms != null && candidates?.length ? { candidates: candidates.map(Math.round) } : {}),   // v4.18: frames to pick the seed frame from
    // v4.20: a weight per candidate added to its parts (frames that repeat elsewhere, the owner's loop frame)
    ...(t_ms != null && candidates?.length && candidateBonus?.length === candidates.length ? { candidate_bonus: candidateBonus } : {}) });
/** v4.34: names for the blobs the owner painted (the groups' masks; a named one carries part / who as context) on an image or a video frame
 *  -> {blobs: [{part: [{part, p} x 3], conf, auto, who, who_by, named}], model, seen, ms, note?} one per mask. Cached features: tens of ms. */
export const nameGroupsRequest = ({ image = '', video = '', t_ms = 0, masks, seed, ignore = null }) =>
  ({ cmd: 'name_groups', ...(image ? { image } : { video, t_ms: Math.round(t_ms) }), masks, ...(ignore?.length ? { ignore } : {}),
     seed: { dir: seed.dir, ...(seed.dataset ? { dataset: seed.dataset } : {}), key: seed.key, ...(seed.features === 'hydra' ? { features: 'hydra' } : {}) } });
/** vNEXT: the models' view of one still (the painter's live heat): {heat: {parts: {part: {w, h, map, score}}, tags: {name: {w, h, map, p}}}, seeder, ms}. */
export const seedHeatRequest = ({ image, seed = null, ignore = null, cardTags = null }) => ({ cmd: 'seed_heat', image, ...(cardTags?.length ? { card_tags: cardTags } : {}), ...(seed ? { seed: { dir: seed.dir, ...(seed.dataset ? { dataset: seed.dataset } : {}), ...(seed.features === 'hydra' ? { features: 'hydra' } : {}) } } : {}), ...(ignore?.length ? { ignore } : {}) });
/** vNEXT: what the tagger sees on one frame ("Show what the tagger sees", read-only): t_ms = a time inside that frame -> {t_ms, frame_wh, device,
 *  grid, tags: [{tag, p, thr, strong, part, box, heat?}], parts: {name: {w, h, map, score, peak, cells}}, ms} (PROTOCOL.md). */
export const hydraViewRequest = (video, t_ms, params = {}) => ({ cmd: 'hydra_view', video, t_ms: Math.round(t_ms), ...(Object.keys(params).length ? { params } : {}) });
/** v4.40: the tagger on ONE still image: {scores: {tag: p}} (count tags solo / duo / trio / group and the best gender pairings), raw probabilities. */
export const tagImageRequest = ({ image, seqlen = 0 }) => ({ cmd: 'tag_image', image, ...(seqlen ? { seqlen } : {}) });
/** v4.25: prompted SAM 2 on one frame (the Groups grow brush): a video + t_ms or an image path, positive / negative points and an
 *  optional box (0..1 of the frame), an optional prior mask (the groups' {w, h, rle}), v4.35 single (one best mask: SAM's multimask off), v4.35 logits (each mask also carries SAM's 256 x 256 int8 low-res logits), mask_w (the app's mask width) ->
 *  {frame_wh, mask_wh, masks: [{mask {w, h, rle}, score, area}] smallest first, cached, ms: {embed, decode}}. */
export const segmentRequest = ({ video = null, t_ms = null, image = null, pos = [], neg = [], box = null, mask = null, single = false, logits = false, mask_w = 320 }) =>
  ({ cmd: 'segment', ...(image ? { image } : { video, t_ms: Math.round(t_ms) }), pos, ...(neg.length ? { neg } : {}), ...(box ? { box } : {}), ...(mask ? { mask } : {}), ...(single ? { single: true } : {}), ...(logits ? { logits: true } : {}), mask_w });
/** v4.18: (re)train the learned part head under dir from the painted groups of the library (the .pawproj in folders,
 *  plus projects) -> {frames, videos, groups, parts: {part: {labels, videos, use}}, changed, trained_at, s, projects}.
 *  v4.24: labels = the folder of the app's still-image labels (<app data>/seeder/labels): each labeled image is a frame of its
 *  own source (-> + images, negatives). */
export const seedTrainRequest = ({ dir, dataset = '', folders = [], projects = [], labels = '', force = false, features = 'auto', namer = null, taxonomy = 0 }) => ({ cmd: 'seed_train', dir, ...(dataset ? { dataset } : {}), folders, projects, ...(labels ? { labels } : {}), ...(force ? { force: true } : {}), ...(features === 'hydra' ? { features } : {}), ...(namer ? { namer } : {}), ...(taxonomy ? { taxonomy } : {}) });   // vNEXT: taxonomy 3 = the dataset is v3 (an older project's parts are read by their v3 names)   // v4.28: features 'hydra' = never the optional taggerine pack; v4.38: namer = the shared namer's scope (datasets.js namerScope)
/** v4.32: every dataset's head scored on the ACTIVE dataset's labels, never on a picture that head trained on. datasets: [{id, name, dir, labels, projects}]; folders: the project library (read for the datasets that include projects). */
export const seedCompareRequest = ({ dir, active, datasets, folders = [], projects = [] }) => ({ cmd: 'seed_compare', dir, active, datasets, folders, projects });
/** The track request's `cuts` (v3.1) for a scenes mode (settings 'tracking.scenes'): 'one' -> [] (the range is one scene),
 *  'detect' -> undefined (the sidecar's cut detector), 'document' (default) -> [{t_ms, kind: 'hard', why}] strictly inside
 *  (t0, t1): every shot start (the tracker restarts from the ROI, its own normalization). paw-s57x: camera moves make no soft
 *  cuts any more (a tie with none on all 199 scenes); parts added to a run still send theirs soft (throughCuts).
 *  undefined (detect) when the document has no scenes, or one shot Detect never measured (no `camera`: a video as it opened).
 *  'hand' (live action) = 'document' without that: never the sidecar's detector. */
export function trackCuts(mode, scenes, t0, t1) {
  if (mode === 'one') return [];
  if (mode === 'detect' || !scenes?.length || (mode !== 'hand' && scenes.length === 1 && !scenes[0].camera)) return undefined;
  const ts = new Set(scenes.slice(1).map((s) => Math.round(s.start_ms)).filter((t) => t > t0 && t < t1));
  return [...ts].sort((a, b) => a - b).map((t) => ({ t_ms: t, kind: 'hard', why: 'scene' }));
}
/** Cuts tracked through (soft): what an added part's request sends. */
export const throughCuts = (cuts) => (Array.isArray(cuts) ? cuts.map((c) => (c.kind === 'hard' ? { ...c, kind: 'soft', why: 'tracked through: ' + c.why } : c)) : []);
/** Camera segment kinds that travel (pawtrack/camera.py PROGRESSIVE; seed-window.js reads them). */
export const CAMERA_MOVES = ['pan', 'zoom', 'orbit', 'handheld'];
/** candidate / reference: [{at,pos}]; scenes optional [{start_ms,end_ms}]; fps only converts the *_frames fields. */
export const scoreRequest = ({ candidate, reference, start_ms, end_ms, scenes, fps }) =>
  ({ cmd: 'score', candidate, reference, start_ms: Math.round(start_ms), end_ms: Math.round(end_ms), ...(scenes?.length ? { scenes } : {}), ...(fps ? { fps } : {}) });

/** {key: default} for a param schema list. */
export const defaultParams = (schema = []) => Object.fromEntries(schema.map((p) => [p.key, p.default]));

const bounded = (p) => Number.isFinite(p.min) && Number.isFinite(p.max);
/** Sidecar PARAMs (PROTOCOL.md: min / max / choices null = unset) -> the kit ParamForm schema (bounded numbers as sliders). */
export const paramSchema = (params, group) => (params || []).map((p) => ({ key: p.key, label: p.label || p.key, type: p.type, default: p.default,
  min: p.min ?? undefined, max: p.max ?? undefined, choices: p.choices ?? undefined, hint: p.hint ?? undefined, group, control: p.type !== 'bool' && p.type !== 'choice' && bounded(p) ? 'slider' : undefined }));

/** paw-0ous: CoTracker3 is an optional user install; its code and weights are CC BY-NC 4.0. */
export const NC_BADGE = 'Non-commercial only';
export const NC_LINE = 'Scripts made with CoTracker cannot be used commercially';

/** paw-vdr4: the tracker to use for a stored or requested id, from the usable trackers (the caller leaves out those
 *  that need a GPU the machine lacks). A listed id stays; else (CoTracker3 is an optional add-on the user installs, in no
 *  build; or nothing was picked yet) TAPNext++, else Optical flow (box), else the first. note: one plain line when a
 *  CoTracker3 pick was replaced, '' otherwise. -> {id, note}. */
export function trackerFor(trackers = [], id = '') {
  const by = (x) => trackers.find((t) => t.id === x);
  if (id && by(id)) return { id, note: '' };
  const t = by('tapnext_points') || by('lk_box') || trackers[0];
  return { id: t?.id || '', note: t && id === 'cotracker_points' ? `CoTracker3 is not installed: using ${t.name}` : '' };
}

/** paw-9nvi.8: whole-frame trackers whose signal has the camera taken out (flow_field: the field's per-frame median is removed):
 *  never the camera check's reference. */
export const CAMERA_FREE = ['flow_field'];
/** A tracker that runs with no user region (the camera check's whole-frame run): one with roi 'none', else lk_box (or
 *  any box tracker) on the whole frame. -> {tracker, name, roi} | null. */
export function pickTracker(trackers = []) {
  const none = trackers.find((t) => t.roi === 'none' && !CAMERA_FREE.includes(t.id));
  if (none) return { tracker: none.id, name: none.name, roi: null };
  const box = trackers.find((t) => t.id === 'lk_box') || trackers.find((t) => t.roi === 'box' || t.roi === 'box_or_points');
  return box ? { tracker: box.id, name: box.name, roi: { kind: 'box', x: 0, y: 0, w: 1, h: 1 } } : null;
}

/** Does a tracker with this roi kind ('box'|'points'|'box_or_points'|'none') take an ROI of this shape? */
export const roiAccepts = (kind, shape) => kind === shape || (kind === 'box_or_points' && (shape === 'box' || shape === 'points'));

/** An ROI is usable for a tracker's roi kind? */
export function roiOk(kind, roi) {
  if (kind === 'none') return true;
  if (!roi || !roiAccepts(kind, roi.kind)) return false;
  return roi.kind === 'box' ? roi.w > 0.005 && roi.h > 0.005 : roi.points.length > 0;
}

/**
 * Params into sections for the auto-built form. Only what makes motion is open (the tracker, its model and seeding);
 * the rest is collapsed: re-seeding, the picked signal (the sidecar's pick: Source and Flip on a run override it per shot),
 * script shaping, the part detectors' inputs, and cut detection (cut_*: the Scenes section's options
 * own them). Empty sections are dropped; order inside a section is the sidecar's. `exclude`: keys shown elsewhere
 * (loop_min_confidence: the Scenes panel's options own it, sent with Track from there).
 */
const PARAM_GROUPS = [
  ['motion', 'Motion', null],
  ['reseed', 'Re-seeding', /^(reseed_every_ms|retire_ms|max_points|min_points)$/],
  ['signal', 'Picked signal (Source on a run overrides it)', /^(primary|axis(_[xy][01])?|gap_ms|pipe_invert)$/],
  ['parts', 'Parts (detector inputs)', /^(group_labels|sem_)/],
  ['shape', 'Script shaping', /^(pipe_|loop_|held_retime$)/],
  ['cut', 'Shot detection', /^cut_/],
];
/** paw-t8z: the script-shaping pipe_* params (the 'shape' section's pipe_*: not invert). The shot's Adjust (in the Inspector's run piece) shows them under Strokes > Advanced, not in the tracker form; their keys,
 *  values and the requests that carry them are unchanged. */
export const isShapePipe = (key) => /^pipe_/.test(key) && key !== 'pipe_invert';
export function groupParams(params = [], exclude = []) {
  const groups = PARAM_GROUPS.map(([id, title]) => ({ id, title, open: id === 'motion', params: [] }));
  for (const p of params) {
    if (exclude.includes(p.key)) continue;
    const k = PARAM_GROUPS.findIndex(([, , re]) => re?.test(p.key));
    groups[k < 0 ? 0 : k].params.push(p);
  }
  // display order: parts after shaping
  const order = ['motion', 'reseed', 'signal', 'shape', 'parts', 'cut'];
  return order.map((id) => groups.find((g) => g.id === id)).filter((g) => g.params.length);
}

/**
 * Collects `frame` events and hands them over in one call per tick, so thousands of events cost one
 * state update. `schedule(fn)` defaults to requestAnimationFrame (a timeout under node).
 * push(e) queues; flush() drains now (call it before the result so no frame is lost).
 */
export function createBatcher(onBatch, schedule = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(f, 16))) {
  let q = [], armed = false;
  const flush = () => { armed = false; if (q.length) { const b = q; q = []; onBatch(b); } };
  return { push(e) { q.push(e); if (!armed) { armed = true; schedule(flush); } }, flush };
}

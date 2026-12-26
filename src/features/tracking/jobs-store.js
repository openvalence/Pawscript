// jobs-store.js -- the tracking store's part that runs the sidecar: one job at a time with its progress, stall and start timeouts, cancel,
// and the list of trackers with their settings.
// Functions of the store (tr); its state is on the class (tracking.svelte.js).
import { listRequest, defaultParams, roiAccepts, trackerFor, NC_LINE } from '../../lib/protocol.js';
import { feedEvent } from '../timeline/progress-field.js';
import { rateStep, shownDone, stageClock, doneWhere, logText, timeWords } from '../../lib/progress.js';
import { explain } from './errors.js';
import { sizeMissing, offer } from '../models/boot.js';

export const firstLine = (s) => String(s).split(/\r?\n/)[0];
export const TITLES = { list: 'Listing trackers', scenes: 'Detecting shots', track: 'Tracking', describe: 'Describing the shot', loop: 'Looking for a loop', camera: 'Checking camera motion', seed: 'Training the seeder', segment: 'Grow (SAM)', name: 'Naming groups', pixel_pass: 'Pixel pass', throb: 'Finding the throbs' };
const LIST_TIMEOUT_MS = 120_000;   // the first start may install the trackers' packages (uv); longer than that is a hang
// paw-shgb: every tab's store (one app each) shares the one sidecar process. live: the stores of this window (a job started in
// one tab while another tab's job runs is refused, its tab named); per backend (one per window): the trackers listed once, the
// leftover-sidecar cancel done once
export const live = new Set(), listedFor = new WeakMap(), swept = new WeakSet();
const tabName = (app) => app.project?.name || app.doc?.media?.name || 'another tab';
const TOASTED = new Set(['scenes', 'track', 'describe', 'loop']);   // failures / cancels worth a toast (list and score show in place)
const START_TIMEOUT_S = 180;       // settings 'tracking.startTimeoutS': a job whose sidecar prints nothing (not even a stderr line) this long fails
// paw-eeod: settings 'tracking.stallTimeoutS': a Track with no event (progress, frame, log line) this long fails. Events come at
// least every chunk (TAPNext++ 256, 8 frames: under 1 s on the GPU; the longest silent steps are a cold model read, ~1 min);
// on the CPU (sidecar v4.56 device "cpu") the limit is CPU_STALL_X times longer
const STALL_TIMEOUT_S = 600, CPU_STALL_X = 4;

/** 0..1 of the running job (0 before its first frame); while the shaft pass shows a frame (v4.44 t_ms): where that
 *  frame sits in the job's range, so the lanes' band moves through the scene with the picture. */
export function progressFrac(tr) {
  const p = tr.progress, r = tr.busyRange;
  if (p.at != null && r && r.t1 > r.t0) return Math.min(0.99, Math.max(0, (p.at - r.t0) / (r.t1 - r.t0)));
  return p.total ? shownDone(p.done, p.total, p.late) / p.total : 0;
}
/** Runs `request` as the next sidecar process. busy names it; a status-bar task shows progress. Refused by another tab's
 *  job: a job with a task (or tell: a click that runs a quiet job) toasts why. */
export function job(tr, label, request, { onFrames, onEvent, title = TITLES[label] || label, task = true, tell = false, owner = '', timeoutMs = 0, scene = -1, range = null, spans = null, keep = false } = {}) {
  const app = tr.app, epoch = tr.epochs[owner] || 0;
  // paw-shgb: the panel's own job while another tab's runs: refused (one sidecar job at a time per process); a background
  // job (owner set: seeder, grow, api ...) waits in the sidecar queue instead
  const tabs = [...live].filter((t) => t !== tr && t.app?.tabs && t.app.tabs === app.tabs);
  // paw-059jm: a throb job gives way (below); another tab's background seeder is stopped, as this tab's own is (preempt)
  const others = label !== 'list' && !owner ? tabs.filter((t) => t.busy && t.busy !== 'list' && t.owner !== 'throb') : [];
  const other = others.find((t) => !t._seederBusy);
  if (other) {
    if (task || tell) app.toast(`${TITLES[other.busy] || 'A tracker job'} is running in ${tabName(other.app)}: start this when it ends, or stop it there`, 'warn');
    return Promise.resolve({ result: null, error: null, canceled: true, busyIn: other.app });
  }
  // a quiet job (a ref score, task: false) leaves it: it waits its turn in the sidecar queue
  if (task) for (const t of others) t.cancelOwner('seeder');
  // paw-xfg6: the video file is missing (the player may show a cached copy): the sidecar reads the original, so say so
  // paw-zo60: asked again first (the drive may be back since the load): there now, the job runs
  if (request?.video && app.player?.missing) {
    const opts = arguments[3];
    return Promise.resolve(app.player.recheckMissing?.()).then((still) => {
      if (still === false) return tr.job(label, request, opts);
      return { result: null, error: videoGone(app, title, task), canceled: false };
    });
  }
  // a SAM size picked in the settings whose file is not there: said before the tracker starts, with the way to it
  const absent = sizeMissing(request);
  if (absent) {
    const error = `${absent} is not downloaded. Get it in Settings > Models, or pick another model size`;
    if (task) offer(app, error);
    return Promise.resolve({ result: null, error, canceled: false });
  }
  // in every tab (one sidecar): any job but the throb job itself and the background seeder (automatic too: it waits its turn)
  if (owner !== 'throb' && owner !== 'seeder') for (const t of [tr, ...tabs]) t.yieldThrob();
  const p = tr.chain.then(async () => {
    if (tr._dead || (owner && (tr.epochs[owner] || 0) !== epoch)) return { result: null, error: null, canceled: true };   // canceled while queued; paw-vt22: or its tab closed
    tr.busy = label; tr.owner = owner; tr.taskJob = task; tr.busyScene = scene; tr.keeps = keep; tr.hasFrames = false; tr.progress = { done: 0, total: 0, stage: '', rate: 0 }; tr.startedAt = tr.clock = Date.now(); tr.lastLog = '';
    tr.busyRange = range; tr.cpu = false; let ema = null;
    const where = range ? doneWhere(range.t0) : null; let named = false;   // paw-pg24a: named: a pass said which frame it is on, so the ruler's bar is drawn where the frames are
    tr.feed = { trace: { t: [], v: [] }, cuts: [], done: [] }; tr.jobSpans = spans;
    // paw-eeod: every Track has a stall watchdog (a hung GPU kernel sends nothing for ever); x CPU_STALL_X on the CPU
    const stallS = label === 'track' && !timeoutMs ? +app.settings?.get?.('tracking.stallTimeoutS', STALL_TIMEOUT_S) || STALL_TIMEOUT_S : 0;
    if (stallS) timeoutMs = 1000 * stallS;
    const clock = stageClock(tr.startedAt);   // paw-mhme: each label's time, into the usage log at the end
    const tk = task ? app.task(title, { cancel: () => tr.cancel() }) : null;
    let tkText = '';
    const tick = () => { tr.clock = Date.now(); const t = `${title} · ${tr.progressLabel}`; if (tk && t !== tkText) tk.label((tkText = t)); };
    tr.sayClock = tick; const clockTimer = setInterval(tick, 1000);
    app.sidecar = 'busy';
    let timer = 0, end;
    // a hung sidecar must not lock tracking until a restart: with timeoutMs, no event for that long kills it and
    // fails the job; a cancel() the sidecar does not answer resolves the job as canceled after a grace period
    const ended = new Promise((res) => { end = res; });
    const msg = () => { const t = timeWords(timeoutMs); return label === 'describe' ? `Describe made no progress for ${t}, so it was stopped. Another program may be using the graphics card.\nThe limit is Describe timeout in Settings > Tracking.`
      : stallS ? `Tracking made no progress for ${t}, so it was stopped. Try again, or track a shorter range.\nThe limit is Stall timeout in Settings > Tracking.`
      : `The tracker did not answer within ${t}. Try again. If it stays, restart Pawscript`; };
    // paw-shgb: the clock starts when the run does (it may wait in the sidecar queue behind another tab's job)
    // paw-xlaxt: or behind a stopped one, which gets up to a minute to end its step (sidecar.rs GRACE)
    let waiting = !!app.backend.isTauri;
    if (waiting) tr.lastLog = 'waiting for the last job to end';
    const alive = () => { if (!timeoutMs) return; clearTimeout(timer); timer = setTimeout(() => { if (waiting) return alive(); Promise.resolve(app.backend.cancelSidecar(tr)).catch(() => {}); end({ result: null, error: msg(), canceled: false }); }, timeoutMs); };
    tr.abort = () => end({ result: null, error: null, canceled: true });
    try {
      alive();
      const run = app.backend.sidecar(request, {
        onEvent: (e) => {
          if (e.device === 'cpu' && !tr.cpu) { tr.cpu = true; if (stallS) timeoutMs *= CPU_STALL_X; }   // paw-eeod: said in the progress label
          alive();
          if (e.type === 'progress') {
            ema = rateStep(ema, e, Date.now()); clock.mark(e.stage);
            if (e.done > 0 && !BEFORE.has(e.stage || '')) tr.hasFrames = true;
            if (where && Number.isFinite(e.t_ms) && e.stage !== 'shaft') { named = true; where.at(e.t_ms, e.stage); }
            tr.progress = { done: e.done, total: e.total, stage: e.stage || '', rate: ema.rate, range: e.range ?? -1, ranges: e.ranges || 0, late: e.stage === 'pictures' && tr.hasFrames,
              where: named ? { spans: where.list(), t: where.t } : null,
              at: e.stage === 'shaft' && Number.isFinite(e.t_ms) ? e.t_ms : null };   // v4.44: the shaft pass's frame (the other passes' work is their count: a backward half would run the bar back)
            tk?.update(shownDone(e.done, e.total, tr.progress.late), e.total); tick();
            feedEvent(tr.feed, e, performance.now());
          }
          else if (e.type === 'described' && Number.isInteger(e.range)) tr.feed.done.push({ range: e.range, at: performance.now() });
          else if (e.type === 'result') { tr.progress = { ...tr.progress, stage: 'read' }; clock.mark('read'); tick(); }   // paw-iyl3: the app reads it (a track builds its run) before the job ends
          else if (e.type === 'log' && typeof e.line === 'string') tr.lastLog = logText(e.line) || tr.lastLog;
          onEvent?.(e);
        },
        onFrames: (b) => { alive(); if (b.length) where?.rows(b[b.length - 1].t_ms); onFrames?.(b); },
        owner: tr, onStart: () => { waiting = false; tr.lastLog = ''; alive(); },
        startTimeoutMs: 1000 * (+app.settings?.get('tracking.startTimeoutS', START_TIMEOUT_S) || START_TIMEOUT_S),
      });
      let r = await Promise.race([run, ended]);
      // the file went after the load (moved, its drive unplugged): asked when a job on it fails, so a job that runs waits for nothing
      const gone = !!r.error && !r.canceled && !!request?.video && request.video === tr.videoPath && await Promise.race([Promise.resolve(app.player?.recheckMissing?.()).catch(() => false), ended]) === true;
      const why = r.error && !gone ? explain(r.error, request) : null;
      if (gone) r = { ...r, error: videoGone(app, title, task) };
      if (why) r = { ...r, error: why.text };
      app.sidecar = r.error && !r.canceled ? 'error' : 'idle';
      if (why && !r.canceled && TOASTED.has(label)) failed(tr, label, why);
      if (r.canceled && TOASTED.has(label) && owner !== 'api' && (!request.video || request.video === tr.path)) app.toast(tr.keeps === 'asked' ? 'Nothing was tracked yet, so there is nothing to keep' : `${TITLES[label]} canceled`, 'quiet');
      return r;
    } catch (e) {
      app.sidecar = 'error';
      const why = explain(e?.message || e, request);
      if (TOASTED.has(label)) failed(tr, label, why);
      return { result: null, error: why.text, canceled: false };
    } finally {
      app.usage?.note('tracking:stages', { label, ms: Date.now() - tr.startedAt, stages: clock.text() });   // usage-<day>.jsonl
      clearTimeout(timer); clearInterval(clockTimer); clearTimeout(tr.abortTimer); tr.abort = tr.sayClock = null; tk?.end(); tr.busy = ''; tr.owner = ''; tr.taskJob = false; tr.busyScene = -1; tr.busyRange = null; tr.stopping = false; tr.keeps = false; tr.startedAt = 0; tr.lastLog = ''; tr.cpu = false; }
  });
  tr.chain = p.then(() => {}, () => {});   // paw-j5fa: not p.catch: that resolves to the job's result and kept it until the next job
  return p;
}
/** What a job on a video whose file is not there says; task: with a toast that has the way out. -> the error */
function videoGone(app, title, task) {
  const error = 'video file not found: Locate video… first (bottom of the video pane)';
  if (task) app.toast(`${title}: ${error}`, 'warn', { action: { label: 'Locate video…', run: () => app.player.relink() } });
  return error;
}
/** One toast per failed job: its own way out (errors.js), else back to the panel (the error line there is easy to miss). */
function failed(tr, label, { text, action }) {
  tr.app.toast(`${TITLES[label] || label} failed: ${firstLine(text)}`, 'error', { action: action ? { label: action.label, run: () => tr.app.commands.run(action.command) } : { label: 'Show', run: () => tr.app.showPanel?.('tracking') } });
}
/** now: kill the running job even inside Track tagged scenes (another video was opened). */
export function cancel(tr, now = false) {
  // Track tagged scenes: the first cancel lets the running scene finish (its run is kept), the second kills it
  if (tr.planBusy && !tr.planBusy.stop) {
    tr.planBusy = { ...tr.planBusy, stop: true };
    if (!now) { tr.app.toast(`${tr.planBusy.title} stops after the running track · {track.cancel} again to stop now`, 'quiet'); return; }
  }
  const keep = !now && !tr.planBusy && tr.busy && tr.keeps && !tr.stopping && tr.app.backend.keepSidecar;
  tr.stop = true; if (tr.busy) { tr.stopping = true; tr.sayClock?.(); keep ? stopKeeping(tr) : kill(tr); }
}
/** paw-0z9: the first stop of a Track keeps what it tracked so far (the sidecar closes with it as a partial result), the second drops it. */
function stopKeeping(tr, quiet = false) {
  const at = tr.startedAt;
  Promise.resolve(tr.app.backend.keepSidecar(tr)).catch(() => false).then((ok) => {   // said once the sidecar was asked: one that cannot (still starting, one process per run) drops it
    if (!tr.busy || tr.startedAt !== at) return;
    if (!ok) return kill(tr);
    tr.keeps = 'asked';
    if (!quiet) tr.app.toast('Stopping, keeping what is tracked · {track.cancel} again to drop it', 'quiet');
  });
}
/** Stop the job: the sidecar is asked to stop at its next event (sidecar.rs kills it only when it does not); the job is over here
 *  after 3 s at most, whatever the sidecar still does. */
function kill(tr) {
  tr.keeps = false;
  Promise.resolve(tr.app.backend.cancelSidecar(tr)).catch(() => {});   // paw-shgb: this store's run only, never another tab's
  clearTimeout(tr.abortTimer);
  tr.abortTimer = setTimeout(() => tr.abort?.(), 3000);
}
/** His own job runs, a batch or the plan: Escape cancels it, and closing its tab or the window asks; not a background one (owner
 *  'api', or 'throb': the Throbbing / Winking mask job, 23af374e). The Groups tool's Escape closes it whenever this is false. */
export const ownJob = (tr) => !!tr && ((!!tr.busy && !!tr.taskJob && tr.busy !== 'list' && tr.owner !== 'api' && tr.owner !== 'throb') || !!tr.batch || !!tr.planBusy);
// a track's stages before its first tracked frame (some come again later: hasFrames stays)
const BEFORE = new Set(['', 'starting', 'scenes', 'reading', 'freeing', 'model load', 'model read', 'model gpu', 'warming', 'tagger', 'levels', 'pictures']);
/** What a close asks about: null (nothing of his runs), else {what: the job's name, keeps: it has something it can keep}. */
export const closeJob = (tr) => (ownJob(tr) ? { what: tr.planBusy?.title || TITLES[tr.busy] || 'A tracker job', keeps: !!tr.planBusy || (!!tr.keeps && tr.hasFrames) } : null);
/** The close's answer: his job stops, keeping what is tracked so far (as the first Escape does) or not. -> once it is over and a
 *  kept run has landed. */
export async function endJob(tr, keep) {
  if (tr.planBusy) tr.planBusy = { ...tr.planBusy, stop: true };
  if (keep && tr.busy && tr.keeps && !tr.stopping && tr.app.backend.keepSidecar) { tr.stop = tr.stopping = true; tr.sayClock?.(); stopKeeping(tr, true); }
  else if (!keep) cancel(tr, true);
  while (ownJob(tr)) {
    if (tr.busy && !tr.stopping) cancel(tr, true);   // a job with nothing to keep, or the next one of the same command
    await new Promise((r) => setTimeout(r, 50));
  }
}
/** Kill the current job only if `owner` started it, and drop that owner's queued jobs (the panel's are untouched). */
export function cancelOwner(tr, owner) {
  tr.epochs[owner] = (tr.epochs[owner] || 0) + 1;
  if (tr.busy && tr.owner === owner) kill(tr);
}
export async function list(tr) {
  tr._listing = true;
  try {
    const be = tr.app.backend;
    let res = listedFor.get(be);   // paw-shgb: listed by another tab already (it may be tracking now: no wait behind it)
    if (!res) {
      // a reload can leave a sidecar running: once per window, and never while another tab's job runs
      if (!swept.has(be)) { swept.add(be); if (![...live].some((t) => t.app?.backend === be && t.busy && t.busy !== 'list')) { try { await be.cancelSidecar(); } catch { /* nothing running */ } } }
      tr.error = '';
      const r = await tr.job('list', listRequest(), { timeoutMs: LIST_TIMEOUT_MS });
      if (r.canceled) return;   // not listed: the next use asks again
      if (r.error) { tr.error = 'Could not list trackers: ' + r.error; return; }
      res = r.result || {};
      if (res.trackers?.length) listedFor.set(be, res);
    }
    tr.error = '';
    tr.trackers = res.trackers || [];
    tr.sceneParams = res.scene_params || [];
    tr.loopParams = res.loop_params || [];
    tr.describeParams = res.describe_params ?? null;
    tr.gpu = res.gpu && typeof res.gpu === 'object' ? res.gpu : null;   // v4.56; an older sidecar sends none
    tr.sceneVals = defaultParams(tr.sceneParams);
    tr.loopVals = defaultParams(tr.loopParams);
    tr.describeVals = defaultParams(tr.describeParams || []);
    const by = {};
    // a re-list after a sidecar update keeps only the params it still takes (paw-57dw: group_labels went; the sidecar refuses unknown ones)
    const kept = (t) => Object.fromEntries(Object.entries(tr.paramsBy[t.id] || {}).filter(([k]) => t.params?.some((p) => p.key === k)));
    for (const t of tr.trackers) by[t.id] = { ...defaultParams(t.params), ...prefs(tr, t), ...kept(t) };
    tr.paramsBy = by;
    tr.listed = true;
    const last = tr.app.settings.get('tracking.lastTracker');
    const on = tr.trackers.filter((t) => !tr.gpuOff(t)), pick = on.length ? on : tr.trackers;   // paw-k97q: not a grayed one
    if ((!tr.tracker || tr.gpuOff(tr.tracker)) && pick.length) {   // paw-vdr4: a pick not listed (CoTracker3 not installed) or none yet: TAPNext++
      const f = trackerFor(pick, last);
      tr.selectTracker(f.id, false);
      if (f.note) tr.app.settings.set('tracking.lastTracker', f.id);   // the note once, not at every start
      fellBack(tr, f.note);
    }
  } finally { tr._listing = false; }
}
/** The settings' defaults for a tracker's own params (tracking.model, tracking.boxPoints), where it has that param and the
 *  value is one it takes. -> {model?, box_points?} */
function prefs(tr, t) {
  const S = tr.app.settings, out = {};
  for (const [key, param] of [['tracking.model', 'model'], ['tracking.boxPoints', 'box_points']]) {
    const p = t.params?.find((x) => x.key === param), v = S.get(key);
    if (!p) continue;
    if (p.choices ? p.choices.includes(v) : Number.isFinite(v) && v >= (p.min ?? -Infinity) && v <= (p.max ?? Infinity)) out[param] = v;
  }
  return out;
}
/** A tracking setting changed in the Settings panel: the tracker pick, or the params' defaults on every listed tracker. */
export function applyPrefs(tr, key) {
  if (key === 'tracking.lastTracker') { const id = tr.app.settings.get(key); if (tr.trackers.some((t) => t.id === id)) tr.selectTracker(id, false); return; }
  for (const t of tr.trackers) if (tr.paramsBy[t.id]) Object.assign(tr.paramsBy[t.id], prefs(tr, t));
}
/** paw-vdr4: the one plain note when a CoTracker3 pick (a setting, an old project, a plan) runs on another tracker. */
export function fellBack(tr, note) { if (note && !tr._noted) { tr._noted = true; tr.app.toast(note, 'info'); } }
export function selectTracker(tr, id, remember = true) {
  if (id === 'cotracker_points' && remember && !tr._ncToasted) { tr._ncToasted = true; tr.app.toast(NC_LINE, 'warn'); }   // paw-0ous: first pick
  tr.trackerId = id;
  if (remember) {   // the user's pick: it also wins over an internal-view default for the current scene
    tr.app.settings.set('tracking.lastTracker', id);
    const s = tr.scenes[tr.currentScene];
    if (s && !tr.pickedFor.has(s.start_ms)) tr.pickedFor = new Set([...tr.pickedFor, s.start_ms]);
    tr._autoFrom = null;
  }
  if (tr.roi && !roiAccepts(tr.tracker?.roi, tr.roi.kind)) tr.roi = null;
}

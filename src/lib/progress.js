// progress.js -- one wording for a running sidecar job's progress (tracker panel, status bar, timeline, quick bar). Pure.
// The sidecar sends {done, total, stage?} at least once a second while frames move (PROTOCOL.md progress v4.1); the rate
// is an EMA over those events, restarted at a stage change, and the time left comes from it (else from the mean so far).

/** ms -> 'm:ss' (or 'h:mm:ss'). */
export function fmtLeft(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** A line of the sidecar's stderr in plain words, for the wait before the first frame: an install, a model download, a wait for or a
 *  clean-up of the card. '' = a note for the log only (what it kept loaded, stage times, warnings). */
export function logText(line = '') {
  const own = /^(pawtrack|gpu_lock)\b/.test(line);
  if (/waiting for .*(GPU|VRAM)/i.test(line)) return 'waiting for the GPU';
  if (own) return /: downloading /.test(line) ? 'downloading the model' : /: (evicted|unloading|unloaded) |out of memory/i.test(line) ? 'freeing GPU memory' : '';
  return /^\s*(Downloading|Downloaded|Building|Built|Preparing|Prepared|Installing|Installed|Resolved|Creating virtual|Using C?Python)\b/.test(line) ? 'installing the tracker, the first start takes a while' : '';
}

/** The rate EMA after a progress event: prev {done, t, rate (done per ms), stage} | null -> next. A new stage or done
 *  going back restarts it; an event with no new frames keeps the previous one (the next delta spans both). */
export function rateStep(prev, { done = 0, stage = '' } = {}, now = Date.now(), alpha = 0.3) {
  stage = stage || '';
  if (!prev || prev.stage !== stage || done < prev.done) return { done, t: now, rate: 0, stage };
  const dt = now - prev.t;
  if (dt <= 0 || done === prev.done) return prev;
  const r = (done - prev.done) / dt;
  return { done, t: now, stage, rate: prev.rate ? prev.rate + alpha * (r - prev.rate) : r };
}

// paw-iyl3: every stage after the last tracked frame has words (sidecar v4.41 frames / result; read = the app reading it)
// paw-mhme: and every stage before the first one (sidecar v4.43): the model load in its parts, the tagger, freeing VRAM
const STAGE_TEXT = { scenes: 'finding cuts', 'model load': 'loading the model', inference: 'tracking the scene', groups: 'motion groups',
  frames: 'sending the tracked frames', points: 'making points', shaft: 'shaft pass', result: 'sending the result', read: 'reading the result',
  starting: 'starting the tracker', freeing: 'freeing GPU memory', levels: 'adjusting levels', reading: 'reading frames',
  'model read': 'reading the model weights', 'model gpu': 'moving the model to the GPU', tagger: 'loading the tagger', labels: 'naming the groups',
  pictures: 'reading the pictures', warming: 'warming up the GPU', compiling: 'compiling for the GPU' };   // paw-vdb3.1: the card's one-time probe (MIOpen's cold start: 9-11 s on AMD)
const LONG = new Set(['inference', 'shaft', 'pictures']);   // the passes a long shot waits for: their time left is said too
/** The stages the sidecar counts in thousandths (pawtrack/progress.py STEPS), not in frames: no "831/1000" for them. */
const SHARES = new Set(['inference', 'groups', 'shaft']);
// ponytail: told by the total, so a job of exactly 1000 frames shows no count either
export const countText = ({ done = 0, total = 0, late = false } = {}) => (total && total !== 1000 && !late ? `${done}/${total}` : '');
/** Video frames in one step of the job's count: a scene pass counts thousandths of its spanMs, the other shares no frames. */
export const framesPerStep = (stage, spanMs, frameMs) => (stage === 'inference' ? (frameMs > 0 ? spanMs / frameMs / 1000 : 0) : SHARES.has(stage) ? 0 : 1);
/** paw-mhme: how long each label was on screen during a job. mark(stage) at every progress event (a stage change
 *  starts a new row; '' keeps the current one); text() at the end -> 'start 4.2 s, reading frames 3.1 s, ...' (summed
 *  per stage; 'start' = before the sidecar's first stage: the serve starting, the video opening). */
export function stageClock(now = Date.now()) {
  let cur = 'start', t = now;
  const spent = new Map(), add = (at) => { spent.set(cur, (spent.get(cur) || 0) + at - t); t = at; };
  return {
    mark(stage, at = Date.now()) { if (stage && stage !== cur) { add(at); cur = stage; } },
    text(at = Date.now()) { add(at); return [...spent].map(([k, ms]) => `${STAGE_TEXT[k] || k} ${(ms / 1000).toFixed(1)} s`).join(', '); },
  };
}

/** A job's done count as shown (bars, sweeps, percentages): never all of total, the job ends when its result is in (paw-iyl3).
 *  late (paw-qn8t9): the picture model's look after the last frame counts on top of the frames, so its share of both would run back. */
export const shownDone = (done, total, late = false) => (late ? 0.99 * total : Math.min(done, 0.99 * total));

/**
 * '43 % · 1:20 left' while frames move; before the first frame what the sidecar said it waits for (lastLog: logText) or 'starting the tracker' ('waiting for the GPU' for describe); a stage without frame counts
 * (model load, inference, groups, points) names it after the percentage. A job over several ranges (describe all:
 * range = index, ranges = count) leads with 'scene 3/6' once frames move.
 */
export function progressText(p = {}) {
  const t = stepText(p), { done = 0, range = -1, ranges = 0 } = p;
  return ranges > 1 && range >= 0 && done ? `scene ${range + 1}/${ranges} · ${t}` : t;
}

function stepText({ done = 0, total = 0, startedAt = 0, now = Date.now(), lastLog = '', rate = 0, stage = '', busy = '', late = false } = {}) {
  const st = STAGE_TEXT[stage];
  if (!total || !done) return st || lastLog || (busy === 'describe' ? 'waiting for the GPU' : 'starting the tracker');
  const pct = `${late ? 99 : Math.min(99, Math.floor((100 * done) / total))} %`;   // 100 % only when the job is over (it then shows nothing)
  const soon = (ms) => ms < 500;   // it would read 0:00, and stand there until the rest is in
  if (st) return rate > 0 && LONG.has(stage) && !soon((total - done) / rate) ? `${pct} · ${st} · ${fmtLeft((total - done) / rate)} left` : `${pct} · ${st}`;
  if (done >= total) return `${pct} · finishing`;
  // the mean counts the model load too: on the first frames it said hours
  const left = rate > 0 ? (total - done) / rate : startedAt && now > startedAt && done >= 0.05 * total ? ((now - startedAt) * (total - done)) / done : NaN;
  return soon(left) ? `${pct} · finishing` : Number.isFinite(left) ? `${pct} · ${fmtLeft(left)} left` : pct;
}

/** The tracker's speed while frames move: rate (done per ms, rateStep) and the video's fps -> '42 fps · 1.75× realtime'
 *  ('42 fps' with no fps known), '' while nothing moves. 1.00× tracks as fast as the video plays. */
export function speedText(rate, fps) {
  if (!(rate > 0)) return '';
  const f = rate * 1000, s = `${f >= 10 ? Math.round(f) : f.toFixed(1)} fps`;
  return fps > 0 ? `${s} · ${(f / fps).toFixed(2)}× realtime` : s;
}

/** paw-pg24a: the frames a job has done, where they are, from start t0 (ms). at(t, stage): a pass that names its frames (progress
 *  t_ms: SAM's half before the seed, a buffered scene's two ways from it) is on t; a new stage, or a turn, starts another stretch,
 *  joined to the done frames right beside it. rows(t): every row up to t is out (rows come in time order). -> list(): [[a, b]] */
export function doneWhere(t0) {
  let spans = [], cur = null, last = 0, dir = 0, step = 0, stage = null;
  const put = (a, b) => {
    const s = [a, b], out = [];
    for (const q of spans) if (q !== cur && q[1] >= s[0] && q[0] <= s[1]) { s[0] = Math.min(s[0], q[0]); s[1] = Math.max(s[1], q[1]); } else if (q !== cur) out.push(q);
    spans = [...out, s].sort((x, y) => x[0] - y[0]);
    return s;
  };
  return {
    at(t, st = '') {
      const d = Math.sign(t - last), on = cur && st === stage && (!dir || !d || d === dir);
      if (on) { step = Math.max(step, Math.abs(t - last)); dir ||= d; cur = put(Math.min(cur[0], t), Math.max(cur[1], t)); }
      else {
        const near = spans.flat().filter((x) => Math.abs(x - t) <= 2 * step).sort((x, y) => Math.abs(x - t) - Math.abs(y - t))[0] ?? t;
        cur = null; dir = 0;
        cur = put(Math.min(t, near), Math.max(t, near));
      }
      last = t; stage = st;
    },
    rows(t) { cur = null; last = t; put(Math.min(t0, t), t); },
    list: () => spans,
    get t() { return last; },   // the frame it is on
  };
}

/** ms in words: '30 seconds', '1 minute', '90 seconds', '10 minutes', '2.5 minutes'. */
export function timeWords(ms) {
  const s = Math.round(ms / 1000), m = s / 60, min = s >= 120 || s === 60, n = min ? +m.toFixed(1) : s;
  return `${n} ${min ? 'minute' : 'second'}${n === 1 ? '' : 's'}`;
}

// sidecar.js -- the Tauri seam: one run of the sidecar, events delivered as parsed objects.
import { invoke, Channel } from '@tauri-apps/api/core';
import { parseLine, createBatcher } from './protocol.js';
import { unpackOv } from './runs-file.js';
import { timeWords } from './progress.js';

export const START_TIMEOUT_MS = 180_000;
const DRAIN_MS = 10_000;   // after the process exited: wait this long at most for the channel's {"type":"exit"}

// Rust runs one sidecar at a time: runs queue here, so a run started while the previous one still ends (a
// timeout, a cancel: it stops at its next event, killed after a minute; a caller outside tracking's job chain) waits for it instead of failing.
// paw-shgb: several tabs share the one process. A run carries its owner (a tab's tracking store); a cancel with an owner drops
// only that owner's queued runs and kills the running one only when it is that owner's, so nothing in one tab stops another's job.
// paw-1sa9: each run has an id, sent with sidecar_run and with every cancel of it, so the shell cancels only that run (a
// cancel posted as one run ends cannot reach the next). An older shell ignores the extra argument and cancels whatever runs.
let queue = Promise.resolve(), cancels = 0, running = null, runningId = null;
const newRunId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
const epochs = new WeakMap();   // owner -> its cancels
const epochOf = (o) => (o ? epochs.get(o) || 0 : 0);
const NOBODY = {};
let lastError = null;
/** paw-frhy: the last run that failed, {at, cmd, message}, for Help › Copy bug report (which scrubs it). */
export const lastSidecarError = () => lastError;

/**
 * Runs one request. `onEvent(e)` gets every non-frame event as it arrives (stderr lines come as
 * {type:'log', line}); `onFrames(batch)` gets `frame` events batched once per animation frame.
 * startTimeoutMs: no line at all (log lines count) for this long after the start kills the run and fails it.
 * Resolves {result, error, stderr, canceled}: `result` is the result event, `error` a message if the run
 * failed (error event, bad exit, no result, start timeout).
 */
export function runSidecar(request, opts = {}) {
  const owner = opts.owner ?? null, epoch = cancels, own = epochOf(owner), prev = queue;
  const p = prev.then(() => {
    if (epoch !== cancels || epochOf(owner) !== own) return { result: null, error: null, stderr: '', canceled: true };
    running = owner ?? NOBODY;
    const id = (runningId = newRunId());
    try { opts.onStart?.(); } catch { /* a listener never stops the run */ }
    return runOnce(request, opts, id).finally(() => { running = null; runningId = null; });
  }).then((r) => { if (r?.error) lastError = { at: Date.now(), cmd: String(request?.cmd || ''), message: String(r.error) }; return r; });
  queue = p.then(() => {}, () => {});   // paw-j5fa: not p.catch: that resolves to the run's result and kept it until the next run
  return p;
}

async function runOnce(request, { onEvent = () => {}, onFrames = () => {}, startTimeoutMs = START_TIMEOUT_MS } = {}, run) {
  const batch = createBatcher(onFrames);
  let result = null, errMsg = null, dropped = false, exited, timedOut = false, timer = 0;
  const exitSeen = new Promise((r) => { exited = r; });
  const on_line = new Channel();
  on_line.onmessage = (line) => {
    clearTimeout(timer);
    const e = parseLine(line);
    if (e.type === 'exit') return exited();
    if (e.type === 'frame') { if (e.overlay) e.overlay = unpackOv(e.overlay); batch.push(e); }   // paw-j5fa: points packed as they arrive
    else {
      if (e.type === 'result') { batch.flush(); result = e; }
      else if (e.type === 'error') { errMsg = e.message; dropped = !!e.canceled; }   // paw-0z9: a stop with nothing tracked yet closes as canceled
      onEvent(e);
    }
  };
  if (startTimeoutMs > 0) timer = setTimeout(() => { timedOut = true; invoke('sidecar_cancel', { run }).catch(() => {}); }, startTimeoutMs);
  let exit;
  // paw-txgrc: pack: the frames' points come as bytes (an older sidecar sends its JSON as before)
  try { exit = await invoke('sidecar_run', { request: request?.cmd === 'track' ? { ...request, pack: true } : request, onLine: on_line, run }); }
  catch (e) { return { result: null, error: String(e), stderr: '', canceled: false }; }
  finally { clearTimeout(timer); }
  // channel messages can still be on their way when invoke resolves: drain until the exit line
  if (!result && !errMsg && !exit.canceled) { let t; await Promise.race([exitSeen, new Promise((r) => { t = setTimeout(r, DRAIN_MS); })]); clearTimeout(t); }
  batch.flush();
  const tail = exit.stderr_tail.trim().split(/\r?\n/).slice(-8).join('\n');
  let error = null;
  if (timedOut) error = `The tracker sent nothing for ${timeWords(startTimeoutMs)} after its start, so it was stopped. Try again.\nThe limit is Tracker start timeout in Settings > Tracking.`;
  else if (!exit.canceled && !dropped) {
    if (errMsg) error = errMsg;
    else if (exit.code == null) error = 'The tracker was closed before it finished';
    else if (exit.code !== 0) error = 'The tracker stopped with code ' + exit.code;
    else if (!result) error = 'The tracker finished without a result';
  }
  if (error && tail) error += '\n' + tail;
  const canceled = (exit.canceled || dropped) && !timedOut;
  return { result: canceled ? null : result, error, stderr: tail, canceled };
}

/** paw-0z9: asks owner's running run to stop and close with what it tracked. -> false: it cannot (cancel it). */
export const keepSidecar = (owner) => (running === owner ? invoke('sidecar_keep', { run: runningId }) : Promise.resolve(false));
/** Stops the running sidecar run; runs queued before this call never start. owner: only that owner's (see the top); none: every
 *  run, as before. The cancel names the running run's id; with no run here (a reload's sweep) it names none: the shell's
 *  run, whatever it is, goes. */
export const cancelSidecar = (owner = null) => {
  if (!owner) { cancels++; return invoke('sidecar_cancel', runningId ? { run: runningId } : {}); }
  epochs.set(owner, epochOf(owner) + 1);
  return running === owner ? invoke('sidecar_cancel', { run: runningId }) : Promise.resolve();
};

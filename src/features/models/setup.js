// setup.js -- the first-start screen's facts, pure (test/first-start.test.mjs): what the graphics card that was found can run
// (docs/guide/requirements.md, "Graphics cards"), what the download comes to on the disk, how far all of it is, and how far the
// runtime's unpack is. The shell reports no fraction for the unpack: the bytes that went from the drive's free space are the
// measure (portable.rs unpacks in place).
import { fmtBytes, fmtSpeed } from './logic.js';

const NEW = /\bGTX 16\d\d|\bRTX\b|\bRX [79]\d{3}|\bRadeon.* 7[68]0M\b/i;
const OLD = /\bGTX? \d{3}\b|\bGTX? 10\d\d\b|\bTitan (X|V|Z|Xp|Black)\b|\bMX ?\d{3}\b|\bQuadro [KMP]\d|\bTesla\b|\bRX (Vega|[4-6]\d{2,3})\b|\bVega\b|\bRadeon VII\b|\bR[579] |\bPro W[56]\d{3}\b/i;
const AMD = /\b(AMD|Radeon|FirePro)\b/i;

/** The card, in the page's terms. probe: gpu_probe's answer (null: none came); setting: models.runtime.
 *  -> {kind: 'ok' | 'untested' (a card in neither list: the tracker tries it when it starts) | 'igpu' (a Radeon 780M / 760M: works
 *  on the AMD runtime, which the user picks) | 'old' (named, and no runtime is built for it) | 'none', name, runs: the GPU trackers can
 *  run, small: they run, but Fusion track's defaults do not fit (a card sold as 4 GB; it asks for 3.8 GB and keeps 1 GB free)} */
export function cardOf(probe, setting = '') {
  const is = (kind, name = '') => { const runs = kind === 'ok' || kind === 'untested'; return { kind, name, runs, small: runs && !!name && name === probe.name && probe.vram < 4.8 * 2 ** 30 }; };
  if (!probe) return is('untested');
  // the shell names every card and gives an AMD one its runtime only when that is built for it (gpu.rs rocm_runs)
  if (probe.name && AMD.test(probe.name) && probe.runtime !== 'runtime-rocm' && setting !== 'runtime-rocm') return is('old', probe.name);
  if (probe.name) return is(OLD.test(probe.name) ? 'old' : NEW.test(probe.name) ? 'ok' : 'untested', probe.name);
  const all = [...(probe.adapters || [])].filter((a) => !a.software).sort((a, b) => b.vram - a.vram);
  const apu = all.find((a) => NEW.test(a.name)), name = (apu || all[0])?.name || '';
  if (setting === 'runtime-rocm') return is(apu ? 'ok' : 'untested', name);
  return is(apu ? 'igpu' : 'none', name);
}

/** The words for a card: {title, lines}. */
export function cardWords(card, amd) {
  const title = card.name || (card.kind === 'none' ? 'No graphics card' : 'Graphics card');
  const small = card.small ? ['It has 4 GB of memory or less, so Fusion track needs lower settings. The guide lists them under Out of video memory.'] : [];
  if (card.kind === 'ok') return { title, lines: [`${card.small ? 'The trackers run' : 'Everything runs'} on this card. Its driver must be ${amd ? 'Adrenalin 26.11.2' : '580'} or newer.`, ...small] };
  if (card.kind === 'untested') return { title, lines: ['Pawscript tests this card when it starts. If the trackers cannot use it, the status bar says so.', ...small] };
  if (card.kind === 'igpu') return { title, lines: ['Everything runs on this chip with the AMD runtime. Without it the main trackers stay off. Its driver must be Adrenalin 26.11.2 or newer.'] };
  return { title, lines: [
    `${card.kind === 'old' ? 'The main trackers do not run on this card.' : 'The main trackers need an NVIDIA or AMD card.'} The rest works without one: playing, editing, finding the shots, Flow track over the whole video, review, publishing and devices.`,
    'Fusion track, mask tracking, Suggest and Describe stay off. Their models are left out, so the download is smaller.',
  ] };
}

/** What a runtime takes on the disk once it is unpacked, ffmpeg.exe and ffprobe.exe with it (measured 2026-12-25: 0.2.1's CUDA
 *  runtime, the rig's ROCm one). ponytail: by hand; the manifest could carry it if the runtimes start to change size often. */
export const UNPACKED = { runtime: globalThis.__PAW_OS__ === 'linux' ? 5.2e9 : 3.95e9, 'runtime-rocm': 8.3e9 };

/** rows: [{id, runtime (bool), bytes (still to fetch), whole (with what an earlier try left)}] -> {bytes, whole, disk (what it takes in
 *  the end), room (the free space the setup needs: a runtime's zip lies beside what it unpacks to)} */
export function sizes(rows) {
  let bytes = 0, whole = 0, disk = 0, room = 0;
  for (const r of rows) {
    const un = r.runtime ? UNPACKED[r.id] || r.whole * 2 : 0;
    bytes += r.bytes; whole += r.whole;
    disk += un || r.whole; room += r.bytes + un;
  }
  return { bytes, whole, disk, room };
}

/** How far the whole download is. total: its bytes (sizes' whole when it started); left: the bytes of the picked rows but the one under way; job:
 *  models.job. -> {done, total, frac, words: '1.9 GB of 5.4 GB · 48.2 MB/s · 1:12 left'}; rate: the last one known, for the
 *  moment a next file starts. */
export function overall(total, left, job, rate = 0) {
  const togo = left + (job ? Math.max(0, (job.total || 0) - (job.done || 0)) : 0);
  const done = Math.max(0, Math.min(total, total - togo)), r = job?.rate || rate;
  const speed = fmtSpeed({ rate: r, left: r > 0 && (job?.left != null || rate > 0) ? (togo * 1000) / r : null });
  return { done, total, frac: total > 0 ? done / total : 0, rate: r, words: `${fmtBytes(done)} of ${fmtBytes(total)}${speed ? ` · ${speed}` : ''}` };
}

/** The unpack's meter, fed each look at the setup: step(what, free) -> {frac (null: nothing to measure by), words}. The free space it
 *  counts from is the most ever seen (an update deletes the runtime before it first), and the bar never goes back. */
export function unpackMeter() {
  let top = null, frac = null, words = '';
  return (what, free) => {
    const size = UNPACKED[what];
    if (!size || free == null) return { frac, words };
    top = Math.max(top ?? free, free);
    const now = Math.min(0.98, (top - free) / size);
    if (now >= (frac ?? 0)) { frac = now; words = `${fmtBytes(Math.min(top - free, size))} of about ${fmtBytes(size)}`; }
    return { frac, words };
  };
}

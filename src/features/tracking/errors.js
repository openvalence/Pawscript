// errors.js -- what the tracker's own errors say to a person, one place: every job's error goes through explain() (jobs-store.js
// job). The raw text stays in Help > Copy bug report (lib/sidecar.js lastSidecarError).
/** The drivers the packed runtimes need (docs/guide/requirements.md, Graphics cards). */
const NVIDIA_MIN = 580, AMD_MIN = '26.11.2';
/** Cards the runtimes have no kernels for, by name: a driver does not help them. */
const TOO_OLD = /\bGTX\s*([4-9]\d\d|10\d\d)(?!\d)|\bGT\s*\d|\bTITAN (V|X|Xp)\b|\bRX\s*(\d{3}|[56]\d{3})(?!\d)|\bW[56]\d{3}|\bVega\b|\bRadeon VII\b|\bQuadro [KMP]\d/i;
/** '32.0.15.6636' (Windows' version of an NVIDIA driver) -> 566.36, 0 = not known. */
const nvidiaDriver = (v) => { const p = String(v || '').split('.'); return p.length === 4 ? +(p[2] + p[3].padStart(4, '0')).slice(-5) / 100 : 0; };
const cardName = (n) => String(n || '').replace(/\((TM|R)\)/gi, '').replace(/^(NVIDIA|AMD)\s+(GeForce\s+)?/i, '');

/** The tracker found no card it can use (list.gpu state 'none'): what Windows says is there tells an old driver, an old card and
 *  another card's runtime from no card at all. probe: the shell's gpu_probe; runtime: the one in use ('' = not known). */
function noCard(probe, runtime) {
  const apu = !probe?.name && probe?.adapters?.find((a) => /\b7[68]0M\b/.test(a.name));   // gpu.rs picks no runtime for it, but the AMD one runs on it
  if (apu) probe = { ...apu, runtime: 'runtime-rocm' };
  if (!probe?.name) return 'No graphics card the trackers can use was found.';
  const card = `graphics card (${cardName(probe.name)})`, amd = probe.runtime === 'runtime-rocm', have = amd ? 0 : nvidiaDriver(probe.driver);
  if (TOO_OLD.test(probe.name)) return `This ${card} is too old for the trackers.`;
  if (!amd && /\b(AMD|Radeon)\b/i.test(probe.name)) return `The trackers do not run on this ${card}. They need a Radeon RX 7000 or RX 9000, or an NVIDIA GTX 16 or RTX card.`;   // gpu.rs: no runtime for it
  if (runtime && runtime !== probe.runtime) return `This ${card} needs the ${amd ? 'AMD (ROCm)' : 'NVIDIA (CUDA)'} runtime, and another one is in use. Change it in Settings > Models.`;
  if (have >= NVIDIA_MIN) return `The trackers cannot use this ${card}, although its driver (${have.toFixed(2)}) is new enough. Restart the PC, then Pawscript.`;
  const need = amd ? `AMD Adrenalin ${AMD_MIN}` : `NVIDIA driver ${NVIDIA_MIN}`;
  return `The driver of this ${card} is too old${have ? ` (${have.toFixed(2)})` : ' or not working'}. Install ${need} or newer, then restart the PC.`;
}
/** paw-k97q: why the GPU trackers are off, from the sidecar's `list.gpu` (v4.56) and what Windows found, and what to do; '' when
 *  the GPU is fine or the sidecar is older. */
export function gpuWhy(gpu, { probe = null, runtime = '' } = {}) {
  if (gpu?.state === 'unsupported') return `This graphics card (${cardName(gpu.name) || 'not named'}) is ${gpu.reason === 'old' ? 'too old for this build' : 'not supported by this build yet'}.`;
  if (gpu?.state === 'none' && gpu.reason === 'torch') {   // paw-1dt4: torch did not load (a DLL: no VC++ runtime, antivirus)
    const why = String(gpu.probe || '').replace(/^\w+:\s*/, '').slice(0, 120);
    return `The tracker's PyTorch could not load${why ? ` (${why})` : ''}. Install the Microsoft Visual C++ Redistributable or check your antivirus quarantine, then restart Pawscript.`;
  }
  return gpu?.state === 'none' ? noCard(probe, runtime) : '';
}
/** The same with what is off, for the panel and the status bar. */
export function gpuNote(gpu, found) { const w = gpuWhy(gpu, found); return w && `${w} Trackers that need a GPU are off; the CPU trackers still work.`; }

const MODELS = { label: 'Models…', command: 'models.open' };

/** The callers that stop asking after it look for these words too (throb-mask.js PERMANENT, labeling/workspace.svelte.js). */
const CARD = 'This job needs an NVIDIA or AMD graphics card that the trackers can use';
/** What still helps a job refused for memory (vram.py cap): its own text names settings that are at that value already, and calls what
 *  is left after the 1 GB it keeps free "free". need, room: GB; q: the job's request. */
function memory(need, room, q) {
  // Model input size does not help: Auto takes 512 only where it fits (tapnext_points.py auto_size). SAM asks for 3 GB at every size
  const or = q?.tracker === 'tapnext_points' && !(q.params?.chunk <= 4) ? ', or set Frames per forward call to 4 in the cog beside Fusion track' : '';
  return `This needs about ${need} GB of graphics memory, and only ${room} GB can be used now. Close other programs that use the graphics card${or}, then try again`;
}
/** [what the raw text's first line looks like, its words (from the match, the job's request and the lines under it), the toast's button]. */
const KNOWN = [
  // a loader that would fetch its file: the packed Python never goes online (dev/share/sitecustomize.py)
  [/never goes online; blocked a connection|urlopen error/i, () => 'A model file is missing. Download the model in Settings > Models, then try again', MODELS],
  // torch and safetensors on a broken file. Settings > Models calls a file of the right size Installed until it is verified
  [/PytorchStreamReader|failed finding central directory|invalid load key|unexpected EOF|UnpicklingError|Ran out of input|SafetensorError|checkpoint file is corrupted/i,
    () => 'A model file is damaged. Press Verify files in Settings > Models, then Re-download at the one it marks', { label: 'Verify files', command: 'models.verify' }],
  [/This needs about ([\d.]+) GB of graphics memory and only ([\d.]+) GB is free/, (m, q) => memory(m[1], m[2], q)],
  // the process ended by itself (lib/sidecar.js): a crash, an antivirus. The next job starts a new one; what it printed last stays under the line
  [/^The tracker (?:was closed before it finished|stopped with code|finished without a result)/, (m, q, rest) => 'The tracker stopped unexpectedly. Try again, it starts by itself. If it stops again, restart Pawscript' + rest],
  // describe, suggest_groups, seed_train ...: no CPU path (cli.py)
  [/needs a CUDA GPU/, () => CARD],
  [/segment needs SAM 2/, () => 'SAM needs its model from Settings > Models and a supported graphics card'],
];

/** raw: a job's error; request: what it was asked. -> {text, action: {label, command} | null}; an unknown error as it is. */
export function explain(raw, request = null) {
  const s = String(raw ?? ''), head = s.split(/\r?\n/)[0];   // not the lines under it: what the process printed before
  for (const [re, say, action] of KNOWN) { const m = re.exec(head), text = m && say(m, request, s.slice(head.length)); if (text) return { text, action: action || null }; }
  return { text: s, action: null };
}

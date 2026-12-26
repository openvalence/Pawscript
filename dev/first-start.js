// dev/first-start.js -- the whole first start in a plain browser, on a stand-in for the shell: the setup, the first-start page, and
// then the app. A new profile answers the setup's questions; &used: one of 0.3.0, which is asked what is new (&late). dev/first-start.html?state=<one of STATES>; &theme=light. The screens are the real ones
// (src/app/setup-screen.js, src/features/models/first-start.js); only what the shell answers is made up. &speed=: bytes a tick, so a test runs
// through the download in seconds. Pictures of every state: node dev/first-start-look.mjs <folder>.
import '../src/ui/kit/theme.css';
import '../src/style.css';
import { mount } from 'svelte';
import Shell from '../src/app/Shell.svelte';
import { bootApp } from '../src/app/boot.js';
import { setupDone, screenGone } from '../src/app/setup-screen.js';
import { firstStartDone } from '../src/features/models/first-start.js';
import { EMBEDDED } from '../src/features/models/store.svelte.js';
import { trackInputModality } from '../src/ui/kit/focus.js';
import { mockBackend } from './mock-app.js';

trackInputModality();

const GB = 1e9, q = new URLSearchParams(location.search), state = q.get('state') || 'fresh', speed = +(q.get('speed') || 12e6);
const card = (vendor, name, vram) => ({ vendor, name, vram, software: false });
const NV = { adapters: [card(0x10de, 'NVIDIA GeForce RTX 4070', 12 * GB)], runtime: 'runtime', name: 'NVIDIA GeForce RTX 4070', vram: 12 * GB };
const AMD = { adapters: [card(0x1002, 'AMD Radeon RX 9070 XT', 16 * GB)], runtime: 'runtime-rocm', name: 'AMD Radeon RX 9070 XT', vram: 16 * GB };
const ofCard = {
  amd: AMD,
  nocard: { adapters: [card(0x8086, 'Intel(R) UHD Graphics 770', 0.1 * GB)], runtime: 'runtime', name: null, vram: 0 },
  oldcard: { adapters: [card(0x10de, 'NVIDIA GeForce GTX 1070', 8 * GB)], runtime: 'runtime', name: 'NVIDIA GeForce GTX 1070', vram: 8 * GB },
  igpu: { adapters: [card(0x1002, 'AMD Radeon 780M Graphics', 0.5 * GB)], runtime: 'runtime', name: null, vram: 0 },
  card4gb: { adapters: [card(0x10de, 'NVIDIA GeForce GTX 1650', 4.16 * GB)], runtime: 'runtime', name: 'NVIDIA GeForce GTX 1650', vram: 4.16 * GB },
  otheramd: { adapters: [card(0x1002, 'AMD Radeon(TM) 890M Graphics', 8 * GB)], runtime: 'runtime', name: 'AMD Radeon(TM) 890M Graphics', vram: 8 * GB },
  untested: { adapters: [card(0x10de, 'NVIDIA T1000', 4.3 * GB)], runtime: 'runtime', name: 'NVIDIA T1000', vram: 4.3 * GB },
};
export const STATES = ['fresh', 'amd', 'nocard', 'oldcard', 'igpu', 'card4gb', 'otheramd', 'untested', 'models', 'older', 'tight', 'downloading', 'stopped', 'broken', 'offline', 'unpacking', 'refused', 'ready'];

const files = EMBEDDED.models.flatMap((m) => m.files), disk = {};   // path -> {exists, bytes, part}
const have = { python: ['models', 'ready'].includes(state), zip: false, stamp: null };
if (state === 'models') have.stamp = EMBEDDED.models.find((m) => m.id === 'runtime').version;
if (state === 'ready') have.stamp = EMBEDDED.models.find((m) => m.id === 'runtime').version;
if (state === 'ready') for (const f of files) disk[f.path] = { exists: true, bytes: f.bytes, part: 0 };
if (state === 'older') { have.python = true; have.stamp = 'runtime 2026-11-18'; for (const m of EMBEDDED.models) if (m.required && m.kind !== 'runtime') for (const f of m.files) disk[f.path] = { exists: true, bytes: f.bytes, part: 0 }; }
let setup = { state: 'ready' }, room = state === 'tight' ? 6.1 * GB : 412 * GB, stop = false;
if (state === 'refused') setup = { state: 'refused', message: 'Copy this folder to your own drive first: C:\\Users\\me\\OneDrive\\Pawscript is inside OneDrive, which would upload 7 GB and lock its files. Move the Pawscript folder somewhere else on this PC, for example C:\\Pawscript, then start it again.' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function unpack(id = 'runtime') {
  setup = { state: 'unpacking', what: id };
  const n = state === 'unpacking' ? 400 : 12;   // a real one takes about a minute
  for (let i = 0; i < n; i++) { await wait(150); room -= (id === 'runtime' ? 3.95 : 8.3) * GB / n; }
  setup = { state: 'unpacking', what: 'code' };
  await wait(80);
  Object.assign(have, { python: true, zip: false, stamp: EMBEDDED.models.find((m) => m.id === id).version });
  setup = { state: 'ready' };
}
if (state === 'unpacking') unpack();
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const backend = Object.assign(mockBackend(), {
  modelsInfo: async () => ({ defaultDir: 'C:\\Pawscript\\trackers', exists: false, free: room, envUrl: null, fake: false }),
  runtimeStatus: async () => ({ portable: true, packaged: true, dir: 'C:\\Pawscript', runtimes: ['runtime', 'runtime-rocm'].map((id) => ({ id, installed: id === 'runtime' ? have.stamp : null, python: id === 'runtime' && have.python, zip: id === 'runtime' && have.zip })) }),
  modelsScan: async (dir, paths) => paths.map((path) => ({ path, exists: false, bytes: 0, part: 0, ...disk[path] })),
  gpuProbe: async () => ofCard[state] || NV,
  appPaths: async () => (globalThis.__PAW_OS__ === 'linux' ? { data_dir: '/home/you/.local/share/app.pawscript', library: '/home/you/.local/share/Pawscript/Library' } : { data_dir: 'C:\\Users\\you\\AppData\\Roaming\\app.pawscript', library: 'C:\\Users\\you\\AppData\\Local\\Pawscript\\Library' }),
  fileFingerprint: async () => ({ size: 1, fingerprint: 'q1-1-c0ffee00' }),
  portableStatus: async () => ({ ...setup, packaged: true }),
  runtimeUnpack: async () => { unpack(); },
  modelsCancel: async () => { stop = true; },
  modelsChanged: async () => {},
  modelsDownload: async (id, base, dir, list, on) => {
    stop = false;
    const total = list.reduce((n, f) => n + f.bytes, 0);
    let done = 0;
    for (const f of list) {
      let have1 = disk[f.path]?.part || 0;
      while (have1 < f.bytes) {
        await wait(50);
        have1 = Math.min(f.bytes, have1 + speed * (0.8 + 0.4 * Math.random()));
        disk[f.path] = { exists: false, bytes: 0, part: have1 }; room -= speed;
        on({ file: f.path, done: done + have1, total });
        if (stop) fail('canceled', 'canceled');
        if (state === 'broken' && have1 > f.bytes * 0.02) { disk[f.path] = null; fail('hash_mismatch', `${f.path} did not check out (${f.bytes} bytes, SHA-256 9f0c...; the manifest says ${f.bytes} bytes, ${f.sha256.slice(0, 8)}...): it was deleted, Download again`); }
        if (state === 'offline') fail('offline', 'No connection to dl.openvalence.org: check the network, then try again');
      }
      done += f.bytes;
      disk[f.path] = { exists: true, bytes: f.bytes, part: 0 };
      if (f.path === 'runtime.zip') have.zip = true;
    }
  },
});
backend.files.set('C:\\Users\\you\\Videos\\desktop.ini', '');   // so the Videos folder is there: the tour copies its clip into it
if (state === 'downloading' || state === 'stopped') {   // 40 % of it is here: the runtime, but for its last megabytes
  const rt = files.find((f) => f.path === 'runtime.zip');
  disk[rt.path] = { exists: false, bytes: 0, part: rt.bytes * 0.9 };
}
const mem = { 'pawscript.settings': JSON.stringify({ ...(q.get('theme') ? { 'ui.theme': q.get('theme'), 'onboard.asked': '' } : {}), ...(state === 'older' || q.has('used') ? { 'models.setupDone': true, 'onboard.hints': true, 'onboard.asked': null } : {}) }) };
const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
if (q.get('theme')) document.documentElement.dataset.theme = q.get('theme');   // as main.js does with the theme of the last run
window.mem = mem;
const first = await setupDone(async () => ({ ...setup, packaged: true }), undefined, undefined, async () => room) && await firstStartDone({ backend, storage });
if (first) {
  const app = bootApp({ backend, storage });
  mount(Shell, { target: document.getElementById('app'), props: { app } });
  screenGone();
  if (typeof first === 'string') app.commands.run(first);
  if (q.has('late')) (await import('../src/features/onboard/questions.svelte.js')).setup.late = true;   // as App.svelte, once the tabs are back
  Object.defineProperty(window, 'app', { get: () => app.tabs.current, configurable: true });
}

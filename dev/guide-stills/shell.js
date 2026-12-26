// dev/guide-stills/shell.js -- the whole app for dev/guide-stills.mjs, as dev/shell.js, on the mock backend. window.__stills (set by
// the machine before the page loads) says which path plays which file, and what the sample's files were hashed to.
import '../../src/ui/kit/theme.css';
import '../../src/style.css';
import { mount } from 'svelte';
import Shell from '../../src/app/Shell.svelte';
import { bootApp } from '../../src/app/boot.js';
import { mockBackend } from '../mock-app.js';
import trackers from './trackers.json';

const S = window.__stills, key = (p) => String(p).replace(/\\/g, '/').toLowerCase(), blobs = new Map();
const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(16).padStart(8, '0'); };
const be = mockBackend({ hash: (t) => (t.length === S.fun.length ? S.fun.sha : fnv(t)) });
/** The address of a file the app wants to show: one of the clips on the disk, else what is stored under that path. */
S.url = (p) => {
  const u = S.media[key(p)]?.url, b = be.files.get(p);
  if (u || !(b instanceof Uint8Array)) return u ?? p;
  if (!blobs.has(p)) blobs.set(p, URL.createObjectURL(new Blob([b])));
  return blobs.get(p);
};
be.mediaUrl = S.url;
const over = (name, f) => { const was = be[name]?.bind(be); be[name] = (...a) => f(was, ...a); };
over('fileFingerprint', (was, p) => (S.media[key(p)] ? { size: S.media[key(p)].size, fingerprint: S.media[key(p)].fingerprint } : was(p)));
over('stat', async (was, p) => { const m = S.media[key(p)], st = await was(p); return m && st.exists ? { ...st, size: m.size ?? st.size, mtime_ms: S.now } : st; });
over('writeBytes', (was, p, x) => (/\.(pawproj|json|funscript)$/.test(p) ? be.writeText(p, new TextDecoder().decode(x)) : was(p, x)));
over('sidecar', (was, r) => (r.cmd === 'list' ? { result: trackers, error: null, canceled: false } : was(r)));
over('mediaProbe', async (was, p) => {
  const m = S.media[key(p)]?.probe;
  return m ? { duration_ms: m.durationMs, has_audio: !!m.hasAudio, video: { width: m.width ?? m.w, height: m.height ?? m.h, fps: m.fps, fps_rational: { num: m.fps, den: 1 }, frame_count: Math.round((m.durationMs * m.fps) / 1000), is_vfr: false } } : was(p);
});
be.appPaths = async () => ({ config_dir: 'C:\\Users\\you\\AppData\\Roaming\\app.pawscript', data_dir: 'C:\\Users\\you\\AppData\\Roaming\\app.pawscript', cache_dir: 'C:\\Users\\you\\AppData\\Local\\app.pawscript' });

const app = bootApp({ backend: be, storage: null });
app.settings.set('onboard.hints', false);
mount(Shell, { target: document.getElementById('app'), props: { app } });
Object.defineProperty(window, 'app', { get: () => app.tabs.current, configurable: true });

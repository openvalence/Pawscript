// main.js -- the entry: only the splash, so it shows while everything else loads (start.js: the app). It goes once a screen is drawn
// under it: the app, the one-time setup or the first downloads.
import './ui/kit/theme.css';
import { mount, unmount } from 'svelte';
import Splash from './app/Splash.svelte';

// the theme of the last run (core-commands.js applyLook), before the settings are read: a light profile starts light
try { const t = localStorage.getItem('pawscript.theme'); if (t) document.documentElement.setAttribute('data-theme', t); } catch { /* no storage: dark */ }
const app = document.getElementById('app'), host = document.body.appendChild(document.createElement('div'));
host.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
let step = 0;
const splash = mount(Splash, { target: host, props: { progress: () => step / 3 } });
const gone = () => { if (host.isConnected) { host.remove(); unmount(splash); } };
new MutationObserver((_, seen) => {
  if (!app.childElementCount) return;
  seen.disconnect();
  step = 3;
  requestAnimationFrame(() => requestAnimationFrame(gone));   // the screen is painted once by then
}).observe(app, { childList: true });
import('./start.js').then(({ start }) => { step = 1; return start(() => { step = 2; }); }).catch((e) => { gone(); throw e; });

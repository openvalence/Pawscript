// guide.js -- the guide in memory: read at the first F1 or when its panel opens, never before (index.js has what it knows).
import { Guide } from './index.js';

let loading = null, ready = null, files = {}, regions = {};

/** -> the Guide (index.js) */
export function loadGuide() {
  return loading ??= import('./pages.js').then((m) => {
    files = m.FILES; regions = m.REGIONS;
    const g = new Guide();
    for (const [id, src] of Object.entries(m.TEXT)) g.add(id, src);
    return (ready = g);
  }).catch((e) => { loading = null; throw e; });
}
/** the Guide, or null while it is not read yet */
export const guideNow = () => ready;

/** the address of a picture or film of the guide ('img/window.png'); null: not there (its alt text stands in) */
export const fileOf = (src) => files[src] ?? null;
/** a film of the guide, as an address that can seek: the app's own protocol serves a file only from its start, and a loop goes back.
 *  ponytail: each film seen stays in memory (150 KB to 1.5 MB each); drop the oldest if the guide gets many more. */
export function filmOf(src) {
  const url = files[src];
  if (!url) return Promise.resolve(null);
  return films[src] ??= fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => URL.createObjectURL(b)).catch(() => url);
}
const films = {};
/** src -> width / height of the pictures and films seen so far: the next time their place is kept until they are read */
export const shapes = {};
/** the points to hover of a picture: [{ n, label, box }], or null */
export const regionsOf = (src) => regions[src.replace(/\.\w+$/, '')]?.regions ?? null;

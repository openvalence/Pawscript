// pages.js -- docs/guide as the app ships it: the text, the pictures and films, the points to hover. A chunk of its own,
// loaded by guide.js when the help is first asked for, so start-up and memory do not grow without it. Nothing is fetched
// from the internet.
const of = (glob, cut) => Object.fromEntries(Object.entries(glob).map(([p, v]) => [p.replace('/docs/guide/', '').replace(cut, ''), v]));
/** { tracking: '# Tracking ..' } */
export const TEXT = of(import.meta.glob('/docs/guide/*.md', { query: '?raw', import: 'default', eager: true }), /\.md$/);
/** { 'img/window.png': url } */
export const FILES = of(import.meta.glob('/docs/guide/img/*.{png,webp,jpg,svg,mp4}', { query: '?url', import: 'default', eager: true }), '');
/** { 'img/window': { size, regions: [{ n, label, box: [x, y, w, h] }] } } */
export const REGIONS = of(import.meta.glob('/docs/guide/img/*.json', { import: 'default', eager: true }), /\.json$/);

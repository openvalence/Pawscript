// films.js -- the short films of the guide (docs/guide/img, made by script: loop-<name>.mp4 with its poster loop-<name>.webp), bundled
// for the first-start screen. A film that is not there yet has no address, and Film.svelte shows a quiet plate in its place.
const FILES = import.meta.glob('/docs/guide/img/loop-{detect,flow,paint,track,publish}.{mp4,webp}', { query: '?url', import: 'default', eager: true });

/** -> {video, poster}, each an address or undefined. */
export const filmOf = (name) => ({ video: FILES[`/docs/guide/img/${name}.mp4`], poster: FILES[`/docs/guide/img/${name}.webp`] });

/** How the work goes, in the order it is done. */
export const STEPS = [
  { film: 'loop-detect', name: 'Shots', text: 'Detect finds the cuts and divides the video into shots.' },
  { film: 'loop-flow', name: 'Flow', text: 'Flow track makes a first script of the whole video. There is nothing to paint.' },
  { film: 'loop-paint', name: 'Paint', text: 'For a closer script, paint two or three parts on one frame of a shot.' },
  { film: 'loop-track', name: 'Fusion', text: 'Fusion track follows the painted parts and turns their motion into the stroke.' },
  { film: 'loop-publish', name: 'Publish', text: 'Play it, correct it and shape it. Publish writes the .funscript beside the video.' },
];

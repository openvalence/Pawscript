<script>
  // The project's character cards (the Scenes tab's Shots panel): CharacterCards on the project's roster, guesses from Describe's tags,
  // the eyedropper and From paint on the video frame on screen. State: roster.svelte.js (app.doc.roster, undoable).
  import CharacterCards from './CharacterCards.svelte';
  import { rosterOf, maskOf, maskSize, decodeMask, TAXONOMY } from './groups.js';
  import { allGuesses, pooled, circleMedian, fromPaint, regionsOf, withSlot, slotOf, slotName, EYE } from './cards.js';
  import { swapRecord } from './cardlog.js';
  import { projectId } from '../../app/fixlog.js';
  import { rosterFor } from './roster.svelte.js';
  import { trackingFor } from './tracking.svelte.js';
  import { createFrames } from './frames.js';
  import { onDestroy } from 'svelte';

  let { app } = $props();
  // svelte-ignore state_referenced_locally
  const R = rosterFor(app), tr = trackingFor(app);   // app never changes for a mounted panel
  const groups = $derived((app.doc?.shots || []).flatMap((s) => s.groups || []));
  const guesses = $derived(allGuesses({ roster: rosterOf(groups, R.added), cards: R.cards, swaps: R.swaps, scores: pooled(tr.scenes.map((s) => s.describe)) }));
  // the displayed <video> may not be read (asset protocol: its canvas is tainted): frames.js decodes the same frame readably
  let reader = null, readerUrl = '';
  onDestroy(() => reader?.dispose?.());
  /** The video frame on screen {img: {w, h, data}, box} (null: none, or not readable). */
  async function frame() {
    const v = document.querySelector('video');
    if (!v?.videoWidth) return null;
    if (readerUrl !== v.currentSrc) { reader?.dispose?.(); reader = createFrames({ url: (readerUrl = v.currentSrc), player: app.player, maxH: Math.min(720, v.videoHeight), max: 2, workers: 1 }); }
    const bmp = await reader.get(app.player.timeMs).catch(() => null);
    if (!bmp?.width) return null;
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    return { img: { w: c.width, h: c.height, data: g.getImageData(0, 0, c.width, c.height).data }, box: v.getBoundingClientRect() };
  }
  /** The eyedropper on the video: the next click samples the median inside the circle (Shift+click: adds), Esc cancels. */
  async function pick() {
    const f = await frame();
    if (!f) { app.toast?.('No frame on screen', 'quiet'); return null; }
    app.toast?.('Click the video to sample (Shift adds, Esc cancels)', 'quiet');
    return new Promise((done) => {
      // ponytail: maps through the video's bounding box (no rotation or flip); the paint tool's eyedropper uses the view matrix
      const off = () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); document.body.classList.remove('k-picking'); };
      const down = (e) => {
        if (e.clientX < f.box.left || e.clientX > f.box.right || e.clientY < f.box.top || e.clientY > f.box.bottom) return;
        e.preventDefault(); e.stopPropagation(); off();
        done({ lab: circleMedian(f.img, (e.clientX - f.box.left) / f.box.width, (e.clientY - f.box.top) / f.box.height, app.settings?.get?.('cards.eyedropper', EYE.def) ?? EYE.def), add: e.shiftKey });
      };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); off(); done(null); } };
      window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true);
      document.body.classList.add('k-picking');
    });
  }
  /** From paint: the slots from this character's painted regions on the current shot and the frame on screen (empty slots only; the shot's
   *  Describe tags tell clothing). */
  async function fill(w) {
    const f = await frame(), s = tr.scenes[tr.currentScene];
    if (!f || !s?.groups?.length) { app.toast?.(f ? 'Nothing painted on this shot' : 'No frame on screen', 'quiet'); return; }
    const got = fromPaint(f.img, regionsOf(s.groups, w, maskSize(f.img.w / f.img.h), maskOf, decodeMask), R.card(w), s.describe ? pooled([s.describe]) : null);
    let c = R.card(w);
    const put = Object.keys(got).filter((x) => slotOf(c, x) === undefined);
    for (const x of put) { const { score: _s, by: _b, ...v } = got[x]; c = withSlot(c, x, v); }   // eslint-disable-line no-unused-vars
    R.setCard(w, c, 'Card: from paint');
    app.toast?.(put.length ? `${put.map((x) => got[x].name || slotName(x)).join(', ')} from paint` : Object.keys(got).length ? 'Every slot it found is already set' : 'No painted region to read', 'quiet');
  }
  const onswap = (w, level) => app.fixes?.cardRecord?.(swapRecord({ key: `${projectId(app.doc.media)}:${tr.currentScene + 1}`, taxonomy: TAXONOMY, who: w, level }));
</script>

<CharacterCards store={R} {groups} {guesses} {pick} {fill} {onswap} />

<style>
  :global(body.k-picking), :global(body.k-picking *) { cursor: crosshair !important; }
</style>

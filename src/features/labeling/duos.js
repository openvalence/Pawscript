// duos.js -- "skip solo" in the labeling workspace (paw-9p1h; owner ruling 2026-11-21): the pure side. A count guess per picture from the Hydra tagger's scores
// (sidecar `tag_image`, PROTOCOL v4.40), the tiered order, and the lazy queue's pause / cancel rule. Nothing here touches the app.

/** Tiers, best first: exactly two characters, then other multi-character pictures, then solo, then not looked at (or no idea). */
export const TIERS = { duo: 0, multi: 1, solo: 2, unknown: 3 };
const MIN = 0.35;   // below this the tagger has no opinion on the count (or a penetration / toy / tentacle tag)
/** A solo picture with one of these is worth painting: a toy or a tentacle is in play (Hydra tags, checked in its label list). */
export const PEN_TAGS = ['penetration', 'anal_penetration', 'vaginal_penetration', 'oral_penetration', 'double_penetration', 'cloacal_penetration',
  'dildo_insertion', 'sex_toy_insertion', 'object_insertion', 'tentacle_penetration'];
/** What is in play, for the offer of a Toy 1 / Tentacle 1 on a solo picture with penetration. */
export const EXTRA_TAGS = { toy: ['dildo', 'sex_toy', 'strapon', 'vibrator', 'buttplug', 'dildo_insertion', 'sex_toy_insertion', 'dildo_in_ass', 'sex_toy_in_ass'],
  tentacle: ['tentacles', 'tentacle_sex', 'tentacle_penetration', 'tentacle_in_ass', 'tentacle_in_mouth'] };

/** scores: {tag: p} from tag_image -> {count: 'duo' | 'trio' | 'group' | 'solo' | 'unknown', conf, tags: [the few tags used], pen: a
 *  penetration tag passed, extra?: {kind: 'toy' | 'tentacle', conf}}. The count tags decide; a gender pairing (male/female ...) only tips
 *  an undecided picture towards a duo when no count tag claims solo. */
export function countGuess(scores) {
  const s = scores || {}, p = (t) => (Number.isFinite(s[t]) ? s[t] : 0);
  const counts = ['solo', 'duo', 'trio', 'group'].map((t) => [t, p(t)]).sort((a, b) => b[1] - a[1]);
  const pair = Object.keys(s).filter((t) => t.includes('/')).sort((a, b) => p(b) - p(a))[0];
  let [count, conf] = counts[0];
  if (conf < MIN) {
    if (pair && p(pair) >= 0.5 && p('solo') < MIN) { count = 'duo'; conf = p(pair) * 0.8; } else { count = 'unknown'; conf = counts[0][1]; }
  }
  const used = [...counts.filter(([, v]) => v >= 0.1).map(([t]) => t), ...(count === 'duo' && pair ? [pair] : [])];
  const best = (ts) => Math.max(0, ...ts.map(p)), pen = best(PEN_TAGS) >= MIN;
  const ex = Object.entries(EXTRA_TAGS).map(([kind, ts]) => [kind, best(ts)]).sort((a, b) => b[1] - a[1])[0];
  return { count, conf: Math.round(conf * 1000) / 1000, tags: used, pen, ...(ex[1] >= MIN ? { extra: { kind: ex[0], conf: Math.round(ex[1] * 1000) / 1000 } } : {}) };
}
/** Worth painting: not solo (duo, trio, group), or solo with penetration (a toy or a tentacle is in play). Unknown: not decided. */
export const worth = (g) => !!g && (['duo', 'trio', 'group'].includes(g.count) || (g.count === 'solo' && !!g.pen));
/** Skipped by Next while Skip solo is on: a picture guessed solo with no penetration (never one not looked at). */
export const skippable = (g) => g?.count === 'solo' && !g.pen;

/** The tier of a guess (undefined: not looked at yet). */
export const tierOf = (g) => (!g ? TIERS.unknown : g.count === 'duo' ? TIERS.duo : worth(g) ? TIERS.multi : g.count === 'solo' ? TIERS.solo : TIERS.unknown);

/** The order `base` (the shuffled / by-name order) with duos first, but ONLY AHEAD: the first `head` images (the one on screen and everything
 *  before it) stay exactly where they are; the rest are stable-sorted by tier (inside a tier the base order). guesses: Map key -> guess.
 *  `base` is the whole list in its own order; `current` is what the list is now (its first `head` entries are the pinned ones).
 *  -> a new array of the same images. Pure, stable. */
export function arrangeAhead(base, current, head, guesses, on = true) {
  const pinned = (current || []).slice(0, Math.max(0, head)), seen = new Set(pinned.map((im) => im.key));
  const tail = base.filter((im) => !seen.has(im.key));
  if (!on) return [...pinned, ...tail];
  const idx = new Map(tail.map((im, i) => [im.key, i]));
  return [...pinned, ...tail.slice().sort((a, b) => tierOf(guesses.get(a.key)) - tierOf(guesses.get(b.key)) || idx.get(a.key) - idx.get(b.key))];
}

/** Which pictures to look at next: up to `n` untagged ones after `index` (then, when the end is reached, nothing: the ones passed are not worth the GPU),
 *  skipping the ones already guessed, being asked or that failed. */
export function pickAhead(images, index, guesses, busyKeys, n = 3) {
  const out = [];
  for (let i = Math.max(0, index + 1); i < images.length && out.length < n; i++) {
    const k = images[i].key;
    if (!guesses.has(k) && !busyKeys.has(k)) out.push(images[i]);
  }
  return out;
}

/** May a tagging job start now? Never off, never while the workspace is closed, a Track / Suggest / any other sidecar job is running or
 *  queued, or the owner is painting (a stroke, a pending name pick, a suggest in flight). */
export const mayTag = ({ on, enabled, trackerBusy, painting, ready }) => !!(on && enabled && ready && !trackerBusy && !painting);
/** What a scan that is not progressing waits for, from the same inputs as mayTag ('' = nothing: it may tag now). `empty`: no unlooked-at picture
 *  is listed ahead, so a folder still listing is the reason. */
export const tagWait = ({ ready, trackerBusy, painting, listing, empty }) =>
  !ready ? 'picture loading' : trackerBusy ? 'tracker busy' : painting ? 'painting' : empty && listing ? 'listing folder' : '';

/** "Sort next 100": how many pictures after the current one the tagger looks at. */
export const SORT_AHEAD = 100;
/** The scan of the `n` pictures after index `at`: {done (guessed), failed (the tagger could not read them), total, worth (worth painting)}. */
export function scanCount(images, at, n, guesses, failed = new Set()) {
  const list = (images || []).slice(Math.max(0, at + 1), Math.max(0, at + 1) + n);
  let done = 0, bad = 0, ok = 0;
  for (const im of list) { const g = guesses.get(im.key); if (g) done++; else if (failed.has(im.key)) bad++; if (worth(g)) ok++; }
  return { done, failed: bad, total: list.length, worth: ok };
}
/** Is the scan still looking (a picture neither guessed nor failed)? */
export const scanRunning = (s) => !!s && s.done + (s.failed || 0) < s.total;
/** The index Next goes to with Skip solo on: the first picture after `at` that is not skippable (a solo guess without penetration). */
export function nextWorth(images, at, guesses) {
  for (let i = at + 1; i < (images || []).length; i++) if (!skippable(guesses.get(images[i].key))) return i;
  return at + 1;
}
/** One fragment for the status slot: 'scanning 37 / 100' while it runs, '12 to paint in the next 100' when done; ' · 3 failed' after either. */
export const scanText = (s) => (!s ? '' : (scanRunning(s) ? `scanning ${s.done} / ${s.total}` : `${s.worth} to paint in the next ${s.total}`) + (s.failed ? ` · ${s.failed} failed` : ''));
/** The one status slot, first that applies: a view-only set's reason, a running scan (or what it waits for), the layer / heat text, a finished scan, the entry note. */
export const slotText = ({ readOnly, name, scan, wait, cover, heat, note }) =>
  readOnly ? `${name || ''}: view-only, older parts` : scanRunning(scan) ? (wait ? `waiting: ${wait}` : scanText(scan)) : cover || heat || scanText(scan) || note || '';

/** The tip of the toggle: '412 of 3,547 looked at'. */
export const progressTip = (done, total) => `${done.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} looked at`;

/** The cache file of a picture: { key, guess: {count, conf, tags}, savedAt }. */
/** A guess cached before the penetration tags (no `pen`) reads as not looked at, so the picture is looked at again. */
export const parseTag = (text) => { try { const d = JSON.parse(text); return d && d.guess && typeof d.guess.count === 'string' && 'pen' in d.guess ? d.guess : null; } catch { return null; } };
export const tagJson = (key, guess) => JSON.stringify({ key, guess, savedAt: new Date().toISOString() });

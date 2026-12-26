// stroker.js -- the Machine panel's Stroker mode: its geometry (paw-un2p, paw-rdyrm). A plain turned rod stands still and a sleeve
// moves over it, driven by the script. The soft wall between them is solved in softbody.js, the stimulation number in stim.js,
// the picture is stroker3d.js and strokerdraw.js. Pure, no DOM.
//
// The rod is a lathe profile (rodProfile): s mm from its END (0) to the visible base (lengthMm), plus padMm more that shows as
// the soft base plate it stands on is pressed in. The glans (a rounded tip up to the corona, the ridge at its back edge the wall
// catches on), a tuck behind it, the shaft down to its base. Along the axis z = mm from the base (z = L - s). A sleeve is an inner-channel profile [[x, r], ...], x mm from its
// entrance (0) to its far end (lengthMm), open or closed there, with even ridges on it (ridgeMm high, ridgeEvery apart); a case
// may stand frontMm in front of its entrance. The entrance sits at e (mm from the base); the script drives it (pos 0 = deepest):
//   e(pos) = rig.downMm + (pos / 100) * (rig.upMm - rig.downMm)
// (dragging up below down inverts it; either may lie past the base, e < 0 down to EMIN, or past the end). Pushed past the
// base by q mm, the case front presses the plate in: c = pad (1 - exp(-q / pad)), and stops there.

// the zones' keys are the stored weights' (settings stroker.weights); DISPLAY is their order from the end down
export const ZONES = Object.freeze(['glans', 'upper', 'base', 'corona']);
export const DISPLAY = Object.freeze([0, 3, 1, 2]);
export const ZONE_LABEL = Object.freeze({ glans: 'tip', upper: 'shaft', base: 'base', corona: 'corona' });
/** The two regions and their zones (indices into ZONES), drawn everywhere in the same color (a --series- key). */
export const REGIONS = Object.freeze([{ key: 'glans', label: 'Glans', zones: [0, 3], color: 'orange' }, { key: 'shaft', label: 'Shaft', zones: [1, 2], color: 'blue' }].map(Object.freeze));
export const WEIGHTS_DEFAULT = Object.freeze({ glans: 1, upper: 0.45, base: 0.25, corona: 1.2 });

// ---- the body (personal: lives in settings only, never in a project, a pack or the usage log) ----
// Every number is one a person can take with a tape or a ruler: girthMm round the middle of the shaft, baseGirthMm round its base,
// glansMm from the tip to the corona's back edge, glansGirthMm round the middle of the glans, coronaMm how far the corona stands out
// over the shaft (one side), tuckMm how far the shaft dips behind it and tuckLenMm until it is full again. tipRound: 0 pointed .. 1
// blunt; coronaSharp: 0 a soft roll .. 1 a sharp back edge. The skin (skin.js): how thick, how far it slides at mid shaft, how far it
// covers the glans at rest (0: not at all). A corona past 5 mm (31 mm more girth than the shaft) would pull the sleeve out of its holder. The defaults are round numbers near the published means (length 131,
// girth 117: Veale et al. 2015, BJU Int. 115:978); the glans's own shape is an estimate, no source gives it.
export const BODY_DEFAULT = Object.freeze({ lengthMm: 140, girthMm: 120, baseGirthMm: 124, glansMm: 30, glansGirthMm: 118, tipRound: 0.55, coronaMm: 2.5, coronaSharp: 0.4, tuckMm: 1, tuckLenMm: 14, skinMm: 1.2, skinLooseMm: 10, skinReachMm: 0, padMm: 15, knot: false });
export const BODY_LIMITS = Object.freeze({ lengthMm: [60, 300], girthMm: [60, 220], baseGirthMm: [60, 260], glansMm: [10, 60], glansGirthMm: [40, 260], tipRound: [0, 1], coronaMm: [0, 5], coronaSharp: [0, 1], tuckMm: [0, 8], tuckLenMm: [4, 50], skinMm: [0.5, 4], skinLooseMm: [0, 30], skinReachMm: [0, 58], padMm: [0, 40] });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = 2 * Math.PI;
const isNum = (v) => v !== null && v !== '' && Number.isFinite(+v);

/** A stored body made safe: a missing number its default, one out of range its limit, one the others make impossible the nearest
 *  possible. An older one (girth at the base and a `taper` toward the end) is read into the two girths. */
export function validBody(b) {
  const o = b && typeof b === 'object' ? { ...b } : {}, D = BODY_DEFAULT, out = {};
  if (!isNum(o.baseGirthMm) && isNum(o.girthMm)) {
    if (isNum(o.taper)) { o.baseGirthMm = +o.girthMm; o.girthMm = +o.girthMm * (1 - clamp(+o.taper, 0, 0.3) / 2); }
    else o.baseGirthMm = (+o.girthMm * D.baseGirthMm) / D.girthMm;
  }
  if (!isNum(o.glansGirthMm) && isNum(o.girthMm)) o.glansGirthMm = (+o.girthMm * D.glansGirthMm) / D.girthMm;
  for (const k of Object.keys(BODY_LIMITS)) out[k] = isNum(o[k]) ? clamp(+o[k], ...BODY_LIMITS[k]) : D[k];
  const lim = bodyLimits(out);
  for (const k of ['glansMm', 'baseGirthMm', 'coronaMm', 'tuckMm', 'tuckLenMm', 'glansGirthMm', 'skinReachMm']) out[k] = clamp(out[k], ...lim(k));
  out.padMm = Math.round(out.padMm);
  out.knot = o.knot === true;
  return out;
}
/** What a number may be beside the others: bodyLimits(body)(key) -> [least, most] (read in the order validBody holds them). */
export const bodyLimits = (b) => (k) => {
  const [lo, hi] = BODY_LIMITS[k];
  if (k === 'glansMm') return [Math.max(lo, 0.1 * b.girthMm), Math.min(hi, 0.45 * b.lengthMm)];
  if (k === 'baseGirthMm') return [Math.max(lo, 0.7 * b.girthMm), Math.min(hi, 1.5 * b.girthMm)];
  if (k === 'coronaMm') return [lo, Math.min(hi, 0.6 * b.glansMm)];
  if (k === 'tuckMm') return [lo, Math.min(hi, 0.9 * b.glansMm - b.coronaMm, 0.25 * shaftOf(b)(b.glansMm))];
  if (k === 'tuckLenMm') return [Math.max(lo, 1.5 * b.tuckMm), Math.min(hi, 0.5 * (b.lengthMm - b.glansMm))];
  if (k === 'skinReachMm') return [lo, Math.min(hi, b.glansMm - 2)];
  if (k === 'glansGirthMm') { const r = shaftOf(b)(b.glansMm) + b.coronaMm; return [TAU * r * 0.68, TAU * r * 0.985]; }
  return [lo, hi];
};
/** The shaft's radius at s: through the girth at its middle and at its base, easing out toward the glans. */
const shaftOf = (b) => { const r = b.girthMm / TAU, d = b.baseGirthMm / TAU - r, m = (b.glansMm + b.lengthMm) / 2; return (s) => { const u = (Math.min(s, b.lengthMm) - m) / (b.lengthMm - m); return r + d * (u > 0 ? u : u / (1 - u)); }; };
/** The glans's outline is r = R (1 - (1 - x)^p)^(1 / q): q the tip (pointed .. blunt), p from the girth at its middle, at least
 *  DOME_P so that it rounds over at the corona: a slim glans has a pointed tip whatever tipRound says (q gives way). */
const DOME_P = 1.6, dome = (b, rC) => { const m = b.glansGirthMm / TAU / rC, q = Math.min(1.3 + 1.9 * b.tipRound, Math.log(1 - 0.5 ** DOME_P) / Math.log(m)); return [Math.max(DOME_P, -Math.log2(1 - m ** q)), q]; };

/** The rod as a lathe profile {length_mm, profile [[s, r]] tip -> base and on into the base pad, glansMm, R (its middle), rootMm,
 *  crown (where the corona is widest), tuck (where the shaft is thinnest behind it), step (mm between the two), body (validBody's)}: the glans widens to the corona, falls off
 *  behind it into the tuck, and the shaft comes back to its own girth; with knot, a rounded collar near the base (off by default). */
export function rodProfile(body) {
  const b = validBody(body), L = b.lengthMm, g = b.glansMm, R = b.girthMm / TAU, root = b.padMm, profile = [], shaft = shaftOf(b);
  const sm = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
  const w = Math.min(0.9 * g, Math.max(14 - 10 * b.coronaSharp, 0.9 * (b.coronaMm + b.tuckMm))), top = g - w / 2, neck = g + w / 2;   // (the back edge falls over w, never steeper than about 60 degrees)
  const rC = shaft(g) + b.coronaMm, [p, q] = dome(b, rC);
  for (let s = 0; s <= L + root; s++) {
    let r;
    if (s <= top) r = rC * (1 - (1 - s / top) ** p) ** (1 / q);
    else { const f = shaft(s) - b.tuckMm * (1 - sm((s - neck) / b.tuckLenMm)); r = s < neck ? rC + (f - rC) * sm((s - top) / w) : f; }
    if (b.knot) r += 0.45 * R * Math.exp(-(((s - 0.86 * L) / (0.06 * L)) ** 2));
    profile.push([s, +r.toFixed(3)]);
  }
  return { length_mm: L, profile, glansMm: g, R, rootMm: root, crown: top, tuck: neck, step: b.coronaMm + b.tuckMm, body: b };
}

/** The zone of station s (mm from the end): the end to just before the rim, the rim (3 mm before to 4 mm past it), then the
 *  shaft split in half; what the plate gives up is base. */
export function zoneOf(s, body) {
  const b = validBody(body), g = b.glansMm;
  return s < g - 3 ? 'glans' : s <= g + 4 ? 'corona' : s <= (g + 4 + b.lengthMm) / 2 ? 'upper' : 'base';
}

// ---- sleeves: generic parametric presets (plausible round numbers) and the named ones ----
// The named presets (the owner's request) are OUR plain parametric profile at the products' overall dimensions, kept
// in one table (SLEEVE_SPECS): a figure is verified only when its key is in `verified`, with the source; the rest are
// approximations to be replaced by measurements (the owner is collecting them). One plain channel each (a slight
// constriction near each entrance, roughly constant inside): not the products' interior textures.
// Product names are trademarks of their owners, used only to identify compatible sleeves (NOTICE).
// Figures (mm): `verified` lists the ones printed on the maker's graphics the owner supplied (2026-11-18), `stated` the
// maker's "up to" lengths relayed by the owner (read as the channel's depth: in these products the sleeve fills the
// case end to end, so only the end wall and cap are lost); every other figure was read off the owner's pictures against
// their rulers or against a verified length (approx.):
//  - Quickshot (the popular one, modeled closest): case 62 across (70 over its middle band); the channel from its
//    cross-section picture scaled to the 89 mm depth: symmetric, an 18 mm mouth at each end (about 14 mm long), then
//    four ring ridges ~10 mm across, ~16 mm apart (at 20.6, 36.5, 52.5 and 68.4 mm), rounded chambers ~20 mm across
//    between them;
//  - Flight Pilot: total ~195 to the slanted cap's middle (the cut-away picture, scaled by its stated 178 mm channel;
//    the shelf photo gave ~200); its case wide at the entrance end (~78) tapering to ~56 under the cap; channel: a
//    short entrance bulb, a constriction, a long canal, a narrower top section;
//  - GO: total ~208 (the advert, scaled by the classic beside it at 248), barrel ~55, flared entrance end ~80 (the
//    advert and the ruler picture differ: 76-86), the loose sleeve's flange seating in it;
//  - classic: barrel ~72, flared entrance end ~96 (the ruler picture).
// Diameters are estimates from proportion. The channels follow the cut-away pictures' coarse layout (a wider chamber
// behind the entrance, a narrower canal, tapering to the closed end), never their textures: [fraction of the depth,
// diameter] points.
/** The Quickshot's channel ([fraction of 89 mm, diameter]): mouths, four ridges, rounded chambers between them. */
function qsChannel() {
  const L = 89, ridges = [20.6, 36.5, 52.5, 68.4], pts = [[0, 18], [14, 18]];
  ridges.forEach((x, i) => {
    pts.push([x, 10]);
    if (i < ridges.length - 1) { const m = (x + ridges[i + 1]) / 2; pts.push([m - 4, 18], [m, 20], [m + 4, 18]); }
  });
  pts.push([75, 18], [L, 18]);
  return pts.map(([x, d]) => [+(x / L).toFixed(4), d]);
}
const OWNER_GRAPHIC = 'manufacturer graphic supplied by the owner 2026-11-18', UP_TO = "maker's 'up to' figure, relayed by the owner 2026-11-18";
export const SLEEVE_SPECS = Object.freeze({
  'fl-quickshot': { name: 'Fleshlight Quickshot', open: true, endCap: false, caseMm: 112, channelMm: 89, caseOuterMm: 62, bandOuterMm: 70, entranceOuterMm: 62, flare: null, entranceDiaMm: 17,
    channel: qsChannel(), soft: 0.4, verified: ['caseMm', 'channelMm'], stated: [], source: OWNER_GRAPHIC },
  'fl-pilot': { name: 'Fleshlight Flight Pilot', open: false, endCap: true, caseMm: 195, channelMm: 178, caseOuterMm: 56, bandOuterMm: null, entranceOuterMm: 78, flare: [0.3, 0.45], entranceDiaMm: 12,
    channel: [[0, 12], [0.08, 20], [0.17, 11], [0.3, 15], [0.6, 15], [0.8, 12], [1, 10]], soft: 0.45, verified: [], stated: ['channelMm'], source: UP_TO },
  'fl-go': { name: 'Fleshlight GO', open: false, endCap: true, caseMm: 208, channelMm: 203, caseOuterMm: 55, bandOuterMm: null, entranceOuterMm: 80, flare: [0.22, 0.14], entranceDiaMm: 12,
    channel: [[0, 12], [0.1, 19], [0.2, 12], [0.5, 14], [0.8, 12], [1, 10]], soft: 0.5, verified: [], stated: ['channelMm'], source: UP_TO },
  'fl-standard': { name: 'Fleshlight (standard)', open: false, endCap: true, caseMm: 248, channelMm: 216, caseOuterMm: 72, bandOuterMm: null, entranceOuterMm: 96, flare: [0.22, 0.14], entranceDiaMm: 12,
    channel: [[0, 12], [0.1, 20], [0.2, 13], [0.5, 15], [0.8, 13], [1, 11]], soft: 0.5, verified: ['caseMm', 'channelMm'], stated: [], source: OWNER_GRAPHIC },
});
/** What a named preset's figures rest on, for its tooltip. */
const tipHead = (sp, lengths) => {
  if (lengths) return 'Lengths from the maker, diameters approx.';
  if ((sp.stated || []).includes('channelMm')) return 'Depth as the maker states it, other sizes approx.';
  return 'Approx. dimensions, not measured yet';
};
/** A named preset from its spec: the channel at five stations, the case in front of the entrance (an open case: the
 *  spare length split over both ends; a closed one: flush). */
function fromSpec(id, sp) {
  const L = sp.channelMm, lengths = sp.verified.includes('channelMm') && sp.verified.includes('caseMm');
  return { id, name: sp.name, lengthMm: L, caseMm: sp.caseMm, caseOuterMm: sp.caseOuterMm, entranceOuterMm: sp.entranceOuterMm, ...(sp.bandOuterMm ? { bandOuterMm: sp.bandOuterMm } : {}), ...(sp.flare ? { flare: sp.flare } : {}),
    frontMm: sp.open ? Math.max(0, (sp.caseMm - L) / 2) : 0, open: sp.open, soft: sp.soft, profile: sp.channel.map(([f, dia]) => [+(f * L).toFixed(1), dia / 2]), verified: sp.verified.length > 0,
    tip: `${tipHead(sp, lengths)}\nOne plain channel, no texture` };
}
const RIDGES = { ridgeMm: 1.5, ridgeEvery: 14 };
const flat = (len, r) => [[0, r], [len * 0.25, r], [len * 0.5, r], [len * 0.75, r], [len, r]];
export const SLEEVES = Object.freeze([
  { id: 'closed-long', name: 'Closed sleeve (long)', lengthMm: 200, open: false, soft: 0.5, profile: [[0, 7], [50, 9], [100, 9], [150, 9], [200, 10]], tip: 'A long closed sleeve: the rod stops at its end', ...RIDGES },
  { id: 'closed-short', name: 'Closed sleeve (short)', lengthMm: 130, open: false, soft: 0.5, profile: [[0, 7], [32, 9], [65, 9], [98, 9], [130, 10]], tip: 'A short closed sleeve: the rod stops at its end', ...RIDGES },
  { id: 'open-short', name: 'Open-ended short sleeve', lengthMm: 90, open: true, soft: 0.4, profile: [[0, 7], [22, 8], [45, 8], [68, 8], [90, 7]], tip: 'Open at both ends, the rod can pass through', ...RIDGES },
  { id: 'ring', name: 'Ring stroker', lengthMm: 25, open: true, soft: 0.3, profile: flat(25, 8), tip: 'A short ring or open hand stroker' },
  ...Object.entries(SLEEVE_SPECS).map(([id, sp]) => fromSpec(id, sp)),
]);

export const RIDGE_LIMITS = Object.freeze({ ridgeMm: [0, 5], ridgeEvery: [8, 40] });
/** A stored sleeve made safe, or null. {id, name, lengthMm, open, soft, profile: [[x, r], ...] from the entrance}. */
export function validSleeve(t) {
  if (!t || typeof t !== 'object' || !Array.isArray(t.profile) || !(+t.lengthMm > 5)) return null;
  const L = clamp(+t.lengthMm, 5, 400);
  const profile = t.profile.filter((p) => Array.isArray(p) && Number.isFinite(+p[0]) && Number.isFinite(+p[1])).map(([x, r]) => [clamp(+x, 0, L), clamp(+r, 1, 60)]).sort((a, b) => a[0] - b[0]);
  if (profile.length < 2) return null;
  const num = (k, lo, hi) => (Number.isFinite(+t[k]) && +t[k] > 0 ? { [k]: clamp(+t[k], lo, hi) } : {});
  return { id: String(t.id || 's-' + Date.now().toString(36)), name: String(t.name || 'Sleeve').slice(0, 60), lengthMm: L, open: t.open !== false, soft: clamp(Number.isFinite(+t.soft) ? +t.soft : 0.5, 0, 1), profile,
    ...num('caseMm', L, 500), ...num('caseOuterMm', 10, 200), ...num('bandOuterMm', 10, 220), ...num('entranceOuterMm', 10, 220),
    ...(Array.isArray(t.flare) && t.flare.length === 2 && t.flare.every((x) => Number.isFinite(+x)) ? { flare: [clamp(+t.flare[0], 0, 1), clamp(+t.flare[1], 0.02, 1)] } : {}), frontMm: Number.isFinite(+t.frontMm) ? clamp(+t.frontMm, 0, 60) : 0,
    ridgeMm: Number.isFinite(+t.ridgeMm) ? clamp(+t.ridgeMm, 0, RIDGE_LIMITS.ridgeMm[1]) : 0, ridgeEvery: Number.isFinite(+t.ridgeEvery) ? clamp(+t.ridgeEvery, ...RIDGE_LIMITS.ridgeEvery) : 14,
    ...(t.verified ? { verified: true } : {}), ...(t.tip ? { tip: String(t.tip) } : {}) };
}

/** The sleeve for an id: a preset with the owner's edits (settings stroker.sleeves {id: sleeve}) on top, an imported
 *  one (stroker.imported), else the first preset. */
export function sleeveFor(id, edits = {}, imported = []) {
  const base = SLEEVES.find((s) => s.id === id) || imported.map(validSleeve).find((s) => s?.id === id) || SLEEVES[0];
  const e = edits?.[base.id];
  return (e && validSleeve({ ...base, ...e, id: base.id, name: base.name })) || validSleeve(base);
}

/** A sleeve from an imported toy profile (toys.js: [[s, r]] tip -> base): the traced shape is taken as the channel,
 *  its narrow end the entrance. */
export const sleeveFromToy = (toy) => validSleeve({ id: toy.id, name: toy.name, lengthMm: toy.length_mm, open: false, soft: 0.5, profile: toy.profile.map(([s, r]) => [s, r]) });

/** Channel radius at x mm from the entrance (linear between stations; Infinity outside the channel), without / with its ridges. */
export function boreAt(sl, x) {
  if (x < 0 || x > sl.lengthMm) return Infinity;
  const pr = sl.profile, n = pr.length;
  if (!n) return 0;
  if (x <= pr[0][0]) return pr[0][1];
  let lo = 0, hi = n - 1;
  if (x >= pr[hi][0]) return pr[hi][1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pr[m][0] <= x) lo = m; else hi = m; }
  const [x0, r0] = pr[lo], [x1, r1] = pr[hi];
  return x1 > x0 ? r0 + ((r1 - r0) * (x - x0)) / (x1 - x0) : r0;
}

export function channelAt(sl, x) {
  const r = boreAt(sl, x), h = sl.ridgeMm || 0;
  if (!(h > 0) || r === Infinity) return r;
  const edge = Math.min(1, Math.max(0, Math.min(x, sl.lengthMm - x) - 6) / 6);   // (none in the mouths)
  return Math.max(1.5, r - h * edge * (0.5 - 0.5 * Math.cos((2 * Math.PI * x) / sl.ridgeEvery)));
}

/** The sleeve's wall (mm) where no case says otherwise, and its rest outer radius (mm): one smooth outside (it does not
 *  follow the channel's ridges); in a case it stands 3 mm clear of the case's inside, as thick as that leaves it. */
export const WALL = 13;
export function sleeveOuter(sl) {
  const L = sl.lengthMm, wall = L < 40 ? 9 : WALL;
  let m = 0; for (let i = 0; i <= 40; i++) m = Math.max(m, channelAt(sl, (L * i) / 40));
  const free = m + wall;
  return sl.caseMm ? Math.min(free + 4, (sl.caseOuterMm || 60) / 2 - 2.5 - 3) : free;
}

/** The hand's squeeze at grip 1 (kPa on the outer wall; a power grip on a handle is several times that). A hard case takes it itself. */
export const GRIP_KPA = 12;

/** The case's outer radius x mm from its front: a flared entrance end (the classic's base), a middle band (the Quickshot's), else its
 *  barrel; and its inside at x mm along the channel (what the wall can bulge to). */
export function caseRadius(sl, x) {
  const sm = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u)), f = x / (sl.caseMm || sl.lengthMm), barrel = (sl.caseOuterMm || 60) / 2, ent = (sl.entranceOuterMm || sl.caseOuterMm || 60) / 2;
  const [f0, fw] = sl.flare || [0.22, 0.14];   // where the entrance end's flare (or the Flight's taper) gives way to the barrel
  let r = barrel + (ent - barrel) * (1 - sm((f - f0) / fw));
  if (sl.bandOuterMm) r = Math.max(r, barrel + (sl.bandOuterMm / 2 - barrel) * (1 - sm((Math.abs(f - 0.5) - 0.17) / 0.04)));
  return r;
}
export const caseInner = (sl, x) => caseRadius(sl, x + (sl.frontMm || 0)) - 2.5;

// ---- the stroke mapping ----
/** Default window for a rod: down at the base, up 15 mm short of its end. */
export const rigDefault = (body) => ({ downMm: 0, upMm: Math.max(10, validBody(body).lengthMm - 15) });
/** A sensible stroke window for a sleeve on a body, set when the sleeve is picked: a short open sleeve (the Quickshot's
 *  use) travels over the upper shaft and the end; a ring stays near the end; a full-length closed sleeve gets nearly
 *  the whole travel. */
export function rigFor(body, sleeve) {
  const L = validBody(body).lengthMm;
  if (sleeve && sleeve.lengthMm < 40) return { downMm: Math.round(0.5 * L), upMm: L - 8 };
  if (sleeve && sleeve.open && sleeve.lengthMm < L) return { downMm: Math.round(0.4 * L), upMm: L - 25 };
  return rigDefault(body);
}
/** stroker.rig as stored (paw-garg): the markers as fractions of the length, as mm from the base would give the length
 *  back. Nothing is stored for the sleeve's own window (rigFor): the setting is null then. */
export const rigToStore = (rig, body) => { const L = validBody(body).lengthMm; return { down: rig.downMm / L, up: rig.upMm / L }; };
/** The stroke window from stroker.rig: fractions (rigToStore), an older {downMm, upMm}, else the sleeve's own (rigFor). */
export function rigOf(stored, body, sleeve) {
  const s = stored && typeof stored === 'object' ? stored : {}, L = validBody(body).lengthMm;
  if (Number.isFinite(s.down) && Number.isFinite(s.up)) return { downMm: Math.round(s.down * L), upMm: Math.round(s.up * L) };
  return { ...rigFor(body, sleeve), ...s };
}
/** The entrance (mm from the base) the script asks for at pos. */
export const entranceOf = (rig, pos) => rig.downMm + (pos / 100) * (rig.upMm - rig.downMm);
/** Where the sleeve's entrance passes the corona, as a script position: {pos, up (the glans is above it on the lane, below it for an
 *  inverted window), only: the one region the window ever puts the entrance on ('glans' | 'shaft'), or null}. */
export function glansLine(rig, body) {
  const b = validBody(body), at = b.lengthMm - b.glansMm, d = rig.upMm - rig.downMm, pos = d ? ((at - rig.downMm) / d) * 100 : -1;
  const only = pos > 0 && pos < 100 ? null : (rig.upMm + rig.downMm) / 2 > at ? 'glans' : 'shaft';
  return { pos, up: d > 0, only };
}
/** How far past the base the stroke window's markers go (mm, negative). */
export const EMIN = -60;
/** The base plate at entrance e: {q: how far the case front is pushed past the base, c: how much of that the plate gave
 *  (soft, at most its depth), excess: the rest, against its stop}. */
export function padPress(geo, e) {
  const q = Math.max(0, (geo.sleeve.frontMm || 0) - e), pad = geo.body.padMm;
  const c = pad > 0 ? pad * (1 - Math.exp(-q / pad)) : 0;
  return { q, c, excess: q - c };
}
/** Where the channel's entrance really sits for a driven e: past the base the case front stops on the pressed plate
 *  (at -c), so the channel goes no deeper than that; the rest of the push is against its stop. */
export const seated = (geo, e) => { const pp = padPress(geo, e); return pp.q > 0 ? (geo.sleeve.frontMm || 0) - pp.c : e; };
/** Where the sleeve is pushed past its limits at entrance e: {endMm (a closed end pressed in by the rod), pastMm (the
 *  case front past the base), padMm (of that, taken by the plate), out (an open end: the rod is out of its far end)}. */
export function overrun(geo, e) {
  const pp = padPress(geo, e), eg = seated(geo, e);
  return { endMm: geo.sleeve.open ? 0 : Math.max(0, geo.L - eg - geo.sleeve.lengthMm), pastMm: pp.q, padMm: pp.c, out: geo.sleeve.open && eg + geo.sleeve.lengthMm < geo.L, seat: eg };
}


// ---- the script's drive ----
/** The script's pos at t (linear; h: a running index hint {j}). */
export function posAt(sc, t, h) {
  const n = sc.length;
  if (!n) return 50;
  if (t <= sc[0].at) { h.j = 0; return sc[0].pos; }
  while (h.j < n - 1 && sc[h.j + 1].at <= t) h.j++;
  while (h.j > 0 && sc[h.j].at > t) h.j--;
  const A = sc[h.j], B = sc[h.j + 1];
  return !B ? A.pos : A.pos + ((B.pos - A.pos) * (t - A.at)) / (B.at - A.at);
}
export const lowerIdx = (sc, t) => { let lo = 0, hi = sc.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sc[m].at < t) lo = m + 1; else hi = m; } return Math.max(0, lo - 1); };
/** The holder's place (the entrance, mm from the base) at t: the window's mapping, no deeper than eMin. */
export const driveAt = (sc, t, rig, eMin = EMIN, h = { j: lowerIdx(sc, t) }) => Math.max(eMin, entranceOf(rig, posAt(sc, t, h)));

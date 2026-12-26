// dev/species-gen.mjs -- writes src/features/tracking/species.js (tagger species tag -> body family, for the character cards' family guess)
// from the tagger's label list: every Hydra 3.5 tag of category `species` with its parent tag, mapped to a family through its parent chain
// (the first ANCHORS entry on the way up, the tag itself first), less every entry the privacy gate flags (dev/privacy-match.mjs, the
// gate's own matcher), so a regeneration cannot bring one back. A tag no anchor covers has no family and is not written. Prints counts
// only, never an entry.
//   node dev/species-gen.mjs [--weights <hydra-3.5.safetensors>] [--dry]
import { openSync, readSync, closeSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { privacyMarkers, trips } from './privacy-match.mjs';

/** The tags that name a family (cards.js FAMILIES ids), checked from a tag up through its parents. */
export const ANCHORS = {
  canid: 'canine', felid: 'feline', equid: 'equine',
  bovid: 'hooved', cervid: 'hooved', camelid: 'hooved', suid: 'hooved', giraffid: 'hooved', ungulate: 'hooved', rhinocerotid: 'hooved', hippopotamid: 'hooved',
  dragon: 'dragon', scalie: 'reptile', avian: 'avian', lagomorph: 'rabbit_rodent', rodent: 'rabbit_rodent',
  aquatic: 'aquatic', fish: 'aquatic', shark: 'aquatic', cetacean: 'aquatic', human: 'human', humanoid: 'human',
};
/** {tag: parent | null} -> {tag: family} for the tags an anchor covers. */
export function familyMap(parents) {
  const out = {};
  for (const t of Object.keys(parents)) for (let p = t, n = 0; p && n < 20; p = parents[p], n++) if (ANCHORS[p]) { out[t] = ANCHORS[p]; break; }
  return out;
}
const MAIN = import.meta.url === pathToFileURL(process.argv[1]).href;
if (MAIN) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
  const weights = opt('weights') || root + 'trackers/.models/hydra/models/hydra-3.5.safetensors';
  if (!existsSync(weights)) { console.error('no tagger weights (--weights <hydra-3.5.safetensors>)'); process.exit(2); }
  if (!existsSync(root + 'dev/share/privacy-markers.json')) { console.error('no private marker list here: refusing to write an unfiltered list'); process.exit(2); }

  // the safetensors header: 8 bytes little-endian length, then JSON; the labels are its metadata 'classifier.labels' ("tag category [parent]")
  const fd = openSync(weights, 'r'), len = Buffer.alloc(8);
  readSync(fd, len, 0, 8, 0);
  const head = Buffer.alloc(Number(len.readBigUInt64LE(0)));
  readSync(fd, head, 0, head.length, 8);
  closeSync(fd);
  const rows = JSON.parse(head.toString('utf8')).__metadata__['classifier.labels'].split(/\r?\n/).map((l) => l.split(' '));
  const all = Object.fromEntries(rows.filter((r) => r[1] === 'species').map((r) => [r[0], r[2] || null]));

  const markers = privacyMarkers(root), flagged = (t) => trips(markers, JSON.stringify(t)) || trips(markers, t.replace(/_/g, ' '));
  const keep = {};
  for (const [t, p] of Object.entries(all)) if (!flagged(t)) keep[t] = p && !flagged(p) ? p : null;
  const fam = familyMap(keep);
  const out = ['// species.js -- the tagger\'s species tags (Hydra 3.5 classifier.labels, category species) mapped to the character card\'s body family',
    '// (cards.js FAMILIES) through each tag\'s parent chain, less the entries the privacy gate\'s markers match (dev/species-gen.mjs).',
    '// Only the mapping: tags no family covers are absent (no guess). The describer\'s guess: cards.js familyOf.',
    'export const FAMILY_OF = ' + JSON.stringify(fam) + ';', ''].join('\n');
  if (trips(markers, out)) { console.error('the written list would still trip the gate: not written'); process.exit(1); }
  console.log(`species tags ${Object.keys(all).length}, dropped by the privacy gate ${Object.keys(all).length - Object.keys(keep).length}, kept ${Object.keys(keep).length}, with a family ${Object.keys(fam).length}`);
  if (!args.includes('--dry')) writeFileSync(root + 'src/features/tracking/species.js', out);

}

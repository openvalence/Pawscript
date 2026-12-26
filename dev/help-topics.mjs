// The places of the guide a topics-<area>.js file or data-help can name (src/features/help/README.md):
//   node dev/help-topics.mjs                       the pages, with how many places each has
//   node dev/help-topics.mjs interface timeline    the places of those pages: place | kind | labels
import { readFileSync, readdirSync } from 'node:fs';
import { parsePage, topicsOf } from '../src/features/help/md.js';

const dir = new URL('../docs/guide/', import.meta.url), want = process.argv.slice(2);
for (const f of readdirSync(dir).filter((x) => x.endsWith('.md'))) {
  const id = f.slice(0, -3), all = topicsOf(parsePage(id, readFileSync(new URL(f, dir), 'utf8')));
  if (!want.length) console.log(id, all.length);
  else if (want.includes(id)) for (const t of all) console.log(`${t.id} | ${t.kind} | ${t.names.join(' ; ')}`);
}

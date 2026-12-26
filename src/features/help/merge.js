// merge.js -- topics-*.js files into one map. Pure, so the tests read the files without Vite.
/** -> { areas: [{ at, title, topic, in, tips }], things: [[selector, topic]], hits, commands } */
export function merge(files) {
  const out = { areas: [], things: [], hits: {}, commands: {} };
  for (const f of files) {
    out.areas.push(...(f.areas || []));
    out.things.push(...Object.entries(f.things || {}));
    Object.assign(out.hits, f.hits);
    Object.assign(out.commands, f.commands);
  }
  return out;
}

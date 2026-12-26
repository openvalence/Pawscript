// what a component sees of the player's scrub cache, each time it is drawn again (test/scrub-cache-dialog.test.mjs)
export function watchCache(p) {
  const seen = [], src = $derived(p.cacheFile), sc = $derived(p.cacheState);
  const stop = $effect.root(() => { $effect(() => { seen.push([src.split('/').pop(), sc?.state ?? null]); }); });
  return { seen, stop };
}

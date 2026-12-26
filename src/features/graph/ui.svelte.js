// ui.svelte.js -- the graph editor's own UI state, one per editor (MaskPanel makes it): focus (scopes the graph's keys), selection,
// panel chrome (maximized), palette history, and the mounted editor's methods (commands call
// them). None of it is in the graph (lib/graph README §1: view and selection never create undo entries).
// The canvas view per graph is persisted in app.settings 'graph.view.<graphId>' by the editor.


export class GraphUI {
  focused = $state(false);       // focus is inside the graph panel: graph keys are live
  sel = $state.raw(new Set());   // selected node and frame ids
  wire = $state(null);           // selected link id
  maximized = $state(false);
  said = $state('');             // aria-live status (refusals, results)
  /** The mounted GraphEditor's methods ({ openPalette, fit, frameSelection, ... }), or null. */
  editor = $state.raw(null);
  #app;

  constructor(app) { this.#app = app; }
  get recent() { return this.#app.settings?.get?.('graph.palette.recent') || []; }
  get favs() { return this.#app.settings?.get?.('graph.palette.favs') || []; }
  noteRecent(key) { this.#app.settings?.set?.('graph.palette.recent', [key, ...this.recent.filter((k) => k !== key)].slice(0, 12)); }
  toggleFav(key) {
    const f = this.favs;
    this.#app.settings?.set?.('graph.palette.favs', f.includes(key) ? f.filter((k) => k !== key) : [...f, key]);
  }
  select(ids) { this.sel = new Set(ids); this.wire = null; }
  say(text) { this.said = ''; queueMicrotask(() => { this.said = text; }); }
  /** The single selected node id, or null. */
  get one() { return this.sel.size === 1 ? [...this.sel][0] : null; }
}

/** Fragments copied with Ctrl+C live here too (so a paste works without clipboard permission), across graphs. */
export const clip = { text: '' };

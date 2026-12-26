// doc.svelte.js -- the document store. Every field is $state.raw and holds an immutable value: replace, never
// mutate (doc.loops = [...doc.loops, l]). That is what lets history diff by identity and keeps 100k-action
// scripts out of Svelte's deep proxies.
//
// Undoable (go through app.edit / app.transact): axes.<id>, bookmarks, loops, shots, fx, finish,
// repeats, marks, detail, runRanges, runCuts, renorm, bakedEmpty, roster, liveAction, cleared; and `beans` (project.extra.beans, the linked beans)
// and `details` (project.extra.details, the project page's title, description, performers, tags, creator: app/details.js).
// Not undoable: activeAxis, selection (restored with each undo step), range, ghosts, media.
//
// The one timeline (the plan's shared definitions): shots, marks, detail and the owned fx (`timeline`).

import { normShots } from '../features/timeline/shotlist.js';
import { normMarks } from '../features/timeline/marks.js';
import { followOwners } from '../features/timeline/owned-fx.js';

export const UNDOABLE = ['bookmarks', 'loops', 'shots', 'fx', 'finish', 'repeats', 'marks', 'detail', 'runRanges', 'runCuts', 'renorm', 'bakedEmpty', 'roster', 'liveAction', 'cleared'];
const NULLS = new Set(['finish', 'repeats', 'runRanges', 'runCuts', 'roster', 'liveAction']);
// finish / repeats are objects (or null), runRanges a list or null (a project before ranges), detail {shape?, sens?, spans}, the rest lists
export const EMPTY = (k) => (NULLS.has(k) ? null : k === 'detail' ? { spans: [] } : []);

export class Doc {
  axes = $state.raw({});                        // { [axisId]: Script }
  activeAxis = $state('stroke');
  selection = $state.raw({ axis: 'stroke', ats: new Set() });
  range = $state.raw(null);                     // { t0, t1 } | null
  bookmarks = $state.raw([]);                   // [{ id, at, note }]
  loops = $state.raw([]);                       // [{ id, t0, t1, tiledTo? }]
  // the shots (shotlist.js: start_ms, end_ms and the shot facts; groups on the shot they are drawn in). A write goes through
  // normShots, which keeps only shot facts and places each group on the shot holding its frame (one without a frame stays put)
  #shots = $state.raw([]);
  get shots() { return this.#shots; }
  // a null / undefined write is ignored (a slip must never wipe the shots: clear them with [])
  set shots(v) { if (v != null) this.#shots = normShots(v); }
  // the action line (marks.js); a write normalizes it and the effects it owns follow (owned-fx.js followOwners)
  #marks = $state.raw([]);
  get marks() { return this.#marks; }
  set marks(v) { this.#marks = normMarks(v || []); this.#follow(); }
  // the stroke Detail (lib/detail.js) over the timeline: {shape?, sens?, spans}
  detail = $state.raw(EMPTY('detail'));
  fx = $state.raw([]);                          // the modifiers [{ id, kind, t0, t1, params?, muted?, label?, on? }] (lib/fx.js; `on`: owned by a mark)
  // the finishing stack's settings (lib/finish.js): {autorange (the live pass on), strength, policy, applied?} | null
  finish = $state.raw(null);
  // repeated frames (features/timeline/repeats.svelte.js): {loops: {[loop key]: bucket id}}, the frame picked per loop | null
  repeats = $state.raw(null);
  // paw-1ysd: which run plays where [{id, run, t0, t1, layer}] (lib/run-ranges.js) | null (a project before ranges: derived from the links)
  runRanges = $state.raw(null);
  // paw-m477k: the split runs' halves {[run id]: {of, part, t0, t1}} ('#4a' / '#4b': of 4, part 'a'; t0 / t1 the cut, null = open) | null
  runCuts = $state.raw(null);
  // the re-normalize markers [ms] (lib/renorm.js), document time: each side of one is normalized on its own
  renorm = $state.raw([]);
  // paw-q8jh: live pieces baked with no points left in them [{axis, t0, t1}] (lib/script-of.js): nothing plays there
  bakedEmpty = $state.raw([]);
  // live action: {camera: 'static' | 'handheld' | 'pov'} | null = animation (features/tracking/live-action.js)
  liveAction = $state.raw(null);
  // paw-hrsk: the low-confidence hatches the owner cleared [{kind: 'unsure', run, t0, t1}] (lib/cleared.js); paw-dan2: and the
  // Describe sections he deleted [{kind: 'act', auto}]
  cleared = $state.raw([]);
  // paw-oqwb3: the parts added to runs this session that are in effect (tracking/track-adds.svelte.js syncAdds): undoable, never saved (the runs are)
  runAdds = $state.raw([]);
  // the run edits in effect (tracking/runs-store.js runStep: a flip, a channel / link pick, a color, a Remove): undoable, never saved
  runEdits = $state.raw([]);
  roster = $state.raw(null);                    // the characters and their cards (features/tracking/roster.svelte.js; the .pawproj 'roster' block)
  ghosts = $state.raw([]);                      // [{ id, name, color, script, visible, source, pinned? }]
  media = $state.raw(null);                     // { path, name, durationMs, fps, isVfr, width, height } | null
  dirty = $state(false);
  // files this document came from / saves to, per axis: { [axisId]: { path, foreign, raw } } (shell-private)
  files = $state.raw({});
  project = $state.raw(null);                   // { path } of the .pawproj, when saved as one

  /** The media's duration, else the last shot's end (0: neither). */
  get dur() { return this.media?.durationMs || this.#shots.at(-1)?.end_ms || 0; }
  /** The timeline context every new reader takes (read.js Timeline). */
  get timeline() { return { shots: this.#shots, marks: this.#marks, detail: this.detail, fx: this.fx, dur: this.dur }; }
  #follow() { const fx = followOwners(this.fx, this.#marks); if (fx !== this.fx) this.fx = fx; }

  /** Every undoable value, flat, for history. */
  read() {
    const o = {};
    for (const [k, v] of Object.entries(this.axes)) o['axes.' + k] = v;
    for (const k of UNDOABLE) o[k] = this[k];
    o.runAdds = this.runAdds;
    o.runEdits = this.runEdits;
    o.beans = this.project?.extra?.beans;   // paw-qno0.11: the linked beans (File › Link beans… / Linked beans…), undoable
    o.details = this.project?.extra?.details;   // paw-4onkx: the project page's details
    return o;
  }
  write(path, value) {
    if (path === 'beans' || path === 'details') {
      const { [path]: _, ...extra } = this.project?.extra || {};
      this.project = { ...(this.project || { path: null }), extra: value === undefined ? extra : { ...extra, [path]: value } };
    } else if (path.startsWith('axes.')) {
      const id = path.slice(5), next = { ...this.axes };
      if (value === undefined) delete next[id]; else next[id] = value;
      this.axes = next;
    } else if (path === 'runAdds') this.runAdds = value ?? [];
    else if (path === 'runEdits') this.runEdits = value ?? [];
    else if (path === 'shots') this.#shots = value ?? [];   // history restores values that were in step (the marks with their fx): as they were
    else if (path === 'marks') this.#marks = value ?? [];
    else if (UNDOABLE.includes(path)) this[path] = value ?? EMPTY(path);
    // anything else (an older step's scenes / acts / chapters) is ignored
  }
  readSel() { return { selection: this.selection, activeAxis: this.activeAxis }; }
  writeSel(s) { if (s) { this.selection = s.selection; this.activeAxis = s.activeAxis; } }

  /** Replace everything (open / new / recover). */
  load(d = {}) {
    this.axes = d.axes || {};
    this.activeAxis = d.activeAxis || (this.axes.stroke || !Object.keys(this.axes).length ? 'stroke' : Object.keys(this.axes)[0]);
    this.selection = { axis: this.activeAxis, ats: new Set() };
    this.range = d.range || null;
    this.media = d.media || null;
    this.#shots = normShots(d.shots || []);
    this.#marks = normMarks(d.marks || []);
    for (const k of UNDOABLE) if (k !== 'shots' && k !== 'marks') this[k] = d[k] || EMPTY(k);
    this.finish ||= { joins: {} };   // a new doc has the Joins (saved with them: a reopen is no pre-Joins project, project-logic.js appDocFrom)
    this.#follow();
    this.ghosts = d.ghosts || [];
    this.runAdds = [];
    this.runEdits = [];
    this.files = d.files || {};
    this.project = d.project || null;
  }
}

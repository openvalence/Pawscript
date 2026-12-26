# Funscript `metadata.pawscript`

Specification text: CC BY 4.0; implementing it needs no license ([README](README.md)).

Pawscript writes ordinary funscripts (`{version, inverted, range, actions: [{at, pos}], metadata}`), readable by any
player. Into `metadata` it adds one block, `pawscript`, that says where the file came from; players ignore unknown
metadata keys. Every other key of a file it rewrites stays as it was (`creator`, `title`, `tags`, ... are never changed).

| key in `metadata` | what |
|---|---|
| `creator_software` | `"Pawscript"` |
| `creator_software_version` | the version that wrote the file |
| `chapters` | never read or written. Another tool's list stays as it is; a file Pawscript made (a `metadata.pawscript` block with no `from`) has it removed on every write |
| `bookmarks` | `[{name, time}]` (clock string), main axis file only; a bookmark the file had keeps its other keys |
| `pawscript` | the block below |

A funscript exported with **Leave out the Pawscript data** has none of `creator_software`, `creator_software_version` and `pawscript`.

| key in `metadata.pawscript` | what |
|---|---|
| `app` | `"Pawscript"` (required: a block without it is not Pawscript's) |
| `version` | the version that wrote it |
| `written` | ISO 8601: when the actions last changed |
| `project` | optional: the `.pawproj`'s file name, no folder |
| `how` | optional: `{tracked?, imported?, modifiers?}`: `tracked` / `imported` the share (0..1, 3 decimals) of the points equal to a tracker run's / to the opened file's, `modifiers` the kinds of the live modifiers on top |
| `hash` | 8 lowercase hex digits (below) |
| `from` | optional: `{tool?, version?, creator?}`, what an imported script named as its tool / creator before |
| `publish` | optional, a published script: `{version, commit, date, build, axis?}`: `version` its number (1, 2, ...), `commit` the id of the project history entry that holds that state (a string), `date` ISO 8601, `build` the build's commit or `null`, `axis` the axis the file was published for (`stroke`, `roll`, ...); absent in files published before it |
| `sections` | optional, the section log of this axis (below): `[{t0, t1, state, source, mods?, join?}]` in time order |
| `runs` | optional, the tracker runs the sections name: `{<run id>: {tracker?, params?, derived?, tag?}}`, each run's settings written once however many sections use it |

The section log says, for each stretch of the axis, where its points came from. The stretches follow the project's shots,
and a shot is split further where a different run or source plays inside it. Two neighboring sections that say the same
thing are written as one, except at a cut that has a Join, so every live Join keeps its own section start.

| key in a section | what |
|---|---|
| `t0`, `t1` | the stretch in ms, `t0` included and `t1` not |
| `state` | `"live"` when the points are recomputed from their source every time, `"baked"` when the project keeps the points themselves |
| `source` | `{kind: "tracker", run, signal?}` a tracker run (`run` is a key of `runs`; `signal` is the channel the shot plays from that run, such as `"fused"`, and is only written for live sections), `{kind: "fill", mode}` a live bridge, hold or ease over a gap, `{kind: "imported", tool?, version?, creator?}` points equal to the script the project opened (the tool and creator are that file's, when it named them), or `{kind: "hand"}` baked points none of those explain. A baked section names the source most of its points match |
| `mods` | optional, the live modifiers over the stretch, stroke file only: `[{kind, id, t0, t1, params?}]`. Muted modifiers are left out |
| `join` | optional, stroke file only: the params of the Join on the cut the section starts at (`{type, fadeL, fadeR, meet, match, tidy, strokes}`) |

The log never holds point data or file paths: params that are point lists, absolute paths or large objects are left out.

- `hash`: FNV-1a 32-bit over the text `"<at>:<pos>,"` of every action, in file order, as 8 lowercase hex digits. A file
  whose actions no longer match `hash` (or whose `creator_software` names another tool) was changed by another tool after
  Pawscript wrote it.
- Rewriting a file with the same actions and `project` keeps the block unchanged (a Publish always writes a new one). That
  includes the section log, so a change that leaves the actions as they are (baking a live shot, say) shows in the file
  only after the actions change or the next Publish.
- `bookmarks` follow the keys other editors write. On a rewrite a file bookmark Pawscript wrote back keeps its extra keys.
  Pawscript has no chapters since 2026-12-14. A file from another editor keeps its `chapters` exactly as they were, however many
  times Pawscript writes it, because its `pawscript` block names that editor in `from`. A file Pawscript made has them removed on
  every write, because they no longer match the re-timed script.
- File names: `clip.funscript` for the main (stroke) axis, `clip.<axis>.funscript` for the others. When a file Pawscript
  did not write already has that name, Pawscript either writes `clip.pawscript.funscript` /
  `clip.pawscript.<axis>.funscript` beside it or replaces it and keeps the old one as a `.bak` file beside it.

Example (a published script; its `hash` is that of these three actions):

```json
{
  "version": "1.0",
  "inverted": false,
  "range": 100,
  "actions": [{ "at": 0, "pos": 100 }, { "at": 500, "pos": 0 }, { "at": 1000, "pos": 100 }],
  "metadata": {
    "creator": "someone",
    "creator_software": "Pawscript",
    "creator_software_version": "1.0.0",
    "bookmarks": [{ "name": "here", "time": "00:00:00.500" }],
    "pawscript": {
      "app": "Pawscript",
      "version": "1.0.0",
      "written": "2026-11-17T20:00:00.000Z",
      "project": "clip.pawproj",
      "how": { "tracked": 0.667, "modifiers": ["throbbing"] },
      "hash": "9b311453",
      "publish": { "version": 2, "commit": "1794945600000", "date": "2026-11-17T20:00:00.000Z", "build": "d923e88", "axis": "stroke" },
      "sections": [
        { "t0": 0, "t1": 600, "state": "live", "source": { "kind": "tracker", "run": "run3", "signal": "fused" },
          "mods": [{ "kind": "throbbing", "id": "fx7", "t0": 200, "t1": 500, "params": { "period": 800, "amount": 12 } }] },
        { "t0": 600, "t1": 1001, "state": "baked", "source": { "kind": "hand" },
          "join": { "type": "crossfade", "fadeL": 0, "fadeR": 1200, "meet": 0, "match": 1, "tidy": true, "strokes": 3 } }
      ],
      "runs": { "run3": { "tracker": "flow", "params": { "size": 160 } } }
    }
  }
}
```

Reference implementation: `src/lib/provenance.js`, `src/lib/io/funscript.js` (GPL-3.0-or-later). Conformance:
`test/format-specs.test.mjs`.

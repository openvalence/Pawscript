# Copy

Pawscript's user-visible text follows the OpenValence family's string standard. This page only points to it and
holds Pawscript's own glossary; it does not restate the rules.

## Where the rules live

- **The standard:** `Nucleus/.claude/rules/strings.md`, "User-visible strings: the standard and the string pass".
  Sections that govern Pawscript's text:
  - *The rubric, Everywhere*: every string.
  - *By kind, Phosphor UI*: tooltips, hints, placeholders, status lines, toasts, dialogs (Pawscript is held to the
    same bar as Phosphor).
  - *By kind, Refusals*: error toasts and messages.
  - *By kind, Instructions*: `docs/guide/*.md`.
  - *Hard constraints*: text a test or parser matches changes with it, in the same commit.
  - *The method: the string pass*, and *When it runs*.
- **American English:** `Nucleus/.claude/rules/governance.md`, law C-11.
- **App mechanics** (tooltip length, story words, no trailing period, a tip never repeats its label):
  `Phosphor/docs/COPY.md`, rules 1 to 4 and 10. Pawscript's tooltip is the kit `tooltip` / `tip`, never `title=`.
- **Comments:** governance.md C-12. Rationale, history and owner quotes go in comments and the guide, never in a string.

`test/strings-standard.test.mjs` checks the mechanical part of these rules on the command registry and on every
literal tooltip, tip, placeholder and toast in `src/`; each assertion names the rule it enforces.

**Keys.** A key is never typed into a text, because the keymap can change it. Write the command's id in braces,
`{track.run}`: toasts, tips and refusal reasons print the key it has now (`Registry.fill`; `fillKeys` for text shown
elsewhere). `test/keys-in-text.test.mjs` finds typed keys, `test/ui-names.test.mjs` finds the code's own names.

## Glossary: one name per thing

| Say | Never in UI text | Meaning |
|---|---|---|
| value | param, parameter | a setting of an effect or a transform |
| point | action, keyframe | one position at one time in a script |
| axis | channel, track | one funscript (stroke, roll, twist ...); its row is a *lane* |
| script | | the points of every axis |
| `.funscript` | | the file players read |
| shot | clip, segment, take, scene | a camera span between two cuts; there is no stored scene (docs/timeline-model.md) |
| action run | scene | the shots under one action, tracked as one item |
| cut | soft cut, hard cut | the boundary before a shot: the tracker reseeds there |
| camera type | shot type, camera move | what the camera does over a whole shot: Static, Moving, Turntable, POV top, POV bottom, Rides the stroke |
| Moving | pan, tilt, zoom, handheld | the camera type a Fusion track removes the camera for |
| Turntable | arc, orbit | the camera type of a camera that circles the action; a Fusion track keeps the camera in |
| action | region, span | what happens: a mark on the Actions row that runs to the next one, not bound to cuts |
| main action | base action | the action that makes the stroke where a secondary action lies over it |
| secondary action | | a second act over part of the main action, set to Blend, Override or Ignore |
| run | track result, tracking job | one tracker result over a range, drawn as a ghost |
| Flow track (method: Flow) | quick pass, flow pass | the pass over the whole video; nothing is painted |
| Fusion track (method: Fusion) | Track, grid track | follows the painted parts and points over the whole frame, and mixes their motion into one stroke |
| Track part | Track ROI, box track | follows one painted part by its mask |
| track (verb), the next track (noun) | Track | what any of the three does; capitalized only in "Track tab", "Track menu" and "Track part" |
| the mix | fusion (for the signal) | the parts of a Fusion run combined into one signal, the source **Fused**; "mix auto" / "mix edited" on a run. The controls keep their names: Fusion (its section), fusion pad, Fusion view |
| ghost | overlay, preview line | a run or reference drawn over a lane, not your points |
| painted frame | seed frame | the frame of a shot on which parts are painted |
| group | blob, mask set | a painted set of parts on a shot's painted frame |
| part | | one painted part of a group (names come from the part label settings) |
| Bottom / Top | receiver / giver | the receiving and the penetrating character, capitalized |
| modifier | effect | anything that shapes the strokes over a span: Knotting, Throbbing, Smooth, Reshape ... a mark on the Actions row's Modifiers lane |
| hand edit | effect | a Patch or a Nudge made by hand on the stroke: a block on the Hand edits row, there only while there are any |
| spurt | pulse, shot | one cumshot marker on its frame |
| anchor | pin | a point you fix that the tracked script must pass through |
| the tracker | sidecar, pawtrack, backend | the tracking engine |
| proxy | transcode | a playable copy of the video |
| Bake | Apply (a run) | make the live tracked script permanent points (the Bake model) |
| checkpoint | snapshot, version | a stored state of the project you can go back to |
| Publish | | write the `.funscript` files beside the video (the Bake model) |
| Machine | simulator | the Machine panel's simulated machine and body |
| Device preview | Machine preview | the ghost on the lane that shows what the device of the Device profile can play |
| Latency | | a value of the device profile: the time the device needs from a command to the motion |
| Latency offset | | the correction under Playback in the Device panel, on top of the profile's Latency |
| device | toy, hub (in general text) | real hardware played from the Device panel |
| range | selection span | the I/O range on the timeline |
| band | | an Autorange depth band (on the stroke lane) |

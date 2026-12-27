// settings.svelte.js -- persisted settings with a schema of defaults. One documented place: the storage key
// 'pawscript.settings', which start.js maps to the native settings file (src-tauri settings_get / settings_set:
// %APPDATA%\app.pawscript\settings.json); outside Tauri it is localStorage. Unknown keys are kept (a newer build's
// settings survive). One Settings object is shared by every open tab (paw-shgb).

import { migrateSettings } from './us-migrate.js';

/** Every setting, its default and what it does. Features may use their own keys ('<feature>.<name>'); they
 *  default to whatever the caller passes to get(key, fallback). A key listed here ignores that fallback: its
 *  `default` is today's behavior, and test/settings-schema.test.mjs checks every literal fallback in src/ against it.
 *
 *  The Settings panel (features/settings) is generated from this table, so each entry also says how it is shown:
 *    group     one of GROUPS (the panel's sections, in that order)
 *    label     the row's name; doc the one-line description (docs/copy.md: at most 60 characters, one fragment,
 *              sentence case, no trailing period). Long rationale lives in the comment above an entry, never in doc.
 *    choices   [[value, label], ...] for an enum (also its validity); min / max / step / unit for a number: the panel's
 *              field only (the features clamp what they read, as before; valid() is what the store refuses); the field
 *              snaps to min + k * step, so the default must sit on that grid; type when the default is null; folder: a folder path (or a list of them); file: a file path
 *    listed    false: never listed, even under Show advanced (the tracker view's own options); true: a held value that stays listed
 *              there for its reset (key bindings, the layouts), under "Remembered state"
 *    internal  state rather than a preference (layout blobs, MRU lists, display toggles with their own popover):
 *              only under the panel's "Show advanced"
 *    private   personal (a body size, folder paths): the usage log records the key only, never the value
 *    restart   read once when a tab opens: the change applies to tabs opened after it
 *    readonly  shown, not edited in the panel (it has its own editor elsewhere; doc says where)
 *    auto      the app sets it itself (a first-start decision): never marked as changed, no reset */
export const GROUPS = ['General', 'Interface', 'Keyboard', 'Timeline', 'Editing', 'Tracking', 'Painting parts', 'Part look', 'Video & cache', 'Playback & device', 'Machine', 'Machine look', 'Projects & tabs', 'Models', 'Updates', 'Remembered state', 'Advanced'];

const PCT = { min: 0, max: 100, step: 5, unit: '%' };
const ONOFF_BLOB = (label, doc, d = true) => ({ default: d, group: 'Tracking', internal: true, label: 'Tracker view: ' + label, doc });
const OPACITY_BLOB = (label, d) => ({ default: d, ...PCT, group: 'Tracking', internal: true, label: 'Tracker view: ' + label, doc: 'Opacity of this layer' });

export const SCHEMA = {
  // ---------------- General ----------------
  'ui.theme':            { default: 'dark', group: 'General', label: 'Theme', doc: 'Also in the View menu', choices: [['dark', 'Dark'], ['light', 'Light'], ['contrast', 'High contrast']] },
  'ui.density':          { default: 'default', group: 'General', label: 'Density', doc: 'Control, row and lane strip size, also in the View menu', choices: [['compact', 'Compact'], ['default', 'Default'], ['comfortable', 'Comfortable']] },
  // app.svelte.js toast(): an error toast's timeout (it was 9 s, hard-coded); info / ok / warn keep 4 s, quiet 1.4 s
  'ui.toastErrorS':      { default: 9, min: 2, max: 60, step: 1, unit: 's', group: 'General', label: 'Error messages stay', doc: 'Seconds an error toast stays on screen' },
  // onboard/steps.js initHints: a profile with no recent projects gets the hints once; null = not decided yet (so the
  // default must stay null, not false: false would mean "decided off" and a new profile would never see them)
  'onboard.hints':       { default: null, type: 'boolean', auto: true, valid: (v) => typeof v === 'boolean', group: 'General', label: 'First-run hints', doc: 'The next step under the menus, also in the Help menu' },
  'onboard.card':        { default: true, group: 'General', label: 'First steps row', doc: 'Tour, sample and quick start on an empty Projects page' },
  // onboard/questions.svelte.js: null = not decided yet, '' = a new profile whose setup is not finished, else the version it was asked up to
  'onboard.asked':       { default: null, type: 'string', auto: true, internal: true, valid: (v) => typeof v === 'string', group: 'General', label: 'Setup asked', doc: 'The version whose setup questions you answered' },
  // onboard/tour/tour.svelte.js: {path, id, began} of the guided tour that was left, so Help › Take the tour goes on there
  'onboard.tour':        { default: null, type: 'object', private: true, group: 'General', internal: true, label: 'Tour', doc: 'Where the guided tour was left' },
  // the setup's first question; 'live': a new video's document starts with its Live action switch on (app.svelte.js newVideo)
  'onboard.scripts':     { default: 'both', group: 'General', label: 'Video type', doc: 'Live action: new videos open with its switch on', choices: [['animation', 'Animation'], ['live', 'Live action'], ['both', 'Both']] },
  // what you do (commands, undo, tracker runs, modifiers, tags, settings, toasts, panels, playback) goes to one JSONL file
  // per day, usage-YYYY-MM-DD.jsonl in the local data folder (data_dir in Help > About), and to the Help > Usage report
  // ring. Local only, never uploaded; dev/usage-report.mjs summarizes it. The fix log (fixes.jsonl) follows it.
  'usage.log':           { default: true, group: 'General', label: 'Usage log', doc: 'Commands, edits and errors in a daily file on this PC' },
  // onboard/steps.js helpPage: null = decided by the hints (start) or not (keys)
  'help.page':           { default: null, type: 'string', group: 'General', internal: true, label: 'Help page', doc: 'The guide’s last page' },
  'help.guide':          { default: false, group: 'General', internal: true, label: 'Guide panel', doc: 'The guide has its tab in the dock' },
  'onboard.dismissed':   { default: [], group: 'General', internal: true, label: 'Dismissed hints', doc: 'The next-step hints you closed' },

  // ---------------- Interface ----------------
  // paw-sefm1 (ui/kit/dither-fx.js ditherOn): the fills made of dither cells (sliders, tabs, job buttons, the timeline, the
  // library); off: the flat fills they replaced
  'ui.ditherFills':      { default: true, group: 'Interface', label: 'Dither fills', doc: 'Fills and meters drawn in small cells' },

  // ---------------- Keyboard ----------------
  // paw-5z78: how Space, Tab and the arrows behave (app/commands.js keyRoute; docs/guide/keys.md). Never a setting: nothing
  // behind a modal dialog acts on a key, and the panic stop works everywhere.
  // on: the arrows nudge what you selected in an editor (a curve handle, the fusion pad, an anchor, modifiers); off: they
  // always step frames
  'keys.arrowsNudgeSelection': { default: true, group: 'Keyboard', label: 'Arrows nudge the selection', doc: 'Off: the arrows always step frames' },
  // play: play or pause the video (Enter picks); pick: pick the highlighted item, as most apps do
  'keys.spaceInMenus':   { default: 'play', group: 'Keyboard', valid: (v) => v === 'play' || v === 'pick', label: 'Space in menus', doc: 'With a menu or list open: play the video or pick', choices: [['play', 'Play'], ['pick', 'Pick']] },
  // Tab and the arrows move between controls and Space presses the focused one, for working without a mouse; off: they always
  // go to the video and the timeline
  'keys.uiNavigation':   { default: false, group: 'Keyboard', label: 'Keyboard navigation of the interface', doc: 'Tab and arrows move between controls, Space presses' },
  'edit.posStep':        { default: 5, min: 1, max: 50, step: 1, unit: 'pos', group: 'Editing', label: 'Position nudge step', doc: 'How far Up / Down moves a point (Shift+Up / Down: 1)' },
  'view.seekStepMs':     { default: 1000, min: 100, max: 60000, step: 100, unit: 'ms', group: 'Timeline', label: 'Shift+arrow jump', doc: 'How far Shift+Left / Right moves the playhead' },
  // paw-5zpf (app/commands.js PRESETS): which default keys the commands have. blender: the number row picks the lane's selection
  // mode (1 point, 2 segment, 3 stroke, 4 cycle), E extrudes, R rotates, F fills (Refine), . the pivot; points are placed with E,
  // Insert, the pointer or the NumPad digits. ofs: OpenFunscripter's number row places points, R records, , / . step points.
  // Your own rebound keys (keys.overrides) win over either; switching keeps them. An old settings file has none: blender.
  'keys.preset':         { default: 'blender', group: 'Keyboard', valid: (v) => v === 'blender' || v === 'ofs', label: 'Keymap', doc: 'Number row: selection modes (Blender) or points (OFS)', choices: [['blender', 'Blender'], ['ofs', 'OFS']] },
  'keys.overrides':      { default: {}, group: 'Remembered state', internal: true, listed: true, label: 'Key bindings', doc: 'Your rebound keys, edited in the Shortcuts panel' },

  // ---------------- Playback & device ----------------
  'player.follow':       { default: true, group: 'Timeline', label: 'Follow playhead', doc: 'The timeline scrolls along while playing' },
  'player.rate':         { default: 1, valid: (v) => v >= 0.05 && v <= 16, min: 0.05, max: 16, step: 0.05, unit: '×', group: 'Playback & device', internal: true, label: 'Playback rate', doc: 'The last playback rate' },
  // app/device-preview.svelte.js: what the device profile's kinematics can play, drawn as a ghost (View menu too)
  'view.machinePreview': { default: false, group: 'Playback & device', label: 'Device preview', doc: 'What a named device can play, as a ghost on the lane' },
  // paw-fdryc (features/lanes/device-lines.svelte.js): what the lanes draw between two points. It was the switch 'view.showLinear' (us-migrate.js)
  'view.lines':         { default: 'curve', group: 'Playback & device', label: 'Lines between points', doc: 'The curve is PCHIP, as devices are driven', choices: [['curve', 'Curve'], ['device', 'As my device moves'], ['straight', 'Straight']] },
  // the device profile carries the speed limit and range (review/logic/profiles.js); its choices come from the profile
  // list (built in + your own: the panel asks features/review). Device panel and Review › Device and heatmap set it too.
  'review.profile':      { default: 'generic', type: 'string', group: 'Playback & device', label: 'Device profile', doc: 'Limits for the device and Device safe export' },
  'playback.scrub':      { default: true, group: 'Playback & device', label: 'Follow scrubbing while paused', doc: 'The device moves while you scrub the video' },
  'playback.invert':     { default: false, group: 'Playback & device', label: 'Invert on the device', doc: 'The device plays 100 as 0 and 0 as 100' },
  'playback.offsetMs':   { default: 0, min: -500, max: 500, step: 5, unit: 'ms', group: 'Playback & device', label: 'Latency offset', doc: 'Negative makes the device move earlier, positive later' },
  'playback.range':      { default: [0, 100], group: 'Playback & device', internal: true, label: 'Device range', doc: 'Part of the stroke the device uses, Device panel' },
  'playback.device':     { default: '', group: 'Playback & device', internal: true, label: 'Last device', doc: 'The device connected last' },
  'review.profiles':     { default: [], group: 'Playback & device', internal: true, label: 'Your device profiles', doc: 'Profiles you made in the Device panel' },
  'video.volume':        { default: 1, min: 0, max: 1, step: 0.05, group: 'Playback & device', internal: true, label: 'Volume', doc: 'The video volume' },
  'video.muted':         { default: false, group: 'Playback & device', internal: true, label: 'Muted', doc: 'The video sound is off' },
  // playback/DevicePanel.svelte: the Valence hub (a WebSocket device server); host and port are an address on your network
  'playback.valence.host': { default: '', type: 'string', private: true, group: 'Playback & device', label: 'Valence hub address', doc: 'Host of the Valence hub, Device panel' },
  'playback.valence.port': { default: 82, min: 1, max: 65535, step: 1, group: 'Playback & device', label: 'Valence hub port', doc: 'Port of the Valence hub, Device panel' },
  'playback.valence.tokens': { default: {}, private: true, group: 'Playback & device', internal: true, label: 'Valence pairing', doc: 'The pairing the hub gave this PC' },
  'playback.valence.instanceId': { default: '', type: 'string', private: true, group: 'Playback & device', internal: true, label: 'Valence instance', doc: 'This PC’s name to the hub' },
  // review/DevicePanel.svelte › Heatmap: the overview heatmap's color scale and its top (0 = the device profile's speed limit)
  'review.checkDevice':  { default: false, group: 'Playback & device', label: 'Check the device profile', doc: 'Review also flags what the device profile cannot follow' },
  'review.heatmapScale': { default: 'heat', group: 'Timeline', label: 'Speed color scale', doc: 'Color scale of the speed heatmap', choices: [['heat', 'Heat'], ['viridis', 'Viridis'], ['cividis', 'Cividis'], ['gray', 'Gray']] },
  'review.heatmapMax':   { default: 0, min: 0, max: 2000, step: 10, unit: 'pos/s', group: 'Timeline', label: 'Speed color top', doc: '0 follows the 800 pos/s ceiling' },
  'review.scope':        { default: 'active', group: 'Playback & device', label: 'Review checks', doc: 'Problems of the focused lane or of every lane', choices: [['active', 'Focused lane'], ['all', 'Every lane']] },
  'review.strokeMm':     { default: {}, group: 'Playback & device', internal: true, label: 'Stroke window per device', doc: 'The stroke length set for each device profile' },

  // ---------------- Video & cache ----------------
  // probes, peaks, thumbnails, proxies, scrub caches; least recently used entries go first (the open video's never)
  'media.cacheGb':       { default: 2, valid: (v) => v >= 0.5 && v <= 512, min: 0.5, max: 512, step: 0.5, unit: 'GiB', group: 'Video & cache', label: 'Media cache size', doc: 'The oldest entries go first when it is full' },
  // paw-tprc: read by the shell itself from settings.json (commands.rs media_cache_dir) at every cache use: an absolute
  // folder, made if missing; empty or anything else = <app cache>\media-cache. The old folder's entries stay where they are.
  // A shell before paw-shell5 ignores it.
  'media.cacheDir':      { default: '', type: 'string', folder: true, private: true, valid: (v) => typeof v === 'string', group: 'Video & cache', label: 'Media cache folder', doc: 'Empty: in the app data folder' },
  // an all-intra copy of every opened video (hover-scrub jumps decode one frame); features/video/ScrubCacheDialog too
  'video.scrubCache':    { default: true, group: 'Video & cache', label: 'Build a scrub cache', doc: 'Every opened video, for instant hover scrubbing' },
  // features/video/transport.js defaultProxy: the size made when none is picked (was 720, hard-coded), else the largest below it
  'video.proxyHeight':   { default: 720, group: 'Video & cache', label: 'Proxy height', doc: 'Size of a playable copy when none is picked', choices: [[1080, '1080p'], [720, '720p'], [480, '480p']] },
  'video.ui':            { default: null, type: 'object', group: 'Video & cache', internal: true, label: 'Video pane options', doc: 'Guides and the pane options of the video' },
  // paw-j5tlo: the position bar on the shaft's appearance (width, opacity, color, end labels), one for every video (features/video/posbar.js LOOK_KEY)
  'video.posbar.look':   { default: null, type: 'object', group: 'Video & cache', internal: true, label: 'Position bar look', doc: 'Width, opacity, color and labels of the shaft bar' },
  // video/Sr6View.svelte (paw-jyde.2): the six-axis preview's box, view and exaggeration
  'video.sr6view':       { default: null, type: 'object', group: 'Video & cache', internal: true, label: 'Six-axis preview', doc: 'Its place, view and exaggeration' },

  // ---------------- Tracking ----------------
  // tracking.svelte.js: the tracker a new session starts on (the one picked last; a pick that is not installed, or a
  // grayed one, falls back to TAPNext++ with one note). The panel lists the trackers the tracker sent.
  'tracking.lastTracker': { default: '', type: 'string', group: 'Tracking', label: 'Tracker', doc: 'The tracker a new session starts on, the one picked last' },
  // tracking.svelte.js listing: a default for each tracker's own 'model' / 'box_points' param where it has one (TAPNext++
  // model: auto = 256, or 512 for a small painted part; 512 is 3.6x slower with twice the VRAM). The run's param still wins.
  'tracking.model':      { default: '256', group: 'Tracking', label: 'Model input size', doc: 'Auto: 512 for small parts, 3.6× slower, twice the VRAM', choices: [['256', '256'], ['auto', 'Auto']] },
  'tracking.boxPoints':  { default: 64, min: 4, max: 4096, step: 4, group: 'Tracking', label: 'Points in the box', doc: 'Points a box or click track seeds' },
  // min / step 16: what the Track menu and the Tracker panel always stepped (one widget, app/Prop.svelte, in both)
  'tracking.gridPoints': { default: 512, valid: (v) => v >= 4 && v <= 4096, min: 16, max: 4096, step: 16, group: 'Tracking', label: 'Grid points', doc: 'Points of a Fusion track over the whole picture' },
  // tracking/track-store.svelte.js arrive / lib/rederive.js arrivalShots (paw-lji3): a new run arrives with Smart stroke on where it can
  // fuse; off = it arrives off (a re-track still carries the earlier run's shot settings)
  'tracking.smartStroke': { default: true, group: 'Tracking', label: 'Smart stroke on new runs', doc: 'A new run fuses its parts where it can' },
  'tracking.scenes':     { default: 'document', group: 'Tracking', label: 'Cuts while tracking', doc: 'The timeline’s cuts, found while tracking, or none', choices: [['document', 'Timeline'], ['detect', 'Detect'], ['one', 'None']] },
  // per-point overlays: trails by motion group or direction, the tracker view (value blobs, its options tracking.blobs.*), dots
  'tracking.trails':     { default: 'blobs', valid: (v) => ['groups', 'direction', 'blobs', 'off'].includes(v), group: 'Tracking', label: 'Run overlay', doc: 'What a run draws over the video', choices: [['groups', 'Groups'], ['direction', 'Direction'], ['blobs', 'Tracker view'], ['off', 'Points only']] },
  // features/tracking/ActivityOverlay.svelte (paw-pktnm): a running Track's live data dithered over the video; also the View menu
  'tracking.activity':   { default: true, group: 'Tracking', label: 'Tracking activity on the video', doc: 'Live points, masks, motion and progress of a running track' },
  // tracking.svelte.js: a job with no progress this long fails (x4 on the CPU)
  'tracking.stallTimeoutS': { default: 600, min: 30, max: 7200, step: 30, unit: 's', group: 'Tracking', label: 'Stall timeout', doc: 'A track with no progress this long fails' },
  // TrackingOverlay (paw-6cx3a): the shaft drawn on the video, with its label and handles (View > Show the shaft on the video)
  'tracking.shaftOverlay': { default: true, group: 'Tracking', label: 'Shaft on the video', doc: 'Full length, tracked depth and handles over the shaft' },
  'tracking.shaftData':  { default: false, group: 'Tracking', label: 'Shaft data on the lane', doc: 'The shaft’s own trace on the Track lane' },
  // seed library (paw-bn2): folders whose .pawproj files (not in subfolders) the learned seeder trains on; their painted groups
  // (and accepted / fixed suggestions) are its labels. Empty = the folders of the recently opened videos and projects; the
  // current project is always included.
  'tracking.seeder.folders': { default: [], valid: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'), folder: true, private: true, group: 'Painting parts', label: 'Suggestion folders', doc: 'More projects to learn from, besides the recent ones' },
  // paw-26iv, PROTOCOL v4.28: auto = taggerine when its optional pack is installed (trackers/.cache/taggerine) and a GPU is
  // there, else Hydra (built in). Changing it makes the next Train retrain the head (it is only used with its own features).
  'tracking.seeder.features': { default: 'auto', valid: (v) => ['auto', 'hydra'].includes(v), group: 'Painting parts', label: 'Suggestion source', doc: 'Auto uses taggerine when installed, else Hydra', choices: [['auto', 'Auto'], ['hydra', 'Hydra']] },
  // paw-26iv / paw-r6t0 (PROTOCOL v4.34): the seeder locates a part and SAM 2 draws it from the seeder's peak (needs SAM;
  // where SAM disagrees the seeder's blob is used, cleaned and smoothed); off = the seeder's blob, cleaned and smoothed.
  'tracking.seeder.sam': { default: true, group: 'Painting parts', label: 'SAM 2 outlines suggested parts', doc: 'Off: the suggestion’s own outline, cleaned' },
  'tracking.groups.collapsed': { default: false, group: 'Painting parts', internal: true, label: 'Groups bar folded', doc: 'Also the fold button at the top of the bar' },
  'tracking.groups.brush': { default: 0.04, min: 0.005, max: 0.25, step: 0.005, group: 'Painting parts', label: 'Brush size', doc: 'Radius as a share of the frame height, 0.04 is 4 %' },
  // GroupsOverlay.svelte .gdock: the bar's background over the picture (was 48 %, hard-coded); its icons stay solid
  'tracking.groups.barOpacity': { default: 48, min: 10, max: 100, step: 2, unit: '%', group: 'Painting parts', label: 'Groups bar opacity', doc: 'How solid the bar’s background is over the picture' },
  'tracking.groups.askAfter': { default: false, group: 'Painting parts', label: 'Ask for the part after each new group', doc: 'The part picker opens as soon as a stroke makes one' },
  // paw-iwb7: asked for by the owner ("move my cursor to the paint area"): Tab over the timeline (hover scrub on) puts the OS pointer
  // on the picture, where the take was last painted, else its middle. The frame under the pointer is taken either way.
  'tracking.groups.tabPointer': { default: true, group: 'Painting parts', label: 'Tab moves the pointer to the picture', doc: 'Tab over the timeline: the pointer jumps onto the picture' },
  'tracking.groups.autoFromRepeats': { default: true, group: 'Painting parts', label: 'Fill shots from repeats', doc: 'A shot without groups gets the groups of a repeated frame' },
  'tracking.groups.circle': { default: false, group: 'Painting parts', internal: true, label: 'Circle to fill', doc: 'Loop a part with the brush to fill it' },
  'tracking.groups.grow': { default: false, group: 'Painting parts', internal: true, label: 'Grow with SAM', doc: 'Dab a part and SAM outlines it' },
  'tracking.groups.snap': { default: false, group: 'Painting parts', internal: true, label: 'Edge snap', doc: 'Brush strokes snap to the part’s edges' },
  'tracking.groups.snapStrength': { default: 50, min: 0, max: 100, step: 5, unit: '%', group: 'Painting parts', label: 'Edge snap strength', doc: 'How hard a stroke is pulled to an edge' },
  // features/tracking/snap.js MARGIN_DEFAULT: about 0.45 mask px on a large part, just off the dark outline pixels
  'tracking.groups.margin': { default: 15, min: 0, max: 100, step: 5, unit: '%', group: 'Painting parts', label: 'Edge margin', doc: 'How far inside a snapped edge the paint stops' },
  'labeling.margin':        { default: 0, min: 0, max: 100, step: 5, unit: '%', group: 'Painting parts', label: 'Label edge margin', doc: 'How far inside a part edge the paint stops on label pictures' },
  'tracking.groups.pulse': { default: true, group: 'Painting parts', label: 'Pulse the active group', doc: 'Off: its outline stays still' },
  // GroupsOverlay.svelte / group-labels.js (paw-6m6o, asked for by the owner: a dozen names piled up): smart = full names for the
  // active, hovered and '?' groups, a short tag ('RS', 'LT2') for the rest; all = every name; none = the hovered one's as a tip.
  // Every label sits clear of the others. Shift+H (tracking.groupsLabels) cycles it
  'tracking.groups.labels': { default: 'smart', group: 'Painting parts', label: 'Group labels', doc: 'Smart: names for the active, hovered and unsure', choices: [['smart', 'Smart'], ['all', 'All'], ['none', 'None']] },
  // paw-c1m1: how painted parts look (features/tracking/group-look.js); a look only, nothing stored or tracked changes
  'tracking.groups.ditherCell': { default: 4, min: 2, max: 16, step: 1, unit: 'px', group: 'Part look', label: 'Part look: cell size', doc: 'One cell size for every part' },
  'tracking.groups.ditherDot': { default: 100, min: 30, max: 100, step: 5, unit: '%', group: 'Part look', label: 'Part look: dot size', doc: 'The filled share of each cell; less leaves gaps' },
  'tracking.groups.ditherOpacity': { default: 92, min: 10, max: 100, step: 2, unit: '%', group: 'Part look', label: 'Part look: fill opacity', doc: 'How solid the dither dots are over the picture' },
  // the look panel (GroupsOverlay; group-look.js LOOK_KEYS): the scene tool and the labeling workspace share them; the contrast cells are drawn on label pictures only
  'tracking.groups.contrastCells': { default: 50, min: 0, max: 100, step: 5, unit: '%', group: 'Part look', label: 'Part look: contrast cells', doc: 'Share of the gaps in a region that flip the brightness' },
  'tracking.groups.contrastStrength': { default: 25, min: 0, max: 60, step: 5, unit: '%', group: 'Part look', label: 'Part look: contrast strength', doc: 'How far those cells push the brightness' },
  'tracking.groups.outlineWidth': { default: 1.25, min: 0.5, max: 4, step: 0.25, unit: 'px', group: 'Part look', label: 'Part look: outline width', doc: 'The line round every region' },
  'tracking.groups.outlineBacking': { default: 70, min: 0, max: 100, step: 5, unit: '%', group: 'Part look', label: 'Part look: outline backing', doc: 'The dark line under it: reads on light pictures' },
  'tracking.groups.secHue': { default: 150, min: 0, max: 180, step: 5, unit: '°', group: 'Part look', label: 'Secondary hue shift', doc: 'How far a secondary turns from its part color' },
  'tracking.groups.secCover': { default: 75, min: 25, max: 100, step: 25, unit: '%', group: 'Part look', label: 'Secondary stripes', doc: 'How much of a secondary its stripes cover' },
  'tracking.groups.secOutline': { default: 1.25, min: 0.5, max: 3, step: 0.25, unit: 'px', group: 'Part look', label: 'Secondary outline', doc: 'The light line round a secondary' },
  'tracking.groups.labelSize': { default: 100, min: 60, max: 200, step: 10, unit: '%', group: 'Part look', label: 'Part look: label size', doc: 'The names on the picture' },
  'tracking.groups.labelBacking': { default: 72, min: 0, max: 100, step: 4, unit: '%', group: 'Part look', label: 'Part look: label backing', doc: 'The dark plate under each name' },
  'tracking.suggest.confidence': { default: 0.8, min: 0.3, max: 1, step: 0.05, group: 'Painting parts', label: 'Suggestion confidence', doc: 'Suggestions under this share are hidden, 0.8 is 80 %' },
  // run-level overrides (lib/runs-channel.js CHANNEL_FIT: stitch smart | off, minGapMs)
  'tracking.channelFit': { default: {}, valid: (v) => !!v && typeof v === 'object', group: 'Tracking', internal: true, label: 'Channel fit', doc: "How a run's scenes are stitched" },
  'tracking.dock.hidden': { default: [], valid: (v) => Array.isArray(v), group: 'Tracking', internal: true, label: 'Tracker dock hidden', doc: 'Channels whose points the tracker dock hides' },
  // tracking/folds.js: which folds of the Tracker panel are open ({fold id: true})
  // features/tracking/TrackerPanel.svelte (paw-mwzp.2): the Runs section's grouping, by the shot a run plays in or by its tracker
  'tracking.runsGroup': { default: 'shot', group: 'Tracking', internal: true, label: 'Runs grouped by', doc: 'The Runs list in the Tracker panel', choices: [['shot', 'By shot'], ['tracker', 'By tracker']] },
  'tracking.runsEvery': { default: false, group: 'Tracking', internal: true, label: 'Runs of every shot', doc: 'List the runs of every shot, not only the current one' },
  'tracking.panel.open': { default: {}, group: 'Tracking', internal: true, label: 'Tracker panel folds', doc: 'Which folds of the Tracker panel are open' },
  'tracking.skeleton': { default: false, group: 'Tracking', internal: true, label: 'Tracker view: skeleton', doc: 'The seed skeleton carried by the tracked points' },
  'tracking.dock.collapsed': { default: false, group: 'Tracking', internal: true, label: 'Tracker dock icons only', doc: 'The tracker dock as a narrow strip' },
  // blobs view display options (features/tracking/blobs.js BLOB_SCHEMA; the overlay's options button); display only.
  // follow: selection = only the selected shots' trackers (none selected: the playhead's); playhead = every scene's as the video
  // plays through it (command tracking.followPlayhead)
  'tracking.blobs.follow': { default: 'selection', valid: (v) => ['selection', 'playhead'].includes(v), group: 'Tracking', internal: true, label: 'Tracker view: follow', doc: 'The selected shots’ trackers, or the playhead’s', choices: [['selection', 'Selection'], ['playhead', 'Playhead']] },
  'tracking.blobs.opacity': { default: 100, valid: (v) => v >= 0 && v <= 100, ...PCT, group: 'Tracking', internal: true, label: 'Tracker view: opacity', doc: 'The whole overlay’s opacity' },
  // a heatmap over each group's area in its color: the glow grows with the group's point spacing (a dense grid blobs into one surface)
  'tracking.blobs.heat': ONOFF_BLOB('heatmap', 'A glow over each group’s area in its color'),
  'tracking.blobs.heatOpacity': { ...OPACITY_BLOB('heatmap opacity', 70), valid: (v) => v >= 0 && v <= 100 },
  // a multiple of each group's typical point spacing (1.5 to 8 % of the frame height)
  'tracking.blobs.heatSize': { default: 1.6, valid: (v) => v >= 0.5 && v <= 4, min: 0.5, max: 4, step: 0.1, unit: '×', group: 'Tracking', internal: true, label: 'Tracker view: heat size', doc: 'Heat blob size, bigger merges more' },
  'tracking.blobs.heatShows': { default: 'both', valid: (v) => ['density', 'speed', 'both'].includes(v), group: 'Tracking', internal: true, label: 'Tracker view: heat shows', doc: 'Where the points are, what moves, or both', choices: [['density', 'Density'], ['speed', 'Speed'], ['both', 'Both']] },
  // a part's lighter, static gray, unassigned white; pinned members ringed; a just-occluded point hollow for a few frames
  'tracking.blobs.points': ONOFF_BLOB('points', 'Every visible point as a dot in its group’s color'),
  'tracking.blobs.pointsOpacity': { ...OPACITY_BLOB('points opacity', 90), valid: (v) => v >= 0 && v <= 100 },
  // the pinned parts seeded from the tagger (PROTOCOL v4.6): dash-dot outlines, point count, anchored center, _proj gauge
  'tracking.blobs.seeded': ONOFF_BLOB('parts', 'Pinned parts as outlines with their centers'),
  'tracking.blobs.seededOpacity': { ...OPACITY_BLOB('parts opacity', 100), valid: (v) => v >= 0 && v <= 100 },
  // per moving group: anchored center crosshair, label (g1..g4, name, members, share, speed), 0.25 s velocity arrow
  'tracking.blobs.bodiesOpacity': { ...OPACITY_BLOB('bodies opacity', 100), valid: (v) => v >= 0 && v <= 100 },
  // cam_x / cam_y as an arrow (0.5 s of travel), the camera kind, a grid glued to the background
  'tracking.blobs.camera': ONOFF_BLOB('camera', 'The camera’s motion as an arrow and a grid'),
  'tracking.blobs.cameraOpacity': { ...OPACITY_BLOB('camera opacity', 80), valid: (v) => v >= 0 && v <= 100 },
  // custom axis, else the reported direction, else a PCA estimate
  'tracking.blobs.axis': ONOFF_BLOB('axis', 'The run’s stroke axis through the frame'),
  // off: only the hovered, soloed, lane-selected or primary thing keeps one; hold Alt to see every label in full
  'tracking.blobs.labels': { default: 'short', valid: (v) => ['off', 'short', 'full'].includes(v), group: 'Tracking', internal: true, label: 'Tracker view: labels', doc: 'Labels over the video: off, short or full', choices: [['off', 'Off'], ['short', 'Short'], ['full', 'Full']] },
  'tracking.blobs.trails': ONOFF_BLOB('center paths', 'Each group’s center path, 2 s back and ahead'),
  'tracking.blobs.occluded': ONOFF_BLOB('occluded points', 'Every occluded point as a small square', false),
  // while the shot uses the fused signal (lib/fusion.js): a ring and share per part, the pairs used, the fused result
  'tracking.blobs.fusion': ONOFF_BLOB('fusion view', 'How each part feeds the fused signal'),
  'tracking.blobs.hud': ONOFF_BLOB('info card', 'The run’s numbers beside the tracker dock', false),
  'tracking.blobs.spark': ONOFF_BLOB('sparkline', 'A 3 s sparkline of the signals in the card'),

  // ---------------- Timeline & lanes ----------------
  // the gray frame cursor: the frame that contains the playhead, drawn at its start (the pink playhead stays smooth)
  'timeline.frameCursor': { default: 'full', valid: (v) => v === 'off' || v === 'ruler' || v === 'full', group: 'Timeline', label: 'Frame cursor', doc: 'The gray playhead frame: on the ruler, every row, or off', choices: [['off', 'Off'], ['ruler', 'Ruler'], ['full', 'Every row']] },
  // repeated frames as colored ticks on the ruler's top edge, one color per picture; worked out once per video in the
  // background (media cache). Off: no strip and no pass.
  'timeline.repeats':    { default: true, group: 'Timeline', label: 'Repeated frames on the ruler', doc: 'A colored tick per repeated picture' },
  'timeline.transitions': { default: true, group: 'Timeline', label: 'Fades on the ruler', doc: 'Fades and dissolves marked on the ruler' },
  // the data lines' width (lib/line-widths.js): one main width, each kind of line + or - from it (defaults: the old widths)
  'lines.width':         { default: 1.25, min: 0.5, max: 5, step: 0.25, unit: 'px', group: 'Timeline', label: 'Line width', doc: 'The main width of every data line on the timeline' },
  'lines.script':        { default: 0.35, min: -3, max: 3, step: 0.05, unit: 'px', group: 'Timeline', label: 'Line width: what plays', doc: 'The line that plays, + or - from the main width' },
  'lines.points':        { default: -0.35, min: -3, max: 3, step: 0.05, unit: 'px', group: 'Timeline', label: 'Line width: script', doc: 'The points under a modifier, + or - from main' },
  'lines.ghost':         { default: 0, min: -3, max: 3, step: 0.05, unit: 'px', group: 'Timeline', label: 'Line width: ghosts', doc: 'Run, reference and preview ghosts, + or - from main' },
  'lines.tracking':      { default: 0, min: -3, max: 3, step: 0.05, unit: 'px', group: 'Timeline', label: 'Line width: tracking', doc: 'The tracking lane signals, + or - from main' },
  'timeline.sceneGuides': { default: true, group: 'Timeline', label: 'Cut guide lines', doc: 'A line through the lanes at each cut' },
  // features/timeline/mod-span.js: how long a modifier or a secondary action with no end given is
  'timeline.addLength':  { default: 4, min: 0.5, max: 60, step: 0.5, unit: 's', group: 'Timeline', label: 'Length of a new range', doc: 'A modifier or secondary action with no end set' },
  'timeline.cardOpen':    { default: {}, group: 'Timeline', internal: true, label: 'Modifier card folds', doc: 'Which rows of the modifier card are open' },
  'timeline.fxInputs':   { default: false, group: 'Timeline', label: 'Modifier number fields', doc: 'Number fields under a modifier’s curve' },
  // Task 3.2 (features/timeline/kinds-hidden.js): the item kinds hidden on every tab (a row with all its kinds hidden leaves a stub);
  // the Actions row's expanded view (a lane per kind); the tags the user made, offered in every project
  'timeline.hiddenKinds': { default: [], group: 'Timeline', internal: true, label: 'Hidden kinds', doc: 'Actions, shots and the rest you hid' },
  'timeline.actionsExpanded': { default: false, group: 'Timeline', internal: true, label: 'Actions expanded', doc: 'The Actions row shows a lane per kind' },
  'timeline.modRecent':  { default: [], group: 'Timeline', internal: true, label: 'Last used modifiers', doc: 'First in the add menu’s Modifier list' },
  // the Modifiers panel (features/timeline/looks.svelte.js): his looks, checked by lib/fx-looks.js readLooks wherever they are read
  'fx.looks': { default: [], group: 'Timeline', internal: true, label: 'Your looks', doc: 'Modifier looks you saved, offered in every project' },
  'fx.defaultLook': { default: {}, group: 'Timeline', internal: true, label: 'Default looks', doc: 'The look a new modifier of each kind starts from' },
  'fx.recent': { default: [], group: 'Timeline', internal: true, label: 'Recent looks', doc: 'The looks you used last' },
  'fx.folded': { default: [], group: 'Timeline', internal: true, label: 'Folded look groups', doc: 'The groups you folded in the Modifiers panel' },
  'timeline.customTags': { default: [], group: 'Timeline', internal: true, label: 'Your tags', doc: 'Action tags you made, offered in every project' },
  // LaneView.svelte (the Track-lane merge changed what a plain drag does there): a plain drag on empty space or an unselected
  // segment box-selects (as always) or pans; with Shift / Ctrl / Alt it box-selects either way, middle drag always pans
  // paw-5zpf (features/lanes/elements.js): what a click, B, C, A, Alt+click and Ctrl+click take on a lane; the lane toolbar's
  // four buttons and the number row (Blender keymap) switch it
  'lanes.selectMode':    { default: 'point', group: 'Editing', internal: true, valid: (v) => ['point', 'segment', 'stroke', 'cycle'].includes(v), label: 'Select mode', doc: 'What a click takes: point, segment, stroke or cycle', choices: [['point', 'Point'], ['segment', 'Segment'], ['stroke', 'Stroke'], ['cycle', 'Cycle']] },
  // paw-5zpf (features/lanes/pivot.js): what S and R work about; the lane toolbar and . (Blender keymap) pick it
  'lanes.pivot':         { default: 'middle', group: 'Editing', internal: true, valid: (v) => ['start', 'middle', 'end', 'playhead', 'active', 'individual'].includes(v), label: 'Pivot', doc: 'What scale and rotate work about', choices: [['start', 'Start'], ['middle', 'Middle'], ['end', 'End'], ['playhead', 'Playhead'], ['active', 'Active element'], ['individual', 'Individual origins']] },
  'lanes.dragAction':    { default: 'box', group: 'Editing', label: 'Drag on the stroke lane', doc: 'Plain drag on empty space: box select or pan', choices: [['box', 'Box select'], ['pan', 'Pan']] },
  // lib/selmodal.js (C, circle select on the timeline): the brush radius; the wheel and [ / ] change it while C is on
  'timeline.circleRadius': { default: 24, min: 4, max: 200, step: 1, unit: 'px', group: 'Timeline', label: 'Circle select radius', doc: 'Brush size; the wheel or [ ] change it while selecting' },
  // LaneView.svelte onDbl: a double-click on empty lane space adds a point there (as always) or zooms to fit
  'lanes.dblClick':      { default: 'add', group: 'Editing', label: 'Double-click on empty lane', doc: 'Add a point there, or fit the whole video', choices: [['add', 'Add a point'], ['fit', 'Fit the view']] },
  'edit.snapFrames':     { default: true, group: 'Editing', label: 'Snap to frames', doc: 'New and moved points snap to video frames' },
  // features/timeline/fold.svelte.js, lib/fold.js: the playhead, frame steps and snapping skip held frames (animation on twos / threes)
  'timeline.foldHeld':   { default: false, group: 'Timeline', label: 'Fold held frames', doc: 'Scrub, step and snap only to frames with a new drawing' },
  'lanes.snapCuts':      { default: true, group: 'Editing', label: 'Snap to cuts', doc: 'Moved points snap to shot cuts' },
  'lanes.snapGhosts':    { default: false, group: 'Editing', label: 'Snap to ghosts', doc: 'Moved points snap to the turns of ghosts' },
  'lanes.speedColors':   { default: true, group: 'Timeline', label: 'Speed colors', doc: 'Lane lines colored by speed' },
  // features/machine/lane-zones.svelte.js: the line comes from the personal sizes, so it is drawn only (never stored or logged)
  'lanes.zones':         { default: 'off', group: 'Timeline', label: 'Zones on the stroke lane', doc: 'Where the glans and the shaft are, from your Stroker size', choices: [['off', 'Off'], ['lines', 'Lines'], ['color', 'Lines and color']] },
  'lanes.ghosts':        { default: true, group: 'Timeline', label: 'Show ghosts', doc: 'Runs and references drawn over the lanes' },
  'lanes.dragScrub':     { default: true, group: 'Editing', label: 'Scrub while dragging', doc: 'The video follows a dragged point' },
  'lanes.hoverScrub':    { default: true, group: 'Editing', label: 'Scrub on hover', doc: 'The video follows the pointer over the lanes' },
  'lanes.latencyMs':     { default: 0, min: -500, max: 500, step: 5, unit: 'ms', group: 'Editing', label: 'Recording latency', doc: 'Offset for points recorded live' },
  'lanes.recEps':        { default: 4, min: 0, max: 30, step: 1, unit: 'pos', group: 'Editing', label: 'Recording detail', doc: 'Recorded motion smaller than this is dropped' },
  'lanes.simplifyTol':   { default: 2, min: 0.5, max: 20, step: 0.5, unit: 'pos', group: 'Editing', label: 'Simplify tolerance', doc: 'How far Simplify may move the line' },
  // paw-1292.4 (owner 2026-12-03): a point edit inside a live (tracked) shot is kept as a Nudge / Patch modifier, the shot stays live
  'edit.asModifiers':    { default: true, group: 'Editing', label: 'Hand edits stay live', doc: 'A point edit in a live shot goes to the Hand edits row' },
  // joins clean themselves: after a cut stitch, where a live run / fill / bridge joins the points around it (paw-x7w7), a
  // modifiers bake or a lane ghost copy, micro glitches near the join (blips, back-steps, stalls) go (core/script.js cleanMicro)
  'edit.cleanMicro':     { default: true, group: 'Editing', label: 'Clean joins', doc: 'Remove wiggles at stitches, live joins and bakes' },
  'edit.cleanMicroMs':   { default: 60, valid: (v) => v >= 0 && v <= 500, min: 0, max: 500, step: 5, unit: 'ms', group: 'Editing', label: 'Clean joins: wiggles shorter than', doc: 'Wiggles with points closer than this are removed' },
  // bigger ones are real turns and stay
  'edit.cleanMicroPos':  { default: 6, valid: (v) => v >= 0 && v <= 50, min: 0, max: 50, step: 1, unit: 'pos', group: 'Editing', label: 'Clean joins: wiggles smaller than', doc: 'Wiggles smaller than this are removed' },
  // read when a tab opens (History is built then): restart
  'history.coalesceMs':  { default: 1000, valid: (v) => v >= 0, min: 0, max: 600000, step: 100, unit: 'ms', restart: true, group: 'Projects & tabs', label: 'Merge repeated nudges', doc: 'Nudges this close are one undo step, for tabs opened later' },
  'history.capActions':  { default: 4_000_000, valid: (v) => v > 0, min: 100000, max: 100_000_000, step: 100000, restart: true, unit: 'points', group: 'Projects & tabs', label: 'Undo memory', doc: 'Points the undo history may hold, for tabs opened later' },
  'lanes.ghostView':     { default: null, type: 'object', group: 'Timeline', internal: true, label: 'Ghost filter', doc: 'Which kinds of ghosts and run lines the lanes show' },
  'lanes.layout':        { default: null, type: 'object', group: 'Remembered state', internal: true, listed: true, label: 'Lane layout', doc: 'Lane order, heights and flags' },

  // ---------------- Machine & Stroker ----------------
  'machine.units':       { default: 'both', group: 'Machine', label: 'Machine units', doc: 'Lengths in the Machine panel', choices: [['both', 'mm + in'], ['mm', 'mm'], ['in', 'in']] },
  'stroker.units':       { default: 'cm', group: 'Machine', label: 'Stroker units', doc: 'Lengths in Stroker mode', choices: [['cm', 'cm'], ['in', 'in']] },
  // the owner's size, Machine panel Stroker mode (StrokerView.svelte); personal: never logged (app.svelte.js UNLOGGED), never
  // in a project, pack or bug report (test/machine-stroker.test.mjs)
  'stroker.body':        { default: null, type: 'object', private: true, readonly: true, group: 'Machine', label: 'Your size', doc: 'Set in Stroker mode, it never leaves this PC' },
  'machine.laneEvents':  { default: false, group: 'Machine', label: 'Knot events on the timeline', doc: 'The Machine’s knot events as marks on the lane' },
  'machine.prostate':    { default: true, group: 'Machine', label: 'Track prostate stimulation', doc: 'For a body with a modeled prostate' },
  // features/machine (MachinePanel.svelte, StrokerView.svelte): the defaults are what the panels used before they were listed here
  // (paw-m3b6); a null default is derived (the 60 lbf force limit of machines.js, the character's own height)
  'machine.mode':        { default: 'machine', group: 'Machine', internal: true, label: 'Machine panel mode', doc: 'A thrust machine and a body, or a stroker sleeve', choices: [['machine', 'Machine'], ['stroker', 'Stroker']] },
  'machine.forceLbf':    { default: null, type: 'number', min: 5, max: 150, step: 1, unit: 'lbf', group: 'Machine', label: 'Force limit', doc: 'Thrust limit; empty: 60 lbf' },
  'machine.experience':  { default: 'some', group: 'Machine', label: 'Experience', doc: 'The body’s preset, from new to very experienced', choices: [['beginner', 'Beginner'], ['some', 'Some experience'], ['experienced', 'Experienced'], ['very', 'Very experienced']] },
  'machine.warmup':      { default: 'none', group: 'Machine', label: 'Warmed start', doc: 'How warmed up the body is at the start', choices: [['none', 'None'], ['light', 'Light'], ['full', 'Full']] },
  'machine.height':      { default: null, type: 'number', min: 140, max: 210, step: 1, unit: 'cm', group: 'Machine', label: 'Receiver height', doc: 'Empty: the character’s own height' },
  'machine.weight':      { default: 0.25, min: 0, max: 1, step: 0.05, group: 'Machine', label: 'Body build', doc: 'From slim (0) to chubby (1), drawn bodies only' },
  'machine.genitals':    { default: 'male', group: 'Machine', label: 'Anatomy', doc: 'Schematic male genitals or smooth, drawn bodies only', choices: [['male', 'Male'], ['neutral', 'Neutral']] },
  // physics.js PARAMS.bodyGive
  'machine.bodyGive':    { default: 0.3, min: 0, max: 1, step: 0.05, group: 'Machine', label: 'Body give', doc: 'Fixed (0) to loose: how far a push moves the hips' },
  'machine.strokeView':  { default: 'bar', group: 'Machine look', label: 'Stroke strip', doc: 'The strip beside the Machine', choices: [['bar', 'Bar'], ['soft', 'Soft sleeve']] },
  'machine.depthSrc':    { default: 'script', group: 'Machine', label: 'Depth from', doc: 'With a video track: the script, the video or both', choices: [['script', 'Script'], ['video', 'Video'], ['both', 'Both']] },
  'machine.char':        { default: 'generic', type: 'string', group: 'Machine', internal: true, label: 'Character', doc: 'The body the Machine shows, its own picker' },
  // characters.js: set once per install when the character list changed (an earlier user keeps their model)
  'machine.charV':       { default: 0, min: 0, max: 100, step: 1, auto: true, group: 'Machine', internal: true, label: 'Character list version', doc: 'Set once by the app' },
  'machine.toy':         { default: null, type: 'string', group: 'Machine', internal: true, label: 'Toy', doc: 'The toy picked last, its own picker' },
  'machine.size':        { default: 'medium', type: 'string', group: 'Machine', internal: true, label: 'Toy size', doc: 'The size of a toy that comes in sizes' },
  'machine.toys':        { default: [], group: 'Machine', internal: true, label: 'Imported toys', doc: 'Toys made from a picture' },
  'machine.params':      { default: {}, group: 'Machine', internal: true, label: 'Tuning', doc: 'Your changes to the experience preset' },
  'machine.firmness':    { default: {}, group: 'Machine', internal: true, label: 'Toy firmness', doc: 'The firmness picked for each toy' },
  'machine.hilt':        { default: {}, group: 'Machine', internal: true, label: 'Toy hilts', doc: 'Where each toy’s hilt mark sits' },
  'machine.theme':       { default: {}, group: 'Machine', internal: true, label: 'Toy colorways', doc: 'The colorway picked for each toy' },
  'machine.roll':        { default: {}, group: 'Machine', internal: true, label: 'Toy turn', doc: 'How far each toy is turned' },
  'machine.rig':         { default: {}, group: 'Machine', internal: true, label: 'Machine stroke window', doc: 'Where pos 0 and 100 sit on the toy' },
  'machine.layers':      { default: {}, group: 'Machine', internal: true, label: 'Body layers', doc: 'Layer opacities of a layered model' },
  'machine.bodyFit':     { default: {}, group: 'Machine', internal: true, label: 'Model fit', doc: 'Your nudges of a model’s opening and angle' },
  'machine.cam':         { default: null, type: 'object', group: 'Machine', internal: true, label: 'Machine camera', doc: 'The 3D view’s camera' },
  'machine.readouts':    { default: true, group: 'Machine', internal: true, label: 'Machine readouts open', doc: 'The Readouts fold' },
  // the soft wall (features/machine/softbody.js, strokersetup.js); its softness and ridges belong to each sleeve (stroker.sleeves)
  'stroker.recovery':    { default: 60, min: 20, max: 300, step: 10, unit: 'ms', group: 'Machine', label: 'Sleeve recovery', doc: 'How long the wall takes to spring back' },
  'stroker.lube':        { default: 0.7, min: 0, max: 1, step: 0.05, group: 'Machine', label: 'Lubrication', doc: 'From dry (0), which sticks and drags, to slick (1)' },
  'stroker.vent':        { default: 0.3, min: 0, max: 1, step: 0.05, group: 'Machine', label: 'Air vent', doc: 'A closed end: from tight (0) to open (1)' },
  'stroker.gain':        { default: 1.6, min: 1, max: 3, step: 0.1, group: 'Machine look', label: 'Drag shown', doc: 'Draws the wall’s drag larger, the numbers stay' },
  'stroker.detail':      { default: 'auto', group: 'Machine', label: 'Stroker detail', doc: 'How finely the sleeve is solved', choices: [['auto', 'Auto'], ['fine', 'Fine'], ['fast', 'Fast']] },
  'stroker.grip':        { default: 0, min: 0, max: 1, step: 0.05, group: 'Machine', label: 'Grip', doc: 'How hard the hand squeezes a sleeve without a case' },
  'stroker.sleeveTint':  { default: 'clear', group: 'Machine look', label: 'Sleeve tint', doc: 'The sleeve’s color', choices: [['clear', 'Clear'], ['frosted', 'Frosted'], ['pink', 'Pink'], ['blue', 'Blue'], ['smoke', 'Smoke']] },
  'stroker.orientation': { default: 'up', group: 'Machine look', label: 'Stroker orientation', doc: 'Upright, or lying on its side', choices: [['up', 'Upright'], ['side', 'Lying']] },
  'stroker.case':        { default: true, group: 'Machine look', label: 'Sleeve case', doc: 'A product’s hard case drawn around the sleeve' },
  'stroker.cut2d':       { default: false, group: 'Machine look', label: 'Flat cutaway', doc: 'The flat drawing instead of the 3D view' },
  'stroker.sleeve':      { default: 'closed-long', type: 'string', group: 'Machine look', internal: true, label: 'Sleeve', doc: 'The sleeve picked last, its own picker' },
  'stroker.sleeves':     { default: {}, group: 'Machine look', internal: true, label: 'Sleeve edits', doc: 'Your changes to each sleeve' },
  'stroker.imported':    { default: [], group: 'Machine look', internal: true, label: 'Imported sleeves', doc: 'Sleeves made from a picture' },
  'stroker.compare':     { default: '', type: 'string', group: 'Machine look', internal: true, label: 'Compared sleeve', doc: 'A second sleeve’s totals beside the first' },
  'stroker.feel':        { default: {}, group: 'Machine look', internal: true, label: 'What counts as feel', doc: 'How much held pressure, rubbing and catching count' },
  'stroker.weights':     { default: {}, group: 'Machine look', internal: true, label: 'Zone sensitivity', doc: 'How much each zone counts' },
  // personal like stroker.body (app.svelte.js UNLOGGED): drawn from your size
  'stroker.rig':         { default: null, type: 'object', private: true, group: 'Machine look', internal: true, label: 'Stroker window', doc: 'Where pos 0 and 100 sit on your length' },
  'stroker.cam':         { default: null, type: 'object', private: true, group: 'Machine look', internal: true, label: 'Stroker camera, lying', doc: 'The 3D view’s camera' },
  'stroker.camUp':       { default: null, type: 'object', private: true, group: 'Machine look', internal: true, label: 'Stroker camera, upright', doc: 'The 3D view’s camera' },
  'stroker.readouts':    { default: true, group: 'Machine look', internal: true, label: 'Stroker readouts open', doc: 'The Stimulation fold' },

  // ---------------- Projects & tabs ----------------
  // project.svelte.js #places / save(): a document that never had a place gets <video stem>.pawproj beside its video (as
  // before), else <data_dir>/projects/<name>-<id>.pawproj; paw-tghb8: 'appData' (the stored value stays) puts a video's
  // project in the library, <library>/<oshash>/ (library-store.js); with no library (an older shell) the projects folder. The default
  // since 0.3.1; a profile from before has 'beside' written into it until it answers (onboard/questions.svelte.js initSetup)
  'project.newIn':       { default: 'appData', group: 'Projects & tabs', label: 'Project location', doc: 'Folder a new project is saved in', choices: [['appData', 'Library'], ['beside', 'Beside the video']] },
  // paw-tghb8: read by the shell (commands.rs library_dir) when absolute; empty or relative = the default
  'library.dir':         { default: '', type: 'string', folder: true, private: true, valid: (v) => typeof v === 'string', group: 'Projects & tabs', label: 'Library folder', doc: globalThis.__PAW_OS__ === 'linux' ? 'Empty: ~/.local/share/Pawscript/Library' : 'Empty: %LOCALAPPDATA%\\Pawscript\\Library' },
  // paw-tghb8: library mode's Stash (lib/stash.js, features/stash/StashGroup.svelte); the API key is in Credential Manager
  'stash.url':           { default: '', type: 'string', private: true, group: 'Projects & tabs', label: 'Stash server', doc: "Stash's address and port, empty for no Stash",
    read: (v) => (v.trim() && !v.includes('://') ? `http://${v.trim()}` : v) },   // nas:9999 as typed: the shell and the links need the scheme
  'stash.sort':          { default: 'added', type: 'string', private: true, group: 'Projects & tabs', internal: true, label: 'Stash sort', doc: 'How the Stash row of the Projects page is sorted' },
  'stash.paths':         { default: [], valid: (v) => Array.isArray(v) && v.every((p) => typeof p?.stash === 'string' && typeof p?.local === 'string'), private: true, group: 'Projects & tabs', internal: true, label: 'Stash paths', doc: 'Stash folders and the same folders on this PC' },
  // lib/finish.js detailsOf: the creator of a project that has none, in its funscripts, paw and beans (the Creator field of the project page's panel shows it)
  'details.creator':     { default: '', type: 'string', private: true, group: 'Projects & tabs', label: 'Scripter name', doc: 'Written as the creator of a project that has none' },
  'paw.folder':          { default: '', type: 'string', folder: true, private: true, valid: (v) => typeof v === 'string', group: 'Projects & tabs', label: 'Paw folder', doc: 'Where Publish writes the .paw of a library project' },
  // src-tauri/src/pawplayer.rs: used when PawPlayer is not installed as a package; pawplayer.js sets it (Find it)
  'pawplayer.path':      { default: '', type: 'string', file: true, private: true, valid: (v) => typeof v === 'string', group: 'Projects & tabs', label: 'PawPlayer', doc: 'The program file, empty: the installed one' },
  'paw.viewPath':        { default: '', type: 'string', private: true, group: 'Projects & tabs', internal: true, label: 'Paw folder in Stash', doc: 'The Paw folder as Stash sees it, through pawview' },
  // tabs.svelte.js restore() (paw-bztd / paw-shgb): every tab open at quit comes back, the shown one opened, the others parked
  'tabs.reopen':         { default: true, group: 'Projects & tabs', label: 'Reopen tabs at start', doc: 'The documents open at quit come back' },
  // tabs.svelte.js budget(): hidden tabs past this are parked (unloaded, opened from disk again when shown), oldest first
  'tabs.memoryMB':       { default: 1200, min: 100, max: 65536, step: 100, unit: 'MB', group: 'Projects & tabs', label: 'Hidden tabs memory', doc: 'Past this, the oldest hidden tab is unloaded' },
  // project-history.js pruneCheckpoints: the newest N automatic checkpoints stay, then the newest of each calendar day;
  // commits, publishes and kept entries are never pruned
  'project.checkpoints': { default: 20, min: 1, max: 1000, step: 1, group: 'Projects & tabs', label: 'Automatic checkpoints kept', doc: 'Plus the newest of each day, commits always stay' },
  // project.svelte.js askCommit: Ctrl+S with nothing changed since the last commit shows the dialog saying so (as before), or
  // only a quiet toast
  'project.unchangedSave': { default: 'dialog', group: 'Projects & tabs', label: 'Commit with no changes', doc: 'Show the commit dialog, or a quiet note', choices: [['dialog', 'Dialog'], ['toast', 'Quiet note']] },
  // project.svelte.js askCommit: off = Ctrl+S commits at once, no dialog and no note (a note can be added in Commits later)
  'project.commitAsk':   { default: true, group: 'Projects & tabs', label: 'Ask for a commit note', doc: 'Off: commits at once, without a note' },
  // project.svelte.js startAutosave: the pending change is written about a second after an edit (paw-m0x7: the old
  // 'autosave.seconds' number did nothing but 0 / not 0; us-migrate.js turns it into this)
  'autosave':            { default: true, group: 'Projects & tabs', label: 'Autosave', doc: 'Off: written when you commit, publish or close' },
  // paw-62ia2: the export dialog's With video switch (export-where.js), as last set
  'export.withVideo':    { default: false, group: 'Projects & tabs', internal: true, label: 'Export with video', doc: 'Export funscripts starts with With video on: a .paw pack' },
  // rolling backups in the app data folder per file Pawscript last wrote (not the .bak siblings); the shell keeps at least one
  'backup.keep':         { default: 10, valid: (v) => v >= 0, min: 1, max: 100, step: 1, group: 'Projects & tabs', label: 'Backups per file', doc: 'Rolling copies kept of each file you save' },
  'packs':               { default: {}, private: true, group: 'Projects & tabs', internal: true, label: 'Unpacked packs', doc: 'The folder each opened .paw was unpacked into' },
  'recent':              { default: [], private: true, group: 'Projects & tabs', internal: true, label: 'Recent list', doc: 'Recently opened videos and projects' },
  // paw-01iz: the Projects page's folders, folders linked to disk folders, and tags (app/library.js readLibrary: anything
  // that does not fit reads as empty). Never written into a project.
  'library':             { default: {}, private: true, group: 'Projects & tabs', internal: true, label: 'Project library', doc: 'Folders and tags on the Projects page' },
  // paw-4onkx: the row the Projects page opens on ('todo', 'recent', 'all', 'lib', 'stash' or a folder id; '' = Recent). ProjectPage.svelte, sources.js startView
  'projects.sort':       { default: 'title', type: 'string', private: true, group: 'Projects & tabs', internal: true, label: 'Projects sort', doc: 'What All projects, Library and folders are sorted by' },
  'projects.sortReverse': { default: false, type: 'boolean', private: true, group: 'Projects & tabs', internal: true, label: 'Projects sort reversed', doc: 'The Projects page sort turned around' },
  'projects.layout':     { default: 'cards', type: 'string', private: true, group: 'Projects & tabs', internal: true, label: 'Projects layout', doc: 'Cards or a list on the Projects page' },
  'projects.cardSize':   { default: 180, type: 'number', min: 140, max: 400, private: true, group: 'Projects & tabs', internal: true, label: 'Projects card size', doc: 'About how wide a card is on the Projects page, in pixels' },
  'projects.start':      { default: '', type: 'string', private: true, group: 'Projects & tabs', internal: true, label: 'Projects page start', doc: 'The pinned row the Projects page opens on' },
  'palette.recent':      { default: [], group: 'Projects & tabs', internal: true, label: 'Recent commands', doc: 'Palette ordering' },
  // a stored "script", from before the stage tabs, opens as refine
  'mode':                { default: 'scenes', group: 'Projects & tabs', internal: true, label: 'Last stage tab', doc: 'Shots, Track, Refine or Review' },
  'layout':              { default: null, type: 'object', group: 'Remembered state', internal: true, listed: true, label: 'Area layout', doc: 'The areas and timeline rows of each tab' },
  // panels moved to another dock before areas (v3): {panelId: dock}; where a panel no area lists goes
  'layout.v':            { default: 1, min: 1, max: 100, step: 1, group: 'Projects & tabs', internal: true, label: 'Layout version', doc: 'The area layout’s format' },

  // ---------------- Content ----------------
  // paw-43vn: off = the paint tool offers no tail or sheath, slit reads as vulva, the animal-only scene tags,
  // animal tagger tags, species words and the animal Machine bodies are not offered (the Human is). The knot stays. Display
  // only (lib/content.js): projects, group names and tags are the same on disk; a part a project already has keeps showing.
  'content.furry':       { default: true, group: 'General', label: 'Furry items', doc: 'Off: no tails, sheaths or animal tags' },
  // ScenesPanel.svelte: the tagger's own boxed tags under each described shot (up to 8)
  'content.taggerTags':  { default: true, group: 'Tracking', label: 'Tagger tags on shots', doc: 'The tagger’s boxed tags under each shot' },

  // ---------------- Advanced ----------------
  'tracking.startTimeoutS': { default: 180, min: 30, max: 3600, step: 30, unit: 's', group: 'Tracking', label: 'Tracker start timeout', doc: 'A job that prints nothing this long fails' },
  // describe with no progress this long fails (a busy GPU can hang it)
  'tracking.describeTimeoutS': { default: 180, min: 30, max: 3600, step: 30, unit: 's', group: 'Tracking', label: 'Describe timeout', doc: 'Describe with no progress this long fails' },
  // features/labeling: the image-labeling workspace's folder and options
  'labeling.folder':    { default: '', type: 'string', folder: true, private: true, group: 'Advanced', internal: true, label: 'Labeling folder', doc: 'The folder the labeling workspace opened last' },
  'labeling.folders':   { default: {}, private: true, group: 'Advanced', internal: true, label: 'Labeling: folders', doc: 'The folder each dataset used last' },
  'labeling.open':      { default: false, group: 'Advanced', internal: true, label: 'Labeling: open', doc: 'Labeling was open: it returns at the next start' },
  'labeling.key':       { default: '', type: 'string', private: true, group: 'Advanced', internal: true, label: 'Labeling: picture', doc: 'The picture labeling was on, by its key' },
  'labeling.shuffle':   { default: true, group: 'Advanced', internal: true, label: 'Labeling: shuffle', doc: 'Pictures in a random order' },
  'labeling.duos':      { default: false, group: 'Advanced', internal: true, label: 'Labeling: duos first', doc: 'Two-character pictures first' },
  'labeling.layers':      { default: false, group: 'Advanced', internal: true, label: 'Labeling: layer strip', doc: 'What the system sees on the picture, by layer' },
  'labeling.cards':       { default: false, group: 'Advanced', internal: true, label: 'Labeling: character cards', doc: 'The Cards pane on the picture' },
  'labeling.skeleton':    { default: false, group: 'Advanced', internal: true, label: 'Labeling: seed skeleton', doc: 'The seed skeleton layer on the picture' },
  'labeling.maskChains':  { default: null, type: 'object', group: 'Advanced', internal: true, label: 'Labeling: mask chains', doc: 'The heat to mask chain of each part edited' },
  'labeling.maskWindow':  { default: null, type: 'object', group: 'Advanced', internal: true, label: 'Labeling: picture window', doc: 'The mask chain picture window: docked side, place, size' },
  'labeling.maskView':    { default: null, type: 'object', group: 'Advanced', internal: true, label: 'Labeling: mask view', doc: 'How the mask chain picture window shows a map: its layers' },
  'labeling.maskTests':   { default: null, type: 'object', group: 'Advanced', internal: true, label: 'Labeling: mask test set', doc: 'Mask chain test pictures by key, their references' },
  'labeling.maskLayout':  { default: 'single', choices: [['single', 'Single'], ['sheet', 'Test set'], ['compare', 'Compare']], group: 'Advanced', internal: true, label: 'Labeling: picture window layout', doc: 'One picture, the test set sheet, or the compare row' },
  'labeling.maskCompare': { default: null, type: 'object', private: true, group: 'Advanced', internal: true, label: 'Labeling: compare row', doc: 'Pictures side by side in the picture window, by key or path' },
  'labeling.scratch':     { default: [], private: true, group: 'Advanced', internal: true, label: 'Labeling: scratch pictures', doc: 'Pictures and video frames dropped on the mask chain, by path' },
  'labeling.pool':        { default: [], private: true, group: 'Advanced', internal: true, label: 'Labeling: train pool', doc: 'Chain results staged for review before they become labels' },
  'labeling.eyedropper':  { default: 0.03, min: 0.005, max: 0.15, step: 0.005, group: 'Advanced', internal: true, label: 'Labeling: eyedropper size', doc: 'The sample circle, a share of the shorter side' },
  // UI state the features remember (written as settings?.set?.(...): test/settings-schema.test.mjs reads that form too); never a Settings row
  'tracking.groups.pickerView': { default: 'front', choices: [['front', 'Front'], ['rear', 'Rear']], group: 'Painting parts', internal: true, label: 'Part picker view', doc: 'The picker figure seen from the front or the rear' },
  'tracking.groups.pickerAt':   { default: null, group: 'Painting parts', internal: true, label: 'Part picker place', doc: 'Where the picker was moved to (stage fractions)' },
  'graph.palette.recent': { default: [], group: 'Advanced', internal: true, label: 'Graph: recent nodes', doc: 'The nodes added last, first in the palette' },
  'graph.palette.favs':   { default: [], group: 'Advanced', internal: true, label: 'Graph: favorite nodes', doc: 'The nodes starred in the palette' },
  'autorange.policy':     { default: null, group: 'Advanced', internal: true, label: 'Autorange: last knobs', doc: 'The Autorange settings used last' },
  'cards.eyedropper':     { default: 0.03, min: 0.005, max: 0.15, step: 0.005, group: 'Advanced', internal: true, label: 'Cards: eyedropper size', doc: 'The sample circle on the video, a share of the shorter side' },

  // paw-j5tlo: keys the features read and write themselves, listed so a typo cannot pass (test/settings-schema.test.mjs); never rows
  'settings.folds':      { default: {}, group: 'Advanced', internal: true, label: 'Settings groups', doc: 'Which groups of the Settings panel are open' },
  'hydra.show':          { default: false, group: 'Advanced', internal: true, label: 'Tagger view', doc: 'What the tagger sees, drawn over the frame' },
  'finder.show':         { default: false, group: 'Advanced', internal: true, label: 'Suggest view', doc: 'What Suggest sees, drawn over the frame' },
  'finder.part':         { default: '', group: 'Advanced', internal: true, label: 'Suggest view: part', doc: 'The one part shown, empty for all' },
  'finder.folded':       { default: false, group: 'Advanced', internal: true, label: 'Suggest view: folded', doc: 'The part list folded away' },
  'inspector.params':    { default: {}, group: 'Advanced', internal: true, label: 'Transform values', doc: 'The values you set in each Transform tool' },
  'inspector.favorites': { default: [], group: 'Advanced', internal: true, label: 'Transform favorites', doc: 'The Transform tools you starred' },
  'inspector.scope':     { default: 'selection', group: 'Advanced', internal: true, label: 'Transform scope', doc: 'What a Transform tool works on' },
  'inspector.last':      { default: null, type: 'object', group: 'Advanced', internal: true, label: 'Last transform', doc: 'The tool Repeat last runs' },
  'inspector.preview':   { default: true, group: 'Advanced', internal: true, label: 'Transform preview', doc: 'Show a tool’s result before applying it' },
  'inspector.quick':     { default: null, type: 'array', group: 'Advanced', internal: true, label: 'Quick transforms', doc: 'The Quick transforms list' },
  'inspector.snippets':  { default: [], group: 'Advanced', internal: true, label: 'Saved snippets', doc: 'Edit sequences you saved' },
  'tracking.rowGroups':  { default: null, type: 'object', group: 'Advanced', internal: true, label: 'Run row contents', doc: 'What the Track run row shows' },

  // ---------------- Models, Updates (paw-cdot) ----------------
  // the models folder (.cache\ and .models\ inside): read by the shell at every tracker start (models.rs folder(), passed as
  // PAWTRACK_MODELS); empty = <app folder>\trackers, where the shared build has them. Changed from Settings > Models (its own
  // folder row); a change moves and deletes nothing, the old folder is just no longer looked in.
  'models.dir':          { default: '', type: 'string', folder: true, private: true, internal: true, valid: (v) => typeof v === 'string', group: 'Models', label: 'Models folder', doc: 'Empty: next to the app (Settings > Models)' },
  // the models server (features/models/logic.js MODELS_BASE_URL when empty); PAWSCRIPT_MODELS_URL wins over both. Another
  // folder on https://dl.openvalence.org/, or this PC (dev/models-window-check.mjs): the hosts the shell allows (models.rs)
  'models.baseUrl':      { default: '', type: 'string', internal: true, valid: (v) => typeof v === 'string' && (v === '' || /^(https:\/\/dl\.openvalence\.org|https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?)\/(\S*\/)?$/.test(v)), group: 'Models', label: 'Models server', doc: 'Empty: the Pawscript models server' },
  // paw-vdb3.3: which runtime the shared build runs (the shell reads it from settings.json at every tracker start, gpu.rs):
  // empty = the one for the GPU found (gpu_probe), else the user's pick. Set in Settings > Models.
  'models.runtime':      { default: '', internal: true, valid: (v) => v === '' || v === 'runtime' || v === 'runtime-rocm', group: 'Models', label: 'Runtime', doc: 'Auto picks by your GPU', choices: [['', 'Auto'], ['runtime', 'NVIDIA (CUDA)'], ['runtime-rocm', 'AMD (ROCm)']] },
  // the first-start screen was answered (Download or Not now): it does not come back by itself (Settings > Models does)
  'models.setupDone':    { default: false, auto: true, internal: true, group: 'Models', label: 'First-start download asked', doc: 'Settings > Models downloads later' },
  // features/updates/boot.js: only tells and offers. Off by default; on in the installed app (installedDefaults, paw-mwqm2)
  'updates.checkAtStart': { default: false, group: 'Updates', label: 'Check for updates at start', doc: 'Only tells you; the installed app asks once a day at most' },
  // when the installed app last asked by itself (ms), so it asks at most once a day
  'updates.lastCheck':    { default: 0, min: 0, max: 8.64e15, step: 1, auto: true, internal: true, group: 'Updates', label: 'Last check at start', doc: 'The installed app asks once a day at most' },
};

// the tracker view's own options are set in its popover: never listed, not even under Show advanced
for (const e of Object.values(SCHEMA)) if (/^Tracker view: /.test(e.label || '')) e.listed = false;

/** The installed app's (MSIX) own defaults: start.js calls it once the shell said which kind this is, before anything reads a
 *  setting. A stored choice wins in both kinds, which share the settings file. */
export function installedDefaults(packaged) { SCHEMA['updates.checkAtStart'].default = !!packaged; }

/** A schema entry with its panel metadata (group, label, choices as [{value, label}], type), or null. */
export function metaOf(key) {
  const sc = SCHEMA[key];
  if (!sc) return null;
  const m = { ...sc };
  m.group ||= 'Advanced';
  m.label ||= key;
  m.type ||= kind(sc.default);
  if (m.choices) m.options = m.choices.map((c) => (Array.isArray(c) ? { value: c[0], label: c[1] } : { value: c, label: String(c) }));
  return m;
}
/** Every setting in panel order: groups as GROUPS lists them, entries in schema order. */
export function schemaEntries() {
  const all = Object.keys(SCHEMA).map((key) => ({ key, ...metaOf(key) }));
  return GROUPS.flatMap((g) => all.filter((e) => e.group === g)).concat(all.filter((e) => !GROUPS.includes(e.group)));
}

const KEY = 'pawscript.settings';
const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
function fits(v, sc) {
  const want = sc.type && sc.default === null ? (sc.type === 'object' ? 'any' : sc.type) : kind(sc.default);
  if (want !== 'null' && want !== 'any' && kind(v) !== want) return false;
  if (want === 'number' && !Number.isFinite(v)) return false;
  if (sc.choices && !sc.choices.some((c) => (Array.isArray(c) ? c[0] : c) === v)) return false;
  return !sc.valid || !!sc.valid(v);
}

export class Settings {
  values = $state.raw({});
  #timer = 0;
  #dirty = new Set();   // keys this instance changed since its last write: only these are written back (flush)

  /** storage: a Storage-like object (localStorage, or start.js's adapter over the native settings file) or null for in-memory
   *  only (the mock). */
  constructor(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    this.storage = storage;
    let saved = {};
    try { saved = JSON.parse(storage?.getItem(KEY) || '{}') || {}; } catch { saved = {}; }
    this.values = migrateSettings(saved);
    if (JSON.stringify(this.values) !== JSON.stringify(saved)) { for (const k of new Set([...Object.keys(saved), ...Object.keys(this.values)])) this.#dirty.add(k); this.#soon(); }   // an older build's names: written back once
  }
  /** The stored value, unless it is missing, null, or does not fit the schema (wrong type, out of range, not a choice): then
   *  the default. A hand-edited or old settings file can never feed NaN rates or string sizes to the app. */
  get(key, fallback) {
    const v = this.values[key], sc = SCHEMA[key];
    if (!sc) return v !== undefined ? v : fallback;
    return v != null && fits(v, sc) ? (sc.read ? sc.read(v) : v) : sc.default;
  }
  /** Would this value be kept (it fits the schema; any value for a key the schema does not list)? */
  accepts(key, value) { const sc = SCHEMA[key]; return !sc || value == null || fits(value, sc); }
  onSet = null;   // (key, old, value) after every set and reset (app.svelte.js: the usage log)
  set(key, value) {
    const old = this.values[key];
    this.values = { ...this.values, [key]: value };
    this.#dirty.add(key);
    try { this.onSet?.(key, old, value); } catch { /* observers never break a write */ }
    this.#soon();
  }
  /** Several keys in one write (an imported settings file): each one is reported to onSet. */
  setMany(obj) {
    obj = migrateSettings(obj);
    const old = this.values;
    this.values = { ...old, ...obj };
    for (const k of Object.keys(obj)) this.#dirty.add(k);
    for (const k of Object.keys(obj)) { try { this.onSet?.(k, old[k], obj[k]); } catch { /* as set */ } }
    this.#soon();
  }
  /** Back to the default (the key leaves the file). keys: one key or several. */
  reset(keys) {
    const list = [].concat(keys), v = { ...this.values }, old = this.values;
    for (const k of list) { delete v[k]; this.#dirty.add(k); }
    this.values = v;
    for (const k of list) if (old[k] !== undefined) { try { this.onSet?.(k, old[k], undefined); } catch { /* as set */ } }
    this.flush();
  }
  #soon() {
    if (!this.storage) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), 200);
  }
  writeError = $state('');   // why the last write failed ('' = stored): the health slot's "Settings not saved" (app/HealthSlot.svelte)
  /** Write this instance's changed keys over what is stored now, so another instance's keys (the first-start screen, a second
   *  Settings on the same file) are never overwritten with this one's stale copy; the other keys come back into this one.
   *  -> what the storage answered: in the app a promise, the file is written once it settles */
  flush() {
    clearTimeout(this.#timer);
    if (!this.storage) return;
    try {
      let stored = {};
      try { stored = JSON.parse(this.storage.getItem(KEY) || '{}') || {}; } catch { stored = {}; }
      const next = { ...stored };
      for (const k of this.#dirty) { if (k in this.values) next[k] = this.values[k]; else delete next[k]; }
      const wrote = this.storage.setItem(KEY, JSON.stringify(next));   // a promise in the app (start.js: the shell writes the file), which can still fail
      this.#dirty.clear();
      if (JSON.stringify(next) !== JSON.stringify(this.values)) this.values = next;
      if (wrote?.then) wrote.then(() => { this.writeError = ''; }, (e) => this.#failed(e));
      else this.writeError = '';
      return wrote;
    }
    catch (e) { this.#failed(e); }
  }
  #failed(e) {
    console.warn('[settings] not saved:', e);
    this.writeError = e?.message || String(e);
  }
}

/** The join cleanup's options from the settings (edit.cleanMicro*), or null when it is off. Missing settings: the defaults. */
export function cleanMicroOpts(settings) {
  const get = (k) => settings?.get?.(k) ?? SCHEMA[k].default;
  return get('edit.cleanMicro') === false ? null : { gapMs: get('edit.cleanMicroMs'), posTol: get('edit.cleanMicroPos') };
}

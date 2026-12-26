// The Track tab: the trackers, their settings (the cog), the direction, depth and run commands.
const T = 'tracking-reference#', SEC = (id) => `[data-testid="track-menu-${id}"]`;
const GRID = 'track.gridFrame', PART = 'track.run', FLOW = 'track.flowPass';
// a tracker's value (its key in trackers/pawtrack, the form's row) -> its row in the guide. The rows of the form carry its key.
const VALUES = {
  [GRID]: { at: 'fusion-track-settings/', box_seed: 'seed-layout-in-the-box-points-in-the-box', box_points: 'seed-layout-in-the-box-points-in-the-box', group_points: 'points-per-group', seed_inset: 'seed-inset', group_fit: 'group-motion-from-a-rigid-fit',
    held_input: 'track-new-drawings-only-twosthrees', seed_frame: 'seed-frame', chunk: 'frames-per-forward-call', reseed_every_ms: 're-seed-voids-every', retire_ms: 'retire-points-hidden-longer-than', max_points: 'max-active-points',
    gap_ms: 'bridge-occlusion-gaps-up-to', sem_groups: 'pin-penis--balls--hips-groups', sem_shape: 'pinned-group-outline-at-the-seed-frame', sem_track: 'follow-pinned-parts-with-sam-2-masks' },
  [PART]: { at: 'track-part-settings/', model: 'model-size', bulge_base: 'bulge-base-end', chunk_frames: 'frames-per-chunk', fb_max_err: 'forward-backward-max-error', win: 'lk-window', max_points: 'max-feature-points', min_points: 're-seed-below-n-points' },
  [FLOW]: { at: 'flow-track-settings/', flow_strokes: 'strokes-live-action', flow_way_up: 'turn-over-upside-down-shots', flow_width: 'flow-width', flow_cell: 'grid-cell', flow_window: 'motion-window', flow_levels: 'zoom-levels', flow_device: 'flow-on',
    flow_channel: 'motion-pattern', flow_reading: 'motion-reading', flow_drift_hz: 'drift-removal', flow_stops: 'keep-stops', flow_balance: 'even-out-jumps', flow_smooth_ms: 'smoothing' },
};
const EVERY = { snap_strokes: 'snap-strokes-to-class', snap_size: 'snap-size-gap', snap_speed: 'snap-speed-gap', input_levels: 'tracker-input-levels', shaft_model: 'shaft-sam-model-size', shaft_held: 'shaft-skip-held-frames',
  shaft_stride: 'shaft-sam-on-every-nth-drawing', shaft_turn: 'shaft-follow-a-fast-turn', loop_fold: 'fold-perfect-loops', held_retime: 'retime-held-frames-twosthrees' };
const SHAPE = { pipe_smooth_ms: 'smoothing-window', pipe_min_prominence: 'min-stroke-size', pipe_norm_window_ms: 'local-range-window', pipe_norm_floor: 'local-range-floor', pipe_pos_min: 'output-min-pos-output-max-pos', pipe_pos_max: 'output-min-pos-output-max-pos',
  pipe_rdp_epsilon: 'simplify-tolerance', pipe_hold_ms: 'min-hold-at-a-turn', pipe_min_interval_ms: 'min-point-spacing', pipe_max_speed: 'max-speed-1', pipe_snap_frames: 'turning-points-on-frame-timestamps', pipe_cadence_fill: 'fill-strokes-the-tracker-missed',
  pipe_cam_detrend: 'remove-the-camera-trend' };
const rows = (scope, at, keys) => Object.entries(keys).filter(([k]) => k !== 'at').map(([k, to]) => [`${scope} .kit-pf-row[data-key=${k}]`, T + at + to]);

export default {
  areas: [
    { at: 'dialog:has([data-testid=track-plan])', title: 'Track every action window', topic: T + 'track-every-action', in: [T + 'track-every-action'] },
    { at: '.tmpop', title: 'tracker settings', topic: T + 'settings-of-the-trackers', in: [T + 'settings-of-the-trackers'] },
  ],
  things: {
    '[data-testid=track-points], [data-testid=track-points] *': T + 'used-most/grid-points',
    '[data-testid=track-cuts], [data-testid=track-cuts] *, .tmpop [data-prop="tracking.scenes"]': T + 'used-most/cuts',
    '.tmpop [data-prop="tracking.gridPoints"]': T + 'used-most/grid-points',
    [`${SEC(GRID)} .kit-pf-row[data-key=model]`]: T + 'used-most/model-input-size',
    [`${SEC(GRID)} .kit-pf-row[data-key^=axis]`]: T + 'direction-anchors-and-depth/stroke-axis',
    ...Object.fromEntries(Object.entries(VALUES).flatMap(([id, keys]) => rows(SEC(id), keys.at, keys))),
    ...Object.fromEntries(rows('.tmpop', 'in-every-section/', EVERY)),
    ...Object.fromEntries(rows('[data-testid=pipe-advanced]', 'strokes/', SHAPE)),
    [`${SEC(GRID)} > .head`]: T + 'fusion-track-settings',
    [`${SEC(PART)} > .head`]: T + 'track-part-settings',
    [`${SEC(FLOW)} > .head`]: T + 'flow-track-settings',
    // the window of Track every action: a row is what its mark says
    '[data-testid=track-plan] .row[data-action=track]': T + 'track-every-action/track',
    '[data-testid=track-plan] .row[data-action=done]': T + 'track-every-action/done',
    '[data-testid=track-plan] .row[data-action=skip]': T + 'track-every-action/skip',
    '[data-testid=track-plan] .row[data-action=needs-roi]': T + 'track-every-action/needs-paint',
    '[data-testid=track-plan-run]': T + 'track-every-action/run',
    '[data-testid=track-menu-gpu-note]': T + 'the-tracking-panel/no-supported-card',
    '.tmpop .pnote': 'messages#messages',
  },
  commands: {
    'track.gridFrame': T + 'fusion-track',
    'track.run': T + 'track-part',
    'track.flowPass': T + 'flow-track',
    'track.plan': T + 'track-every-action',
    'track.cancel': T + 'while-a-track-runs/stop-tracking',
    'track.flipAtPlayhead': T + 'direction-anchors-and-depth/flip',
    'track.splitRun': T + 'direction-anchors-and-depth/split',
    'track.renormHere': T + 'direction-anchors-and-depth/re-normalize',
    'track.simplifyDetail': T + 'detail/simplify-to-this-detail',
    'track.simplifyAccept': T + 'detail/simplify-to-this-detail',
    'track.simplifyCancel': T + 'detail/simplify-to-this-detail',
    'track.export': T + 'the-tracking-panel/export-this-run-alone',
    'tracking.anchorIn': T + 'direction-anchors-and-depth/anchor',
    'tracking.anchorOut': T + 'direction-anchors-and-depth/anchor',
    'tracking.anchorMid': T + 'direction-anchors-and-depth/anchor',
    'tracking.axisDraw': T + 'direction-anchors-and-depth/stroke-axis',
    'tracking.axisClear': T + 'direction-anchors-and-depth/stroke-axis',
    'tracking.axisDelete': T + 'direction-anchors-and-depth/stroke-axis',
    'tracking.axisCancel': T + 'direction-anchors-and-depth/stroke-axis',
    'tracking.bake': T + 'live-and-baked',
    'tracking.unbake': T + 'live-and-baked',
    'tracking.checkCamera': T + 'the-tracking-panel/check-camera-motion',
    'tracking.fillDetach': T + 'the-tracking-panel/detach',
    'tracking.fillDismiss': T + 'the-tracking-panel/dismiss',
    'tracking.shaftOut': T + 'direction-anchors-and-depth/depth-mark',
    'tracking.shaftHilt': T + 'direction-anchors-and-depth/depth-mark',
    'tracking.shaftData': T + 'the-shaft',
  },
};

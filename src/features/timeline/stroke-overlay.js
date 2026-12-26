// stroke-overlay.js -- the timeline's layers on the stroke window (app/plugins.js strokeOverlays; lanes/LaneView mounts each with
// {app, axis, geom}). Agreed z: run tints 10, modifier spans 20, modifier curves 40, cut lines 50, the Range band 55, modifier handles 60, run foot strip 70.
//  - the full-height cut lines (paw-168y.3), grip on hover, drag moves the cut; the Join marker at each cut's foot (paw-7h8im: a
//    marker sits under every handle; lane-stack.js has the one order for paint and press);
//  - Autorange's band (paw-z1b9, RangeOverlay): its edges, end bars and keys (one axis each); points always win;
//  - the modifiers' layer (paw-1292.6): the selected modifier's handles (a selected Join's too), the library's drop target.
import CutLinesLane from './CutLinesLane.svelte';
import ModHandles from './ModHandles.svelte';
import RangeOverlay from './RangeOverlay.svelte';

export default [
  { id: 'timeline.cuts', z: 50, component: CutLinesLane },
  { id: 'timeline.range', z: 55, component: RangeOverlay },
  { id: 'timeline.modifiers', z: 60, component: ModHandles },
];

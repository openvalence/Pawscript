import TrackerPanel from './TrackerPanel.svelte';
import ScenesPanel from './ScenesPanel.svelte';

export default [
  { id: 'tracking', title: 'Tracking', icon: 'crosshair', tip: 'Runs, trackers and groups of the current shot', dock: 'left', order: 10, modes: ['track'], component: TrackerPanel },
  // the Scenes tab's own panel (paw-ef73.1; it sat after Tracking in Track mode before): detect / describe / loop, the shot
  // list with run status and the current shot's Describe, the shot options
  { id: 'tracking.scenes', title: 'Shots', icon: 'film', tip: 'Detect cuts, describe shots and set their options', dock: 'left', order: 11, modes: ['scenes'], component: ScenesPanel },
];

import TrackingOverlay from './TrackingOverlay.svelte';
import GroupsOverlay from './GroupsOverlay.svelte';
import ActivityOverlay from './ActivityOverlay.svelte';

export default [
  { id: 'tracking-roi', order: 20, modes: ['scenes', 'track'], component: TrackingOverlay },   // Scenes: only the describe tag boxes (Show)
  { id: 'tracking-activity', order: 15, component: ActivityOverlay },   // every tab: a running Track dithered over the picture (tracking.activity)
  { id: 'tracking-groups', order: 21, modes: ['track'], component: GroupsOverlay },   // the Groups tool (Tab): brush masks -> polygons
];

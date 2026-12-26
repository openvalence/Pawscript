import HydraOverlay from './HydraOverlay.svelte';
import FinderOverlay from './FinderOverlay.svelte';

export default [
  { id: 'hydra-view', order: 30, modes: ['scenes', 'track', 'refine', 'review'], component: HydraOverlay },   // the editor tabs: draws only while hydra.show is on
  { id: 'finder-view', order: 31, modes: ['track'], component: FinderOverlay },   // what Suggest sees, while finder.show is on
];

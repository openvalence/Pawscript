// The run boxes as a stroke-window layer (app/plugins.js strokeOverlays; agreed z: run box tints 10, under every other layer).
import RunBoxes from './RunBoxes.svelte';

export default { id: 'run-boxes', z: 10, component: RunBoxes };

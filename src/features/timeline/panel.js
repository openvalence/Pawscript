// panel.js -- the timeline's panels (the shell accepts an array).
import InspectorPanel from './InspectorPanel.svelte';
import RowsPanel from './RowsPanel.svelte';
import LibraryPanel from './LibraryPanel.svelte';   // the modifiers' looks (paw-1292.2, owner Q4: a left dock panel)

export default [
  // first in the right dock: the body for what is selected in the timeline (layout DEFAULT_BY_MODE opens on it)
  { id: 'timeline.inspector', title: 'Inspector', icon: 'sliders', tip: 'The controls of what is selected on the timeline', dock: 'right', order: 1, modes: ['track', 'scenes', 'refine'], component: InspectorPanel },
  // paw-1w0x: no Chapters panel. paw-idb5: the bottom tray's first tab, every tab: the timeline rows to hide / show
  { id: 'timeline.library', title: 'Modifiers', icon: 'wave', tip: 'Looks to add to the script or to a modifier', dock: 'left', order: 30, component: LibraryPanel },
  { id: 'timeline.rows', title: 'Rows', icon: 'list', tip: 'Show or hide timeline rows', dock: 'bottom', order: 1, component: RowsPanel },
];

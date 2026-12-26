// Review-mode panels. `badge(app)` is an optional count/label for the panel tab (additive to the panel contract).
import StatsPanel from './StatsPanel.svelte';
import ComparePanel from './ComparePanel.svelte';
import DevicePanel from './DevicePanel.svelte';

export default [
  { id: 'review.stats', title: 'Statistics', icon: 'heart-rate', tip: 'Numbers and charts for the script or a range', dock: 'right', order: 21, modes: ['review'], component: StatsPanel },
  { id: 'review.compare', title: 'Compare', icon: 'ghost', tip: 'Score the script against a reference ghost', dock: 'right', order: 22, modes: ['review'], component: ComparePanel },
  { id: 'review.device', title: 'Heatmap', icon: 'heatmap', tip: 'Colors of the speed heatmap', dock: 'right', order: 23, modes: ['review'], component: DevicePanel },
];

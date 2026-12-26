import DevicePanel from './DevicePanel.svelte';
export default { id: 'playback', title: 'Device', icon: 'device', tip: 'Connect a device and play the script on it', dock: 'right', order: 70, modes: ['refine', 'track', 'review'], component: DevicePanel };

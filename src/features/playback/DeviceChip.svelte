<!-- DeviceChip: status-bar item while the device server runs or a Valence hub is linked: connected / playing / the
     lead in ms. Click turns device playback on or off. -->
<script>
  import { StatusItem } from '../../ui/kit/index.js';
  import { playbackFor } from './playback.svelte.js';
  import { showContextMenu } from '../../ui/kit/contextmenu.js';

  let { app } = $props();
  const P = playbackFor(app);   // created at boot here: no server starts until Connect
  const V = $derived(P.valence);
  const state = $derived(V && !P.valenceReady && !P.device ? (V.phase === 'live' ? V.why : V.phase)
    : !P.ready ? (P.connected ? 'no device' : 'starting') : P.previewing ? 'preview' : P.enabled ? (app.player.playing ? 'playing' : 'ready') : 'off');
  // right click: the Play menu's own commands (their keys and reasons), then the panel
  const cmd = (id, label) => ({ label, command: id, shortcut: app.commands.keysFor(id)[0], checked: app.commands.get(id)?.checked?.(app), disabled: !app.commands.enabled(id), tip: app.commands.enabled(id) ? undefined : app.commands.whyNot(id), run: () => app.commands.run(id) });
  const menu = (e) => showContextMenu(e, [cmd('playback.toggle', 'Play on device'), cmd('playback.preview', 'Preview range on device'), cmd('playback.panic', 'Panic stop'), { separator: true },
    { ...cmd('playback.connect', P.connected ? 'Disconnect' : 'Connect'), checked: undefined }, { label: 'Open the Device panel', help: 'interface#device', run: () => app.showPanel('playback') }]);
  const tip = $derived(P.ready ? `${P.outputName}: click to turn playback ${P.enabled ? 'off' : 'on'}. The lead is ${P.leadMs} ms`
    : P.connected || V ? 'No device with a position axis is selected' : 'Starting the device server');
  const tone = $derived(V?.estop || V?.paused ? 'warn' : P.active ? 'ok' : P.ready ? 'neutral' : 'warn');
</script>

{#if P.status !== 'off' || V}
  <StatusItem icon="device" {tone} {tip} onclick={() => P.toggle()} oncontextmenu={menu}>
    {P.valenceReady ? 'Valence' : 'Device'} · {state}{#if P.active}{' · '}<span class="k-num">{P.leadMs} ms</span>{/if}
  </StatusItem>
{/if}

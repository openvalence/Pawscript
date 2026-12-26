<script>
  // While a tracker job moves frames: its frames a second and how that compares with the video playing (lib/progress.js speedText).
  import StatusItem from '../../ui/kit/StatusItem.svelte';
  import { peekTracking } from './tracking.svelte.js';
  import { speedText, framesPerStep } from '../../lib/progress.js';
  import { sceneAt } from '../../lib/runs.js';

  let { app } = $props();
  const tr = $derived(app.sidecar === 'busy' ? peekTracking(app) : null);
  // the shot under the pass, in the job's range (a scene pass counts its share done, not frames)
  const spanMs = $derived.by(() => {
    const r = tr?.busyRange, s = tr?.scenes[sceneAt(tr.scenes, tr.progress?.where?.t ?? r?.t0 ?? 0)];
    return r ? Math.min(r.t1, s?.end_ms ?? Infinity) - Math.max(r.t0, s?.start_ms ?? -Infinity) : 0;
  });
  const text = $derived(tr?.busy ? speedText(tr.progress.rate * framesPerStep(tr.progress.stage, spanMs, app.player.frameMs), app.doc.media?.fps) : '');
</script>

{#if text}<StatusItem icon="speed" tip="Tracker speed: frames a second, against the video's playback" data-testid="status-track-speed"><span class="k-num">{text}</span></StatusItem>{/if}

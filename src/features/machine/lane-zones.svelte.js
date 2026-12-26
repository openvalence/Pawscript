// lane-zones.svelte.js -- the stroke lane's Zones view (setting lanes.zones; reached through lanes/deps.js): where on the lane the
// sleeve's entrance passes the corona, and which region the solved script stimulates more, moment by moment. Both come from the
// Stroker's own setup and solver, so they are what the Machine panel shows, and work with it closed. They are derived from the
// personal sizes: drawn only, never stored, exported or logged (test/stroker-anatomy.test.mjs).
import { untrack } from 'svelte';
import { followOf } from '../../lib/follow.svelte.js';
import { readSetup, drivenScript } from './strokersetup.js';
import { takeRunner } from './strokerrun.js';
import { glansLine } from './stroker.js';
import { leadOf } from './stim.js';

const setupNow = (app) => readSetup((k, d) => app.settings.get(k, d));
/** The line for the lane and its header (stroker.js glansLine), or null while the view is off. */
export const zoneLine = (app) => { if (app.settings.get('lanes.zones', 'off') === 'off') return null; const s = setupNow(app); return glansLine(s.rig, s.body); };

/** Made in the stroke lane's component, whose effects own it: with "Lines and color" on it holds the solver and asks for what is in
 *  view; off, it holds nothing. {lead}: stim.js leadOf over the script, or null. */
export function zoneColors(app) {
  let rev = $state(0), taken = $state.raw(null);
  const run = $derived(taken?.r ?? null);
  const on = $derived(app.settings.get('lanes.zones', 'off') === 'color'), now = $derived(on ? setupNow(app) : null);
  const script = $derived(on ? (app.devicePreview?.rev, drivenScript(app, followOf(app, 'stroke').script, now.rig)) : null);
  $effect(() => { if (!on) return; const t = takeRunner(() => { rev++; }); taken = t; return () => { t.r.set('lane', null); t.release(); taken = null; }; });
  $effect(() => taken?.show(!app.tabs?.home));
  $effect(() => { if (!run || !on) return; run.detail = app.settings.get('stroker.detail', 'auto'); run.set('lane', now.solve, script, { frames: false }); untrack(() => { rev++; }); });
  $effect(() => { const v = app.view; run?.at(untrack(() => app.player.playheadMs), v.start, v.start + v.span); });
  const lead = $derived.by(() => { rev; const res = on && run?.result('lane'); return res ? leadOf(res, now.weights, now.feel) : null; });
  return { get lead() { return lead; } };
}

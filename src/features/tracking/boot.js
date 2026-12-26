// boot.js -- the tracking store is made at boot (app/plugins.js 'boot'), outside every component: its always-on effects belong to
// none and its project blocks ('tracking', 'runs', 'links', 'loopLinks', 'roster') are registered before any project loads (paw-pq6b).
import { trackingFor } from './tracking.svelte.js';
import { rosterFor } from './roster.svelte.js';
import { closeJob, endJob } from './jobs-store.js';

// paw-shgb: the tabs ask how heavy a hidden document is (its runs) and whether a job of its runs
export default (app) => {
  const t = trackingFor(app);   // its destroy runs with the app's (lib/rooted.svelte.js)
  rosterFor(app);
  app.heavyMB = () => t.heapMB;
  app.jobBusy = () => !!(t.busy && t.busy !== 'list') || !!t.batch || !!t.planBusy;
  app.closeJob = () => closeJob(t);   // a close asks about it (app/project.svelte.js close, writing.svelte.js closeApp)
  app.endJob = (keep) => endJob(t, keep);
};

// The right-click rows of one problem mark (the overview's and the lanes'), kit menu items.
import { getReview } from './state.svelte.js';

export const problemMenuItems = (app, p) => [
  { label: 'Select its points', help: 'review#problems/select-its-points', run: () => getReview(app).jump(p) },
  { label: 'Copy message', help: 'review#problems/copy-message', run: async () => { try { await navigator.clipboard.writeText(p.message); app.toast('Message copied', 'quiet'); } catch { app.toast('Could not copy', 'error'); } } },
];

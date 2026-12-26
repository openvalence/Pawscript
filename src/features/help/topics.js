// topics.js -- the map from the window to the guide: every topics-<area>.js beside this file, merged (README.md says how to write
// one). Checked against the guide by test/help-topics.test.mjs.
import { merge } from './merge.js';

export const map = merge(Object.values(import.meta.glob('./topics-*.js', { import: 'default', eager: true })));

// The Help menu's guide entries. help.* runs on the Projects page too (tabs.svelte.js homeAllows).
import { helpHere, pickHelp, openGuide } from './help.svelte.js';

export default [
  // F1 explains what is under the pointer, from anywhere: a dialog, an open menu, a text field (`anywhere`). From the menu or the
  // search the pointer is on that entry, so it asks for a click first. While the shortcut editor records a key (.cap, Find by key), F1
  // is a key like any other.
  { id: 'help.this', title: 'What is this?', keys: ['F1'], menu: 'Help', group: 'guide', anywhere: true, repeat: false, when: () => !globalThis.document?.querySelector('.kp .cap, .kp .findkey.on'), why: 'The shortcut editor waits for a key', aliases: ['help', 'explain', 'documentation'],
    tip: 'Explains the next thing you click', run: (app) => (app.commands.via === 'key' ? helpHere(app) : pickHelp(app)) },
  { id: 'help.guide', title: 'Guide', menu: 'Help', group: 'guide', aliases: ['manual', 'documentation', 'help'], tip: 'Every page of the guide, with a search', run: (app) => openGuide(app) },
];

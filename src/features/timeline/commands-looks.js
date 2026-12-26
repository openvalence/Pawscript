// commands-looks.js -- looks (looks.svelte.js): his own ones saved, changed and shared. Each acts on args.id's look, else on the
// selected modifier's.
import { guard } from '../../app/commands.js';
import { findLook, isOwn, kindLabel } from '../../lib/fx-looks.js';
import { ownLooks, selectedMod, stateOf, saveLook, overwriteLook, deleteLook, useAsDefault, exportLooks, importLooks, naming } from './looks.svelte.js';

const G = { menu: 'Edit', group: 'Looks' }, PICK = 'Select a modifier first';
const lookOf = (app, a) => { const e = selectedMod(app); return a?.id ? findLook(a.id, ownLooks(app)) : e ? stateOf(app, e).look : null; };
const has = guard((app) => !!selectedMod(app), PICK);
const his = guard((app) => isOwn(lookOf(app)), (app) => (selectedMod(app) ? 'This modifier has a built-in look: save it as your own' : PICK));
const some = guard((app) => ownLooks(app).length > 0, 'You have no looks yet: save one from a modifier');
export default [
  { id: 'timeline.look.save', title: 'Save as a look', ...G, aliases: ['preset', 'save preset'], when: has, run: (app) => saveLook(app, selectedMod(app)) },
  { id: 'timeline.look.overwrite', title: 'Overwrite the look', ...G, when: his, run: (app) => overwriteLook(app, lookOf(app).id, selectedMod(app)) },
  { id: 'timeline.look.rename', title: 'Rename the look', ...G, when: his, run: (app) => { app.showPanel('timeline.library'); naming.id = lookOf(app).id; naming.where = 'panel'; } },
  { id: 'timeline.look.delete', title: 'Delete the look', ...G, when: his, run: (app) => deleteLook(app, lookOf(app).id) },
  { id: 'timeline.look.default', title: 'Use the look for every new one', ...G, when: guard((app) => !!lookOf(app), (app) => (selectedMod(app) ? `This ${kindLabel(selectedMod(app).kind)} has no look: save it as one` : PICK)), run: (app) => useAsDefault(app, lookOf(app)) },
  { id: 'timeline.look.export', title: 'Export your looks', ...G, when: some, run: (app) => exportLooks(app) },
  { id: 'timeline.look.import', title: 'Import looks', ...G, run: (app) => importLooks(app) },
];

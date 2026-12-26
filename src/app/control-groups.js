// control-groups.js -- the movable control groups (Blender-style; the owner: "control groups (we start with those ...) can be
// moved around"): a row of controls with a grip (DockSlot.svelte); dragged, it docks where it is dropped: its home (where its
// owner draws it), a slot that takes it (the lane toolbar's rail), else it floats where it was let go. Its place is kept per
// mode in the layout (layout.svelte.js group / placeGroup / putBack). Pure; test/control-groups.test.mjs.

/** id -> the places it may go. A new movable group: an id here, its owner hands its controls to layout.setBody and draws
 *  <DockSlot at="home" group=id> where they sit by default. Only the run controls move for now. */
export const GROUPS = { run: { docks: ['home', 'rail', 'float'], label: 'run controls', places: { home: 'Under the lane', rail: 'In the lane toolbar', float: 'Floating' } } };
export const HOME = Object.freeze({ at: 'home' });

/** Does group id go in place `at`? */
export const takes = (id, at) => !!GROUPS[id]?.docks.includes(at);

/** A stored place made safe: an unknown group, a place it does not take, a float without numbers: home. */
export function placeOf(stored, id) {
  const p = stored && typeof stored === 'object' ? stored : null;
  if (!p || !takes(id, p.at)) return HOME;
  if (p.at === 'float') return Number.isFinite(p.x) && Number.isFinite(p.y) ? { at: 'float', x: p.x, y: p.y } : HOME;
  return { at: p.at };
}

/** Where a drop puts group id: the slot under the pointer when it takes the group, else floating at x, y (window px);
 *  null when it can go nowhere (the drag changes nothing). */
export function dropPlace(id, slot, x, y) {
  if (slot && slot !== 'float' && takes(id, slot)) return { at: slot };
  return takes(id, 'float') ? { at: 'float', x: Math.round(x), y: Math.round(y) } : null;
}

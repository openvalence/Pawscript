// at.js -- what a canvas says is under a point, for the help: the row or lane that draws it answers with its own hit test (the one
// its press, hover and right click use), so nothing here has to know what is drawn.
//
//   <canvas {@attach helpAt((e) => ({ hit: 'shots.cut' }))}>   e: { clientX, clientY, offsetX, offsetY, currentTarget, target }, what
//                                                              its hit test reads of a pointer event
//   hit    the thing, '<row>.<thing>': its topic is in topics-*.js under `hits`
//   name   which one of them, by the name the guide has for it (a modifier's: 'Wriggle')
//   said   its own words, the title of the card (a message on the screen)
//   null   nothing of its own there: the element around it answers
const asks = new WeakMap();

export const helpAt = (fn) => (node) => {
  asks.set(node, fn);
  return () => asks.delete(node);
};

/** -> { hit, name? } | null for the point (window px) on `node` */
export function hitAt(node, x, y) {
  const fn = asks.get(node);
  if (!fn) return null;
  const r = node.getBoundingClientRect();
  try { return fn({ clientX: x, clientY: y, offsetX: x - r.left, offsetY: y - r.top, currentTarget: node, target: node, buttons: 0 }) || null; }
  catch (e) { console.warn('[help]', e); return null; }
}

// drag.js -- the pointer gesture in progress, one for the whole app, so Esc can cancel it before anything else on the key
// (app/editor-commands.js 'timeline.drag.cancel', registered first). cancel puts back what the gesture changed live; the rest of
// that gesture is ignored. Nothing is committed, so there is no undo step.
let active = null;
export const dragActive = () => !!active;
/** -> release(): call when the gesture ends normally. */
export function beginDrag(cancel) {
  const me = { cancel };
  active = me;
  return () => { if (active === me) active = null; };
}
export function cancelDrag() {
  const a = active;
  active = null;
  a?.cancel();
}

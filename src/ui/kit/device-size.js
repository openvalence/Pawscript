// device-size.js -- a ResizeObserver on an element's exact device pixels. WebKit (Linux, macOS) has no device-pixel-content-box, and
// observe() throws there: the CSS size times the scale, rounded.
export function observeDevice(ro, el) {
  try { ro.observe(el, { box: 'device-pixel-content-box' }); } catch { ro.observe(el); }
}

/** An entry's content box in device pixels: [w, h]. */
export function deviceSize(e, k = globalThis.devicePixelRatio || 1) {
  const b = e.devicePixelContentBoxSize?.[0], r = e.contentRect;
  return b ? [b.inlineSize, b.blockSize] : [Math.round(r.width * k), Math.round(r.height * k)];
}

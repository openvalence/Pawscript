// guide.js: labelled UI views. Each <figure class="uiv" data-shot="id"> holds the screenshot and an <ol class="uiv-keys">
// whose items name regions of it (<li data-r="key">); shots/manifest.json gives each region's box as fractions of the
// picture, so a numbered pin goes on the region and hovering either one outlines it. Without the manifest the list
// still reads in order. No cookies, no storage.
(() => {
  const figs = [...document.querySelectorAll('figure.uiv[data-shot]')];
  if (!figs.length) return;
  fetch('/guide/shots/manifest.json').then((r) => r.json()).then((M) => {
    for (const f of figs) {
      const S = M[f.dataset.shot], pic = f.querySelector('.uiv-pic');
      if (!S || !pic) continue;
      [...f.querySelectorAll('.uiv-keys li[data-r]')].forEach((li, n) => {
        const R = S.regions?.[li.dataset.r];
        if (!R) return;
        const [x, y, w, h] = R.box, pct = (v) => `${(v * 100).toFixed(2)}%`;
        const box = Object.assign(document.createElement('span'), { className: 'uiv-box' });
        Object.assign(box.style, { left: pct(x), top: pct(y), width: pct(w), height: pct(h) });
        // the pin sits on the region's top-left corner, pulled inside when the region touches the picture's edge
        const pin = Object.assign(document.createElement('span'), { className: 'uiv-pin', textContent: String(n + 1) });
        pin.setAttribute('aria-hidden', 'true');
        const keep = (v) => `clamp(13px, ${pct(v)}, calc(100% - 13px))`;   // a whole pin stays inside the picture at any width
        Object.assign(pin.style, { left: keep(x + Math.min(w / 2, 0.012)), top: keep(y + Math.min(h / 2, 0.02)) });
        const on = (v) => { box.classList.toggle('on', v); pin.classList.toggle('on', v); li.classList.toggle('on', v); };
        for (const el of [li, pin]) { el.addEventListener('mouseenter', () => on(true)); el.addEventListener('mouseleave', () => on(false)); }
        li.tabIndex = 0; li.addEventListener('focus', () => on(true)); li.addEventListener('blur', () => on(false));
        pic.append(box, pin);
      });
    }
  }).catch(() => {});
})();

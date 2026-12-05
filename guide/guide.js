// guide.js: labelled UI views. Each <figure class="uiv" data-shot="id"> holds the screenshot and an <ol class="uiv-keys">
// whose items name regions of it (<li data-r="key">); shots/manifest.json gives each region's box as fractions of the
// picture, so a numbered pin goes on the region, and pointing at the key, the pin or the box lights all three. A click
// (or Enter on the focused picture) opens it at full size; Esc or a click closes it. Without the manifest the list
// still reads in order. A <figure class="pair"> (two pictures, Wrong / Right and the like) gets the click-to-enlarge on
// each picture. No cookies, no storage.
(() => {
  const figs = [...document.querySelectorAll('figure.uiv, figure.pair')];
  if (!figs.length) return;

  // the lightbox: one <dialog> for the page; showModal gives Esc, the backdrop and the focus trap
  const lb = document.createElement('dialog'), big = document.createElement('img');
  lb.className = 'uiv-lb'; lb.append(big); document.body.append(lb);
  let from = null;
  lb.addEventListener('click', () => lb.close());
  lb.addEventListener('close', () => from?.focus());
  for (const pic of figs.flatMap((f) => [...f.querySelectorAll('.uiv-pic')])) {
    const img = pic.querySelector('img'), f = pic.closest('figure');
    if (!img) continue;
    if (f.matches('.uiv') && img.getAttribute('width')) f.style.setProperty('--w', `${img.getAttribute('width')}px`);   // never wider than its own pixels
    pic.tabIndex = 0; pic.setAttribute('role', 'button'); pic.setAttribute('aria-label', img.alt);
    const open = () => { from = pic; big.src = img.currentSrc || img.src; big.alt = img.alt; lb.setAttribute('aria-label', img.alt); lb.showModal(); };
    pic.addEventListener('click', open);
    pic.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  }

  fetch('/guide/shots/manifest.json').then((r) => r.json()).then((M) => {
    for (const f of figs.filter((f) => f.matches('.uiv'))) {
      const S = M[f.dataset.shot], pic = f.querySelector('.uiv-pic');
      if (!S || !pic) continue;
      [...f.querySelectorAll('.uiv-keys li[data-r]')].forEach((li, n) => {
        const R = S.regions?.[li.dataset.r];
        if (!R) return;
        const [x, y, w, h] = R.box, pct = (v) => `${(v * 100).toFixed(2)}%`;
        const box = Object.assign(document.createElement('span'), { className: 'uiv-box' });
        // smaller boxes stack above the big ones they sit in, so each stays reachable with the pointer
        Object.assign(box.style, { left: pct(x), top: pct(y), width: pct(w), height: pct(h), zIndex: String(2 + Math.round((1 - w * h) * 40)) });
        // the pin sits on the region's top-left corner, pulled inside when the region touches the picture's edge
        const pin = Object.assign(document.createElement('span'), { className: 'uiv-pin', textContent: String(n + 1) });
        pin.setAttribute('aria-hidden', 'true');
        const keep = (v) => `clamp(13px, ${pct(v)}, calc(100% - 13px))`;   // a whole pin stays inside the picture at any width
        Object.assign(pin.style, { left: keep(x + Math.min(w / 2, 0.012)), top: keep(y + Math.min(h / 2, 0.02)) });
        const on = (v) => { box.classList.toggle('on', v); pin.classList.toggle('on', v); li.classList.toggle('on', v); };
        for (const el of [li, pin, box]) { el.addEventListener('mouseenter', () => on(true)); el.addEventListener('mouseleave', () => on(false)); }
        li.tabIndex = 0; li.addEventListener('focus', () => on(true)); li.addEventListener('blur', () => on(false));
        pic.append(box, pin);
      });
    }
  }).catch(() => {});
})();

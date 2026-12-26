// guide.js: what the guide's pages can do beyond their HTML (dev/guide-site.mjs writes both). Every page reads, links and
// shows its pictures without it. Films that play while they are on screen, pictures with numbers, a picture at full size,
// "On this page" that follows, links that are copied, and the search. Nothing is stored, nothing leaves the site.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const make = (tag, props = {}, ...kids) => { const el = Object.assign(document.createElement(tag), props); el.append(...kids); return el; };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- the height of the bar on top, whatever the site's header is
const bars = $$('body > header, .gd-bar').filter((b) => getComputedStyle(b).position === 'sticky');
if (bars[0]) document.documentElement.style.setProperty('--gd-top', `${bars[0].offsetHeight}px`);

// ---- films: played while on screen, stopped by a click. Reduced motion or a data saver: only when asked
const seen = new IntersectionObserver((es) => { for (const { target: v, isIntersecting: on } of es) if (!on) v.pause(); else if (!v.dataset.off) v.play().catch(() => {}); }, { threshold: 0.35 });
for (const film of $$('.gd-film')) {
  const v = $('video', film), b = make('button', { type: 'button', className: 'gd-film-b off', ariaLabel: 'Play' });
  v.controls = false; v.muted = true;
  if (calm || navigator.connection?.saveData) v.dataset.off = 1;
  const flip = () => { if (v.paused) { delete v.dataset.off; v.play().catch(() => {}); } else { v.dataset.off = 1; v.pause(); } };
  const show = () => { b.classList.toggle('off', v.paused); b.ariaLabel = v.paused ? 'Play' : 'Pause'; };
  v.addEventListener('click', flip); b.addEventListener('click', flip);
  v.addEventListener('play', show); v.addEventListener('pause', show);
  film.append(b); seen.observe(v);
}
// the picture and the tracker's view of it: the second film follows the first
for (const f of $$('.gd-flip')) {
  const [a, b] = $$('video', f);
  if (!b) continue;
  for (const [x, y] of [[a, b], [b, a]]) { x.addEventListener('play', () => { if (y.paused) y.play().catch(() => {}); }); x.addEventListener('pause', () => { if (x.dataset.off) { y.dataset.off = 1; y.pause(); } }); }
  a.addEventListener('timeupdate', () => { if (Math.abs(a.currentTime - b.currentTime) > 0.06) b.currentTime = a.currentTime; });
}

// ---- a picture at its full size: Esc or a click closes it
const full = make('dialog', { className: 'gd-full' });
full.addEventListener('click', () => full.close());
document.body.append(full);
for (const a of $$('.gd-pic-a, .gd-hot-big')) a.addEventListener('click', (e) => {
  if (e.ctrlKey || e.shiftKey || e.metaKey) return;
  e.preventDefault();
  const from = $('img', a.closest('.gd-pic, .gd-hot-pic')), img = make('img', { src: a.href, alt: from.alt });
  img.style.setProperty('--h', `${from.getAttribute('height')}px`);
  full.ariaLabel = from.alt; full.replaceChildren(img); full.showModal();
});

// ---- pictures with numbers. Pointing at a region lights its row and says what it is; pointing at a row lights its region.
// The number of a row brings its region closer, and again (or Esc) takes it back
for (const set of $$('.gd-hot')) {
  const pic = $('.gd-hot-pic', set), view = $('.gd-hot-view', set), areas = $$('.gd-hot-r', set), say = make('div', { className: 'gd-hot-say', hidden: true, ariaHidden: 'true' });
  const rows = areas.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))), nums = rows.map((r) => $('.gd-hot-n', r));
  let near = -1, kept = -1;
  pic.append(say);
  const light = (i, talk) => {
    areas.forEach((a, k) => a.classList.toggle('on', k === i)); rows.forEach((r, k) => r.classList.toggle('on', k === i));
    say.hidden = !talk || i < 0;
    if (say.hidden) return;
    const cells = [...rows[i].cells || []], [b, p] = [areas[i].getBoundingClientRect(), pic.getBoundingClientRect()];
    const rest = cells.length ? cells.filter((c) => c.tagName === 'TD' && !$('.gd-hot-n', c) && c.textContent !== $('a', c)?.textContent).map((c) => c.textContent).join('. ') : rows[i].textContent.replace(/^\d+\s*/, '');
    say.replaceChildren(make('b', { textContent: areas[i].ariaLabel.replace(/^\d+, /, '') }), make('span', { textContent: rest }));
    say.classList.toggle('up', b.top + b.height / 2 > p.top + p.height / 2);
  };
  const off = () => light(near >= 0 ? near : kept);
  const zoom = (i) => {
    near = i === near ? -1 : i;
    const [x, y, w, h] = near < 0 ? [0, 0, 1, 1] : ['left', 'top', 'width', 'height'].map((k) => parseFloat(areas[i].style[k]) / 100);
    const s = Math.min(4, 0.86 / w, 0.86 / h), at = (c) => Math.min(0, Math.max(1 - s, 0.5 - c * s)) * 100;
    view.style.transform = near < 0 || s < 1.1 ? '' : `translate(${at(x + w / 2)}%, ${at(y + h / 2)}%) scale(${s})`;
    kept = near; off();
  };
  areas.forEach((a, i) => {
    a.tabIndex = i ? -1 : 0;   // one stop for Tab, the arrow keys go from region to region
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') light(i, true); });
    a.addEventListener('pointerleave', off);
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) light(i, true); });
    a.addEventListener('blur', off);
    a.addEventListener('click', (e) => { e.preventDefault(); kept = i; light(i, true); rows[i].scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); });
    a.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: areas.length - 1 }[e.key];
      if (to == null || !areas[to]) return;
      e.preventDefault(); a.tabIndex = -1; areas[to].tabIndex = 0; areas[to].focus();
    });
    rows[i].addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') light(i); });
    rows[i].addEventListener('pointerleave', off);
    rows[i].addEventListener('click', (e) => { if (!e.target.closest('a')) { kept = i; light(i); } });
    nums[i].addEventListener('focus', () => light(i));
    nums[i].addEventListener('blur', off);
    nums[i].addEventListener('click', (e) => { e.preventDefault(); zoom(i); });
  });
  set.addEventListener('keydown', (e) => { if (e.key === 'Escape' && near >= 0) zoom(near); });
  document.addEventListener('pointerdown', (e) => { if (!set.contains(e.target) && kept >= 0) { if (near >= 0) zoom(near); kept = -1; light(-1); } });
}

// ---- # copies the address of its place
for (const a of $$('.gd-a')) a.addEventListener('click', async (e) => {
  if (e.ctrlKey || e.shiftKey || e.metaKey) return;
  e.preventDefault();
  history.replaceState(null, '', a.hash);
  try { await navigator.clipboard.writeText(location.href); } catch { return; }
  a.classList.add('ok'); setTimeout(() => a.classList.remove('ok'), 1400);
});

// ---- the lists: the current page is in sight, "On this page" follows the text. A link closes the list on a phone
const nav = $('.gd-nav'), toc = $('.gd-toc'), here = nav && $('[aria-current]', nav);
const sight = () => { if (here) nav.scrollTop = here.offsetTop - nav.clientHeight / 2; };
sight(); nav?.addEventListener('toggle', sight);
if (toc) {
  toc.classList.add('js');
  const links = $$('a', toc), heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
  let last = null, busy = false;
  const follow = () => {
    busy = false;
    const line = innerHeight * 0.28;
    let i = heads.findLastIndex((h) => h.getBoundingClientRect().top < line);
    if (innerHeight + scrollY > document.documentElement.scrollHeight - 4) i = Math.max(i, heads.findLastIndex((h) => h.getBoundingClientRect().top < innerHeight));
    const a = links[Math.max(i, 0)];
    if (a === last) return;
    last?.removeAttribute('aria-current'); (last = a).setAttribute('aria-current', 'true');
    for (const li of $$('li.on', toc)) li.classList.remove('on');
    for (let li = a.closest('li'); li && toc.contains(li); li = li.parentElement.closest('li')) li.classList.add('on');
    const y = a.offsetTop;
    if (y < toc.scrollTop + 40 || y > toc.scrollTop + toc.clientHeight - 60) toc.scrollTop = y - toc.clientHeight / 2;
  };
  addEventListener('scroll', () => { if (!busy) { busy = true; requestAnimationFrame(follow); } }, { passive: true });
  toc.addEventListener('click', (e) => { if (e.target.closest('a') && toc.matches(':popover-open')) toc.hidePopover(); });
  follow();
}
for (const t of $$('.gd-tbl')) if (t.scrollWidth > t.clientWidth + 1) t.tabIndex = 0;   // a table that scrolls does so by keyboard too

// ---- the search: every word has to be there, at the start of a word. Titles count most, then the shorter text
const ask = make('dialog', { className: 'gd-ask', ariaLabel: 'Search the guide' });
ask.innerHTML = '<form class="gd-find" method="dialog"><input type="search" placeholder="Search the guide" aria-label="Search the guide" autocomplete="off" spellcheck="false" enterkeyhint="search"><button value="">Close</button></form><p role="status"></p><ul></ul>';
document.body.append(ask);
const box = $('input', ask), list = $('ul', ask), said = $('[role=status]', ask);
let index = null;
const load = () => (index ||= Promise.all([import('./find.js'), fetch('search.json').then((r) => r.json())]).then(([m, data]) => ({ ...m, items: m.entries(data) })));

const marked = (s, re) => s.split(re).map((x, i) => (i % 2 ? make('mark', { textContent: x }) : x));
async function answer() {
  const q = box.value.trim(), { find, matcher, items } = await load();
  if (q !== box.value.trim()) return;
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = find(items, q);
  said.textContent = !q ? 'Type a word, a key or the name of a control.' : found.length ? `${found.length} ${found.length === 1 ? 'place' : 'places'}` : 'Nothing found. Try one word, or another name for it.';
  const re = words.length && matcher(words);
  list.replaceChildren(...found.slice(0, 40).map((it) => {
    const parts = it.text.match(/[^.]+(?:\.(?!\s)[^.]*)*\.?/g) || [], worth = (s) => words.filter((w) => s.toLowerCase().includes(w)).length * 99 + Math.min(s.length, 30);
    const line = parts.reduce((a, b) => (worth(b) > worth(a) ? b : a), parts[0] || '').trim();
    return make('li', {}, make('a', { href: it.href }, make('b', {}, ...marked(it.title, re)), make('small', { textContent: [it.page, it.under].filter((x) => x && x !== it.title).join(' › ') }), ...(line ? [make('p', {}, ...marked(line, re))] : [])));
  }));
  list.scrollTop = 0;
}
const open = () => { if (!ask.open) { ask.showModal(); box.select(); answer(); } };
if (location.hash === '#search') { history.replaceState(null, '', location.pathname); open(); }   // the 404 page links here
for (const b of $$('.gd-find')) if (b !== $('form', ask)) { b.addEventListener('click', open); b.addEventListener('pointerenter', load); }
box.addEventListener('input', answer);
$('form', ask).addEventListener('submit', (e) => { if (document.activeElement === box) { e.preventDefault(); $('a', list)?.click(); } });
ask.addEventListener('click', (e) => { if (e.target === ask || e.target.closest('li a')) ask.close(); });
ask.addEventListener('keydown', (e) => {
  const links = $$('a', list), i = links.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); links[Math.min(i + 1, links.length - 1)]?.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); if (i > 0) links[i - 1].focus(); else box.focus(); } else if (i >= 0 && e.key.length === 1 && !e.ctrlKey && !e.metaKey) box.focus();
});
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select, [contenteditable]') || e.altKey) return;
  if ((e.key === '/' && !e.ctrlKey && !e.metaKey) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); open(); }
});

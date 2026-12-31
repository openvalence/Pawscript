// 90-download.js: the minutes of the start, what comes after a press on the installer, and on a phone the link for the PC.
import { $, $$ } from '/js/core.js';
const phone = document.documentElement.classList.contains('phone');   // set in the head, so that css/base.css shows the right words at once
// a PC with Linux: the big buttons lead to its packages
const linux = !phone && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
if (linux) {
  for (const a of $$('[data-get]')) { a.href = '#linux'; $('span.pc', a).textContent = 'Download for Linux'; $('small.pc', a).textContent = '.deb, .rpm or Arch'; }
  for (const p of $$('p.pc[data-next]')) p.textContent = 'Pawscript says when there is a new version.';
  $('.get .main p.tiny.pc').textContent = 'The first start downloads another 5.8 GB.';
}
for (const a of $$('[data-get]')) a.addEventListener('click', async (e) => {
  if (linux) return;   // to the packages on this page
  if (!phone) { for (const p of $$('[data-next]')) p.innerHTML = '<b>Your browser downloads it now.</b> Open the file and press Install. <a href="#start">What happens next</a>'; return; }
  e.preventDefault();   // nothing can be installed here
  const url = 'https://pawscript.app/#download', text = $('[data-send]', a), first = 'Send the link to your PC', say = (s) => { text.textContent = s; };
  try { if (navigator.share) return await navigator.share({ title: 'Pawscript', url }); } catch (err) { if (err.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); say('The link is copied'); setTimeout(say, 2500, first); } catch { say('Type pawscript.app'); }
});

// ---- the minutes
const DRAFTS = { nv: [10 / 10 + 10 / 37, '1 min 15 s', 'an NVIDIA RTX 4090'], amd: [10 / 6 + 10 / 15, '2 min 20 s', 'a Radeon RX 9070 XT'] }, UNPACK = 1, box = $('#start'), time = $('.time', box), rates = $$('[data-mbit]', box), put = (k, v) => $$(`[data-${k}]`, box).forEach((e) => { e.textContent = v; }), WHO = { nv: 'for an NVIDIA card', amd: 'for a Radeon', igp: 'for a Radeon 780M or 760M', no: 'without a supported card' };
let mbit = 100, card = { id: 'nv', gb: 5.4 };
const words = (m) => (m < 1.5 ? `${Math.max(1, m * 60 < 15 ? Math.round(m * 60) : Math.round(m * 12) * 5)} seconds`.replace(/^1 seconds/, '1 second') : `${Math.round(m)} minutes`);
function count() {
  const file = +time.dataset.msix * 8 / mbit / 6e7, dl = card.gb * 8000 / mbit / 60, none = card.id === 'no', slow = none || card.id === 'igp', [DRAFT, took, on] = DRAFTS[card.id] ?? DRAFTS.nv;   // on these the draft was not timed
  $('.s-dl', time).style.flexGrow = dl; $('.s-dr', time).hidden = slow; $('.s-dr', time).style.flexGrow = DRAFT;
  put('dl', words(dl)); put('inst', words(file));
  put('what', none ? 'the runtime' : 'the tracker and its models'); put('size', `${card.gb} GB ${WHO[card.id]}`); put('big', `${card.gb} GB`); put('draft', took);
  put('lead', slow ? 'Ready to start in about' : 'Your first draft in about'); put('total', `${Math.round(file + dl + UNPACK + (slow ? 0 : DRAFT))} minutes`);
  put('slow', slow ? `The draft was not timed ${none ? 'without a supported card' : 'on a Radeon 780M or 760M'}. It takes longer.` : `The draft was timed on ${on}. Other cards differ.`);
  put('who', none ? 'for a PC without a supported card' : WHO[card.id]); put('video', slow ? 'At' : 'For a 10 minute video, at');
  put('both', slow ? 'Pawscript draws a first line over the whole video.' : `Both take ${took} for a 10 minute video on ${on}.`);
  rates.forEach((r) => r.setAttribute('aria-pressed', +r.dataset.mbit === mbit));
}
rates.forEach((b) => b.addEventListener('click', () => { mbit = +b.dataset.mbit; count(); }));
addEventListener('gpu', (e) => { card = e.detail; count(); });

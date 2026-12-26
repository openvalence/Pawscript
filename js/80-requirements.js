// 80-requirements.js: the choice of a card, made from the table. A choice also sets the size in "Your first draft" (the event 'gpu').
import { $, $$, later } from '/js/core.js';
const box = $('[data-pick]'), rows = $$('tr[data-gpu]', box), cell = (r, h) => $(`[data-h="${h}"]`, r).firstChild.textContent;
const form = document.createElement('form');
form.innerHTML = `<fieldset><legend>Your graphics card</legend>${rows.map((r) => `<label><input type="radio" name="gpu" value="${r.dataset.gpu}"><span>${$('b', r).textContent}<small>${$('small', r).textContent}</small></span></label>`).join('')}</fieldset>
  <p class="look"><button class="btn line" type="button">Find my graphics card</button><span role="status">The browser tells this page its name. Nothing is sent.</span></p>
  <div class="ans" aria-live="polite"><h3></h3><dl></dl></div>`;
$('table', box).hidden = true; box.append(form);
const say = $('h3', form), dl = $('dl', form), told = $('.look span', form), rest = $('[data-rest]');

const WITH = { nv: 'With this NVIDIA card', amd: 'With this Radeon', igp: 'With a Radeon 780M or 760M', no: 'With another card, or none' };
function choose(id) {
  const r = rows.find((x) => x.dataset.gpu === id), then = $$('.then', r).map((s) => s.innerHTML.split(': '));   // 'The setting: press ...'
  $(`[value=${id}]`, form).checked = true;
  const runs = cell(r, 'What runs'); say.textContent = `${WITH[id]}, ${runs[0].toLowerCase()}${runs.slice(1)}. The first download is ${cell(r, 'First download')}.`.replace('flow track', 'Flow track'); rest.hidden = id !== 'no';
  dl.innerHTML = [...then, ...(id === 'no' ? [] : [['Driver', cell(r, 'Driver')]]), ['On disk', cell(r, 'On disk')]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  dispatchEvent(new CustomEvent('gpu', { detail: { id, gb: +r.dataset.gb } }));
}
form.addEventListener('change', (e) => choose(e.target.value)); form.addEventListener('submit', (e) => e.preventDefault());
choose('nv');

// The name the browser draws with. The two lists are the app's own (src/features/models/setup.js).
const NEW = /\bGTX 16\d\d|\bRTX\b|\bRX [79]\d{3}|\bRadeon.* 7[68]0M\b/i;
const OLD = /\bGTX? \d{3}\b|\bGTX? 10\d\d\b|\bTitan (X|V|Z|Xp|Black)\b|\bMX ?\d{3}\b|\bQuadro [KMP]\d|\bTesla\b|\bRX (Vega|[4-6]\d{2,3})\b|\bVega\b|\bRadeon VII\b|\bR[579] |\bPro W[56]\d{3}\b/i;
/** the browser's text for the card -> [the family or null, the sentence] */
export function read(raw = '') {
  const name = (raw.match(/^ANGLE \([^,]*, (.*?)(?: \(0x|,? Direct3D|, OpenGL|, Vulkan|, D3D|\)$)/)?.[1] || raw).replace(/\((TM|R)\)/gi, '').replace(/\s+/g, ' ').trim();
  if (!name || /or similar|SwiftShader|Basic Render|llvmpipe/i.test(raw)) return [null, 'This browser does not name the card. Windows shows it in the Task Manager, under Performance, then GPU.'];
  const it = `This browser draws with: ${name}.`;
  if (OLD.test(name)) return ['no', `${it} It is too old for Fusion track.`];
  if (/7[68]0M/.test(name) && !/NVIDIA|GeForce/i.test(name)) return ['igp', it];
  if (NEW.test(name)) return [/RX |Radeon/i.test(name) ? 'amd' : 'nv', it];
  if (/Intel|Radeon Graphics|Radeon \d{3}M/i.test(name)) return ['no', `${it} If the PC has a second card, choose that one.`];
  return [null, `${it} It is in none of the lists. Pawscript tests it at the first start.`];
}
const look = $('.look button', form);
function find() {
  const g = document.createElement('canvas').getContext('webgl', { powerPreference: 'high-performance' }), x = g?.getExtension('WEBGL_debug_renderer_info');
  const [id, text] = read(g ? g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) : ''); g?.getExtension('WEBGL_lose_context')?.loseContext();
  told.textContent = text; if (id) choose(id);
  return id;
}
look.addEventListener('click', () => { chosen = true; find(); });
let chosen = false; form.addEventListener('change', () => { chosen = true; });
// on a PC the card is looked up at once, so that the answer is the visitor's own; without a name it stays at NVIDIA
if (/Android|iPhone|iPad|Mobile/.test(navigator.userAgent)) look.parentNode.hidden = true;   // the phone is not the PC
else later().then(() => { if (!chosen && !find()) told.textContent = 'This browser does not say which card it is. Choose it above.'; });

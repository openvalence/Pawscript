// welcome.svelte.js -- the Welcome (Welcome.svelte): once per new profile, on the Projects page, and from Help › Welcome at any time.
// 'onboard.welcome': null = not decided yet; true = it is still to be answered; false = it was, or the profile is not new.
// 'onboard.scripts' (what he scripts most) sets what exists for it: the Furry items, and the Live action switch of a new video.
export const welcome = $state({ asked: false });   // opened from Help: it shows over any tab

/** Once per profile, at boot, before initHints decides (steps.js): new = no recent projects and the hints undecided. A profile that is
 *  not kept (a harness) is never new. */
export function initWelcome(settings) {
  if (typeof settings.get('onboard.welcome') === 'boolean') return;
  const recent = settings.get('recent', []);
  settings.set('onboard.welcome', !!settings.storage && typeof settings.get('onboard.hints') !== 'boolean' && !(Array.isArray(recent) && recent.length));
}
export const welcomeOn = (app) => welcome.asked || (app.settings.get('onboard.welcome') === true && !!app.tabs?.home);
export function closeWelcome(app) {
  welcome.asked = false;
  if (app.settings.get('onboard.welcome') !== false) app.settings.set('onboard.welcome', false);
}
/** What he scripts most: 'animation' | 'live' | 'both'. Live action alone has no use for the furry items: they go with it and come back
 *  after it. Between the other two his own Furry items stay as he set them. */
export function setScripts(settings, what) {
  const was = settings.get('onboard.scripts');
  settings.set('onboard.scripts', what);
  if ((was === 'live') !== (what === 'live')) settings.set('content.furry', what !== 'live');
}

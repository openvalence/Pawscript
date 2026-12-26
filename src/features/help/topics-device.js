// The Device panel, one area for each of its sections: two of them have a Latency offset and two a Connect.
const P = 'playback#', TOY = P + 'a-toy-over-bluetooth-or-usb', HUB = P + 'a-valence-hub', PLAY = P + 'adjust-the-playback', PROF = 'review#device-profiles', LIVE = P + 'what-is-sent-now';
const tips = 'Preview and devices';
/** a line of a list of facts: its name and its value, two cells beside each other, from the first on */
const lines = (list, places) => Object.fromEntries(places.map((to, i) => [`${list} > :nth-child(${2 * i + 1}), ${list} > :nth-child(${2 * i + 2})`, to]));

export default {
  areas: [
    { at: '[data-testid=device-toys]', title: 'Device panel, Device', topic: TOY, in: [TOY], tips },
    { at: '[data-testid=device-hub]', title: 'Device panel, Valence hub', topic: HUB, in: [HUB, 'settings-reference#playback--device'], tips },
    { at: '[data-testid=device-playback]', title: 'Device panel, Playback', topic: PLAY, in: [PLAY], tips },
    { at: '[data-testid=device-profile]', title: 'Device panel, Profile', topic: PROF, in: [PROF], tips },
    { at: '[data-testid=device-live]', title: 'Device panel, Live', topic: LIVE, in: [LIVE], tips },
    { at: '[data-panel=playback]', title: 'Device panel', topic: 'interface#device', in: ['interface#device', 'playback'], tips },
  ],
  things: {
    '[data-testid=device-toys] .kit-section-trigger': TOY,
    '[data-testid=device-toys] .dev': TOY + '/a-toy-in-the-list',
    '[data-testid=device-toys] .list > .k-hint': TOY + '/an-empty-list',
    '[data-testid=device-toys] .err': P + 'if-the-device-does-not-play',
    '[data-testid=device-hub] .kit-section-trigger': HUB,
    ...lines('[data-testid=device-hub] .vkv', ['link', 'hub', 'access', 'position', 'window', 'stream', 'refused'].map((l) => `${HUB}/${l}`)),
    '[data-testid=device-hub] .vkv + .k-hint': HUB + '/not-playing',
    '[data-testid=device-hub] .hubhint': PLAY + '/invert',
    '[data-testid=device-playback] .kit-section-trigger': PLAY,
    '[data-testid=device-profile] .kit-section-trigger': PROF,
    '[data-testid=device-profile] .k-select': PROF + '/device-profile',
    '[data-testid=device-profile] .k-segmented-control': PROF + '/interpolation',
    '[data-testid=device-live] .kit-section-trigger': LIVE,
    '[data-testid=device-live] .meter': LIVE + '/the-bar-in-the-live-section',
    ...lines('[data-testid=device-live] .kv', ['position', 'stroke-2-s', 'lead', 'output', 'state'].map((l) => `${LIVE}/${l}`)),
  },
  hits: {},
  commands: {},
};

// The guide as a panel: docked, moved and folded like any other. It has no tab until it is opened (help.svelte.js openGuide).
import GuidePanel from './GuidePanel.svelte';
export default { id: 'guide', title: 'Guide', icon: 'help', tip: 'The guide, with a search', dock: 'right', order: 95, visible: (app) => app.settings.get('help.guide') === true, component: GuidePanel };

// The Commit dialog in headless Edge (Playwright): Enter commits from the note field and from the status row alike.
// Skipped unless E2E=1:  E2E=1 node --test test/commit-dialog-e2e.test.mjs
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { SKIP, serve } from './e2e.mjs';

const PAGE = 'commit-dialog-e2e.html';
const HTML = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><link rel="icon" href="data:,"></head>
<body class="kit-root"><div id="root"></div>
<script type="module">
import { mount, unmount } from 'svelte';
import CommitDialog from '/src/features/history/CommitDialog.svelte';
import '/src/ui/kit/theme.css';
window.commits = [];
const app = { project: { status: null, commitDraft: { loading: false, empty: false, since: null, scope: { kind: 'project' }, groups: [] }, commit: (c) => window.commits.push([c.note, c.status]), cancelCommit() {} } };
let ui = mount(CommitDialog, { target: document.getElementById('root'), props: { app } });
window.show = (since) => { unmount(ui); app.project.commitDraft = { ...app.project.commitDraft, empty: true, since }; ui = mount(CommitDialog, { target: document.getElementById('root'), props: { app } }); };
window.ready = true;
</script></body></html>`;

describe('commit dialog e2e', { skip: SKIP }, () => {
  let web;
  before(async () => { web = await serve([PAGE, HTML]); });
  after(() => web?.close());

  test('a status clicked, then Enter: committed with that status', { timeout: 300000 }, async () => {
    const p = await web.browser.newPage({ viewport: { width: 800, height: 600 } });
    p.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await p.goto(web.base + PAGE);
    await p.waitForFunction(() => window.ready, null, { timeout: 240000 });
    await p.locator('[data-testid="commit-note"]').waitFor();
    await p.keyboard.type('first pass');
    await p.getByRole('radio', { name: 'Draft' }).click();
    await p.keyboard.press('Enter');
    assert.deepEqual(await p.evaluate(() => window.commits), [['first pass', 'draft']]);
    // never committed: the changes are listed since an automatic entry, and none since it is still a first commit
    const buttons = (since) => p.evaluate(async (s) => { window.show(s); await new Promise((r) => setTimeout(r, 100)); return [...document.querySelectorAll('[data-testid="commit-ok"]')].length; }, since);
    assert.equal(await buttons({ label: 'After a track', kind: 'auto', auto: true, at: 1 }), 1);
    assert.equal(await buttons({ label: 'Commit', kind: 'commit', auto: false, at: 1 }), 0, 'nothing since a commit: nothing to commit');
    await p.close();
  });
});
